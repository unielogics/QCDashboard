import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { QuidityState, QuiditySubmission } from "../src/lib/quiditySubmission";

// Real menu, drawer, controls and fetcher. Every request is intercepted and all identities are synthetic.
const ORIGIN = "https://quidity-controls.test";
const PROFILE = "synthetic-profile-a", OTHER_PROFILE = "synthetic-profile-b";
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-quidity-controls-"));
  const hooks = `import{useSyncExternalStore}from'react';import{api}from'@/lib/api';
    const call=(path,options={})=>api(path,{...options,authToken:window.fixtureIdentity.scope,retryDelaysMs:[]});
    const subscribe=fn=>{window.addEventListener('fixture-identity',fn);return()=>window.removeEventListener('fixture-identity',fn)};
    export const useAuthedApi=()=>call;
    export const useCurrentUser=()=>{const identity=useSyncExternalStore(subscribe,()=>window.fixtureIdentity);return{authScope:identity.scope,authReady:!!identity.scope,data:{role:identity.role}}};`;
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
      import{PageActionMenu}from'@/components/ds/PageActionMenu';import{QuiditySubmissionDrawer}from'@/components/file/QuiditySubmissionDrawer';
      import{quiditySubmissionAction}from'@/lib/quiditySubmission';import{useCurrentUser}from'@/hooks/useApi';
      window.fixtureIdentity={scope:'synthetic-staff-a',role:new URLSearchParams(location.search).get('role')||'super_admin'};
      window.fixtureChangeIdentity=identity=>{window.fixtureIdentity=identity;window.dispatchEvent(new Event('fixture-identity'))};
      function App(){const[profileId,setProfileId]=useState(new URLSearchParams(location.search).has('unlinked')?null:'${PROFILE}');
        const[open,setOpen]=useState(false);const identity=useCurrentUser();window.fixtureChangeProfile=setProfileId;
        const canUnderwrite=['super_admin','loan_exec'].includes(identity.data.role);
        return <main style={{padding:24}}><h1>Synthetic underwriting file</h1>
          <PageActionMenu label="Actions" showLabel items={[quiditySubmissionAction(canUnderwrite,profileId,()=>setOpen(true))]}/>
          <button type="button" onClick={()=>setOpen(true)}>Fixture open drawer</button>
          {open&&profileId?<QuiditySubmissionDrawer profileId={profileId} onClose={()=>setOpen(false)}/>:null}</main>};
      createRoot(document.getElementById('root')).render(<App/>);` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "synthetic-staff", setup(build: {
      onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void;
      onLoad: (options: { filter: RegExp; namespace: string }, callback: () => unknown) => void;
    }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "hooks", namespace: "synthetic" }));
      build.onLoad({ filter: /.*/, namespace: "synthetic" }, () => ({ contents: hooks, loader: "tsx", resolveDir: root }));
    } }],
  });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([
    readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")),
    readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css")),
  ]);
});

const draft = () => ({
  business: { legal_name: "Synthetic Fixture LLC", dba_name: "", tax_id: "", entity_type: "llc", phone: "+1 (201) 555-0100", email: "business@example.test",
    address: { line1: "100 Example St", line2: "", city: "Newark", state: "NJ", zip: "07102" } },
  contact: { first_name: "Test", last_name: "O'Example-Smith", phone: "(201) 555-0101" },
  loan: { amount_requested: 25000, annual_revenue: 120000, purpose: "expansion", comments: "" },
  owners: [{ first_name: "Test", last_name: "Example", ownership_percentage: 100, date_of_birth: "1985-01-02", ssn: "", email: "owner@example.test", phone: "201-555-0101",
    home_address: { line1: "100 Sample Ave", line2: "", city: "Newark", state: "NJ", zip: "07102" } }],
});
const accepted = (values: Partial<QuiditySubmission> = {}): QuiditySubmission => ({
  id: "synthetic-job", status: "submitted", reference_id: "QDS-SYNTHETIC", request_id: "req_synthetic", environment: "sandbox",
  provider_status: "pending_info_docs", error: null, missing_required: ["Business bank statements"],
  recommended: ["Three months of business bank statements expected"], attempts: 1, can_correct: false, can_retry: false, ...values,
});
const initial = (submission: QuiditySubmission | null = null): QuidityState => ({
  configured: true, environment: "sandbox", submission, draft: draft(), missing_fields: ["business.tax_id", "owners.0.ssn"],
});
type Call = { method: string; profile: string; actor: string; body: unknown };
type Options = { role?: string; submission?: QuiditySubmission; configured?: boolean; unlinked?: boolean; holdSave?: boolean; loseResponse?: boolean };

async function fixture(page: Page, options: Options = {}) {
  const calls: Call[] = [], errors: string[] = [], unexpected: string[] = [];
  const records: Record<string, QuidityState> = { [PROFILE]: initial(options.submission ?? null), [OTHER_PROFILE]: initial() };
  if (options.configured === false) records[PROFILE].configured = false;
  const state = { holdSave: options.holdSave ?? false, loseResponse: options.loseResponse ?? false, releaseSave: () => {}, records };
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin !== ORIGIN) { unexpected.push(request.url()); return route.abort("blockedbyclient"); }
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globals });
    if (url.pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extras });
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    const match = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/quidity$/);
    if (!match) { unexpected.push(`${request.method()} ${url.pathname}`); return json({ detail: "Unexpected synthetic request" }, 404); }
    const method = request.method(), profile = match[1], actor = request.headers().authorization ?? "";
    const body = method === "POST" ? request.postDataJSON() : null;
    calls.push({ method, profile, actor, body });
    if (method === "GET") return json(records[profile]).catch(() => {});
    if (method === "POST") {
      if (state.holdSave) { state.holdSave = false; await new Promise<void>(resolve => { state.releaseSave = resolve; }); }
      if (state.loseResponse) {
        state.loseResponse = false;
        records[profile] = initial(accepted({ status: "retry_pending", reference_id: null, request_id: null, can_retry: true }));
        return json({ detail: "Synthetic connection interrupted." }, 503).catch(() => {});
      }
      records[profile] = initial(accepted());
      return json(records[profile]).catch(() => {});
    }
    return json({ detail: "Unsupported synthetic method" }, 405);
  });
  const query = new URLSearchParams();
  if (options.role) query.set("role", options.role);
  if (options.unlinked) query.set("unlinked", "");
  await page.goto(`${ORIGIN}/?${query}`);
  await expect(page.getByRole("heading", { name: "Synthetic underwriting file" })).toBeVisible();
  return { calls, errors, unexpected, state };
}
const dialog = (page: Page) => page.getByRole("dialog", { name: "Submit application to Quidity" });
const writes = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.method === "POST");
const clean = (f: Awaited<ReturnType<typeof fixture>>) => { expect(f.errors).toEqual([]); expect(f.unexpected).toEqual([]); };
async function open(page: Page) {
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Submit to Quidity", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Refresh status", exact: true })).toBeEnabled();
}
async function fillSecrets(page: Page) {
  await dialog(page).getByLabel("Business EIN", { exact: true }).fill("12-3456789");
  await dialog(page).getByLabel("Owner 1 · SSN", { exact: true }).fill("123-45-6789");
  await dialog(page).getByRole("checkbox").check();
}
const submit = (page: Page) => dialog(page).getByRole("button", { name: "Submit to Quidity", exact: true });

test("the Actions menu opens a prefilled application and submits once to the current file", async ({ page }) => {
  const f = await fixture(page, { holdSave: true });
  await open(page);
  await expect(dialog(page).getByLabel("Legal business name", { exact: true })).toHaveValue("Synthetic Fixture LLC");
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveValue("");
  await expect(submit(page)).toBeDisabled();
  await fillSecrets(page); await submit(page).click();
  await expect(dialog(page).getByRole("button", { name: "Submitting…", exact: true })).toBeDisabled();
  expect(writes(f)).toHaveLength(1);
  expect(writes(f)[0]).toMatchObject({ profile: PROFILE, actor: "Bearer synthetic-staff-a", body: {
    consent: true, application: { business: { tax_id: "123456789", phone: "2015550100" }, owners: [{ ssn: "123456789", ownership_percentage: 100 }], loan: { amount_requested: 25000 } },
  } });
  f.state.releaseSave();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  await expect(dialog(page)).toContainText("Received by Quidity");
  await expect(dialog(page)).toContainText("Business bank statements");
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Retry Quidity submission" })).toHaveCount(0);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await dialog(page).getByRole("button", { name: "Close", exact: true }).last().click();
  await open(page);
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(writes(f)).toHaveLength(1); clean(f);
});

for (const role of ["broker", "client", "dealer_partner"]) test(`${role} cannot use Quidity controls even if a stale screen tries to open them`, async ({ page }) => {
  const f = await fixture(page, { role });
  await expect(page.getByRole("button", { name: "Actions", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Fixture open drawer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(f.calls).toHaveLength(0); clean(f);
});

test("loan executives can submit while an unlinked file has no action", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec" }); await open(page);
  await expect(dialog(page)).toContainText("Sandbox"); expect(writes(f)).toEqual([]); clean(f);
  const second = await fixture(page, { unlinked: true });
  await expect(page.getByRole("button", { name: "Actions", exact: true })).toHaveCount(0);
  expect(second.calls).toHaveLength(0); clean(second);
});

test("immutable retry sends an empty request and retains the server's application reference", async ({ page }) => {
  const f = await fixture(page, { submission: accepted({ status: "retry_pending", reference_id: null, can_retry: true, request_id: null }) });
  await open(page);
  await expect(dialog(page).getByLabel("Business EIN", { exact: true })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Retry Quidity submission" }).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({}); clean(f);
});

test("known validation rejection permits a corrected application with fresh owner authorization", async ({ page }) => {
  const f = await fixture(page, { submission: accepted({ status: "needs_attention", reference_id: null, can_correct: true, can_retry: false, error: "Review the owner details." }) });
  await open(page); await dialog(page).getByRole("button", { name: "Correct application details" }).click();
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveValue("");
  await expect(dialog(page).getByRole("checkbox")).not.toBeChecked();
  await fillSecrets(page);
  await dialog(page).getByRole("button", { name: "Submit corrected application" }).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toHaveProperty("application"); clean(f);
});

test("an uncertain response requires a status refresh before a retry of the saved snapshot", async ({ page }) => {
  const f = await fixture(page, { loseResponse: true }); await open(page); await fillSecrets(page); await submit(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("could not be confirmed");
  await expect(submit(page)).toBeDisabled(); expect(writes(f)).toHaveLength(1);
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(dialog(page).getByRole("button", { name: "Retry Quidity submission" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Retry Quidity submission" }).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(writes(f)).toHaveLength(2); expect(writes(f)[1].body).toEqual({}); clean(f);
});

test("a file or authenticated account switch discards owner secrets and uses the new profile", async ({ page }) => {
  const f = await fixture(page); await open(page);
  await dialog(page).getByLabel("Owner 1 · SSN", { exact: true }).fill("123456789");
  await page.evaluate(() => (window as unknown as { fixtureChangeIdentity: (identity: {scope: string; role: string}) => void }).fixtureChangeIdentity({scope: "synthetic-staff-b", role: "super_admin"}));
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveValue("");
  await dialog(page).getByLabel("Owner 1 · SSN", { exact: true }).fill("123456789");
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (id: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveValue("");
  await fillSecrets(page); await submit(page).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].profile).toBe(OTHER_PROFILE); clean(f);
});

test("unconfigured connections cannot submit and the editor stays inside the mobile viewport", async ({ page }, info) => {
  const f = await fixture(page, { configured: false }); await open(page); await fillSecrets(page);
  await expect(submit(page)).toBeDisabled(); await expect(dialog(page)).toContainText("not configured");
  expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("quidity-submission.png"), fullPage: true });
  await dialog(page).locator(".drawer-b").evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: info.outputPath("quidity-submission-top.png"), fullPage: true });
  expect(writes(f)).toEqual([]); clean(f);
});
