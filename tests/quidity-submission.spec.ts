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
  const hooks = `import{useSyncExternalStore}from'react';import{useQuery,useMutation}from'@tanstack/react-query';import{api}from'@/lib/api';
    const call=(path,options={})=>api(path,{...options,authToken:window.fixtureIdentity.scope,retryDelaysMs:[]});
    const subscribe=fn=>{window.addEventListener('fixture-identity',fn);return()=>window.removeEventListener('fixture-identity',fn)};
    export const useAuthedApi=()=>call;
    export const useAddressAutocomplete=(input,sessionToken)=>useQuery({queryKey:['fixture-address',input,sessionToken],queryFn:()=>call('/property-intelligence/address/autocomplete',{method:'POST',body:JSON.stringify({input,session_token:sessionToken})}),enabled:input.trim().length>=2,retry:false});
    export const useResolveAddress=()=>useMutation({mutationFn:body=>call('/property-intelligence/address/resolve',{method:'POST',body:JSON.stringify(body)})});
    export const useCurrentUser=()=>{const identity=useSyncExternalStore(subscribe,()=>window.fixtureIdentity);return{authScope:identity.scope,authReady:!!identity.scope,data:{role:identity.role}}};`;
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{PageActionMenu}from'@/components/ds/PageActionMenu';import{QuiditySubmissionDrawer}from'@/components/file/QuiditySubmissionDrawer';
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
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><App/></QueryClientProvider>);` },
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
  configured: true, environment: "sandbox", submission, draft: draft(), missing_fields: ["business.tax_id", "owners.0.ssn"], sources: { "business.legal_name": { kind: "application", label: "Current application", requires_review: false }, "loan.annual_revenue": { kind: "document", label: "Synthetic bank statement.pdf", requires_review: true } },
});
type Call = { method: string; profile: string; actor: string; body: unknown };
type Options = { role?: string; submission?: QuiditySubmission; configured?: boolean; unlinked?: boolean; holdSave?: boolean; loseResponse?: boolean };

async function fixture(page: Page, options: Options = {}) {
  const calls: Call[] = [], errors: string[] = [], unexpected: string[] = [];
  const records: Record<string, QuidityState> = { [PROFILE]: initial(options.submission ?? null), [OTHER_PROFILE]: initial() };
  if (options.configured === false) records[PROFILE].configured = false;
  const state = { holdSave: options.holdSave ?? false, loseResponse: options.loseResponse ?? false, releaseSave: () => {}, pendingCompletion: false, records };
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
    if (url.pathname === "/api/v1/property-intelligence/address/autocomplete") return json([{ place_id: "synthetic-address", text: "300 Verified Ave, Newark NJ 07102", secondary_text: null, provider: "aws" }]);
    if (url.pathname === "/api/v1/property-intelligence/address/resolve") return json({ address: { street: "300 Verified Ave", line2: "Suite 2", city: "Newark", state: "NJ", zip: "07102", country_code: "US", provider: "aws" }, provider: "aws", provider_place: { id: "synthetic-address" } });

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
      const incoming = body && typeof body === "object" && "application" in body ? (body as { application: ReturnType<typeof draft> }).application : null;
      if (state.pendingCompletion && incoming) {
        records[profile] = initial(accepted({ status: "pending_completion", reference_id: null, request_id: null, provider_status: null, can_correct: true, can_retry: false, can_submit: false,
          missing_required: ["Owner 2 identity information is still needed before Quidity submission."] }));
        records[profile].draft = { ...incoming, owners: incoming.owners.map((owner, index) => ({ ...owner, ssn: "", ...(index === 0 ? { ssn_ref: "fixture-opaque-reference", ssn_on_file: true, ssn_last_four: "6789", ssn_needs_entry: false } : {}) })) };
      } else records[profile] = initial(accepted());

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
  await dialog(page).getByRole("button", { name: "Save and submit to Quidity" }).click();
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

test("saved application and document values show their sources and reuse a protected SSN", async ({ page }) => {
  const f = await fixture(page), data = draft();
  f.state.records[PROFILE].draft = { ...data, business: { ...data.business, tax_id: "123456789" }, owners: [{ ...data.owners[0], owner_id: "canonical-primary", ssn_on_file: true, ssn_ref: "fixture-saved-reference", ssn_last_four: "6789", ssn_needs_entry: false, credit_collection: { label: "Credit activity recorded", tone: "info" } }] };
  await open(page);
  await expect(dialog(page).getByLabel("Business EIN", { exact: true })).toHaveValue("123456789");
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveCount(0);
  await expect(dialog(page)).toContainText("Saved securely · ending 6789");
  await expect(dialog(page)).toContainText("Credit activity recorded");
  await dialog(page).getByText("View information sources", { exact: true }).click();
  await expect(dialog(page).getByRole("region", { name: "Application information" })).toContainText("Synthetic bank statement.pdf");
  await dialog(page).getByRole("checkbox").check(); await submit(page).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  const body = writes(f)[0].body as { application: { owners: Array<Record<string, unknown>> } };
  expect(body.application.owners[0].ssn_ref).toBe("fixture-saved-reference");
  expect(body.application.owners[0]).not.toHaveProperty("ssn");
  expect(body.application.owners[0]).not.toHaveProperty("owner_id");
  expect(body.application.owners[0]).not.toHaveProperty("credit_collection");
  clean(f);
});

test("No creates a named owner row immediately, with no secondary DOB or SSN entry", async ({ page }) => {
  const f = await fixture(page); await open(page);
  await dialog(page).getByRole("radio", { name: "No", exact: true }).check();
  await expect(dialog(page).getByLabel("Owner 2 first name", { exact: true })).toHaveCount(1);
  await expect(dialog(page).getByLabel("Owner 2 · SSN", { exact: true })).toHaveCount(0);
  await expect(dialog(page).getByLabel("Owner 2 · date of birth", { exact: true })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Add more", exact: true }).click();
  await expect(dialog(page).getByLabel("Owner 3 first name", { exact: true })).toHaveCount(1);
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("a full ownership record saves internally while secondary identity is deferred", async ({ page }) => {
  const f = await fixture(page), data = draft();
  f.state.pendingCompletion = true;
  f.state.records[PROFILE].draft = { ...data, sole_twenty_percent_owner: false, owners: [{ ...data.owners[0], ownership_percentage: 60 }, { ...data.owners[0], first_name: "Second", ownership_percentage: 40, date_of_birth: "", ssn: "" }] };
  await open(page); await fillSecrets(page);
  await dialog(page).getByRole("button", { name: "Save application", exact: true }).click();
  await expect(dialog(page)).toContainText("Saved internally · awaiting completion");
  await expect(dialog(page)).not.toContainText("QDS-SYNTHETIC");
  await expect(dialog(page)).toContainText("Owner 2 identity information is still needed");
  const body = writes(f)[0].body as { application: { owners: Array<Record<string, unknown>> } };
  expect(body.application.owners).toHaveLength(2);
  expect(body.application.owners[1]).not.toHaveProperty("ssn");
  expect(body.application.owners[1]).not.toHaveProperty("date_of_birth");
  await dialog(page).getByRole("button", { name: "Complete application", exact: true }).click();
  await expect(dialog(page)).toContainText("Saved securely · ending 6789");
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveCount(0);
  clean(f);
});

test("refresh fills new document information without overwriting a deliberate edit or clear", async ({ page }) => {
  const f = await fixture(page); await open(page);
  await dialog(page).getByLabel("Legal business name", { exact: true }).fill("");
  const changed = draft(); changed.business.legal_name = "Document Refresh LLC"; changed.business.email = "new-from-document@example.test";
  f.state.records[PROFILE].draft = changed;
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(dialog(page).getByLabel("Business email", { exact: true })).toHaveValue("new-from-document@example.test");
  await expect(dialog(page).getByLabel("Legal business name", { exact: true })).toHaveValue("");
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("an owner replacement during refresh preserves edited rows and requires review", async ({ page }) => {
  const f = await fixture(page); await open(page); await fillSecrets(page);
  await dialog(page).getByLabel("Owner 1 personal email", { exact: true }).fill("edited-original@example.test");
  const changed = draft(); changed.owners[0].first_name = "Different"; changed.owners[0].email = "different@example.test";
  f.state.records[PROFILE].draft = changed;
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("saved ownership list changed");
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Test");
  await expect(dialog(page).getByLabel("Owner 1 personal email", { exact: true })).toHaveValue("edited-original@example.test");
  await expect(submit(page)).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Test");
  await dialog(page).getByRole("button", { name: "Load current ownership", exact: true }).click();
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Different");
  await expect(dialog(page).getByLabel("Owner 1 personal email", { exact: true })).toHaveValue("different@example.test");
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("renaming an owner clears that person's historical credit indicator", async ({ page }) => {
  const f = await fixture(page), data = draft();
  f.state.records[PROFILE].draft = { ...data, owners: [{ ...data.owners[0], credit_collection: { label: "Credit activity recorded", tone: "info" } }] };
  await open(page); await expect(dialog(page)).toContainText("Credit activity recorded");
  await dialog(page).getByLabel("Owner 1 first name", { exact: true }).fill("Different");
  await expect(dialog(page)).not.toContainText("Credit activity recorded");
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("existing address search resolves into editable split fields without submitting the application", async ({ page }) => {
  const f = await fixture(page); await open(page);
  const address = dialog(page).getByRole("group", { name: "Business address", exact: true });
  await address.getByLabel("Business address", { exact: true }).fill("300 Verified");
  await address.getByRole("button", { name: "300 Verified Ave, Newark NJ 07102", exact: true }).click();
  await expect(address.getByLabel("Street", { exact: true })).toHaveValue("300 Verified Ave");
  await expect(address.getByLabel("City", { exact: true })).toHaveValue("Newark");
  await expect(address.getByRole("combobox", { name: "State", exact: true })).toHaveValue("NJ");
  await expect(address.getByLabel("ZIP", { exact: true })).toHaveValue("07102");
  await expect(address.getByLabel("Business address · suite / unit (optional)", { exact: true })).toHaveValue("Suite 2");
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("ownership summary scrolls independently while expanded identity fields fit the viewport", async ({ page }, info) => {
  const f = await fixture(page); await open(page);
  const owners = dialog(page).getByRole("region", { name: "Ownership and credit", exact: true });
  await owners.getByRole("heading", { name: "Business ownership", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("quidity-ownership-table.png"), fullPage: true });
  const details = dialog(page).getByRole("group", { name: "Owner 1 application details", exact: true });
  await details.scrollIntoViewIfNeeded();
  const bounds = await details.boundingBox(), drawerBounds = await dialog(page).boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(drawerBounds!.width - 20);
  expect(await details.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("quidity-owner-details.png"), fullPage: true });
  expect(writes(f)).toHaveLength(0); clean(f);
});
