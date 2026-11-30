import { expect, test, type Page, type Route } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Starting a real-estate file, in a real browser with the app's own stylesheets:
// the staff New file dialog and the client's application form in the room.
//
// A real-estate application is about a property, so neither screen asks for the
// business profile (business phone, employees, business address, industry,
// website); it states the property address instead. Other file types keep the
// business profile. Made-up people only; nothing is created anywhere: the
// dialog hands its payload to a stand-in, and the room's API is answered here.
let script: Buffer;
let globalCss: Buffer;
let extrasCss: Buffer;

const ORIGIN = "https://re-start.test";
const PROPERTY = "12 Sample Street, Tampa, FL 33602";
const BUSINESS_KEYS = ["business_phone", "employee_count", "business_street", "business_city", "business_state", "business_zip", "industry", "business_website", "business_description"];

test.beforeAll(async () => {
  const root = process.cwd();
  const projectRequire = createRequire(path.join(root, "package.json"));
  const vitestRequire = createRequire(projectRequire.resolve("vitest/package.json"));
  const viteRequire = createRequire(vitestRequire.resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-re-start-"));
  const hooksSource = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const hookNames = [...hooksSource.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  const standIns: Record<string, string> = {
    useAuthedApi: "()=>async()=>({})",
    // No address service here: the box behaves as it does when nothing matches.
    useAddressAutocomplete: "()=>({data:[],isFetching:false})",
    useResolveAddress: "()=>({isPending:false,mutateAsync:async()=>({address:{},provider:null,provider_place:null})})",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": hookNames.map((name) => `export const ${name}=${standIns[name] ?? "()=>({})"};`).join("\n"),
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({getToken:async()=>null,isSignedIn:false,isLoaded:true});export const isVisualQa=()=>false;",
    // The dialog takes only its spinner from the file page; the page itself is not under test.
    "./LeadDetailPanel": "export const Spinner=()=><span className='spinner' role='status' aria-label='Working'/>;",
    "@/components/application/useApplicationLink": "export const useApplicationLink=()=>async()=>({url:'',created:false});export const applicationLinkWords=()=>'';",
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';
      import{CreateLeadModal}from'@/components/file/CreateLeadModal';
      import{RoomApplicationForm}from'@/components/room/RoomApplicationForm';
      const query=new URLSearchParams(location.search);
      window.__created=[];
      function Dialog(){
        const[open,setOpen]=React.useState(true);const[busy,setBusy]=React.useState(false);
        const create=async(payload,files)=>{window.__created.push({payload:JSON.parse(JSON.stringify(payload)),files:files.length});setBusy(true);await new Promise(r=>setTimeout(r,30));setBusy(false);return {intake:{id:'intake-1'},requested_documents:[],files:[],upload_url:location.origin+'/buckets/request/sample-token',room_delivery_status:'created'}};
        return open?<CreateLeadModal onClose={()=>setOpen(false)} onCreate={create} creating={busy} onOpen={()=>{}} initialVariant={query.get('type')||'dealer'}/>:<p>Dialog closed</p>;
      }
      const screen=query.get('screen')==='room'
        ?<main className="application-room" style={{padding:16}}><RoomApplicationForm token="sample-token" passcode="729518" onChanged={async()=>{}} onContinue={()=>{}}/></main>
        :<Dialog/>;
      createRoot(document.getElementById('root')).render(<div className="app" style={{display:'block',minHeight:'100vh'}}>{screen}</div>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    // Never the default API address: on the build box that is the production API.
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }), "process.env.NODE_ENV": '"development"' },
    external: ["node:module", "node:fs", "node:fs/promises", "node:url", "node:path", "@napi-rs/canvas"],
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "re-start-fixtures", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
      build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "re-start-fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "re-start-fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = await readFile(path.join(directory, "app.js"));
  execFileSync(path.join(root, "node_modules/.bin/tailwindcss"), ["-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"></head>
<body><div id="root"></div><style>body{margin:0}</style><script src="/app.js"></script></body></html>`;

type Answers = Record<string, unknown>;
type RoomApi = { application: Answers; saves: Array<Record<string, unknown>> };

/** What the room's API returns for one application, and every save it was sent. */
function roomApi(vertical: string, stored: Answers = {}): RoomApi {
  const blank = Object.fromEntries(["full_name", "email", "phone", "business_name", ...BUSINESS_KEYS, "loan_purpose", "requested_loan_amount", "years_in_business", "target_property_address", "transaction_type", "estimated_value_or_purchase_price", "monthly_rent", "funding_need"].map((key) => [key, null]));
  return { application: { ...blank, vertical, submitted_at: null, requested_amount_editable: true, funding_need_editable: true, full_name: "Jordan Sample", ...stored }, saves: [] };
}

async function start(page: Page, query: string, api?: RoomApi) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route(`${ORIGIN}/**`, async (route: Route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (api && pathname === "/api/v1/application-profiles/public/room/sample-token/application") {
      if (request.method() === "PATCH") {
        const body = request.postDataJSON() as Record<string, unknown>;
        api.saves.push(body);
        const { passcode: _passcode, submit, ...fields } = body;
        Object.assign(api.application, fields, submit ? { submitted_at: "2026-11-30T15:00:00Z" } : {});
      }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(api.application) });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/${query}`);
  return errors;
}

/** Nothing on the page is wider than the screen it is shown on. */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const wide = [...document.querySelectorAll<HTMLElement>("body *")].filter((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && (box.right > window.innerWidth + 1 || box.left < -1) && getComputedStyle(element).position !== "fixed" && !element.closest(".popmenu");
    });
    return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, elements: wide.slice(0, 5).map((element) => `${element.tagName.toLowerCase()}.${element.className}`) };
  });
  expect(overflow, JSON.stringify(overflow)).toMatchObject({ page: 0, elements: [] });
}

// --- the staff New file dialog ---------------------------------------------------------------

const dialog = (page: Page) => page.getByRole("dialog", { name: "New file", exact: true });
const created = (page: Page) => page.evaluate(() => (window as unknown as { __created: Array<{ payload: Record<string, unknown>; files: number }> }).__created);
const propertyBox = (page: Page) => dialog(page).getByRole("group", { name: "Property", exact: true });
// The address box is a search box inside its label; the label's own words name it.
const addressInput = (page: Page) => propertyBox(page).getByPlaceholder("Start typing property address...");

async function firstStep(page: Page, { completion, type }: { completion: "staff" | "invite"; type?: string }) {
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("radio", { name: completion === "staff" ? "Complete with staff" : "Invite client to complete" }).check();
  if (type) await dialog(page).getByLabel("File type", { exact: true }).selectOption(type);
  await dialog(page).getByLabel("Six-digit room PIN", { exact: true }).fill("729518");
  await dialog(page).getByLabel("Confirm room PIN", { exact: true }).fill("729518");
  await dialog(page).getByRole("button", { name: "Continue", exact: true }).click();
}

async function fillClient(page: Page) {
  await dialog(page).getByLabel("Client full name", { exact: true }).fill("Jordan Sample");
  await dialog(page).getByLabel("Personal email", { exact: true }).fill("jordan.sample@example.com");
  await dialog(page).getByLabel("Personal mobile", { exact: true }).fill("(704) 555-0148");
}

const next = (page: Page) => dialog(page).getByRole("button", { name: "Continue", exact: true }).click();

test("a real-estate file completed by staff asks for the property, never for the business profile", async ({ page }, info) => {
  const errors = await start(page, "?type=real_estate");
  await firstStep(page, { completion: "staff" });
  await expect(page.getByRole("heading", { name: "New file · Client and property" })).toBeVisible();
  // None of the business questions is on the screen.
  await expect(dialog(page).getByText("Business profile", { exact: true })).toHaveCount(0);
  for (const label of ["Business phone", "Number of employees", "Business street address", "Business industry", "ZIP code"]) {
    await expect(dialog(page).getByText(label, { exact: false })).toHaveCount(0);
  }
  await expect(propertyBox(page)).toBeVisible();
  await expect(propertyBox(page).getByText("Property address *", { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("real-estate-staff-step-2.png"), fullPage: false });

  // The address is the one thing this step cannot go on without.
  await fillClient(page);
  await next(page);
  await expect(dialog(page).getByText("Enter the property address. A real estate application starts from the property.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "New file · Client and property" })).toBeVisible();

  // Typed and not picked from a list: it still counts, as an unverified address.
  await addressInput(page).fill(`  ${PROPERTY}  `);
  await dialog(page).getByLabel("Transaction type", { exact: true }).selectOption({ index: 1 });
  await dialog(page).getByLabel("Requested amount", { exact: true }).fill("$375,000");
  await dialog(page).getByLabel("Property value or price", { exact: true }).fill("500000");
  await expect(propertyBox(page).getByText("Typed · Unverified")).toBeVisible();
  await next(page);

  // The evidence step is the same as for every other file type: only the drop zone.
  await expect(page.getByRole("heading", { name: "New file · Evidence" })).toBeVisible();
  await expect(dialog(page).getByText("Drop initial evidence here or click to browse")).toBeVisible();
  await expect(dialog(page).getByLabel("Transaction type", { exact: true })).toHaveCount(0);
  await next(page);

  await expect(page.getByRole("heading", { name: "New file · Review" })).toBeVisible();
  await expect(dialog(page).locator(".create-intake-review")).toContainText(`Property${PROPERTY}`);
  await dialog(page).getByRole("button", { name: "Create file and get link", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Application invitation ready" })).toBeVisible();

  const [{ payload }] = await created(page);
  expect(payload).toMatchObject({
    variant: "real_estate", application_completion: "operator", full_name: "Jordan Sample", email: "jordan.sample@example.com",
    target_property_address: PROPERTY, requested_amount: 375000, estimated_value_or_purchase_price: 500000, secure_room_pin: "729518",
  });
  for (const key of [...BUSINESS_KEYS, "business_name"]) expect(payload, key).not.toHaveProperty(key);
  expect(errors).toEqual([]);
});

test("an amount that is not a number is refused in words instead of being dropped", async ({ page }) => {
  await start(page, "?type=real_estate");
  await firstStep(page, { completion: "staff" });
  await fillClient(page);
  await addressInput(page).fill(PROPERTY);
  await dialog(page).getByLabel("Requested amount", { exact: true }).fill("about half a million");
  await next(page);
  await expect(dialog(page).getByText("Requested amount must be a number, like 500000.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "New file · Client and property" })).toBeVisible();
});

test("inviting the client to a real-estate file takes the property address when it is known", async ({ page }, info) => {
  await start(page, "?type=real_estate");
  await firstStep(page, { completion: "invite" });
  await expect(page.getByRole("heading", { name: "New file · Client and invite" })).toBeVisible();
  await expect(dialog(page).getByText("Business profile", { exact: true })).toHaveCount(0);
  await expect(propertyBox(page).getByText("Property address (optional)", { exact: true })).toBeVisible();
  await expect(propertyBox(page).getByText("If you leave it blank, the client is asked for it in their application.", { exact: false })).toBeVisible();
  // Only the address: the rest of the property's details are the client's to give.
  await expect(dialog(page).getByLabel("Transaction type", { exact: true })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("real-estate-invite-step-2.png"), fullPage: false });

  await dialog(page).getByLabel("Client full name", { exact: true }).fill("Jordan Sample");
  await dialog(page).getByLabel("Personal email", { exact: true }).fill("jordan.sample@example.com");
  // Without an address the invitation still goes ahead.
  await next(page);
  await expect(page.getByRole("heading", { name: "New file · Review" })).toBeVisible();
  await expect(dialog(page).locator(".create-intake-review")).toContainText("PropertyClient will complete");
  await dialog(page).getByRole("button", { name: "Back", exact: true }).click();
  await addressInput(page).fill(PROPERTY);
  await next(page);
  await expect(dialog(page).locator(".create-intake-review")).toContainText(`Property${PROPERTY}`);
  await dialog(page).getByRole("button", { name: /^Create file and/ }).click();
  await expect(page.getByRole("heading", { name: "Application invitation ready" })).toBeVisible();
  const [{ payload }] = await created(page);
  expect(payload).toMatchObject({ variant: "real_estate", application_completion: "client", target_property_address: PROPERTY });
  for (const key of BUSINESS_KEYS) expect(payload, key).not.toHaveProperty(key);
});

test("every other file type still states its business profile and is not asked for a property", async ({ page }, info) => {
  await start(page, "?type=dealer");
  await firstStep(page, { completion: "staff" });
  await expect(page.getByRole("heading", { name: "New file · Client and entity" })).toBeVisible();
  await expect(dialog(page).getByText("Business profile", { exact: true })).toBeVisible();
  await expect(propertyBox(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("dealer-staff-step-2.png"), fullPage: false });
  await fillClient(page);
  await dialog(page).getByLabel("Legal business name", { exact: true }).fill("Sample Fabrication LLC");
  await next(page);
  // The business answers are still required of an operating business.
  await expect(dialog(page).getByText("Enter the business street address (up to 255 characters).")).toBeVisible();
  await dialog(page).getByLabel(/^Business phone/).fill("(704) 555-0199");
  await dialog(page).getByLabel(/^Number of employees/).fill("12");
  await dialog(page).getByLabel(/^Business street address/).fill("400 Example Parkway");
  await dialog(page).getByLabel(/^City/).fill("Charlotte");
  await dialog(page).getByLabel(/^State/).selectOption("NC");
  await dialog(page).getByLabel(/^ZIP code/).fill("28202");
  await dialog(page).getByLabel(/^Business industry/).selectOption({ index: 1 });
  await dialog(page).getByLabel(/website/i).fill("N/A");
  await dialog(page).locator("textarea").fill("We fabricate steel parts for local builders.");
  await next(page);
  await expect(page.getByRole("heading", { name: "New file · Evidence" })).toBeVisible();
  await next(page);
  await dialog(page).getByRole("button", { name: "Create file and get link", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Application invitation ready" })).toBeVisible();
  const [{ payload }] = await created(page);
  expect(payload).toMatchObject({ variant: "dealer", application_completion: "operator", business_name: "Sample Fabrication LLC", business_street: "400 Example Parkway", business_state: "NC", employee_count: "12" });
  expect(payload).not.toHaveProperty("target_property_address");
});

test("switching the file type on the first step switches what the second step asks", async ({ page }) => {
  await start(page, "?type=dealer");
  await firstStep(page, { completion: "staff", type: "real_estate" });
  await expect(propertyBox(page)).toBeVisible();
  await expect(dialog(page).getByText("Business profile", { exact: true })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Back", exact: true }).click();
  await dialog(page).getByLabel("File type", { exact: true }).selectOption("main_street");
  await next(page);
  await expect(dialog(page).getByText("Business profile", { exact: true })).toBeVisible();
  await expect(propertyBox(page)).toHaveCount(0);
});

// --- the client's application form in the room -------------------------------------------------

const form = (page: Page) => page.getByRole("region", { name: "Your application", exact: true });

test("a real-estate client is asked about the property and no business question", async ({ page }, info) => {
  const api = roomApi("real_estate");
  const errors = await start(page, "?screen=room", api);
  await expect(form(page).getByLabel(/^Full name/)).toHaveValue("Jordan Sample");
  await expect(form(page).getByText("Business profile", { exact: true })).toHaveCount(0);
  for (const label of ["Business phone", "Number of employees", "Business street address", "Business industry", "Years in business"]) {
    await expect(form(page).getByText(label, { exact: false })).toHaveCount(0);
  }
  await expect(form(page).getByLabel(/^Investor \/ entity name/)).toBeVisible();
  await expect(form(page).getByLabel(/^Property address/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("room-real-estate.png"), fullPage: true });

  await form(page).getByLabel(/^Email/).fill("jordan.sample@example.com");
  await form(page).getByLabel(/^Mobile number/).fill("(704) 555-0148");
  await form(page).getByLabel(/^Funding purpose/).fill("Buy a rental duplex");
  await form(page).getByLabel(/^Requested amount/).fill("375000");
  await form(page).getByLabel(/^Transaction type/).selectOption({ index: 1 });
  await form(page).getByLabel(/^Property value/).fill("500000");

  // The property address is the one answer it cannot be submitted without.
  await form(page).getByRole("button", { name: "Submit application details", exact: true }).click();
  expect(await form(page).getByLabel(/^Property address/).evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
  expect(api.saves).toHaveLength(0);

  await form(page).getByLabel(/^Property address/).fill(PROPERTY);
  await form(page).getByRole("button", { name: "Submit application details", exact: true }).click();
  await expect(form(page).getByText("Application details received.", { exact: false })).toBeVisible();
  expect(api.saves).toHaveLength(1);
  expect(api.saves[0]).toMatchObject({ submit: true, target_property_address: PROPERTY, requested_loan_amount: 375000, estimated_value_or_purchase_price: 500000 });
  // What is not asked is not sent, so the file keeps whatever business facts it already holds.
  for (const key of [...BUSINESS_KEYS, "years_in_business"]) expect(api.saves[0], key).not.toHaveProperty(key);
  expect(errors).toEqual([]);
});

test("the client is told when the property address they typed has no house number", async ({ page }, info) => {
  await start(page, "?screen=room", roomApi("real_estate"));
  const address = form(page).getByLabel(/^Property address/);
  const note = form(page).getByText("This address has no house number.", { exact: false });
  await expect(address).toHaveAttribute("placeholder", "Number and street, city, state and ZIP");
  await expect(note).toHaveCount(0);

  await address.fill("Sample Street, Tampa, FL 33602");
  await expect(note).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("room-no-house-number.png"), fullPage: true });

  await address.fill(PROPERTY);
  await expect(note).toHaveCount(0);
});

test("business facts already on a real-estate file are neither shown to the client nor sent back", async ({ page }) => {
  const api = roomApi("real_estate", { business_street: "123 Example Road", business_city: "Newark", business_state: "NJ", business_zip: "07102", industry: "other", business_phone: "+12025550123", employee_count: 3, years_in_business: 6, target_property_address: PROPERTY });
  await start(page, "?screen=room", api);
  await expect(form(page).getByLabel(/^Property address/)).toHaveValue(PROPERTY);
  await expect(form(page).getByText("Business profile", { exact: true })).toHaveCount(0);
  await form(page).getByRole("button", { name: "Save progress", exact: true }).click();
  await expect(form(page).getByText("Progress saved.", { exact: false })).toBeVisible();
  for (const key of [...BUSINESS_KEYS, "years_in_business"]) expect(api.saves[0], key).not.toHaveProperty(key);
  expect(api.application.business_street).toBe("123 Example Road");
});

test("an operating business can type its business phone and employee count, and submit", async ({ page }, info) => {
  const api = roomApi("dealer");
  const errors = await start(page, "?screen=room", api);
  await expect(form(page).getByText("Business profile", { exact: true })).toBeVisible();
  await expect(form(page).getByLabel(/^Years in business/)).toBeVisible();
  await expect(form(page).getByLabel(/^Property address/)).toHaveCount(0);

  // These two boxes once could not hold what was typed into them, and both are
  // required, so the browser refused every submission of this form.
  await form(page).getByLabel(/^Business phone/).pressSequentially("(704) 555-0199");
  await expect(form(page).getByLabel(/^Business phone/)).toHaveValue("(704) 555-0199");
  await form(page).getByLabel(/^Number of employees/).pressSequentially("12");
  await expect(form(page).getByLabel(/^Number of employees/)).toHaveValue("12");
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: info.outputPath("room-dealer.png"), fullPage: true });

  await form(page).getByLabel(/^Email/).fill("jordan.sample@example.com");
  await form(page).getByLabel(/^Mobile number/).fill("(704) 555-0148");
  await form(page).getByLabel(/^Legal business name/).fill("Sample Fabrication LLC");
  await form(page).getByLabel(/^Business street address/).fill("400 Example Parkway");
  await form(page).getByLabel(/^City/).fill("Charlotte");
  await form(page).getByLabel(/^State/).selectOption("NC");
  await form(page).getByLabel(/^ZIP code/).fill("28202");
  await form(page).getByLabel(/^Business industry/).selectOption({ index: 1 });
  await form(page).getByLabel(/website/i).fill("N/A");
  await form(page).locator("textarea").fill("We fabricate steel parts for local builders.");
  await form(page).getByLabel(/^Funding purpose/).fill("Buy a press brake");
  await form(page).getByLabel(/^Requested amount/).fill("90000");
  await form(page).getByRole("button", { name: "Submit application details", exact: true }).click();
  await expect(form(page).getByText("Application details received.", { exact: false })).toBeVisible();
  expect(api.saves).toHaveLength(1);
  expect(api.saves[0]).toMatchObject({ submit: true, business_phone: "(704) 555-0199", employee_count: 12, business_street: "400 Example Parkway", business_state: "NC" });
  expect(api.saves[0]).not.toHaveProperty("target_property_address", PROPERTY);

  // What was saved comes back into the boxes when the form is opened again.
  await page.reload();
  await expect(form(page).getByLabel(/^Business phone/)).toHaveValue("(704) 555-0199");
  await expect(form(page).getByLabel(/^Number of employees/)).toHaveValue("12");
  expect(errors).toEqual([]);
});
