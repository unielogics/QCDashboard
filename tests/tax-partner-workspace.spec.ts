import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PartnerApplicationDraft, PartnerDraftFields } from "../src/lib/partnerApplicationDraft";
const ORIGIN = "https://tax-partner.test", OUT = "C:/dev/QualifiedCommercial/work/tax-season-2027/dashboard", ID = "11111111-1111-4111-8111-111111111111", FILE = "22222222-2222-4222-8222-222222222222";
let script: Buffer, css: Buffer;
const business: PartnerDraftFields = { business_phone: "9735550148", employee_count: "0", business_street: "12 Main Street", business_city: "Newark", business_state: "NJ", business_zip: "07102", industry: "professional_practice", business_website: "N/A", business_description: "Business bookkeeping and professional support services" };
const readyFields: PartnerDraftFields = { variant: "main_street", program_key: "working_capital", full_name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148", business_name: "Morgan Services LLC", loan_purpose: "Inventory and operating capital", requested_amount: 100000, intent: "working_capital", ...business };
const initialDraft = (): PartnerApplicationDraft => ({ id: ID, company_id: "firm-one", source_revision: 0, revision: 1, status: "draft", client: { full_name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148", business_name: "Morgan Services LLC" }, fields: { variant: "main_street", full_name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148", business_name: "Morgan Services LLC" }, field_sources: {}, files: [], prefill: { status: "idle", suggestions: {}, warnings: [], mixed_entities: false }, authority: { source: "partner_recorded", snapshot: { consent_version: "tax-migration-evidence-v1", purpose: "Prepare funding application", recipient: "Qualified Commercial", scopes: ["view_financial_documents", "upload_financial_documents", "prepare_financial_forms", "submit_to_qc"], source_reference: "Signed consent REF-2027", consent_obtained_at: "2026-12-01T12:00:00Z", expires_at: null, data_categories: ["Business financial statements"], tax_information_included: false, use_authorized: true, disclosure_authorized: true, attested: true, jurisdiction: "NJ" }, disclosure: "Preparer-recorded evidence; not a client signature.", revoked_at: null }, review: null, expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(), submission: null });

test.beforeAll(async () => {
  await mkdir(OUT, { recursive: true });
  const root = process.cwd(), require = createRequire(path.join(root, "package.json")), esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild"), directory = await mkdtemp(path.join(os.tmpdir(), "qc-tax-partner-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useSyncExternalStore}from'react';import{api}from'@/lib/api';const subscribe=f=>{window.addEventListener('actor',f);return()=>window.removeEventListener('actor',f)};const call=async(p,o={})=>{if(window.holdToken)await window.holdToken;if(o.signal?.aborted)throw new DOMException('Changed scope','AbortError');return api(p,{...o,retryDelaysMs:[0,0]})};export const useAuthedApi=()=>call;export const useCurrentUser=()=>{const actor=useSyncExternalStore(subscribe,()=>window.actor);return{data:actor,authReady:true,authScope:'clerk:'+actor.id+':session'}};`,
    "@/components/buckets/BucketFileReviewPanel": `import{useEffect,useState}from'react';export function BucketFileReviewPanel({title,loadReview,onClose}){const[data,setData]=useState(null);useEffect(()=>{let live=true;loadReview().then(x=>{if(live)setData(x)});return()=>{live=false}},[loadReview]);return <section role='dialog' aria-label={title}><p>{data?'Authorized source preview':'Loading source preview'}</p><button onClick={onClose}>Close source preview</button></section>}`,
    "next/navigation": `import{useMemo,useSyncExternalStore}from'react';const sub=f=>{window.addEventListener('qa-url',f);return()=>window.removeEventListener('qa-url',f)};export const useSearchParams=()=>{const value=useSyncExternalStore(sub,()=>location.search);return useMemo(()=>new URLSearchParams(value),[value])};export const useRouter=()=>({replace:url=>{history.replaceState({},'',url);window.dispatchEvent(new Event('qa-url'))},push:url=>{history.pushState({},'',url);window.dispatchEvent(new Event('qa-url'))}});export const usePathname=()=>useSyncExternalStore(sub,()=>location.pathname);`,
    "next/link": `export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}`,
    "next/dynamic": `import React,{lazy,Suspense}from'react';export default loader=>{const C=lazy(async()=>{const m=await loader();return typeof m==='function'?{default:m}:m});return p=><Suspense fallback={null}><C {...p}/></Suspense>}`,
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{usePathname}from'next/navigation';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Draft from'@/app/broker/applications/new/page';import{PartnerWorkspaceNav}from'@/components/broker/workspace/PartnerWorkspaceNav';import Referrals from'@/app/broker/referrals/page';import Earnings from'@/app/broker/earnings/page';import{SessionActivityProvider}from'@/components/shell/SessionActivityProvider';import{BackgroundSaveProvider}from'@/components/shell/BackgroundSaveProvider';import'@/app/globals.css';import'@/app/app-extras.css';const client=new QueryClient({defaultOptions:{queries:{retry:false}}});window.qc=client;function App(){const[actor,setActor]=useState(window.actor);const pathname=usePathname();const scope='clerk:'+actor.id+':session';client.setQueryData(['auth-me',scope],actor);const change=patch=>{const next={...actor,...patch};window.actor=next;client.setQueryData(['auth-me','clerk:'+next.id+':session'],next);setActor(next);window.dispatchEvent(new Event('actor'))};return <QueryClientProvider client={client}><SessionActivityProvider key={actor.id}><BackgroundSaveProvider><PartnerWorkspaceNav/><main style={{maxWidth:1440,margin:'auto'}}><div data-audit-tools><button onClick={()=>change({id:actor.id==='partner-one'?'partner-two':'partner-one'})}>Switch audit account</button><button onClick={()=>change({referral_partner_company_id:actor.referral_partner_company_id==='firm-one'?'firm-two':'firm-one'})}>Switch audit firm</button></div>{pathname.includes('/referrals')?<Referrals/>:pathname.includes('/earnings')?<Earnings/>:pathname==='/broker/ai-underwriter-leads'?<p>Files workspace</p>:<Draft/>}</main></BackgroundSaveProvider></SessionActivityProvider></QueryClientProvider>};createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@/app/globals.css": path.join(directory, "globals.css"), "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css", ".woff2": "dataurl" }, logLevel: "silent", plugins: [{ name: "tax-partner-mocks", setup(build: { onResolve: (o: {filter: RegExp}, cb: (a: {path: string}) => unknown) => void; onLoad: (o: {filter: RegExp; namespace: string}, cb: (a: {path: string}) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : undefined); build.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});
type Request = { path: string; method: string; body: Record<string, unknown> | null; query: URLSearchParams };
async function fixture(page: Page, options: { route?: string; holdAI?: boolean; resume?: boolean; lookup?: "matched" | "no_match"; fields?: PartnerDraftFields; handler?: (r: Request, draft: PartnerApplicationDraft) => Promise<{ status?: number; body: unknown } | undefined> } = {}) {
  const requests: Request[] = [], errors: string[] = []; let draft = initialDraft(), caseStatus = "offered";
  if (options.fields) draft.fields = options.fields;
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()); expect(url.origin).toBe(ORIGIN);
    if (url.pathname.startsWith("/upload/")) return route.fulfill({ status: 200, body: "" });
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><meta name=viewport content=width=device-width><link rel=stylesheet href=/app.css><style>body{font-family:Inter,system-ui,sans-serif}</style><div id=root></div><script>window.actor={id:'partner-one',role:'dealer_partner',referral_partner_company_id:'firm-one',referral_partner_company_admin:true}</script><script src=/app.js></script>` });
    const r: Request = { path: url.pathname.slice(7), method: req.method(), query: url.searchParams, body: req.postData() ? req.postDataJSON() : null }; requests.push(r); const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    const custom = await options.handler?.(r, draft); if (custom) return json(custom.body, custom.status);
    if (r.path === "/partner-workspace/me") return json({ company: { id: "firm-one", name: "Example CPA Firm", portal_type: "accountant" }, is_admin: true, can_manage_team: true });
    if (r.path.endsWith("/business-prefill")) {
      if (r.method === "GET") return json({ enabled: Boolean(options.lookup) });
      if (options.lookup === "matched") return json({ status: "matched", suggestions: {
        legal_name: "Morgan Funding LLC",
        address: { line1: "12 Market Street", city: "Newark", state: "NJ", zip: "07102" },
        industry: { description: "Business services", naics: "541219" },
      } });
      return json({ status: "no_match" });
    }
    if (r.path === "/broker/ai-underwriter-leads/programs") return json([{ program_key: "working_capital", name: "Working capital", variants: ["main_street"], intent_keys_by_variant: { main_street: ["working_capital", "business_systems"] } }]);
    if (r.path === "/partner-workspace/application-drafts" && r.method === "POST") { draft.client = r.body!.client as PartnerApplicationDraft["client"]; draft.fields = { variant: "main_street", ...draft.client }; draft.authority = { source: "partner_recorded", snapshot: r.body!.authority as NonNullable<PartnerApplicationDraft["authority"]>["snapshot"], disclosure: "Preparer-recorded evidence, not a client signature.", revoked_at: null }; return json(draft, 201); }
    if (r.path.endsWith("/files/upload-init")) { if (!draft.files.some(file => file.upload_idempotency_key === r.body!.idempotency_key)) draft.files.push({ id: FILE, file_name: String(r.body!.file_name), content_type: String(r.body!.content_type), size_bytes: Number(r.body!.size_bytes), upload_idempotency_key: String(r.body!.idempotency_key), upload_status: "uploading", analysis_status: "pending" }); draft.revision++; return json({ file_id: FILE, upload_url: `${ORIGIN}/upload/${FILE}`, required_headers: { "Content-Type": String(r.body!.content_type) }, already_received: false }); }
    if (r.path.endsWith("/complete")) { draft.files[0] = { ...draft.files[0], upload_status: "received", analysis_status: "pending", content_hash: "a".repeat(64), preview_path: `/partner-workspace/application-drafts/${ID}/files/${FILE}/preview` }; draft.source_revision++; draft.revision++; draft.prefill.status = "queued"; return json(draft); }
    if (r.path.endsWith("/preview")) return json({ url: ORIGIN + "/synthetic.pdf", file: { id: FILE, file_name: draft.files[0].file_name, content_type: "application/pdf", content_hash: "a".repeat(64) } });
    if (r.path.endsWith("/prefill")) { draft.prefill.status = "queued"; draft.revision++; return json(draft, 202); }
    if (r.path.endsWith("/review")) { if (r.body?.expected_revision !== draft.revision) return json({ detail: "Draft changed. Reload before source review." }, 409); draft.review = { source_revision: draft.source_revision, business_name: draft.fields.business_name || null, reviewed_file_ids: r.body!.reviewed_file_ids as string[], excluded_file_ids: r.body!.excluded_file_ids as string[], reviewed_at: "2026-12-05T18:00:00Z", non_tax_confirmed: r.body!.non_tax_confirmed === true }; draft.files = draft.files.map(file => ({ ...file, excluded: (r.body!.excluded_file_ids as string[]).includes(file.id) })); draft.revision++; return json(draft); }
    if (r.path.endsWith("/submit")) { draft.status = "submitted"; draft.submission = { intake_id: "33333333-3333-4333-8333-333333333333", profile_id: "44444444-4444-4444-8444-444444444444", prepared_by_user_id: "partner-one", submitted_at: "2026-12-05T18:00:00Z", client_signed: false, analysis_pending: options.holdAI === true }; draft.revision++; return json(draft); }
    if (r.path.endsWith("/cancel")) { draft.status = "cancelled"; return json(draft); }
    if (r.path === `/partner-workspace/application-drafts/${ID}` && r.method === "PATCH") { if (r.body?.expected_revision !== draft.revision) return json({ detail: "The application draft changed. Reload before saving." }, 409); for (const key of r.body!.accepted_suggestions as string[] || []) { draft.fields[key as keyof PartnerDraftFields] = draft.prefill.suggestions[key].value as never; draft.field_sources[key] = { ...draft.prefill.suggestions[key], status: "partner_reviewed" }; } Object.assign(draft.fields, r.body!.fields); draft.revision++; return json(draft); }
    if (r.path === `/partner-workspace/application-drafts/${ID}`) { if (draft.prefill.status === "queued" && !options.holdAI) { draft.prefill.status = "completed"; draft.files[0].analysis_status = "completed"; draft.prefill.suggestions = Object.fromEntries(Object.entries(business).map(([key, value]) => [key, { value, file_id: FILE, content_hash: "a".repeat(64), page: 1, quote: "Recorded on the submitted business source", status: "suggested", conflict: false }])); draft.revision++; } return json(draft); }
    if (r.path.endsWith("/room/access")) return json({ profile_id: "44444444-4444-4444-8444-444444444444", room_available: true, room_url: ORIGIN + "/buckets/request/synthetic", recipient_email: "morgan@example.test", client_has_signed_in: false, can_resend: true, can_reissue: true, expires_at: "2027-01-01T12:00:00Z", unavailable_reason: null });
    if (r.path === "/partner-workspace/referral-profile") return json({ company_id: "firm-one", can_edit: true, version: r.method === "PATCH" ? 2 : 1, opted_in: false, service_states: ["NJ"], service_cities: ["Newark"], service_zips: ["07102"], specialties: ["business_tax"], credentials: [], availability: "available", professional_status_confirmed: false, compensation_rules_confirmed: false, independent_engagement_confirmed: false, review_status: "pending", compensation_review_status: "requires_review", compensation_eligible: false, reviewed_at: null, ...(r.method === "PATCH" ? r.body : {}) });
    if (r.path === "/partner-workspace/referral-cases") return json({ items: [{ id: "case-one", target_company_id: "firm-one", target_company_name: "Example CPA Firm", intake_id: null, status: caseStatus, reason_kind: "filing_help", summary: "Client requested local business tax filing assistance", service_state: "NJ", service_city: "Newark", service_zip: "07102", expected_version: 3, created_at: "2026-12-05T18:00:00Z", updated_at: "2026-12-05T18:00:00Z", outcome: null, permission_status: "authorized", can_respond: true, client_contact: { name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148" } }], total: 1, offset: 0, limit: 25 });
    if (r.path.endsWith("/decision")) { caseStatus = String(r.body!.decision); return json({ id: "case-one", status: caseStatus }); }
    if (r.path.endsWith("/outcome")) { caseStatus = "completed"; return json({ id: "case-one", status: caseStatus }); }
    if (r.path === "/partner-workspace/earnings") return json({ items: [{ id: "payable-one", intake_id: "file-one", business_name: "Example Client", program_key: "working_capital", agreement_status: "approved", method: "ratio", value: 0, basis: "qc_origination_fee", share_numerator: 1, share_denominator: 3, compensation_source: "firm_default", origination_basis_cents: 120000, earned_origination_basis_cents: 120000, projected_cents: 40000, earned_cents: 40000, paid_cents: 0, outstanding_cents: 40000, requires_review: false, ledger: [], payout: { status: "due", due_on: "2026-12-10", verified_closing_on: "2026-12-07", hold_reasons: [] } }], total: 1, offset: 0, limit: 25, summary: { projected_cents: 40000, known_projected_cents: 40000, unknown_count: 0, earned_cents: 40000, paid_cents: 0, outstanding_cents: 40000 }, agreements: [] });
    throw Error(`Unexpected synthetic API ${r.method} ${r.path}`);
  });
  await page.goto(ORIGIN + (options.route || `/broker/applications/new${options.resume ? `?draft=${ID}` : ""}`)); return { requests, errors, getDraft: () => draft };
}
async function authorize(page: Page, tax = false, wait = true, openBusiness = false) {
  const enter = page.getByLabel("EIN or TIN", { exact: true });
  const record = page.getByRole("button", { name: "Record client authorization", exact: true });
  await expect(enter.or(record)).toBeVisible();
  if (await enter.isVisible()) await page.getByLabel("Browse files", { exact: true }).setInputFiles({
    name: "Prepared packet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-synthetic-authorized-source"),
  });
  await record.click();
  await page.getByLabel("Draft client full name").fill("Morgan Owner"); await page.getByLabel("Draft business name").fill("Morgan Services LLC"); await page.getByLabel("Draft client email").fill("morgan@example.test"); await page.getByLabel("Draft client phone").fill("9735550148"); await page.getByLabel("Existing authorization reference").fill("Signed client use and disclosure authorization REF-2027-01"); await page.getByLabel("Authorization jurisdiction").selectOption("NJ"); await page.getByLabel("Authorization obtained at").fill("2026-12-01T12:00"); await page.getByRole("checkbox", { name: "Business financial statements", exact: true }).check(); if (tax) { await page.getByRole("checkbox", { name: "Tax information included", exact: true }).check(); await page.getByLabel("Tax-information consent reference").fill("Specific tax information consent REF-TAX-01"); } await page.getByRole("checkbox", { name: /existing authorization covers document/ }).check(); await page.getByRole("checkbox", { name: /existing authorization permits disclosure/ }).check(); await page.getByRole("checkbox", { name: /recording the existing evidence accurately/ }).check(); await page.getByRole("button", { name: "Record authority & create draft", exact: true }).click(); if (wait) {
    await expect(page.getByRole("tab", { name: "Documents", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Upload authorized client documents")).toBeVisible();
    if (openBusiness) await page.getByRole("button", { name: /^(Review business EIN|Business details)$/ }).click();
  }
}
async function sourceReview(page: Page) { await page.getByLabel("Source review for Prepared packet.pdf").selectOption("use"); await page.getByLabel("Draft document review note").fill("Reviewed packet against the intended client and entity; no unrelated sources included."); await page.getByRole("checkbox", { name: /reviewed the included sources for this intended/ }).check(); const nonTax = page.getByRole("checkbox", { name: /reviewed every included source and confirm/ }); if (await nonTax.count()) await nonTax.check(); await page.getByRole("button", { name: "Save source review", exact: true }).click(); await expect(page.getByText("Current document set reviewed", { exact: true })).toBeVisible(); }
async function finish(page: Page) { await page.getByLabel("Draft client room PIN", { exact: true }).fill("123456"); await page.getByLabel("Confirm draft room PIN", { exact: true }).fill("123456"); await page.getByRole("checkbox", { name: /reviewed the saved application answers/ }).check(); await page.getByRole("button", { name: "Submit to QC", exact: true }).click(); }

test("prepared client packet completes authority, upload, source-linked prefill and actual application receipt within five minutes", async ({ page }, info) => {
  const f = await fixture(page), started = Date.now(); await expect(page.getByLabel("Upload authorized client documents")).toHaveCount(0); await authorize(page, true); expect(f.requests[0]?.path).not.toContain("upload");
  const create = f.requests.find(r => r.path === "/partner-workspace/application-drafts" && r.method === "POST")!; expect(create.body?.authority).toMatchObject({ consent_version: "tax-migration-evidence-v1", source_reference: "Signed client use and disclosure authorization REF-2027-01", tax_information_included: true, use_authorized: true, disclosure_authorized: true, attested: true }); expect(create.body?.authority).not.toHaveProperty("client_acknowledged");
  await page.getByRole("button", { name: "Upload selected files", exact: true }).click(); await expect(page.getByText(/AI prefill: completed/)).toBeVisible(); await sourceReview(page); await expect(page.getByRole("complementary", { name: "Background saves", exact: true })).toHaveCount(0); await page.screenshot({ path: `${OUT}/draft-documents-${info.project.name}.png`, fullPage: true, style: "[data-audit-tools]{display:none!important}" });
  await page.getByRole("button", { name: "Continue to review", exact: true }).click(); await page.getByLabel("Draft program", { exact: true }).selectOption("working_capital"); await page.getByLabel("Draft requested financing").fill("100000"); await page.getByLabel("Draft loan purpose").fill("Inventory and operating capital"); await page.getByLabel("Draft funding need").selectOption("working_capital"); await page.getByRole("button", { name: "Save answers", exact: true }).click(); await expect(page.getByText(/answers saved/i)).toBeVisible(); for (const key of Object.keys(business)) await page.getByRole("checkbox", { name: `Apply suggestion for ${key.replaceAll("_", " ")}`, exact: true }).check(); await page.getByRole("button", { name: "Apply selected suggestions", exact: true }).click(); await expect(page.getByLabel("Draft client room PIN")).toBeEnabled(); await expect(page.getByRole("button", { name: "Save answers", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "View suggestion source for business street", exact: true }).click(); await expect(page.getByText("Authorized source preview")).toBeVisible(); await page.getByRole("button", { name: "Close source preview", exact: true }).click(); await finish(page); await expect(page.getByLabel("Application submission receipt")).toBeVisible(); expect(f.requests.filter(r => r.path.endsWith("/submit"))).toHaveLength(1); expect(f.requests.some(r => /reminders|invitation|\/messages/.test(r.path))).toBe(false); const elapsed = Date.now() - started; expect(elapsed).toBeLessThan(300000); expect(f.getDraft().submission?.client_signed).toBe(false); await page.screenshot({ path: `${OUT}/draft-submitted-${info.project.name}.png`, fullPage: true, style: "[data-audit-tools]{display:none!important}" }); await writeFile(`${OUT}/prepared-packet-${info.project.name}.json`, JSON.stringify({ elapsed_ms: elapsed, under_five_minutes: true, actual_component: true, network: "synthetic API/cloud bytes", server_receipt_required: true, real_backend_validation: "separate backend integration tests", no_real_customer_writes: true }, null, 2)); expect(f.errors).toEqual([]);
});

test("manual review and submission can finish while AI is queued without claiming analysis completed", async ({ page }) => {
  const f = await fixture(page, { resume: true, fields: readyFields, holdAI: true }); await page.getByLabel("Upload authorized client documents").setInputFiles({ name: "Prepared packet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") }); await expect(page.getByText(/AI prefill: queued/)).toBeVisible(); await sourceReview(page); await page.getByRole("button", { name: "Continue to review", exact: true }).click(); await finish(page); await expect(page.getByLabel("Application submission receipt")).toBeVisible(); await expect(page.getByText(/Document analysis is still processing/)).toBeVisible(); expect(f.getDraft().prefill.status).toBe("queued"); expect(f.errors).toEqual([]);
});

test("an unconfirmed submission shell never becomes an application success", async ({ page }) => {
  const f = await fixture(page, { resume: true, fields: readyFields, handler: async r => r.path.endsWith("/submit") ? { body: { ...initialDraft(), fields: readyFields, status: "draft", submission: null } } : undefined }); await page.getByRole("tab", { name: "Review and contact", exact: true }).click(); await finish(page); await expect(page.getByText(/Submission was not confirmed/).first()).toBeVisible(); await expect(page.getByLabel("Application submission receipt")).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("same-session firm transfer before delayed token prevents the old draft creation", async ({ page }) => {
  const f = await fixture(page); await expect(page.getByLabel("EIN or TIN")).toBeVisible(); await page.evaluate(() => { const w = window as unknown as { holdToken: Promise<void>; releaseToken: () => void }; w.holdToken = new Promise(resolve => { w.releaseToken = resolve; }); });
  // Fill and start the explicitly authorized operation without waiting for a new draft.
  await authorize(page, false, false);
  await page.getByRole("dialog", { name: "Client contact and authorization" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Switch audit firm", exact: true }).click();
  await page.evaluate(() => (window as unknown as { releaseToken: () => void }).releaseToken());
  await expect(page.getByLabel("EIN or TIN", { exact: true })).toBeVisible();
  expect(f.requests.filter(r => r.path === "/partner-workspace/application-drafts" && r.method === "POST")).toHaveLength(0);
  await expect(page.getByLabel("Upload authorized client documents")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("referral preferences save explicit opt-in and attestations without claiming QC approval", async ({ page }, info) => {
  const f = await fixture(page, { route: "/broker/referrals?view=preferences" }); await page.getByRole("checkbox", { name: "Opt in to reviewed local introductions", exact: true }).check(); await page.getByRole("checkbox", { name: /confirm the professional status/ }).check(); await page.getByRole("checkbox", { name: /reviewed the rules applicable/ }).check(); await page.getByRole("checkbox", { name: /professional engagement and client authorization/ }).check(); await page.getByLabel("Referral preference review reference").fill("Reviewed credentials, service areas and firm compensation disclosures"); await page.getByRole("button", { name: "Save preferences", exact: true }).click(); await expect(page.getByText("Referral preferences saved. QC review remains separate.")).toBeVisible(); const patch = f.requests.find(r => r.path.endsWith("/referral-profile") && r.method === "PATCH"); expect(patch?.body).toMatchObject({ expected_version: 1, opted_in: true, service_states: ["NJ"], professional_status_confirmed: true, compensation_rules_confirmed: true, independent_engagement_confirmed: true }); expect(patch?.body).not.toHaveProperty("compensation_eligible"); await page.screenshot({ path: `${OUT}/referral-preferences-${info.project.name}.png`, fullPage: true, style: "[data-audit-tools]{display:none!important}" }); expect(f.errors).toEqual([]);
});

test("authorized introduction requires explicit acceptance and keeps a separate outcome", async ({ page }) => {
  const f = await fixture(page, { route: "/broker/referrals" }); await expect(page.getByText("morgan@example.test", { exact: true })).toBeVisible(); expect(f.requests.some(r => r.method === "POST")).toBe(false); await page.getByRole("button", { name: "Accept introduction", exact: true }).click(); const dialog = page.getByRole("dialog", { name: "Accept local introduction", exact: true }); await dialog.getByLabel("Introduction response reason").fill("Our firm can assist with the authorized local filing request"); await dialog.getByRole("button", { name: "Confirm response", exact: true }).click(); await expect(dialog).toHaveCount(0); expect(f.requests.find(r => r.path.endsWith("/decision"))?.body).toMatchObject({ expected_version: 3, decision: "accepted" }); await page.getByRole("button", { name: "Record outcome for introduction case-one", exact: true }).click(); await page.getByRole("combobox", { name: "Introduction outcome", exact: true }).selectOption("completed"); await page.getByLabel("Introduction response reason").fill("Completed the requested consultation under separate engagement"); await page.getByRole("button", { name: "Confirm response", exact: true }).click(); await expect(page.getByText("Introduction outcome saved.")).toBeVisible(); expect(f.requests.some(r => /buckets|documents|\/messages/.test(r.path))).toBe(false); expect(f.errors).toEqual([]);
});

test("ratio earnings show one-third actual origination basis and server payment timing", async ({ page }, info) => {
  const f = await fixture(page, { route: "/broker/earnings" }); await expect(page.getByRole("cell", { name: /1\/3 of QC origination points/ })).toBeVisible(); await expect(page.getByRole("cell", { name: /\$400\.00/ }).first()).toBeVisible(); await expect(page.getByText("Due for payment", { exact: true })).toBeVisible(); await expect(page.getByText("Due Dec 10, 2026", { exact: true })).toBeVisible(); await expect(page.getByText("0%", { exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: /Edit file compensation/ })).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.screenshot({ path: `${OUT}/ratio-payout-${info.project.name}.png`, fullPage: true, style: "[data-audit-tools]{display:none!important}" }); expect(f.errors).toEqual([]);
});

for (const state of ["missing", "expired"] as const) test(`${state} authority cannot look ready or expose financial record controls`, async ({ page }) => {
  const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.path === `/partner-workspace/application-drafts/${ID}` && r.method === "GET") { if (state === "missing") draft.authority = null; else draft.authority!.snapshot!.expires_at = "2026-12-01T00:00:00Z"; return { body: draft }; } } });
  await expect(page.getByText(/Current client authorization is missing, expired or revoked/)).toBeVisible(); await expect(page.getByLabel("Upload authorized client documents")).toHaveCount(0); await expect(page.getByRole("tab", { name: "Review and contact", exact: true })).toBeDisabled(); await expect(page.getByLabel("Draft requested financing")).toHaveCount(0); await expect(page.getByRole("button", { name: "Submit to QC", exact: true })).toHaveCount(0); expect(f.requests.some(r => r.method === "POST" || r.method === "PATCH")).toBe(false); expect(f.errors).toEqual([]);
});

test("authority expires while the page is open and immediately removes ready controls", async ({ page }) => {
  let expires = ""; const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.path === `/partner-workspace/application-drafts/${ID}` && r.method === "GET") { expires ||= new Date(Date.now() + 2000).toISOString(); draft.authority!.snapshot!.expires_at = expires; return { body: draft }; } } });
  await expect(page.getByLabel("Upload authorized client documents")).toBeVisible(); await expect(page.getByText(/Current client authorization is missing, expired or revoked/)).toBeVisible({ timeout: 5000 }); await expect(page.getByLabel("Upload authorized client documents")).toHaveCount(0); expect(f.requests.some(r => r.method === "POST")).toBe(false); expect(f.errors).toEqual([]);
});

test("a stale answer save retains manual input and explicitly rebases against the latest member version", async ({ page }) => {
  let first = true; const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.method === "PATCH" && first) { first = false; draft.fields = { ...draft.fields, business_city: "Elizabeth" }; draft.revision = 4; return { status: 409, body: { detail: "Another member saved this draft. Review the latest version." } }; } } });
  await page.getByRole("tab", { name: "Review and contact", exact: true }).click(); await page.getByLabel("Draft requested financing").fill("125000"); await page.getByRole("button", { name: "Save answers", exact: true }).click(); await expect(page.getByText(/Another member saved this draft/).first()).toBeVisible(); await expect(page.getByLabel("Draft requested financing")).toHaveValue("125000"); await page.getByRole("button", { name: "Application actions", exact: true }).click(); await page.getByRole("menuitem", { name: "Reload application draft", exact: true }).click(); await expect(page.getByText(/unsaved answers have been retained/)).toBeVisible(); await expect(page.getByLabel("Draft requested financing")).toHaveValue("125000"); await page.getByRole("button", { name: "Save answers", exact: true }).click(); await expect.poll(() => f.requests.filter(r => r.method === "PATCH").length).toBe(2); expect(f.requests.filter(r => r.method === "PATCH")[1].body).toMatchObject({ expected_revision: 4, fields: { requested_amount: 125000 } }); expect(f.getDraft().fields.business_city).toBe("Elizabeth"); expect(f.errors).toEqual([]);
});

test("mixed-client records require explicit include/exclude and non-tax source confirmation", async ({ page }) => {
  const other = "55555555-5555-4555-8555-555555555555";
  const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.method === "GET" && r.path === `/partner-workspace/application-drafts/${ID}` && !draft.files.length) { draft.source_revision = 2; draft.files = [{ id: FILE, file_name: "Prepared packet.pdf", upload_status: "received", analysis_status: "completed" }, { id: other, file_name: "Other client.pdf", upload_status: "received", analysis_status: "completed" }]; draft.prefill = { status: "needs_review", suggestions: {}, mixed_entities: true, warnings: [{ code: "mixed_entities", message: "Different business identities appear in this packet. Exclude other clients' documents." }] }; return { body: draft }; } } });
  await expect(page.getByText(/Different business identities appear/)).toBeVisible(); await expect(page.getByRole("button", { name: "Save source review", exact: true })).toBeDisabled(); await page.getByLabel("Source review for Prepared packet.pdf").selectOption("use"); await page.getByLabel("Source review for Other client.pdf").selectOption("exclude"); await page.getByLabel("Draft document review note").fill("Reviewed each source; excluded the unrelated client document before submission."); await page.getByRole("checkbox", { name: /reviewed the included sources for this intended/ }).check(); await expect(page.getByRole("button", { name: "Save source review", exact: true })).toBeDisabled(); await page.getByRole("checkbox", { name: /reviewed every included source and confirm/ }).check(); await page.getByRole("button", { name: "Save source review", exact: true }).click(); await expect(page.getByText("Current document set reviewed", { exact: true })).toBeVisible(); expect(f.requests.find(r => r.path.endsWith("/review"))?.body).toMatchObject({ reviewed_file_ids: [FILE], excluded_file_ids: [other], non_tax_confirmed: true, same_client_confirmed: true }); expect(f.errors).toEqual([]);
});

test("a reselected interrupted upload reuses its server-bound idempotency key", async ({ page }) => {
  const key = "66666666-6666-4666-8666-666666666666";
  const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.method === "GET" && r.path === `/partner-workspace/application-drafts/${ID}` && !draft.files.length) { draft.files = [{ id: FILE, file_name: "Prepared packet.pdf", content_type: "application/pdf", size_bytes: 4, upload_status: "uploading", analysis_status: "pending", upload_idempotency_key: key }]; return { body: draft }; } } });
  await page.getByLabel("Upload authorized client documents").setInputFiles({ name: "Prepared packet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") }); await expect(page.getByLabel("Source review for Prepared packet.pdf")).toBeVisible(); expect(f.requests.find(r => r.path.endsWith("/upload-init"))?.body?.idempotency_key).toBe(key); expect(f.getDraft().files).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("closing during a held answer save keeps the same-firm background completion and never reopens the editor", async ({ page }) => {
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; }); const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.method === "PATCH") { await held; draft.fields = { ...draft.fields, requested_amount: 125000 }; draft.revision++; return { body: draft }; } } });
  await page.getByRole("tab", { name: "Review and contact", exact: true }).click(); await page.getByLabel("Draft requested financing").fill("125000"); await page.getByRole("button", { name: "Save answers", exact: true }).click(); await expect.poll(() => f.requests.some(r => r.method === "PATCH")).toBe(true); await page.getByRole("button", { name: "Close application draft", exact: true }).click(); await expect(page.getByText("Files workspace", { exact: true })).toBeVisible(); release(); await expect(page.getByRole("region", { name: "Application answers save status", exact: true })).toContainText("Saved and updated."); await expect(page.getByRole("heading", { name: "New file", exact: true })).toHaveCount(0); expect(f.getDraft().fields.requested_amount).toBe(125000); expect(f.errors).toEqual([]);
});

test("a ZIP receipt exposes extracted entries for individual source review instead of treating archive transfer as submission", async ({ page }) => {
  const child = "77777777-7777-4777-8777-777777777777";
  const f = await fixture(page, { resume: true, fields: readyFields, handler: async (r, draft) => { if (r.path.endsWith("/complete")) { draft.files[0] = { ...draft.files[0], upload_status: "received", analysis_status: "archive" }; draft.files.push({ id: child, file_name: "Business P&L.pdf", parent_file_id: FILE, entry_path: "records/Business P&L.pdf", upload_status: "received", analysis_status: "pending" }); draft.source_revision++; draft.revision++; draft.prefill.status = "running"; return { body: draft }; } } });
  await page.getByLabel("Upload authorized client documents").setInputFiles({ name: "Prepared packet.zip", mimeType: "application/zip", buffer: Buffer.from("PK-synthetic-cloud-expansion") }); await expect(page.getByText("Prepared packet.zip", { exact: true })).toBeVisible(); await expect(page.getByRole("tabpanel", { name: "Documents" }).getByText("Business P&L.pdf", { exact: true })).toBeVisible(); await expect(page.getByText(/extracted from ZIP/)).toBeVisible(); await expect(page.getByLabel("Source review for Prepared packet.zip")).toHaveCount(0); await expect(page.getByLabel("Source review for Business P&L.pdf")).toBeVisible(); await expect(page.getByText("Application: not submitted", { exact: true })).toBeVisible(); expect(f.requests.some(r => r.path.endsWith("/submit"))).toBe(false); expect(f.requests.find(r => r.path.endsWith("/upload-init"))?.body).toMatchObject({ file_name: "Prepared packet.zip", content_type: "application/zip" }); expect(f.errors).toEqual([]);
});

test("authorized EIN lookup reviews a match before filling and saving business details", async ({ page }, info) => {
  const run = await fixture(page, { lookup: "matched" });
  await page.getByLabel("EIN or TIN", { exact: true }).fill("000006789");
  await expect(page.getByRole("tab", { name: "Documents", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Browse documents", { exact: true }).setInputFiles([
    { name: "Prepared packet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
    { name: "Remove this sample.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
  ]);
  await expect(page.getByRole("list", { name: "Selected files" })).toContainText("Prepared packet.pdf");
  expect(run.requests.some(request => /business-prefill|upload-init/.test(request.path))).toBe(false);
  await authorize(page, false, true, true);
  const lookup = page.getByRole("button", { name: "Find business", exact: true });
  await expect(lookup).toBeDisabled();
  await expect(page.getByLabel("Business EIN", { exact: true })).toHaveValue("00-0006789");
  expect(page.url()).not.toContain("0006789");
  await page.getByRole("checkbox", { name: /confirmed this business EIN/ }).check();
  await expect(lookup).toBeDisabled();
  await page.getByRole("checkbox", { name: /permission to send this business EIN/ }).check();
  expect(run.requests.some(request => request.path.endsWith("/business-prefill") && request.method === "POST")).toBe(false);
  await lookup.click();
  await expect(page.getByRole("heading", { name: "Review the Middesk match" })).toBeVisible();
  await expect(page.getByLabel("Business name", { exact: true })).toHaveValue("Morgan Services LLC");
  await expect(page.getByRole("checkbox", { name: "Use suggested business name" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Use suggested business name" }).check();
  await page.getByRole("button", { name: "Use selected details" }).click();
  await expect(page.getByLabel("Business name", { exact: true })).toHaveValue("Morgan Funding LLC");
  await expect(page.getByLabel("Street address", { exact: true })).toHaveValue("12 Market Street");
  await info.attach("Real partner EIN step with synthetic data", { body: await page.screenshot({ fullPage: true, style: "[data-audit-tools]{display:none!important}" }), contentType: "image/png" });
  await page.getByRole("button", { name: "Save business details", exact: true }).click();
  await expect(page.getByLabel("Upload authorized client documents")).toBeVisible();
  expect(run.requests.some(request => request.path.endsWith("/upload-init"))).toBe(false);
  await page.getByRole("button", { name: "Remove selected Remove this sample.pdf" }).click();
  await expect(page.getByText("Remove this sample.pdf", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Upload selected files" }).click();
  await expect(page.getByRole("tabpanel", { name: "Documents" }).getByText("Prepared packet.pdf", { exact: true })).toBeVisible();
  expect(run.requests.find(request => request.path.endsWith("/business-prefill") && request.method === "POST")?.body)
    .toMatchObject({ authorized: true, ein: "000006789", expected_revision: 1 });
  expect(run.requests.find(request => request.method === "PATCH")?.body)
    .toMatchObject({ business_ein_confirmed: true, fields: { business_ein: "000006789", business_name: "Morgan Funding LLC", business_state: "NJ" } });
  expect(run.requests.some(request => request.path.endsWith("/submit"))).toBe(false);
  expect(run.errors).toEqual([]);
});

test("no EIN match keeps manual details editable and proceeds without another lookup", async ({ page }) => {
  const run = await fixture(page, { lookup: "no_match" });
  await authorize(page, false, true, true);
  await page.getByLabel("Business EIN", { exact: true }).fill("00-0006789");
  await page.getByRole("checkbox", { name: /confirmed this business EIN/ }).check();
  await page.getByRole("checkbox", { name: /permission to send this business EIN/ }).check();
  await page.getByRole("button", { name: "Find business", exact: true }).click();
  await expect(page.getByText(/No business matched this EIN/)).toBeVisible();
  await page.getByLabel("Business name", { exact: true }).fill("Manually entered LLC");
  await page.getByRole("button", { name: "Save business details", exact: true }).click();
  await expect(page.getByLabel("Upload authorized client documents")).toBeVisible();
  expect(run.getDraft().fields.business_name).toBe("Manually entered LLC");
  expect(run.requests.filter(request => request.path.endsWith("/business-prefill") && request.method === "POST")).toHaveLength(1);
  expect(run.errors).toEqual([]);
});


test("a CPA packet reaches Documents and Review before any client data transfers", async ({ page }) => {
  const run = await fixture(page);
  await page.getByLabel("Browse files", { exact: true }).setInputFiles({ name: "Selection.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
  await expect(page.getByRole("tab", { name: "Documents", exact: true })).toHaveAttribute("aria-selected", "true");
  const record = page.getByRole("button", { name: "Record client authorization", exact: true });
  await record.click();
  const dialog = page.getByRole("dialog", { name: "Client contact and authorization" });
  await expect(dialog.getByLabel("Draft client email")).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(record).toBeFocused();
  await page.getByRole("button", { name: "Continue to review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review the file, then add a contact" })).toBeVisible();
  await expect(page.getByLabel("Draft client email")).toBeVisible();
  expect(run.requests.some(request => request.method === "POST" || request.method === "PUT")).toBe(false);
  expect(run.errors).toEqual([]);
});
