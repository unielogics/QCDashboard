import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

// Real sign-up, claim, application, room, react-plaid-link and OAuth pages.
// Clerk, the Plaid iframe, other workspaces and the API are fictional.
const origin = "https://readiness.test";
const apiHost = "https://api.readiness.test";
const roomPath = "/buckets/request/room-one";
const diagnostic = {
  version: 1, source: "capital_readiness_diagnostic", locale: "en",
  answers: {
    businessType: "main_street", years: "over_2", revenue: "710000", grossProfit: "180000", netIncome: "60000",
    revenueTrend: "stable", debtBurden: "under_10", cashRunway: "two_three", credit: "fair", records: "current",
    bankingBehavior: "clean", collateral: "some", fundingPurpose: "working_capital", propertyDebtService: "", occupancy: "",
  },
  result: { band: "three_six", score: 70, coverage: 100, grossMargin: 25, netMargin: 8, propertyDscr: null, occupancy: null },
};
let script: string;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks: Record<string, string> = {
    "next/navigation": "import {useMemo} from 'react';export const useParams=()=>({token:'room-one'});export const useSearchParams=()=>useMemo(()=>new URLSearchParams(location.search),[location.search]);export const useRouter=()=>window.router;",
    "next/link": "export default props=><a {...props}/>;",
    "@clerk/nextjs": "export const useAuth=()=>({getToken:async()=>'test-token',isSignedIn:true,isLoaded:true});export const SignUp=()=>null;",
    "@/hooks/useApi": "import {api} from '@/lib/api';export const useAuthedApi=()=>api;export const useCurrentUser=()=>({data:{role:'client',ui_locale:'en'}});",
    "@/hooks/useRecordPendingSignupAttribution": "export const PENDING_SIGNUP_ATTRIBUTION_KEY='test';",
    "@/components/auth/clerkAppearance": "export const CLERK_APPEARANCE={};",
    "@/components/intake/DraftFinancialFormModal": "export const PfsFormModal=()=>null,DebtScheduleFormModal=()=>null;",
    "@/components/application/LockedEvidenceStatus": "export const LockedEvidenceBadge=()=>null;",
    "@/components/application/CapitalReadinessPanel": "export const CapitalReadinessSnapshotView=()=> <span>File readiness</span>;",
  };
  const real = new Set(["ds","ds/ActionIcon","design-system/Icon","design-system/cssVars","application/CapitalReadinessClaimGate",
    "room/RoomPinFields","room/RoomActions","intake/BusinessProfileFields","intake/OnboardingConsent","intake/chatActionTargets"]);
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import SignUp from "@/app/sign-up/[[...sign-up]]/page";
    import { CapitalReadinessClaimGate } from "@/components/application/CapitalReadinessClaimGate";
    import Client from "@/app/client/dealer-intakes/page";
    import Room from "@/app/buckets/request/[token]/page";
    import Verification from "@/app/application-verification/page";
    import Callback from "@/app/plaid/oauth/page";
    const root=createRoot(document.getElementById("root"));
    function render() {
      const path=location.pathname;
      root.render(path==="/sign-up"?<SignUp/>:path==="/plaid/oauth"?<Callback/>:path==="/application-verification"?<Verification/>:
        path.startsWith("/buckets/request/")?<Room/>:<><CapitalReadinessClaimGate user={{id:"client",phone:"4045550199",name:"Alex Sample"}}/>{path==="/client/dealer-intakes" && <Client/>}</>);
    }
    window.router={replace:url=>{history.replaceState(null,"",url);render()}};
    render();
  ` },
    write: false, bundle: true, format: "iife", jsx: "automatic", platform: "browser",
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(apiHost), "process.env": "{}" },
    plugins: [{ name: "fixture", setup(build: {
      onResolve: (options: unknown, callback: (args: {path: string}) => unknown) => void;
      onLoad: (options: unknown, callback: (args: {path: string}) => unknown) => void;
    }) {
      build.onResolve({ filter: /.*/ }, ({ path: name }) => {
        if (name.endsWith(".css")) mocks[name] = "export default {};";
        if (name.startsWith("@/components/") && !real.has(name.slice(13))) {
          mocks[name] ??= "export const " + name.split("/").at(-1) + "=()=>null;";
        }
        if (mocks[name]) return { path: name, namespace: "test" };
      });
      build.onLoad({ filter: /.*/, namespace: "test" }, ({ path: name }) => ({ contents: mocks[name], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = result.outputFiles[0].text;
});

async function fixture(page: Page, options: { existing?: boolean; dealer?: boolean; linked?: "expired" | "revoked" | "empty"; failLoad?: boolean; oauth?: boolean; cancel?: boolean } = {}) {
  page.on("pageerror",e=>console.error(e));
  let consent = Boolean(options.linked);
  let items = options.linked ? [{ id: "item-1", status: options.linked === "revoked" ? "revoked" : options.linked === "empty" ? "active" : "error", institution_name: "Fixture Bank",
    pending_products: [], unavailable_products: [], statement_months: [], update_mode_reason: options.linked === "empty" ? "no_bank_accounts" : "item_login_required", update_mode_account_selection: options.linked === "empty" }] : [];
  const posts: Array<{path:string; body:unknown}> = [];
  const intake = { id: "correct", business_name: "Sample Company", status: "active", updated_at: "2026-01-01" };
  const session = { room_kind: options.dealer ? "dealer" : "application", bucket: {name: "Sample Company"}, recipient_name: "Alex Sample",
    requires_passcode: true, requested_documents: [], files: [], evidence_banking_summary: { requirements: [], bank_evidence: {
      connected_institutions: 0, statement_coverage_complete: true, required_statement_months: 6, accepted_statement_months: ["a","b","c","d","e","f"],
    } } };
  await page.route(origin + "/**", route => route.fulfill(route.request().url().endsWith("/bundle.js")
    ? { contentType: "application/javascript", body: script }
    : { contentType: "text/html", body: "<html><head><meta name='viewport' content='width=device-width, initial-scale=1'/></head><body><div id='root'></div><script src='/bundle.js'></script></body></html>" }));
  await page.route("https://cdn.plaid.com/**", route => route.fulfill({ contentType: "application/javascript", body: `
    window.Plaid={create(o) {
      if (!o.token) throw Error("Plaid must receive a token");
      return { destroy(){}, exit(){}, open() {
        if (${Boolean(options.cancel)}) return o.onExit(null,{});
        if (${Boolean(options.oauth)} && !o.receivedRedirectUri) return location.assign("/plaid/oauth?oauth_state_id=fake");
        o.onSuccess(o.token==="update" ? null : "public-test", {institution:{name:"Fixture Bank"}});
      }};
    }};
  ` }));
  await page.route(apiHost + "/**", async route => {
    const req = route.request(), path = new URL(req.url()).pathname.replace("/api/v1", "");
    const headers = { "access-control-allow-origin": origin, "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({status:204, headers});
    if (req.method() === "POST") posts.push({path,body:req.postDataJSON()});
    let status = 200, json: unknown = {};
    if (path.endsWith("/sms-disclosure")) json = {transactional:"Application texts",marketing:"Offer texts"};
    else if (path.endsWith("/claim")) {
      status = options.existing ? 409 : 201;
      json = options.existing ? {detail:{message:"Existing", intake_id:intake.id}} : {intake_id:intake.id};
    } else if (path === "/buckets/client/intakes") json = [{...intake,id:"other",business_name:"Other company"},intake];
    else if (path.endsWith("/intakes/correct")) json = {intake,upload_url:roomPath+"?pin=638274#p=638274",files:[],requested_documents:[],messages:[],capital_readiness:{}};
    else if (path.endsWith("/intakes/other")) json = {intake:{...intake,id:"other",business_name:"Other company"},upload_url:"/buckets/request/second",files:[],requested_documents:[],messages:[],capital_readiness:{}};
    else if (path.startsWith(roomPath)) json = session;
    else if (path.endsWith("/state") || path.endsWith("/features") || path.endsWith("/bank-verification/fixture")) {
      if (options.failLoad && posts.filter(p => p.path === path).length === 2) return route.fulfill({status:503,headers,json:{}});
      const banking={enabled:true, consent_granted:consent, disclosure_text:"Fixture bank authorization",items,selected_products:["assets"],manual_statement_months:[]};
      json = path.endsWith("/features") ? {signable:[],bank_connect_available:true,bank_consent_granted:consent,bank_connections:items,plaid_selected_products:["assets"]}
        : {signable:[],banking,...banking};
    } else if (path.endsWith("/bank-consent")) consent = true;
    else if (path.endsWith("link-token")) json = {link_token:path.endsWith("update-link-token")?"update":"initial"};
    else if (path.endsWith("/exchange") || path.endsWith("/update-complete")) {
      items = [{id:"item-2",status:"active",institution_name:"Linked Bank",pending_products:[],unavailable_products:[],statement_months:[],update_mode_reason:"",update_mode_account_selection:false}];
      json = items[0];
    }
    await route.fulfill({status,headers,json});
  });
  return posts;
}

test("changing applications and reloading keeps the selected banking room", async ({ page }) => {
  const posts = await fixture(page);
  await page.goto(origin + "/client/dealer-intakes?intake=correct");
  const banking = page.getByRole("link", { name: "Connect or manage banks" });
  await expect(banking).toHaveAttribute("href", origin + roomPath + "?tab=banking");
  await page.getByRole("button", { name: /Other company/ }).click();
  await expect(page).toHaveURL(origin + "/client/dealer-intakes?intake=other");
  await expect(banking).toHaveAttribute("href", origin + "/buckets/request/second?tab=banking");
  await page.reload();
  await expect(banking).toHaveAttribute("href", origin + "/buckets/request/second?tab=banking");
  expect(posts).toEqual([]);
});

async function enterPin(page: Page) {
  await page.getByLabel("Room PIN", {exact:true}).fill("638274");
  await page.getByRole("button",{name:"Open application room",exact:true}).click();
}

for (const existing of [false,true]) test(existing ? "Open the actual duplicate file without replacing it" : "Main Street handoff from sign-up through secure bank consent and Link", async ({page}) => {
  const posts = await fixture(page,{existing});
  await page.goto(origin + "/sign-up?campaign=capital-readiness&cta=build_readiness_plan#capital-readiness=" + encodeURIComponent(JSON.stringify(diagnostic)));
  await page.locator("input[autocomplete=organization]").fill("Sample Company");
  await expect(page).toHaveURL(origin+"/");
  await page.getByLabel("Business phone").fill("4045550199");
  await page.getByLabel("Number of employees").fill("5");
  await page.getByLabel("Business street address").fill("1 Example Ave");
  await page.getByLabel("City").fill("Atlanta");
  await page.getByLabel("State").selectOption("GA");
  await page.getByLabel("ZIP code").fill("30303");
  await page.getByLabel("Business industry").selectOption("manufacturing");
  await page.getByLabel("Business website").fill("N/A");
  await page.getByLabel("What does your business do?").fill("We make test fixtures.");
  await page.getByLabel("Create a 6-digit room PIN").fill("638274");
  await page.getByLabel("Confirm room PIN").fill("638274");
  await page.getByLabel("Terms and privacy").check();
  await page.getByLabel("I agree to receive emails").check();
  await page.getByLabel("Application messages").check();
  await page.getByRole("button",{name:"Open secure application"}).click();
  if (existing) await page.getByRole("button",{name:"Open existing application"}).click();
  await expect(page.getByText("File readiness")).toBeVisible();
  await expect(page.getByRole("button",{name:"Open secure application"})).toHaveCount(0);
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain("pendingCapitalReadinessDiagnostic");
  expect(posts[0].body).toMatchObject({
    capital_readiness_diagnostic: { ...diagnostic, verification_status: "self_reported_unverified" },
    secure_room_pin: "638274", sms_marketing_consent: false,
  });
  const link = page.getByRole("link",{name:"Connect or manage banks"});
  await expect(link).toHaveAttribute("href",origin+roomPath+"?tab=banking");
  if (existing) return;
  await link.click();
  await enterPin(page);
  await expect(page.getByText("Fixture bank authorization")).toBeVisible();
  await expect(page.getByRole("button",{name:"Connect bank securely"})).toHaveCount(0);
  await page.getByLabel("I have read and agree").check();
  await page.getByPlaceholder("Your full name").fill("Alex Sample");
  await page.getByRole("button",{name:"Authorize and continue"}).click();
  await page.getByRole("button",{name:"Connect bank securely"}).click();
  await expect(page.getByText("Linked Bank")).toBeVisible();
  expect(posts.find(p=>p.path.endsWith("/bank-consent"))?.body).toEqual({passcode:"638274",granted:true,method:"self_web",consenter_name:"Alex Sample"});
  expect(posts.find(p=>p.path.endsWith("/exchange"))?.body).toMatchObject({public_token:"public-test",is_primary_operating:true});
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain("qc.room.plaid");
});

for (const dealer of [false,true]) test("OAuth repair returns to banking for "+(dealer?"a dealer":"an application"),async ({page})=>{
  const posts = await fixture(page,{dealer,linked:"expired",oauth:true});
  await page.goto(origin+roomPath+"?tab=documents");
  await enterPin(page);
  await page.getByRole("button",{name:"Business banking"}).click();
  await page.getByRole("button",{name:"Repair connection"}).click();
  await expect(page).toHaveURL(origin+roomPath+"?tab=banking");
  expect(posts.filter(p=>p.path.endsWith("/update-complete"))).toEqual([{path:"/"+(dealer?"dealer-os":"application-profiles")+"/public/room/room-one/plaid/item-1/update-complete",body:{passcode:"638274"}}]);
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain("qc.room.plaid");
});

test("a report with no accounts prompts selection without relinking the institution",async ({page})=>{
  const posts = await fixture(page,{linked:"empty"});
  await page.goto(origin+roomPath+"?tab=banking");
  await enterPin(page);
  await expect(page.getByText(/Select a business checking account/)).toBeVisible();
  await page.getByRole("button",{name:"Select accounts"}).click();
  await expect(page.getByText("Linked Bank")).toBeVisible();
  expect(posts.find(p=>p.path.endsWith("/update-link-token"))?.body).toEqual({passcode:"638274",account_selection_enabled:true});
  expect(posts.some(p=>p.path.endsWith("/exchange"))).toBe(false);
});

test("revoked access requires a new Link, and cancellation removes the PIN",async ({page})=>{
  const posts = await fixture(page,{linked:"revoked",failLoad:true,cancel:true});
  await page.goto(origin+roomPath+"?tab=banking");
  await enterPin(page);
  await page.getByRole("button",{name:"Retry bank connection"}).click();
  await expect(page.getByText(/Bank access ended/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Repair connection"})).toHaveCount(0);
  await page.getByRole("button",{name:"Connect bank securely"}).click();
  await expect.poll(()=>posts.some(p=>p.path.endsWith("/plaid/link-token"))).toBe(true);
  await expect(page.getByRole("button",{name:"Connect bank securely"})).toBeEnabled();
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain("qc.room.plaid");
  expect(posts.some(p=>p.path.endsWith("/exchange"))).toBe(false);
});

test("standalone verification exchanges a fresh Link on the API host after OAuth", async ({page})=>{
  const posts = await fixture(page,{linked:"revoked",oauth:true});
  const url=origin+"/application-verification#t=fixture";
  await page.goto(url);
  await page.getByRole("button",{name:"Connect business bank"}).click();
  await expect.poll(()=>posts.some(p=>p.path.endsWith("/exchange"))).toBe(true);
  await expect(page).toHaveURL(url);
  expect(posts.find(p=>p.path.endsWith("/exchange"))).toEqual({path:"/application-profiles/public/bank-verification/fixture/exchange",body:{public_token:"public-test",institution_name:"Fixture Bank",is_primary_operating:true}});
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain("qc.room.plaid");
});
