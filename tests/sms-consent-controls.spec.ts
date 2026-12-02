import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";

const BASE = "https://shared-sms-consent.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(([, name]) => name);
  const exports = names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>request;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>({data:{id:'staff-a'},authReady:true,authScope:'staff-a'});" : `export const ${name}=()=>({});`).join("\n");
  const modules: Record<string, string> = {
    "@/hooks/useApi": "const request=async(path,options)=>{const response=await fetch('/api/v1'+path,options);const data=await response.json();if(!response.ok)throw Error(data.detail||'Request failed');return data};" + exports,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;",
    "@/store/role": "export const useActiveProfile=()=>({email:'staff@example.test'});",
  };
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useMemo,useState} from 'react';import{createRoot}from'react-dom/client';
    import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
    import{SmsConsentControls,useSmsConsent}from'@/components/communications/SmsConsentControls';
    import{AIIntakeClientConversation}from'@/components/communications/AIIntakeClientCommunications';
    import'@/app/globals.css';import'@/app/app-extras.css';
    const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
    function Fixture(){const[scope,setScope]=useState({profile:'profile-a',user:'staff-a'});const[saved,setSaved]=useState(0);
      const query=useSmsConsent(scope.profile,{scopeKey:scope.user});
      window.changeConsentScope=(profile,user)=>setScope({profile,user});window.refreshConsent=()=>query.refetch();window.refreshShouldFail=false;
      const adapter=useMemo(()=>({loadClientThread:async()=>{const r=await fetch('/api/v1/thread');return r.json()},replyClientThread:async()=>({messages:[]})}),[]);
      if(location.search.includes('file'))return <div className='app' style={{padding:16,display:'block'}}><AIIntakeClientConversation key={scope.profile} profileId={scope.profile} intakeId='intake-a' clientName='Taylor Borrower' adapter={adapter}/></div>;
      return <div className='app' style={{padding:16,display:'block'}}><SmsConsentControls profileId={scope.profile}scopeKey={scope.user}query={query}clientName='Taylor Borrower'defaultOpen onChanged={async()=>{setSaved(n=>n+1);if(window.refreshShouldFail)throw Error('refresh failed')}}/><button disabled={!query.data?.can_send}>Send SMS</button><span aria-label='Consent callbacks'>{saved}</span></div>;
    }createRoot(document.getElementById('root')).render(<QueryClientProvider client={cache}><Fixture/></QueryClientProvider>);
  ` }, bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic", alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' }, plugins: [{ name: "test-session", setup(build: { onResolve: Function; onLoad: Function }) {
    build.onResolve({ filter: /.*/ }, (args: { path: string; importer: string }) => {
      const key = args.path === "./useApi" && /[\\/]hooks[\\/]/.test(args.importer) ? "@/hooks/useApi" : args.path;
      return key in modules ? { path: key, namespace: "session" } : undefined;
    });
    build.onLoad({ filter: /.*/, namespace: "session" }, (args: { path: string }) => ({ contents: modules[args.path], resolveDir: root }));
  } }] });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

type Scenario = "missing" | "optout" | "provider" | "capture-failure" | "disclosure-failure" | "consent-failure" | "suppressed" | "phone-missing";
async function harness(page: Page, scenario: Scenario = "missing", file = false) {
  let captureFailed = false, disclosureFailed = false, consentFailed = false, replacementPhone: string | null = null;
  const captures: Record<string, unknown>[] = [], preferences: string[] = [], errors: string[] = [];
  const grants = new Set<string>();
  page.on("pageerror", error => errors.push(error.message));
  const sms = (profile: string) => ({
    phone: scenario === "phone-missing" ? null : replacementPhone || (profile === "profile-b" ? "+12125550102" : "+12125550101"),
    can_send: grants.has(profile) && scenario !== "optout" && scenario !== "provider" && scenario !== "suppressed",
    delivery_enabled: false, transactional_consented: grants.has(profile) || scenario === "provider", marketing_consented: false,
    opted_out: scenario === "optout", provider_available: scenario !== "provider",
    blocked_reason: scenario === "optout" ? "Client opted out of text messages." : scenario === "provider" ? "Messaging provider is unavailable." : grants.has(profile) ? null : "Transactional SMS consent is required.",
    direct_client_contact_suppressed: scenario === "suppressed", suppression_reason: scenario === "suppressed" ? "Route contact through the referring professional." : null,
    grants: grants.has(profile) ? [{ id: "grant-" + profile, phone_e164: replacementPhone || "+12125550101", consent_kind: "transactional", granted: true, method: "rep_attested", disclosure_version: "test-v1", consenter_name: "Taylor Borrower", captured_by_name: "Desk Staff", created_at: "2026-12-01T16:00:00Z", revoked_at: null }] : [],
    onboarding_choice: null,
  });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), endpoint = url.pathname;
    if (url.origin !== BASE) return route.abort();
    if (endpoint === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>' });
    if (endpoint === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (endpoint === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    const profile = endpoint.includes("profile-b") ? "profile-b" : "profile-a";
    if (endpoint.endsWith("/sms-consent")) {
      if (request.method() === "GET" && scenario === "consent-failure" && !consentFailed) { consentFailed = true; return route.fulfill({ status: 503, json: { detail: "Consent status is temporarily unavailable." } }); }
      if (request.method() === "POST") {
        captures.push(request.postDataJSON());
        if (scenario === "capture-failure" && !captureFailed) { captureFailed = true; return route.fulfill({ status: 503, json: { detail: "Consent service is temporarily unavailable." } }); }
        grants.add(profile);
      }
      return route.fulfill({ json: sms(profile) });
    }
    if (endpoint.endsWith("/sms-disclosure")) {
      if (scenario === "disclosure-failure" && !disclosureFailed) { disclosureFailed = true; return route.fulfill({ status: 503, json: { detail: "Disclosure is temporarily unavailable." } }); }
      return route.fulfill({ json: { version: "test-v1", brand: "Qualified Commercial", transactional: "I agree to application-related text messages.", marketing: "I may choose optional marketing texts.", legal: "I accept the terms and privacy policy.", terms_url: "/terms", privacy_url: "/privacy" } });
    }
    if (endpoint.endsWith("/sms-preference")) { preferences.push(endpoint); return route.fulfill({ json: sms(profile) }); }
    if (endpoint === "/api/v1/thread") return route.fulfill({ json: { messages: [], sms_messages: [], sms_state: sms("profile-a") } });
    if (endpoint === "/api/v1/change-phone") { replacementPhone = "+12125550103"; return route.fulfill({ json: {} }); }
    return route.fulfill({ json: {} });
  });
  await page.goto(BASE + (file ? "/?file" : "/"));
  if (file) await page.getByRole("button", { name: "Text consent: who agreed and how" }).click();
  await expect(page.getByRole("region", { name: "Text consent", exact: true })).toBeVisible();
  return { captures, preferences, errors };
}

async function prepareCapture(page: Page) {
  await page.getByRole("button", { name: "Record consent given by phone", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Application messages", exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: "Application messages", exact: false }).check();
  await page.getByRole("checkbox", { name: "Terms and privacy accepted", exact: false }).check();
  await page.getByLabel("Consenter name", { exact: true }).fill("Taylor Borrower");
}

test("reviewing consent never grants it; explicit recorded agreement enables texting", async ({ page }) => {
  const result = await harness(page);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  expect(result.captures).toEqual([]);
  await page.getByRole("button", { name: "Record consent given by phone" }).click();
  await expect(page.getByRole("button", { name: "Record consent", exact: true })).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: "Application messages", exact: false })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Application messages", exact: false }).check();
  await page.getByRole("checkbox", { name: "Terms and privacy accepted", exact: false }).check();
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Text consent recorded.");
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeEnabled();
  expect(result.captures).toEqual([{ phone: "+12125550101", transactional: true, marketing: false, accepted_legal: true, consenter_name: "Taylor Borrower", method: "rep_attested" }]);
  expect(result.preferences).toEqual([]); expect(result.errors).toEqual([]);
});

test("the actual File conversation reuses the same consent capture without turning on mirroring", async ({ page }) => {
  const result = await harness(page, "missing", true);
  await expect(page.getByRole("region", { name: "Text consent", exact: true })).toBeFocused();
  await prepareCapture(page);
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Text consent recorded.");
  await expect(page.getByRole("switch", { name: "Also send by SMS" })).toHaveAttribute("aria-checked", "false");
  expect(result.captures).toHaveLength(1); expect(result.preferences).toEqual([]); expect(result.errors).toEqual([]);
});

test("an opted-out number has no staff override or consent capture action", async ({ page }) => {
  const result = await harness(page, "optout");
  await expect(page.getByText("Staff cannot override this opt-out.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  expect(result.captures).toEqual([]);
});

test("a failed capture keeps the disclosure choices and can retry without changing delivery preference", async ({ page }) => {
  const result = await harness(page, "capture-failure");
  await prepareCapture(page);
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Consent service is temporarily unavailable.");
  await expect(page.getByRole("checkbox", { name: "Application messages", exact: false })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Terms and privacy accepted", exact: false })).toBeChecked();
  await expect(page.getByLabel("Consenter name")).toHaveValue("Taylor Borrower");
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeEnabled();
  expect(result.captures).toHaveLength(2); expect(result.preferences).toEqual([]);
});

test("disclosure failure is actionable and prevents recording until the disclosure is loaded", async ({ page }) => {
  const result = await harness(page, "disclosure-failure");
  await page.getByRole("button", { name: "Record consent given by phone" }).click();
  await expect(page.getByRole("button", { name: "Record consent", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry disclosure" }).click();
  await expect(page.getByRole("checkbox", { name: "Application messages", exact: false })).toBeVisible();
  expect(result.captures).toEqual([]);
});

test("missing phone and contact suppression expose a resolution without offering a consent bypass", async ({ page }) => {
  let result = await harness(page, "phone-missing");
  await expect(page.getByRole("link", { name: "Review file contact" })).toHaveAttribute("href", "/files/profile-a");
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toHaveCount(0);
  expect(result.captures).toEqual([]);
  await page.unroute("**/*");
  result = await harness(page, "suppressed");
  await expect(page.getByText("Route contact through the referring professional.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toHaveCount(0);
  expect(result.captures).toEqual([]);
});

test("switching the account and file resets the unsaved attestation", async ({ page }) => {
  const result = await harness(page);
  await prepareCapture(page);
  await page.evaluate(() => (window as unknown as { changeConsentScope: (profile: string, user: string) => void }).changeConsentScope("profile-b", "staff-b"));
  await expect(page.getByText("Who agreed to texts for +12125550102, and how.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record consent", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Record consent given by phone" }).click();
  await expect(page.getByRole("checkbox", { name: "Application messages", exact: false })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Terms and privacy accepted", exact: false })).not.toBeChecked();
  expect(result.captures).toEqual([]);
});

test("a changed phone number requires a fresh attestation", async ({ page }) => {
  const result = await harness(page);
  await prepareCapture(page);
  await page.evaluate(async () => { await fetch("/api/v1/change-phone"); await (window as unknown as { refreshConsent: () => Promise<unknown> }).refreshConsent(); });
  await expect(page.getByText("Who agreed to texts for +12125550103, and how.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record consent", exact: true })).toHaveCount(0);
  expect(result.captures).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("provider unavailability remains distinct from recorded consent", async ({ page }) => {
  const result = await harness(page, "provider");
  await expect(page.getByText("Consent on file, SMS unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recheck SMS availability" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  expect(result.captures).toEqual([]);
});

test("an unavailable consent read can retry and cannot manufacture permission", async ({ page }) => {
  const result = await harness(page, "consent-failure");
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry consent check" }).click();
  await expect(page.getByRole("button", { name: "Record consent given by phone" })).toBeVisible();
  expect(result.captures).toEqual([]);
});

test("a message-status refresh failure does not falsely report that the saved consent failed", async ({ page }) => {
  const result = await harness(page);
  await prepareCapture(page);
  await page.evaluate(() => { (window as unknown as { refreshShouldFail: boolean }).refreshShouldFail = true; });
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Text consent recorded.");
  await expect(page.getByText("Text consent was recorded, but the message status could not be refreshed.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Refresh message status" }).click();
  await expect(page.getByRole("button", { name: "Refresh message status" })).toHaveCount(0);
  expect(result.captures).toHaveLength(1);
});
