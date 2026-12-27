import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { submittedApplicationFixture } from "../src/lib/__tests__/fixtures/quidityReceiptFixture";
import { documentsFixture, documentTransfer } from "../src/lib/__tests__/fixtures/quidityDocumentsFixture";
import type { QuidityDocumentsState } from "../src/lib/quidityDocuments";
import type { QuiditySubmittedApplication } from "../src/lib/quidityReceipt";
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
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{PageActionMenu}from'@/components/ds/PageActionMenu';import{QuiditySubmissionDrawer}from'@/components/file/QuiditySubmissionDrawer';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';
      import{quiditySubmissionAction}from'@/lib/quiditySubmission';import{useCurrentUser}from'@/hooks/useApi';
      window.fixtureIdentity={scope:'synthetic-staff-a',role:new URLSearchParams(location.search).get('role')||'super_admin'};
      window.fixtureChangeIdentity=identity=>{window.fixtureIdentity=identity;window.dispatchEvent(new Event('fixture-identity'))};
      function App(){const[profileId,setProfileId]=useState(new URLSearchParams(location.search).has('unlinked')?null:'${PROFILE}');
        const[open,setOpen]=useState(false);const[edit,setEdit]=useState(null);const identity=useCurrentUser();window.fixtureChangeProfile=setProfileId;
        const canUnderwrite=['super_admin','loan_exec'].includes(identity.data.role);
        return <main style={{padding:24}}><h1>Synthetic underwriting file</h1>
          <PageActionMenu label="Actions" showLabel items={[quiditySubmissionAction(canUnderwrite,profileId,()=>setOpen(true))]}/>
          <button type="button" onClick={()=>setOpen(true)}>Fixture open drawer</button>
          {edit&&<p role="status">Existing internal editor: {edit}</p>}{open&&profileId?<QuiditySubmissionDrawer profileId={profileId} intakeId="synthetic-intake-a" canEditInternalContact={identity.data.role==='super_admin'} onEditInternal={target=>{setEdit(target);setOpen(false)}} onClose={()=>setOpen(false)}/>:null}</main>};
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><ConfirmationProvider><App/></ConfirmationProvider></QueryClientProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "synthetic-staff", setup(build: {
      onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void;
      onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: {path:string}) => unknown) => void;
    }) {
      build.onResolve({ filter: /^@\/(hooks\/useApi|components\/buckets\/BucketFileReviewPanel)$/ }, args => ({ path: args.path.includes("useApi") ? "hooks" : "preview", namespace: "synthetic" }));
      build.onLoad({ filter: /.*/, namespace: "synthetic" }, args => ({ contents: args.path === "hooks" ? hooks : `import{useEffect,useState}from'react';export function BucketFileReviewPanel(p){const[state,setState]=useState(null),[error,setError]=useState('');useEffect(()=>{p.loadReview().then(setState).catch(e=>setError(e.message))},[p.loadReview]);return<section role='dialog' aria-label='Internal supporting document preview'>{state&&<p>{state.file.file_name}</p>}{error&&<p role='alert'>{error}</p>}<button onClick={p.onClose}>Close preview</button></section>}`, loader: "tsx", resolveDir: root }));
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
  contact: { first_name: "Alice", last_name: "O'Example-Smith", phone: "(201) 555-0101" },
  loan: { amount_requested: 25000, annual_revenue: 120000, purpose: "expansion", comments: "" },
  owners: [{ first_name: "Alice", last_name: "Example", ownership_percentage: 100, date_of_birth: "1985-01-02", ssn: "", email: "owner@example.test", phone: "201-555-0101",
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
type Call = { method: string; profile: string; actor: string; body: unknown; action: string | null };
type Options = { role?: string; submission?: QuiditySubmission; configured?: boolean; unlinked?: boolean; holdSave?: boolean; loseResponse?: boolean; documents?: QuidityDocumentsState; submittedApplication?: QuiditySubmittedApplication | null; invalidAcceptedDraft?: boolean };

async function fixture(page: Page, options: Options = {}) {
  const calls: Call[] = [], errors: string[] = [], unexpected: string[] = [];
  const records: Record<string, QuidityState> = { [PROFILE]: initial(options.submission ?? null), [OTHER_PROFILE]: initial() };
  if (options.submittedApplication !== undefined) records[PROFILE].submitted_application = structuredClone(options.submittedApplication);
  if (options.documents) {
    records[PROFILE].documents = structuredClone(options.documents);
    records[OTHER_PROFILE].documents = structuredClone(options.documents);
    for (const item of records[OTHER_PROFILE].documents!.items) { item.item_id = `other-${item.item_id}`; item.file_id = `other-${item.file_id}`; item.file_name = `Other ${item.file_name}`; }
  }
  if (options.invalidAcceptedDraft) {
    const invalid = draft(); invalid.loan.amount_requested = 273000; invalid.business.address.line1 = "";
    records[PROFILE].draft = invalid; records[PROFILE].missing_fields = ["business.address.line1", "loan.amount_requested"];
    records[PROFILE].conflicts = [{ field: "business.address.line1", message: "Confirm the conflicting street in the internal file." }];
  }
  if (options.configured === false) records[PROFILE].configured = false;
  const state = { holdSave: options.holdSave ?? false, loseResponse: options.loseResponse ?? false, releaseSave: () => {}, pendingCompletion: false, records, providerFailure: false, selectionConflict: false, loseDocumentsResponse: false, documentHold: false, releaseDocuments: () => {}, holdSelection: false, releaseSelection: () => {}, previewMissing: false, previewCalls: [] as string[] };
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
    if (url.pathname.startsWith("/api/v1/admin/funding-programs/ultraflex-cases/")) return json({ detail: "No staged UltraFlex case" }, 404);

    const evidence = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/(evidence-workspace|evidence\/files\/([^/]+)\/url)$/);
    if (evidence) {
      state.previewCalls.push(url.pathname);
      const files = records[evidence[1]].documents?.items ?? [];
      if (evidence[2] === "evidence-workspace") return json({ evidence: { files: state.previewMissing ? [] : files.map(item => ({ id: item.file_id, file_name: item.file_name, content_type: "application/pdf", size_bytes: 512 })) } });
      return files.some(item => item.file_id === evidence[3]) ? json({ url: `${ORIGIN}/signed-synthetic.pdf` }) : json({ detail: "File not in this profile" }, 404);
    }
    const match = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/quidity(?:\/(refresh|documents\/selection|documents\/send))?$/);
    if (!match) { unexpected.push(`${request.method()} ${url.pathname}`); return json({ detail: "Unexpected synthetic request" }, 404); }
    const method = request.method(), profile = match[1], actor = request.headers().authorization ?? "", action = match[2] ?? null;
    const body = ["POST", "PUT"].includes(method) ? request.postDataJSON() : null;
    calls.push({ method, profile, actor, body, action });
    if (action === "refresh" && method === "POST") {
      const docs = records[profile].documents;
      if (docs) { docs.provider_last_checked_at = "2026-12-10T14:10:00Z"; docs.provider_refresh_error = state.providerFailure ? "Synthetic provider refresh unavailable" : null; if (!state.providerFailure) docs.provider_refreshed_at = docs.provider_last_checked_at; }
      return json(records[profile]);
    }
    if (action === "documents/selection" && method === "PUT") {
      const docs = records[profile].documents!;
      if (state.holdSelection) { state.holdSelection = false; await new Promise<void>(resolve => { state.releaseSelection = resolve; }); }
      const choice = body as { expected_revision: number; items: Array<{item_id:string}> };
      if (state.selectionConflict || choice.expected_revision !== docs.revision) { state.selectionConflict = false; docs.revision++; return json({ detail: "Document selection changed. Refresh the manifest." }, 409); }
      const picked = new Set(choice.items.map(item => item.item_id));
      docs.items = docs.items.map(item => ({ ...item, selected: item.locked || picked.has(item.item_id) }));
      docs.mode = "manual"; docs.revision++; docs.selection_issue = null;
      return json(records[profile]).catch(() => {});
    }
    if (action === "documents/send" && method === "POST") {
      const docs = records[profile].documents!;
      if ((body as { expected_revision: number }).expected_revision !== docs.revision) return json({ detail: "Document selection changed." }, 409);
      if (state.documentHold) { await new Promise<void>(resolve => { state.releaseDocuments = resolve; }); state.documentHold = false; }
      docs.items = docs.items.map(item => item.selected && item.eligible && !item.locked ? { ...item, locked: true, transfer: documentTransfer({ id: `transfer-${item.item_id}`, status: state.loseDocumentsResponse ? "uncertain" : "queued", received_at: null, document_type: item.document_type!, statement_month: item.statement_month, account_key: item.account_key, account_last_four: item.account_last_four }) } : item);
      return state.loseDocumentsResponse ? json({ detail: "Synthetic interrupted document request" }, 503) : json(records[profile]);
    }
    if (method === "GET") return json(records[profile]).catch(() => {});
    if (method === "POST") {
      if (state.holdSave) { state.holdSave = false; await new Promise<void>(resolve => { state.releaseSave = resolve; }); }
      if (state.loseResponse) {
        state.loseResponse = false;
        records[profile] = initial(accepted({ status: "retry_pending", reference_id: null, request_id: null, can_retry: true }));
        return json({ detail: "Synthetic connection interrupted." }, 503).catch(() => {});
      }
      const priorDocuments = records[profile].documents;
      const incoming = body && typeof body === "object" && "application" in body ? (body as { application: ReturnType<typeof draft> }).application : null;
      if (state.pendingCompletion && incoming) {
        records[profile] = initial(accepted({ status: "pending_completion", reference_id: null, request_id: null, provider_status: null, can_correct: true, can_retry: false, can_submit: false,
          missing_required: ["Owner 2 identity information is still needed before Quidity submission."] }));
        records[profile].draft = { ...incoming, owners: incoming.owners.map((owner, index) => ({ ...owner, ssn: "", ...(index === 0 ? { ssn_ref: "fixture-opaque-reference", ssn_on_file: true, ssn_last_four: "6789", ssn_needs_entry: false } : {}) })) };
      } else records[profile] = initial(accepted());

      if (priorDocuments) {
        priorDocuments.can_send = Boolean(records[profile].submission?.reference_id);
        if (priorDocuments.can_send) priorDocuments.items = priorDocuments.items.map(item => item.selected && item.eligible && !item.locked ? { ...item, locked: true, transfer: documentTransfer({ id: `initial-${item.item_id}`, status: "queued", received_at: null, document_type: item.document_type!, statement_month: item.statement_month, account_key: item.account_key, account_last_four: item.account_last_four }) } : item);
        records[profile].documents = priorDocuments;
      }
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
const writes = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.method === "POST" && !call.action);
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
  await dialog(page).getByRole("checkbox", { name: /I authorize Qualified Commercial/ }).check();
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
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Alice");
  await expect(dialog(page).getByLabel("Owner 1 personal email", { exact: true })).toHaveValue("edited-original@example.test");
  await expect(submit(page)).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Alice");
  await dialog(page).getByRole("button", { name: "Load current ownership", exact: true }).click();
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("Different");
  await expect(dialog(page).getByLabel("Owner 1 personal email", { exact: true })).toHaveValue("different@example.test");
  expect(writes(f)).toHaveLength(0); clean(f);
});

test("a legacy product placeholder cannot look fully allocated or reuse a saved SSN", async ({ page }) => {
  const f = await fixture(page), data = draft();
  const label = { first_name: "UltraFlex", last_name: "applicant" };
  f.state.records[PROFILE].draft = { ...data, contact: { ...data.contact, ...label }, owners: [{
    ...data.owners[0], ...label, ssn_on_file: true, ssn_ref: "synthetic-identifier", ssn_last_four: "9999",
  }] };
  await open(page);
  await expect(dialog(page).getByLabel("Contact first name", { exact: true })).toHaveValue("");
  await expect(dialog(page).getByLabel("Owner 1 first name", { exact: true })).toHaveValue("");
  await expect(dialog(page).getByLabel("Owner 1 ownership percentage", { exact: true })).toHaveValue("100");
  await expect(dialog(page)).not.toContainText("Fully allocated");
  await expect(dialog(page)).not.toContainText("ending 9999");
  await dialog(page).getByLabel("Owner 1 first name", { exact: true }).fill("Jordan");
  await dialog(page).getByLabel("Owner 1 last name", { exact: true }).fill("Sample");
  await expect(dialog(page)).toContainText("Fully allocated");
  await expect(dialog(page).getByLabel("Owner 1 · SSN", { exact: true })).toHaveValue("");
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


const documentsPanel = (page: Page) => dialog(page).getByRole("region", { name: "Quidity supporting documents", exact: true });
function statementRow(page: Page, name = "Statement a-09.pdf") {
  return documentsPanel(page).getByRole("list", { name: "Available supporting files", exact: true }).locator(":scope > li").filter({ has: page.getByRole("button", { name, exact: true }) });
}
const documentCalls = (f: Awaited<ReturnType<typeof fixture>>, action: string) => f.calls.filter(call => call.action === action);

test("documents show latest recognized months and masked bank accounts beside every statement", async ({ page }, info) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  const panel = documentsPanel(page);
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(6);
  await expect(panel.getByText("Unique internal supporting files", { exact: true })).toBeVisible();
  await expect(panel.getByText("Documents listed by Quidity", { exact: true })).toBeVisible();
  await expect(statementRow(page)).toContainText("September 2026");
  await expect(statementRow(page)).toContainText("Bank account ••1111");
  await expect(statementRow(page, "Statement b-09.pdf")).toContainText("Bank account ••2222");
  const names = await panel.getByRole("list", { name: "Available supporting files" }).locator(":scope > li button").allTextContents();
  expect(names.slice(0, 4)).toEqual(["Statement a-09.pdf", "Statement b-09.pdf", "Statement a-08.pdf", "Statement b-08.pdf"]);
  await expect(panel).toContainText("Missing expected months: Oct 2026, Nov 2026");
  await expect(dialog(page)).toContainText("Metadata-only validation");
  await expect(panel.getByRole("button", { name: "Send selected (6)", exact: true })).toBeEnabled();
  expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("quidity-documents-overview.png"), fullPage: true });
  await statementRow(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("quidity-documents-statements.png"), fullPage: true });
  expect(writes(f)).toEqual([]); clean(f);
});

test("empty document choices survive saving refresh and reopening without defaults returning", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  const panel = documentsPanel(page);
  await panel.getByRole("button", { name: "Clear unsent selection", exact: true }).click();
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Save selection", exact: true }).click();
  expect(documentCalls(f, "documents/selection")[0].body).toEqual({ expected_revision: 1, items: [] });
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(0);
  expect(f.state.records[PROFILE].documents!.mode).toBe("manual");
  await dialog(page).getByRole("button", { name: "Close", exact: true }).last().click(); await open(page);
  await expect(documentsPanel(page).getByRole("checkbox", { checked: true })).toHaveCount(0);
  expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});

test("documents send to an accepted reference independently of invalid current application amount and street", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture(), invalidAcceptedDraft: true }); await open(page);
  const panel = documentsPanel(page);
  await statementRow(page).getByRole("checkbox").uncheck();
  await panel.getByRole("button", { name: "Send selected (5)", exact: true }).click();
  await expect(panel.getByText("Pending", { exact: true })).toHaveCount(5);
  const save = documentCalls(f, "documents/selection"), send = documentCalls(f, "documents/send");
  expect(save).toHaveLength(1); expect(send).toHaveLength(1);
  expect(save[0]).toMatchObject({ method: "PUT", profile: PROFILE, actor: "Bearer synthetic-staff-a" });
  expect((save[0].body as { items: Array<{item_id:string}> }).items.map(item => item.item_id)).not.toContain("item-a-09");
  expect(send[0].body).toEqual({ expected_revision: 2 });
  expect(writes(f)).toEqual([]);
  expect(f.state.records[PROFILE].draft).toMatchObject({ loan: { amount_requested: 273000 }, business: { address: { line1: "" } } });
  await expect(dialog(page).getByLabel("Requested amount ($)", { exact: true })).toHaveCount(0); clean(f);
});

test("submitted applications keep polling queued document transfers until receipts arrive", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-10T14:00:00Z") });
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  await documentsPanel(page).getByRole("button", { name: "Send selected (6)", exact: true }).click();
  await expect(documentsPanel(page).getByText("Pending", { exact: true })).toHaveCount(6);
  const server = f.state.records[PROFILE].documents!;
  server.items = server.items.map(item => item.transfer ? { ...item, receipt_confirmed: true, matches_captured_source: true, transfer: { ...item.transfer, status: "received", receipt_confirmed: true, received_at: "2026-12-10T14:02:00Z" } } : item);
  server.provider_received_count = 6;
  await page.clock.fastForward(7100);
  await expect(documentsPanel(page).getByText("Sent · metadata receipt", { exact: true })).toHaveCount(6);
  expect(f.calls.filter(call => call.method === "GET" && !call.action).length).toBeGreaterThan(1);
  const reads = f.calls.filter(call => call.method === "GET").length;
  await page.clock.fastForward(15000);
  expect(f.calls.filter(call => call.method === "GET")).toHaveLength(reads);
  expect(writes(f)).toEqual([]); clean(f);
});

test("removed-source pending history is polled and its final failure remains visible", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-10T14:00:00Z") });
  const docs = documentsFixture({ items: [], internal_unique_files_count: 0, history: [{ ...documentTransfer({ status: "queued", received_at: null }), file_id: "removed-source" }] });
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  f.state.records[PROFILE].documents!.history[0].status = "failed";
  f.state.records[PROFILE].documents!.history[0].error = "The source file was removed before delivery.";
  await page.clock.fastForward(7100);
  await documentsPanel(page).getByText("Earlier document receipts and attempts (1)", { exact: true }).click();
  await expect(documentsPanel(page)).toContainText("The source file was removed before delivery.");
  expect(f.calls.filter(call => call.method === "GET").length).toBeGreaterThan(1);
  expect(documentCalls(f, "documents/send")).toEqual([]); clean(f);
});

test("unconfirmed delivery is reconciled without duplicate sends or checkbox reselection", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); f.state.loseDocumentsResponse = true; await open(page);
  await documentsPanel(page).getByRole("button", { name: "Send selected (6)", exact: true }).click();
  await expect(documentsPanel(page).getByRole("alert")).toContainText("could not be confirmed");
  await expect(documentsPanel(page).getByRole("button", { name: "Send selected (6)", exact: true })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(documentsPanel(page).getByText("Receipt unconfirmed", { exact: true })).toHaveCount(6);
  await expect(documentsPanel(page).getByRole("checkbox", { checked: true })).toHaveCount(6);
  await expect(statementRow(page).getByRole("checkbox")).toBeDisabled();
  expect(documentCalls(f, "documents/send")).toHaveLength(1); expect(documentCalls(f, "refresh")).toHaveLength(1); expect(writes(f)).toEqual([]); clean(f);
});

test("provider aggregate six does not confirm six ambiguous individual file receipts or allow resend", async ({ page }, info) => {
  const docs = documentsFixture({ provider_received_count: 6, can_send: false });
  docs.items = docs.items.map(item => item.selected ? { ...item, locked: true, transfer: documentTransfer({ id: `ambiguous-${item.item_id}`, status: "uncertain", received_at: null, statement_month: item.statement_month, account_key: item.account_key, account_last_four: item.account_last_four }) } : item);
  docs.provider_documents_received = docs.items.filter(item => item.selected).map(item => ({ category: "Bank Statement", file_name: `Bank Statement ${item.statement_month}.pdf`, received_at: "2026-12-10T14:00:00Z" }));
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const panel = documentsPanel(page);
  await expect(panel.getByText("Documents listed by Quidity", { exact: true }).locator("..").locator("dd")).toHaveText("6");
  await expect(panel).toContainText("Provider list checked:");
  await expect(panel.getByText("Receipt unconfirmed", { exact: true })).toHaveCount(6);
  await expect(panel.getByText("Individual file receipts remain unconfirmed.", { exact: true })).toBeVisible();
  await expect(panel).toContainText("Quidity’s document list does not confirm a receipt for each internal file.");
  await expect(panel.getByRole("button", { name: "Send selected (0)", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "Refresh Quidity status", exact: true }).click();
  await expect(panel.getByText("Receipt unconfirmed", { exact: true })).toHaveCount(6);
  await expect(panel.getByRole("checkbox", { checked: true, disabled: true })).toHaveCount(6);
  await expect(panel.getByRole("button", { name: "Send selected (0)", exact: true })).toBeDisabled();
  await panel.getByText("Individual file receipts remain unconfirmed.", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("quidity-aggregate-unconfirmed-receipts.png"), fullPage: true });
  expect(documentCalls(f, "refresh")).toHaveLength(1); expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});

test("history-only uncertain transfers keep the global receipt warning without enabling resend", async ({ page }) => {
  const docs = documentsFixture({ items: [], internal_unique_files_count: 0, provider_received_count: 6, can_send: false,
    history: Array.from({ length: 6 }, (_, index) => ({ ...documentTransfer({ id: `history-uncertain-${index}`, status: "uncertain", received_at: null }), file_id: `removed-${index}` })) });
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const panel = documentsPanel(page);
  await expect(panel.getByText("Individual file receipts remain unconfirmed.", { exact: true })).toBeVisible();
  await expect(panel).toContainText("Unconfirmed transfers stay locked to prevent duplicate uploads.");
  await expect(panel.getByRole("button", { name: "Send selected (0)", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "Refresh Quidity status", exact: true }).click();
  await expect(panel.getByText("Individual file receipts remain unconfirmed.", { exact: true })).toBeVisible();
  await panel.getByText("Earlier document receipts and attempts (6)", { exact: true }).click();
  await expect(panel.getByText("uncertain", { exact: true })).toHaveCount(6);
  expect(documentCalls(f, "refresh")).toHaveLength(1); expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});

test("saving stale choices is available after reopening and failed provider refresh preserves known counts", async ({ page }) => {
  const docs = documentsFixture({ selection_issue: "A selected source was replaced. Review and save the current selection.", can_send: false });
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const panel = documentsPanel(page); await expect(panel.getByRole("alert")).toContainText("source was replaced");
  await expect(panel.getByRole("button", { name: "Save selection", exact: true })).toBeEnabled();
  await panel.getByRole("button", { name: "Save selection", exact: true }).click();
  f.state.providerFailure = true; await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(panel).toContainText("Synthetic provider refresh unavailable");
  await expect(panel).toContainText("The last successful provider count is kept above.");
  expect(f.state.records[PROFILE].documents!.provider_received_count).toBe(0);
  expect(f.state.records[PROFILE].documents!.provider_refreshed_at).toBe("2026-12-10T14:00:00Z");
  expect(writes(f)).toEqual([]); clean(f);
});

test("received document metadata stays immutable when current recognition changes", async ({ page }, info) => {
  const docs = documentsFixture({ provider_received_count: 1 });
  docs.items[5].locked = true; docs.items[5].transfer = documentTransfer({ statement_month: "2026-07" });
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  await expect(statementRow(page)).toContainText("September 2026");
  await expect(statementRow(page)).toContainText("Sent as Bank statement · July 2026 · Bank account ••1111");
  await expect(statementRow(page).getByRole("checkbox")).toBeDisabled();
  await documentsPanel(page).getByRole("button", { name: "Clear unsent selection", exact: true }).click();
  await expect(documentsPanel(page).getByRole("checkbox", { checked: true })).toHaveCount(1);
  await documentsPanel(page).getByRole("button", { name: "Save selection", exact: true }).click();
  expect(documentCalls(f, "documents/selection")[0].body).toEqual({ expected_revision: 1, items: [] });
  await statementRow(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("quidity-document-receipt.png"), fullPage: true });
  expect(writes(f)).toEqual([]); clean(f);
});

test("new applications save an explicit empty document choice before creating the application", async ({ page }) => {
  const f = await fixture(page, { documents: documentsFixture({ can_send: false }) }); await open(page);
  await documentsPanel(page).getByRole("button", { name: "Clear unsent selection", exact: true }).click();
  await fillSecrets(page); await submit(page).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  expect(f.calls.filter(call => call.method !== "GET").map(call => call.action)).toEqual(["documents/selection", null]);
  expect(documentCalls(f, "documents/selection")[0].body).toEqual({ expected_revision: 1, items: [] });
  expect(writes(f)).toHaveLength(1); expect(documentCalls(f, "documents/send")).toEqual([]);
  await expect(documentsPanel(page).getByRole("checkbox", { checked: true })).toHaveCount(0); clean(f);
});

test("new applications bind the visible default selection before application POST", async ({ page }) => {
  const f = await fixture(page, { documents: documentsFixture({ can_send: false }) }); await open(page);
  await fillSecrets(page); await submit(page).click();
  await expect(dialog(page)).toContainText("QDS-SYNTHETIC");
  const selection = documentCalls(f, "documents/selection")[0].body as { items: unknown[] };
  expect(selection.items).toHaveLength(6);
  expect(f.calls.filter(call => call.method !== "GET").map(call => call.action)).toEqual(["documents/selection", null]);
  await expect(documentsPanel(page).getByText("Pending", { exact: true })).toHaveCount(6);
  expect(writes(f)).toHaveLength(1); clean(f);
});

test("document preview uses the current profile evidence inventory and guarded URL route", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  await statementRow(page).getByRole("button", { name: "Statement a-09.pdf", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Internal supporting document preview", exact: true });
  await expect(preview).toContainText("Statement a-09.pdf");
  expect(f.state.previewCalls).toEqual([`/api/v1/application-profiles/${PROFILE}/evidence-workspace`, `/api/v1/application-profiles/${PROFILE}/evidence/files/file-a-09/url`]);
  await preview.getByRole("button", { name: "Close preview", exact: true }).click();
  f.state.previewMissing = true;
  await statementRow(page, "Statement a-08.pdf").getByRole("button", { name: "Statement a-08.pdf", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Internal supporting document preview", exact: true }).getByRole("alert")).toContainText("no longer available in this profile");
  expect(f.state.previewCalls).toHaveLength(3);
  expect(documentCalls(f, "documents/send")).toEqual([]); clean(f);
});

test("document choices reset with authenticated identity and file rather than crossing profiles", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  await documentsPanel(page).getByRole("button", { name: "Clear unsent selection", exact: true }).click();
  await page.evaluate(() => (window as unknown as { fixtureChangeIdentity: (identity: {scope:string;role:string}) => void }).fixtureChangeIdentity({ scope: "synthetic-staff-b", role: "super_admin" }));
  await expect(documentsPanel(page).getByRole("checkbox", { checked: true })).toHaveCount(6);
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (profile:string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await expect(documentsPanel(page).getByRole("button", { name: "Other Statement a-09.pdf", exact: true })).toBeVisible();
  await documentsPanel(page).getByRole("button", { name: "Clear unsent selection", exact: true }).click();
  await documentsPanel(page).getByRole("button", { name: "Save selection", exact: true }).click();
  expect(documentCalls(f, "documents/selection")[0]).toMatchObject({ profile: OTHER_PROFILE, actor: "Bearer synthetic-staff-b", body: { items: [] } });
  expect(writes(f)).toEqual([]); clean(f);
});


for (const blocked of ["configuration", "target identity"] as const) test(`document Send is blocked by ${blocked} without recreating the accepted application`, async ({ page }) => {
  const docs = documentsFixture(blocked === "target identity" ? { target_matches: false, target_identity_issue: "The current business identity differs from the accepted application.", can_send: false } : {});
  const f = await fixture(page, { submission: accepted(), documents: docs, configured: blocked !== "configuration" }); await open(page);
  await expect(documentsPanel(page).getByRole("button", { name: "Send selected (6)", exact: true })).toBeDisabled();
  await expect(dialog(page)).toContainText(blocked === "configuration" ? "not configured" : "current business identity differs");
  expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});

test("unrecognized statement month and bank account are shown as needing review instead of guessed", async ({ page }) => {
  const docs = documentsFixture();
  docs.items.push({ ...docs.items[0], item_id: "unknown-item", file_id: "unknown-file", file_name: "Statement requiring review.pdf", document_type: "bank_statement", statement_month: null, recognized_months: [], account_key: null, account_last_four: null, complete: false, eligible: false, selected: false, issues: ["unknown_period"], issue_messages: ["Statement month and bank account need review."] });
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const row = statementRow(page, "Statement requiring review.pdf"); await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText("Month needs review"); await expect(row).toContainText("Bank account needs review");
  await expect(row.getByRole("checkbox")).toBeDisabled(); await expect(row.getByRole("checkbox")).not.toBeChecked();
  expect(documentCalls(f, "documents/send")).toEqual([]); clean(f);
});


test("accepted snapshot shows its original date included fields and factual internal differences", async ({ page }, info) => {
  const receipt = submittedApplicationFixture(); receipt.values!.owners[0].ssn = "private-raw-identity-sentinel";
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture(), submittedApplication: receipt, invalidAcceptedDraft: true }); await open(page);
  const snapshot = dialog(page).getByRole("region", { name: "Submitted application snapshot", exact: true });
  await expect(snapshot).toContainText("Last application submitted"); await expect(snapshot).toContainText("Different from submitted");
  const date = await snapshot.locator("p").first().textContent(); expect(date).not.toBe("Not recorded");
  await page.screenshot({ path: info.outputPath("quidity-submitted-application-overview.png"), fullPage: true });
  await snapshot.getByText(/What was included in the accepted application/).click();
  await expect(snapshot).toContainText("Example Synthetic LLC"); await expect(snapshot).toContainText("$250,000");
  await expect(snapshot).toContainText("••••9876"); await expect(snapshot).toContainText("Date of birth provided");
  await expect(snapshot).not.toContainText("private-raw-identity-sentinel");
  await snapshot.getByText("Compare different internal values (1)", { exact: true }).click();
  await expect(snapshot).toContainText("Submitted: $250,000"); await expect(snapshot).toContainText("Internal: $273,000");
  await expect(snapshot).toContainText("does not establish when either value changed");
  await dialog(page).getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(snapshot.locator("p").first()).toHaveText(date!);
  await snapshot.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-submitted-application-history.png"), fullPage: true });
  expect(writes(f)).toEqual([]); expect(documentCalls(f, "documents/send")).toEqual([]); clean(f);
});

test("missing accepted snapshot data cannot borrow current file values or green included checks", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture(), submittedApplication: submittedApplicationFixture({ available: false, values: null, submitted_at: null }) }); await open(page);
  const snapshot = dialog(page).getByRole("region", { name: "Submitted application snapshot", exact: true });
  await expect(snapshot).toContainText("Not recorded"); await expect(snapshot).toContainText("submitted summary is unavailable");
  await expect(snapshot.getByText(/What was included/)).toHaveCount(0); await expect(snapshot.locator("svg")).toHaveCount(0);
  expect(writes(f)).toEqual([]); clean(f);
});

test("persisted document batches show frozen files dates and only matching confirmed receipts in green", async ({ page }, info) => {
  const docs = documentsFixture({ batches: [], last_queued_at: "2026-12-10T15:00:00Z", last_received_at: "2026-12-10T15:01:00Z" });
  const item = docs.items[5], transfer = documentTransfer({ id: "confirmed-current", statement_month: "2026-09", received_at: "2026-12-10T15:01:00Z" });
  const captured = { transfer_id: transfer.id, file_id: item.file_id, file_name: "Captured September statement.pdf", content_version: "frozen-version", size_bytes: 512, document_type: "bank_statement", statement_month: "2026-09", account_key: "account-a", account_last_four: "1111", matches_captured_source: true, receipt_confirmed: true, transfer };
  const base = { authorized_at: "2026-12-10T15:00:00Z", queued_at: "2026-12-10T15:00:00Z", actor_id: null, source: "staff_documents" as const, selection_revision: 2 };
  docs.batches = [{ ...base, id: "latest-persisted-batch", items: [captured, { ...captured, transfer_id: "pending-file", file_name: "Captured August statement.pdf", statement_month: "2026-08", receipt_confirmed: false, transfer: documentTransfer({ status: "queued", received_at: null }) }, { ...captured, transfer_id: "uncertain-file", file_name: "Earlier unconfirmed statement.pdf", receipt_confirmed: false, transfer: documentTransfer({ status: "uncertain", received_at: null }) }, { ...captured, transfer_id: "rebound-file", file_name: "Original frozen July statement.pdf", statement_month: "2026-07", matches_captured_source: false, receipt_confirmed: false }] }];
  docs.items[5].file_name = "Current source renamed.pdf"; docs.items[5].statement_month = "2026-06"; docs.items[5].transfer = transfer; docs.items[5].receipt_confirmed = false; docs.items[5].matches_captured_source = false;
  docs.ungrouped_transfers = [{ ...documentTransfer({ status: "uncertain", received_at: null }), file_id: "old-ungrouped", receipt_confirmed: false }];
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const history = documentsPanel(page).getByRole("region", { name: "Document send history", exact: true });
  await expect(history).toContainText("Last documents queued"); await expect(history).toContainText("Latest document send (4)");
  await expect(history).toContainText("Captured September statement.pdf"); await expect(history).toContainText("Original frozen July statement.pdf");
  await expect(history).not.toContainText("Current source renamed.pdf"); await expect(history).toContainText("July 2026");
  await expect(history.getByText("Metadata receipt confirmed", { exact: true })).toHaveCount(1);
  await expect(history.locator(".cellchip.c-ok")).toHaveCount(1); await expect(history.getByText("Pending", { exact: true })).toHaveCount(1);
  await expect(history).toContainText("Source changed · receipt unconfirmed"); await expect(history).toContainText("no recorded send batch");
  await expect(statementRow(page, "Current source renamed.pdf")).toContainText("Current source receipt unconfirmed");
  await history.getByText("Last documents queued", { exact: true }).scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-document-batch-overview.png"), fullPage: true });
  await history.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-document-batch-history.png"), fullPage: true });
  expect(writes(f)).toEqual([]); expect(documentCalls(f, "documents/send")).toEqual([]); clean(f);
});

for (const [label, target] of [["Business/contact", "contact"], ["Owners & credit", "owners"], ["File details (EIN/funding)", "file-details"]]) test(`internal ${target} editor handoff saves choices before navigation without a new send`, async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  await statementRow(page).getByRole("checkbox").uncheck();
  await dialog(page).getByRole("button", { name: label, exact: true }).click();
  await expect(page.getByText(`Existing internal editor: ${target}`, { exact: true })).toBeVisible(); await expect(dialog(page)).toHaveCount(0);
  const selection = documentCalls(f, "documents/selection"); expect(selection).toHaveLength(1);
  expect((selection[0].body as { items: unknown[] }).items).toHaveLength(5);
  expect(f.calls.filter(call => call.method === "POST")).toEqual([]); clean(f);
});

test("a selection conflict keeps the internal editor handoff and checkbox choices in the drawer", async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  await statementRow(page).getByRole("checkbox").uncheck(); f.state.selectionConflict = true;
  await dialog(page).getByRole("button", { name: "Owners & credit", exact: true }).click();
  await expect(dialog(page)).toBeVisible(); await expect(dialog(page)).toContainText("selection could not be saved");
  await expect(statementRow(page).getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByText(/Existing internal editor:/)).toHaveCount(0);
  expect(f.calls.filter(call => call.method === "POST")).toEqual([]); clean(f);
});

for (const reset of ["identity", "file", "role"]) test(`pending editor handoff is cancelled after ${reset} scope reset`, async ({ page }) => {
  const f = await fixture(page, { submission: accepted(), documents: documentsFixture() }); await open(page);
  f.state.holdSelection = true; await dialog(page).getByRole("button", { name: reset === "role" ? "Business/contact" : "Owners & credit", exact: true }).click();
  await expect.poll(() => documentCalls(f, "documents/selection").length).toBe(1);
  await expect(dialog(page).getByRole("button", { name: "Saving choices…", exact: true })).toBeVisible();
  if (reset === "identity") await page.evaluate(() => (window as unknown as { fixtureChangeIdentity: (value: {scope:string;role:string}) => void }).fixtureChangeIdentity({ scope: "synthetic-staff-b", role: "super_admin" }));
  else if (reset === "role") await page.evaluate(() => (window as unknown as { fixtureChangeIdentity: (value: {scope:string;role:string}) => void }).fixtureChangeIdentity({ scope: "synthetic-staff-a", role: "loan_exec" }));
  else await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (value:string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  f.state.releaseSelection(); await expect(dialog(page)).toBeVisible(); await expect(page.getByText(/Existing internal editor:/)).toHaveCount(0);
  expect(f.calls.filter(call => call.method === "POST")).toEqual([]); clean(f);
});

test("loan executives use permitted internal editors and Add statements keeps upload review in the internal workspace", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec", submission: accepted(), documents: documentsFixture() }); await open(page);
  await expect(dialog(page).getByRole("button", { name: "Business/contact", exact: true })).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Owners & credit", exact: true })).toBeEnabled();
  const add = documentsPanel(page).getByRole("link", { name: "Add statements", exact: true });
  await expect(add).toHaveAttribute("href", "/files/synthetic-intake-a?section=documents"); await expect(add).toHaveAttribute("target", "_blank");
  await expect(documentsPanel(page)).toContainText("return and refresh status to review the recognized files before sending");
  expect(f.calls.filter(call => call.method !== "GET")).toEqual([]); clean(f);
});


test("a legacy received status without explicit current-source proof stays amber", async ({ page }) => {
  const docs = documentsFixture({ provider_received_count: 6 }); docs.items[5].locked = true; docs.items[5].transfer = documentTransfer({ status: "received" });
  delete docs.items[5].receipt_confirmed; delete docs.items[5].matches_captured_source;
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const row = statementRow(page); await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText("Current source receipt unconfirmed"); await expect(row.locator(".cellchip.c-ok")).toHaveCount(0);
  await expect(row.getByRole("checkbox")).toBeDisabled();
  expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});


test("legacy transfers retain their first queue date without inventing a receipt or send batch", async ({ page }, info) => {
  const queuedAt = "2026-12-10T12:00:00Z";
  const old = { ...documentTransfer({ id: "old-removed-source", status: "received", first_queued_at: queuedAt, received_at: null }), file_id: "removed-history-source" };
  delete old.receipt_confirmed;
  const docs = documentsFixture({ batches: [], last_queued_at: null, last_received_at: null, history: [old], provider_received_count: 6, can_send: false });
  docs.items = docs.items.map(item => item.selected ? { ...item, locked: true, transfer: documentTransfer({ id: `legacy-${item.item_id}`, status: "uncertain", first_queued_at: queuedAt, received_at: null }) } : item);
  const f = await fixture(page, { submission: accepted(), documents: docs }); await open(page);
  const panel = documentsPanel(page), expectedDate = await page.evaluate(value => new Date(value).toLocaleString(), queuedAt);
  await expect(statementRow(page)).toContainText(`First queued: ${expectedDate}`);
  await expect(panel.getByRole("list", { name: "Available supporting files", exact: true }).getByText(`First queued: ${expectedDate}`, { exact: true })).toHaveCount(6);
  await expect(panel).toContainText("No document send batch has been recorded.");
  await panel.getByText("Earlier document receipts and attempts (1)", { exact: true }).click();
  await expect(panel.getByText(`First queued: ${expectedDate}`, { exact: true })).toHaveCount(7);
  await expect(panel.getByText("Receipt unverified", { exact: true })).toBeVisible();
  await expect(panel.getByText("Receipt confirmed", { exact: true })).toHaveCount(0);
  await panel.getByText("Receipt unverified", { exact: true }).scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-legacy-first-queued-dates.png"), fullPage: true });
  expect(documentCalls(f, "documents/send")).toEqual([]); expect(writes(f)).toEqual([]); clean(f);
});
