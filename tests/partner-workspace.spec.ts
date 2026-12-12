import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
const ORIGIN = "https://partner-workspace.test";
let script: Buffer, css: Buffer;
const row = (id: string, status = "active") => ({ id, intake_id: id, client_id: `client-${id}`, bucket_id: `bucket-${id}`, profile_id: `profile-${id}`, company_id: "firm-one", origin_company_id: "firm-one", origin_user_id: "partner-one", assigned_user_id: "partner-one", assignee_name: "Pat Partner", collaborator_ids: [], contact_name: `${id} Owner`, full_name: `${id} Owner`, business_name: `${id} Holdings`, email: `${id.toLowerCase()}@example.test`, phone: "9735550148", program_keys: ["dscr"], status, follow_up_on: "2026-12-05", archived: status === "archived", expected_version: 3, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-05T12:00:00Z" });
const detail = (id: string) => ({ application_profile_id: `profile-${id}`, intake: { ...row(id), variant: "real_estate_dscr_v1", outcome_status: "submitted", file_count: 0, missing_required_count: 0 }, requested_documents: [], files: [], messages: [], notes: [], latest_review: null });
const members = [{ id: "partner-one", name: "Pat Partner", email: "partner@example.test", active: true, is_admin: true }, { id: "partner-two", name: "Casey Partner", email: "casey@example.test", active: true, is_admin: false }];
const grant = { id: "grant-one", profile_id: "profile-Alpha", source: "partner_recorded", status: "active", scopes: ["view_financial_documents", "prepare_financial_forms", "upload_financial_documents"], purpose: "Prepare this funding application", recipient: "Qualified Commercial", authorization_text: "Existing authorization evidence recorded by partner.", created_at: "2026-12-05T12:00:00Z", expires_at: null, acknowledged_at: null, acknowledged_name: null, grantee: { name: "Pat Partner", company_name: "Example CPA Firm" } };
const authority = (present = false, acknowledged = false) => ({ profile_id: "profile-Alpha", active_scopes: present ? grant.scopes : [], requires_authority: true, client_acknowledged: acknowledged, disclosure: "Partner-recorded evidence is not client acknowledgement.", client_acknowledgement_text: "I authorize the named firm to perform the listed work for the stated purpose and recipient. Separate tax-information consent may still be required.", current: present ? { ...grant, source: acknowledged ? "client_room_acknowledged" : "partner_recorded" } : null, history: present ? [grant] : [] });

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-partner-workspace-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(m => m[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useSyncExternalStore}from'react';import{useQuery}from'@tanstack/react-query';import{api}from'@/lib/api';const subscribe=fn=>{window.addEventListener('actor',fn);return()=>window.removeEventListener('actor',fn)};const call=async(p,o={})=>{if(window.holdToken)await window.holdToken;if(o.signal?.aborted)throw new DOMException('Scope changed','AbortError');return api(p,o)};${names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>{const actor=useSyncExternalStore(subscribe,()=>window.actor);return{data:actor,isLoading:false,authReady:true,authScope:'clerk:'+actor.id+':session'}};" : name === "useFinancialCockpit" ? "export const useFinancialCockpit=(id)=>useQuery({queryKey:['financial-cockpit',id],queryFn:({signal})=>call('/application-profiles/'+id+'/financial-cockpit',{signal}),enabled:!!id,retry:false});" : `export const ${name}=()=>({data:null,isPending:false,isLoading:false,mutateAsync:async()=>({}),refetch:async()=>({})});`).join("\n")}`,
    "@/hooks/useReviewStanding": "export const useReviewStanding=()=>null;",
    "@/components/admin/LeadCockpit": "export const LeadCockpit=({response})=><div aria-label='Broker document cockpit'>Documents for {response.intake.id}<textarea aria-label='Unsent file draft'/></div>;",
    "@/components/admin/RunReviewDialog": "export const RunReviewDialog=()=>null;",
    "@/components/broker/PartnerProductionPackageTab": "export const PartnerProductionPackageTab=()=>null;",
    "@/components/file/FileTimeline": "export const FileTimeline=()=> <p>Scoped file updates</p>;",
    "@/components/application/RequestFilesDialog": "export const RequestFilesDialog=({prefill,onClose})=><section role='dialog' aria-label='Financial form request'><output>{JSON.stringify(prefill)}</output><button onClick={onClose}>Close form request</button></section>;",
    "@/components/buckets/BucketFileReviewPanel": "export const BucketFileReviewPanel=()=>null;",
    "@/lib/consoleAuth": "export const isVisualQa=false;export const visualQaUser=()=>null;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken:async()=>null});",
    "next/navigation": "import{useMemo}from'react';export const useSearchParams=()=>useMemo(()=>new URLSearchParams(location.search),[]);export const usePathname=()=>location.pathname;export const useRouter=()=>({push:()=>{},replace:()=>{}});",
    "next/link": "export default function Link({href,children,...p}){return <a href={href} {...p}>{children}</a>}",
    "next/dynamic": "import React,{lazy,Suspense}from'react';export default loader=>{const C=lazy(async()=>{const x=await loader();return typeof x==='function'?{default:x}:x});return p=><Suspense fallback={null}><C {...p}/></Suspense>};",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useMemo,useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Page from'@/app/broker/ai-underwriter-leads/page';import{PartnerWorkspaceNav}from'@/components/broker/workspace/PartnerWorkspaceNav';import{PartnerEarningsView}from'@/components/broker/workspace/PartnerEarningsView';import{PartnerTeamView}from'@/components/broker/workspace/PartnerTeamView';import Clients from'@/app/broker/clients/page';import{ClientPartnerAuthority}from'@/components/broker/workspace/ClientPartnerAuthority';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{harborCockpit,harborPlanSummary}from'./src/lib/__tests__/fixtures/financialsOverviewFixture';import{workspaceFinancial}from'./tests/fixtures/fileWorkspaceNavigation';import{referenceWorkspace}from'./src/lib/__tests__/fixtures/earningsPlanReferencePlan';import'@/app/globals.css';import'@/app/app-extras.css';window.cockpit=structuredClone(harborCockpit());window.cockpit.profile_id='profile-Alpha';window.cockpit.debt.service.currency='USD';window.summary=harborPlanSummary();window.makeFinancial=kind=>{const f=workspaceFinancial(kind);f.body={header:{business_name:'Alpha Holdings'},sections:{figures:{amount:'1000'}}};f.schema={schema_version:'test',kind,header:[{key:'business_name',label:'Business name',input:'text'}],sections:[{key:'figures',label:kind==='p_and_l'?'Income':'Assets',role:kind==='p_and_l'?'income':'asset',rows:[{key:'amount',label:kind==='p_and_l'?'Gross revenue':'Cash in bank',addback:false,contra:false,owner_comp:false,hint:null}],subtotal:{key:'subtotal',label:'Subtotal'}}],computed:[],collects_ssn:false};return f;};window.makePlan=()=>referenceWorkspace();function App(){const[actor,setActor]=useState(window.actor);const client=useMemo(()=>new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}}),[actor.id,actor.role]);const change=next=>{window.actor=next;setActor(next);window.dispatchEvent(new Event('actor'))};const scope=actor.id+':'+actor.role+':'+actor.referral_partner_company_id+':'+actor.referral_partner_company_admin;return <QueryClientProvider client={client}><ConfirmationProvider><main style={{padding:16,maxWidth:1440,margin:'auto'}}><div data-audit-tools><button onClick={()=>change({...actor,id:actor.id==='partner-one'?'partner-two':'partner-one'})}>Switch audit account</button><button onClick={()=>change({...actor,role:actor.role==='dealer_partner'?'client':'dealer_partner'})}>Switch audit role</button><button onClick={()=>change({...actor,referral_partner_company_id:actor.referral_partner_company_id==='firm-one'?'firm-two':'firm-one'})}>Switch audit firm</button><button onClick={()=>change({...actor,referral_partner_company_admin:!actor.referral_partner_company_admin})}>Switch audit administrator</button></div><div key={scope}>{location.pathname.startsWith("/broker/") && <PartnerWorkspaceNav/>}{location.pathname.includes('/client-authority')?<ClientPartnerAuthority token='synthetic-room' passcode='123456' clientName='Morgan Owner'/>:location.pathname.includes('/earnings')?<PartnerEarningsView/>:location.pathname.includes('/team')?<PartnerTeamView/>:location.pathname.includes('/clients')?<Clients/>:<Page/>}</div></main></ConfirmationProvider></QueryClientProvider>};createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@/app/globals.css": path.join(directory, "globals.css"), "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css", ".woff2": "dataurl" }, logLevel: "silent", plugins: [{ name: "partner-test-mocks", setup(build: { onResolve: (o: {filter: RegExp}, cb: (a: {path: string}) => unknown) => void; onLoad: (o: {filter: RegExp; namespace: string}, cb: (a: {path: string}) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "mock" } : undefined); build.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Request = { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> | null };
async function fixture(page: Page, options: { route?: string; role?: string; admin?: boolean; authorized?: boolean; agreement?: boolean; handler?: (r: Request) => Promise<{ status?: number; body: unknown } | undefined> } = {}) {
  const requests: Request[] = [], errors: string[] = []; const financials = new Map<string, Record<string, unknown>>(); let plan: Record<string, unknown> | null = null; let access = options.authorized ?? false; let acknowledged = false;
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><meta name=viewport content=width=device-width><link rel=stylesheet href=/app.css><div id=root></div><script>window.actor={id:'partner-one',role:${JSON.stringify(options.role ?? 'dealer_partner')},referral_partner_company_id:${JSON.stringify(options.role === 'broker' ? null : 'firm-one')},referral_partner_company_admin:true,name:'Pat Partner',email:'partner@example.test'};</script><script src=/app.js></script>` });
    const r: Request = { method: req.method(), path: url.pathname.slice(7), query: url.searchParams, body: req.postData() ? req.postDataJSON() : null }; requests.push(r);
    const custom = await options.handler?.(r); if (custom) return route.fulfill({ status: custom.status ?? 200, json: custom.body });
    const json = (body: unknown) => route.fulfill({ json: body });
    if (r.path === "/partner-workspace/me") return json({ company: { id: "firm-one", name: "Example CPA Firm", portal_type: "accountant" }, is_admin: options.admin ?? true, can_manage_team: options.admin ?? true, can_manage_compensation: false });
    if (r.path === "/partner-workspace/members") return json({ items: members });
    if (r.path === "/broker/ai-underwriter-leads/programs") return json([{ program_key: "dscr", name: "DSCR Rental", variants: ["real_estate"] }, { program_key: "sba_7a", name: "SBA 7(a)", variants: ["main_street"] }]);
    if (r.path === "/partner-workspace/files") {
      const offset = Number(r.query.get("offset"));
      const status = r.query.get("status");
      const q = (r.query.get("q") ?? "").toLowerCase();
      const candidates = [row("Alpha"), row("Beta", "denied"), row("PageTwo")].map(file => ({
        id: file.id, kind: "file", reference: `FF-${file.id}`, business_name: file.business_name, profile_id: file.profile_id,
        created_at: file.created_at, document_progress: "—", status: file.status === "denied" ? "declined" : "in_review",
      }));
      const matching = candidates.filter(file => `${file.business_name} ${file.reference}`.toLowerCase().includes(q));
      const decided = matching.filter(file => file.status === "declined");
      const items = status === "decided" ? decided : offset ? matching.slice(2) : matching.slice(0, 2);
      const total = status === "decided" ? decided.length : q ? matching.length : 27;
      return json({ items, total, offset, limit: 25, counts: { all: q ? matching.length : 27, draft: 0, with_lender: 0, needs_info: 0, decided: decided.length } });
    }
    if (r.path.endsWith("/business-ein")) return json({ ein: null, conflict: false });
    if (r.path === "/partner-workspace/leads") { const offset = Number(r.query.get("offset")); return json({ items: offset ? [row("PageTwo")] : [row("Alpha"), row("Beta", "denied")], total: 27, offset, limit: 25 }); }
    if (/^\/partner-workspace\/leads\/[^/]+$/.test(r.path)) return json(row(r.path.split("/").at(-1)!));
    if (r.path === "/partner-workspace/prospects") return json({ items: [], total: 0, offset: 0, limit: 25 });
    if (r.path === "/broker/ai-underwriter-leads" && r.method === "GET") return json({ items: [{ ...row("Alpha"), outcome_status: "submitted", variant: "real_estate_dscr_v1" }], total: 1, limit: 25, offset: 0 });
    if (/^\/broker\/ai-underwriter-leads\/[^/]+$/.test(r.path)) return json(detail(r.path.split("/").at(-1)!));
    if (r.path.endsWith("/messages/seen")) return json({ ok: true });
    if (r.path.endsWith("/notes")) return json({ id: "new-note" });
    if (r.path.endsWith("/partner-authority") && !r.path.startsWith("/application-rooms")) { if (r.method === "POST") access = true; return json(authority(access, acknowledged)); }
    if (r.path.endsWith("/partner-authority/status")) return json(authority(true, acknowledged));
    if (r.path.startsWith("/application-rooms/") && r.path.endsWith("/partner-authority")) { acknowledged = r.body?.acknowledged === true; const value = authority(acknowledged, acknowledged); return json(value); }
    if (r.path.endsWith("/financial-workspace")) { const kind = r.query.get("kind") || "debt_schedule"; const value = financials.get(kind) || await page.evaluate(kind => (window as unknown as {makeFinancial:(kind:string)=>Record<string,unknown>}).makeFinancial(kind), kind); financials.set(kind, value); return json(value); }
    if (r.path.endsWith("/financial-workspace/draft")) { const kind = String(r.body?.kind); const current = financials.get(kind)!; const value = { ...current, body: r.body?.body, draft: { revision: Number(r.body?.expected_revision) + 1, base_version_id: null, updated_at: "2026-12-05T12:00:00Z", dirty: true } }; financials.set(kind, value); return json(value); }
    if (r.path.endsWith("/operating-plan/v2")) { plan ||= await page.evaluate(() => (window as unknown as {makePlan:()=>Record<string,unknown>}).makePlan()); return json(plan); }
    if (r.path.endsWith("/operating-plan/v2/draft")) { const current = plan!; plan = { ...current, body: r.body?.body, draft: { ...(current.draft as Record<string, unknown>), revision: Number(r.body?.expected_revision) + 1, dirty: true } }; return json(plan); }
    if (r.path.endsWith("/financial-cockpit")) return json(await page.evaluate(() => (window as unknown as { cockpit: unknown }).cockpit));
    if (r.path.endsWith("/operating-plan/summary")) return json(await page.evaluate(() => (window as unknown as { summary: unknown }).summary));
    if (r.path.endsWith("/room/access")) return json({ profile_id: "profile-Alpha", room_available: true, room_url: `${ORIGIN}/buckets/request/synthetic`, recipient_email: "alpha@example.test", client_has_signed_in: false, can_resend: true, can_reissue: true, expires_at: "2027-01-01T12:00:00Z", unavailable_reason: null });
    if (r.path.endsWith("/room/reissue")) return json({ room_url: `${ORIGIN}/buckets/request/new-room`, room_code: "654321", replayed: false, expires_at: "2027-01-01T12:00:00Z", message: "New secure access created without sending." });
    if (r.path.endsWith("/room/reminders") || r.path.endsWith("/room/pin/rotate")) return json({ overall_status: "created" });
    if (r.path.startsWith("/partner-workspace/earnings")) return json({ items: [{ id: null, intake_id: "Alpha", business_name: "Alpha Holdings", program_key: "dscr", agreement_id: options.agreement ? "agreement" : null, agreement_status: options.agreement ? "approved" : "pending_agreement", method: options.agreement ? "percent" : null, value: options.agreement ? 1.5 : null, basis: options.agreement ? "funded_principal" : null, projected_cents: options.agreement ? 150000 : null, earned_cents: options.agreement ? 50000 : 0, paid_cents: options.agreement ? 25000 : 0, outstanding_cents: options.agreement ? 25000 : 0, requires_review: !options.agreement, expected_version: 1, beneficiary_company_id: "firm-one", origin_user_id: "partner-one", ledger: [] }], total: 1, offset: 0, limit: 25, summary: { projected_cents: options.agreement ? 150000 : null, known_projected_cents: options.agreement ? 150000 : 0, unknown_count: options.agreement ? 0 : 1, earned_cents: options.agreement ? 50000 : 0, paid_cents: options.agreement ? 25000 : 0, outstanding_cents: options.agreement ? 25000 : 0, currency: "USD" }, agreements: options.agreement ? [{ id: "agreement", company_id: "firm-one", program_key: "dscr", method: "percent", value: 1.5, basis: "funded_principal", effective_from: "2026-12-01" }] : [] });
    throw Error(`Unexpected synthetic partner API ${r.method} ${r.path}`);
  });
  await page.goto(ORIGIN + (options.route ?? "/broker/ai-underwriter-leads"));
  return { requests, errors };
}

async function openManagement(page: Page) {
  await page.getByRole("button", { name: "File actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Manage files and prospects", exact: true }).click();
}

async function openAlpha(page: Page) { await openManagement(page); await page.getByRole("button", { name: "Open Alpha Holdings", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Alpha Holdings", exact: true })).toBeVisible(); }

test("My files uses server search and pagination and keeps management filters and board available", async ({ page }, info) => {
  const f = await fixture(page); await expect(page.getByRole("button", { name: "Alpha Holdings", exact: true })).toBeVisible();
  await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`files-${info.project.name}.png`) });
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(page.getByRole("button", { name: "PageTwo Holdings", exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Decided 1" }).check();
  await page.getByRole("searchbox", { name: "Search files", exact: true }).fill("Beta");
  await expect(page.getByRole("button", { name: "Beta Holdings", exact: true })).toBeVisible();
  await expect.poll(() => f.requests.filter(r => r.path === "/partner-workspace/files").at(-1)?.query.toString())
    .toBe("q=Beta&status=decided&offset=0&limit=25");
  await openManagement(page);
  await page.getByLabel("File status", { exact: true }).selectOption("denied"); await page.getByLabel("Search partner files").fill("Morgan"); await page.getByLabel("File program", { exact: true }).selectOption("dscr"); await page.getByLabel("File assigned to").selectOption("partner-two"); await page.getByLabel("File follow-up filter").selectOption("due"); await page.getByLabel("Sort partner files").selectOption("follow_up");
  await expect.poll(() => f.requests.filter(r => r.path === "/partner-workspace/leads").at(-1)?.query.toString()).toContain("sort=follow_up"); const last = f.requests.filter(r => r.path === "/partner-workspace/leads").at(-1)!; expect(Object.fromEntries(last.query)).toMatchObject({ status: "denied", q: "Morgan", offset: "0", program_key: "dscr", assignee_id: "partner-two", follow_up: "due" });
  await page.getByRole("button", { name: "Show board", exact: true }).click(); await expect(page.getByText("board shows this page")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(f.errors).toEqual([]);
});

test("late file A detail cannot replace file B after close/reopen", async ({ page }) => {
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
  const f = await fixture(page, { handler: async r => { if (r.path === "/broker/ai-underwriter-leads/Alpha") { await held; return { body: detail("Alpha") }; } } });
  await openManagement(page); await page.getByRole("button", { name: "Open Alpha Holdings", exact: true }).click(); await expect(page.getByText("Loading lead…")).toBeVisible(); await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open Beta Holdings", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Beta Holdings", exact: true })).toBeVisible(); release(); await page.waitForTimeout(100);
  await expect(page.getByRole("dialog", { name: "Beta Holdings", exact: true })).toBeVisible(); await expect(page.getByRole("dialog", { name: "Alpha Holdings", exact: true })).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("posting a team note keeps Messages active and uses the displayed file", async ({ page }) => {
  const f = await fixture(page, { authorized: true }); await openAlpha(page); await page.getByRole("tab", { name: "Messages", exact: true }).click(); await page.getByPlaceholder(/Write a message/).fill("Synthetic team note"); await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect.poll(() => f.requests.filter(r => r.method === "POST" && r.path.endsWith("/notes")).length).toBe(1); await expect(page.getByRole("tab", { name: "Messages", exact: true })).toHaveAttribute("aria-selected", "true"); expect(f.requests.find(r => r.path.endsWith("/notes"))?.path).toBe("/broker/ai-underwriter-leads/Alpha/notes"); expect(f.errors).toEqual([]);
});

test("quick capture saves an incomplete prospect without room or invitation creation", async ({ page }) => {
  let post: Request | undefined; const f = await fixture(page, { handler: async r => { if (r.path === "/partner-workspace/prospects" && r.method === "POST") { post = r; return { body: { id: "prospect-one", ...r.body, expected_version: 1 } }; } } });
  await openManagement(page); await page.getByRole("button", { name: "Capture prospect", exact: true }).click(); await page.getByLabel("Prospect client name").fill("Morgan Tax Client"); await page.getByRole("button", { name: "Save prospect", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Capture a prospect", exact: true })).toHaveCount(0);
  expect(post?.body).toMatchObject({ contact_name: "Morgan Tax Client", email: null, phone: null }); expect(post?.body?.idempotency_key).toMatch(/^[0-9a-f-]{36}$/); expect(f.requests.some(r => r.method === "POST" && /room|reminder|ai-underwriter-leads$/.test(r.path))).toBe(false); expect(f.errors).toEqual([]);
});

test("client edits use the exact row version and retain the draft on conflict", async ({ page }) => {
  const f = await fixture(page, { handler: async r => r.method === "PATCH" ? { status: 409, body: { detail: "This client file changed. Refresh before saving." } } : undefined });
  await openManagement(page); await page.getByRole("button", { name: "Manage Alpha Holdings", exact: true }).click(); await page.getByLabel("Client contact name").fill("Morgan Corrected"); await page.getByLabel("File follow-up date").fill("2026-12-10"); await page.getByLabel("Reason for file change").fill("Client corrected contact details"); await page.getByRole("button", { name: "Save changes", exact: true }).click(); await expect(page.getByText("This client file changed. Refresh before saving.")).toBeVisible(); await expect(page.getByLabel("Client contact name")).toHaveValue("Morgan Corrected"); expect(f.requests.find(r => r.method === "PATCH")?.body).toMatchObject({ expected_version: 3, contact_name: "Morgan Corrected", follow_up_on: "2026-12-10" }); expect(f.errors).toEqual([]);
});

test("authority is explicitly partner-recorded before canonical financials become visible", async ({ page }, info) => {
  const f = await fixture(page); await openAlpha(page); await page.getByRole("tab", { name: "Financials", exact: true }).click(); await expect(page.getByText("Authorization evidence needed", { exact: true })).toBeVisible(); expect(f.requests.some(r => r.path.endsWith("/financial-cockpit"))).toBe(false);
  await page.getByRole("button", { name: "Record client authorization evidence", exact: true }).click(); await page.getByLabel("Client authorization reference").fill("Client signed authorization dated 2026-12-04, retained in firm records #A17"); await page.getByLabel("I am recording existing client authorization", { exact: false }).check(); await page.getByRole("button", { name: "Save evidence record", exact: true }).click();
  await expect(page.getByText("Partner-recorded evidence · room acknowledgement pending", { exact: true })).toBeVisible(); await expect(page.getByRole("region", { name: "DSCR comparison", exact: true })).toBeVisible(); await expect.poll(() => f.requests.filter(r => r.path.endsWith("/financial-cockpit")).length).toBeGreaterThan(0); const post = f.requests.find(r => r.method === "POST" && r.path.endsWith("/partner-authority")); expect(post?.body).toMatchObject({ authority_attested: true, recipient: "Qualified Commercial" }); expect(post?.body).not.toHaveProperty("client_acknowledged");
  await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`financials-${info.project.name}.png`) }); expect(f.errors).toEqual([]);
});

test("room recovery exposes only a new PIN and never sends without an explicit invitation", async ({ page }, info) => {
  const f = await fixture(page); await openAlpha(page); await page.getByRole("button", { name: "Replace client secure access", exact: true }).click(); const d = page.getByRole("dialog", { name: "Replace secure-room access", exact: true }); await d.getByLabel("Replace previous access for this client.", { exact: true }).check(); await d.getByRole("button", { name: "Create new secure access", exact: true }).click(); await expect(page.getByLabel("New client room PIN", { exact: true })).toHaveValue("654321"); expect(f.requests.filter(r => r.path.endsWith("/room/reminders"))).toHaveLength(0); await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`room-recovery-${info.project.name}.png`) }); await d.getByRole("button", { name: "Close", exact: true }).first().click();
  await page.getByRole("button", { name: "Send client room invitation", exact: true }).click(); await page.getByLabel("Send this invitation to the displayed recipient.", { exact: true }).check(); await page.getByRole("button", { name: "Send invitation", exact: true }).click(); await expect.poll(() => f.requests.filter(r => r.path.endsWith("/room/reminders")).length).toBe(1); expect(f.requests.find(r => r.path.endsWith("/room/reminders"))?.body).toMatchObject({ recipient_email: "alpha@example.test", purpose: "invitation", email_room_link: true, sms_reminder: false }); expect(f.errors).toEqual([]);
});

test("client acknowledgement requires an explicit decision and supports revocation", async ({ page }, info) => {
  const f = await fixture(page, { route: "/client-authority" }); await expect(page.getByText("Example CPA Firm", { exact: true })).toBeVisible(); await expect(page.getByRole("checkbox")).not.toBeChecked(); await expect(page.getByText(authority(true).client_acknowledgement_text, { exact: true })).toBeVisible(); await page.getByRole("region", { name: "Partner authorization", exact: true }).screenshot({ path: info.outputPath(`client-authority-${info.project.name}.png`) }); await page.getByRole("button", { name: "Confirm authorization", exact: true }).click(); expect(f.requests.filter(r => r.path.endsWith("/partner-authority") && r.method === "POST")).toHaveLength(0); await page.getByRole("checkbox").check(); await page.getByRole("button", { name: "Confirm authorization", exact: true }).click(); await expect(page.getByText("Room acknowledgement recorded", { exact: true }).last()).toBeVisible(); await page.getByRole("button", { name: "Revoke authorization", exact: true }).click(); await expect(page.getByText("Your authorization has been declined or revoked.")).toBeVisible(); expect(f.requests.filter(r => r.path.endsWith("/partner-authority") && r.method === "POST").map(r => r.body?.acknowledged)).toEqual([true, false]); expect(f.errors).toEqual([]);
});

test("missing compensation agreement never invents a projected payout", async ({ page }, info) => {
  const f = await fixture(page, { route: "/broker/earnings" }); await expect(page.getByText(/A verified signed compensation agreement is required/)).toBeVisible(); await expect(page.getByRole("cell", { name: "Terms not configured", exact: true })).toBeVisible(); await expect(page.getByRole("cell", { name: "—", exact: true })).toBeVisible(); await expect(page.getByText("4%", { exact: true })).toHaveCount(0); await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`earnings-agreement-required-${info.project.name}.png`) }); expect(f.errors).toEqual([]);
});

test("signed partner agreement shows its rate and separate projected, earned and paid amounts", async ({ page }, info) => {
  const f = await fixture(page, { route: "/broker/earnings", agreement: true }); await expect(page.getByRole("cell", { name: /1.5%/ })).toBeVisible(); await expect(page.getByRole("cell", { name: "$1,500.00", exact: true })).toBeVisible(); await expect(page.getByRole("cell", { name: "$500.00", exact: true })).toBeVisible(); await expect(page.getByRole("cell", { name: "$250.00", exact: true })).toBeVisible(); await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`earnings-${info.project.name}.png`) }); expect(f.errors).toEqual([]);
});

test("non-admin members cannot invite or deactivate teammates", async ({ page }) => {
  const f = await fixture(page, { route: "/broker/team", admin: false }); await expect(page.getByText("Casey Partner", { exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Invite team member", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: /Deactivate/ })).toHaveCount(0); expect(f.requests.some(r => r.method !== "GET")).toBe(false); expect(f.errors).toEqual([]);
});

test("account and role changes close private dialogs and suppress late saves", async ({ page }) => {
  const f = await fixture(page); await openManagement(page); await page.getByRole("button", { name: "Manage Alpha Holdings", exact: true }).click(); await page.getByLabel("Reason for file change").fill("Synthetic pending correction"); await page.evaluate(() => { (window as unknown as {holdToken: Promise<void>}).holdToken = new Promise(() => {}); }); await page.getByRole("button", { name: "Save changes", exact: true }).click(); await page.getByRole("button", { name: "Switch audit account", exact: true }).evaluate((button: HTMLButtonElement) => button.click()); await expect(page.getByRole("dialog")).toHaveCount(0); expect(f.requests.filter(r => r.method === "PATCH")).toHaveLength(0); await page.getByRole("button", { name: "Switch audit role", exact: true }).click(); await expect(page.getByText("This page is only available to referral partner accounts.")).toBeVisible(); await expect(page.getByText("Alpha Holdings", { exact: true })).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("a complete client file is created from an active program without automatic invitation delivery", async ({ page }) => {
  const f = await fixture(page, { handler: async r => r.path === "/broker/ai-underwriter-leads" && r.method === "POST" ? { body: { ...detail("Created"), upload_url: `${ORIGIN}/buckets/request/synthetic` } } : undefined });
  await openManagement(page); await page.getByRole("button", { name: "Start a lead", exact: true }).click(); const d = page.getByRole("dialog", { name: "Start a referral file", exact: true }); await d.getByLabel("Program", { exact: true }).selectOption("dscr");
  for (const [label, value] of [["Client full name", "Morgan Audit"], ["Client email", "morgan@example.test"], ["Client mobile", "9735550148"], ["Property address", "123 Main St, Newark, NJ 07102"], ["Six-digit room PIN", "123456"], ["Confirm room PIN", "123456"]]) await d.getByLabel(label, { exact: true }).fill(value);
  await d.getByRole("button", { name: "Create file", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Referral file created", exact: true })).toBeVisible();
  const post = f.requests.find(r => r.method === "POST" && r.path === "/broker/ai-underwriter-leads"); expect(post?.body).toMatchObject({ program_key: "dscr", variant: "real_estate", invitation_channels: [], notify_client: false }); expect(post?.body).not.toHaveProperty("broker_user_id"); expect(f.errors).toEqual([]);
});

test("authorized partners prepare real P&L, balance and earnings forms without QC review controls", async ({ page }, info) => {
  let revoked = false;
  const f = await fixture(page, { authorized: true, handler: async r => r.path.endsWith("/partner-authority") && r.method === "GET" && revoked ? { body: authority(false) } : undefined });
  await openAlpha(page); await page.getByRole("tab", { name: "Financials", exact: true }).click(); await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  await page.getByRole("button", { name: "Open Profit and loss form", exact: true }).click(); let d = page.getByRole("dialog", { name: "Financial workspace", exact: true }); await expect(d.getByLabel("Gross revenue", { exact: true })).toBeVisible(); await d.getByLabel("Gross revenue", { exact: true }).fill("125000"); await d.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect.poll(() => f.requests.filter(r => r.path.endsWith("/financial-workspace/draft") && r.body?.kind === "p_and_l").length).toBe(1);
  await page.getByRole("button", { name: "Open Balance sheet form", exact: true }).click(); d = page.getByRole("dialog", { name: "Financial workspace", exact: true }); await d.getByLabel("Cash in bank", { exact: true }).fill("24000"); await d.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect.poll(() => f.requests.filter(r => r.path.endsWith("/financial-workspace/draft") && r.body?.kind === "balance_sheet").length).toBe(1);
  await page.getByRole("button", { name: "Open Operating expenses and earnings plan form", exact: true }).click(); const plan = page.getByRole("dialog", { name: "Earnings plan", exact: true }); await expect(plan.getByText("Partner preparation", { exact: true })).toBeVisible(); await plan.getByRole("button", { name: /3\s+Plan changes/ }).click(); const start = plan.getByRole("combobox", { name: "Plan start", exact: true }); const nextStart = await start.locator("option").evaluateAll(options => (options as HTMLOptionElement[]).find(option => !option.selected && option.value)?.value); await start.selectOption(nextStart!);
  await plan.getByRole("button", { name: /4\s+Review and save/ }).click(); await expect(plan.getByRole("button", { name: /Approve|Reject|Set goal|Save goal/ })).toHaveCount(0); await page.screenshot({ style: "[data-audit-tools]{display:none!important}", path: info.outputPath(`earnings-form-${info.project.name}.png`) }); await plan.getByRole("button", { name: "Close", exact: true }).first().click(); await expect.poll(() => f.requests.filter(r => r.path.endsWith("/operating-plan/v2/draft")).length).toBeGreaterThan(0);
  expect(f.requests.some(r => /operating-plan\/(review|goal)$/.test(r.path))).toBe(false);
  revoked = true; await page.getByRole("button", { name: "Refresh client authorization", exact: true }).click(); await expect(page.getByText("Authorization evidence needed", { exact: true })).toBeVisible(); await expect(page.getByRole("region", { name: "DSCR comparison", exact: true })).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("legacy real-estate originators retain their own file and pipeline routes without firm APIs", async ({ page }) => {
  const f = await fixture(page, { role: "broker" }); await expect(page.getByRole("heading", { name: "My referral files", exact: true })).toBeVisible(); await expect(page.getByRole("link", { name: "My pipeline", exact: true })).toHaveAttribute("href", "/pipeline"); await expect(page.getByRole("link", { name: "My payments", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "New file", exact: true })).toBeVisible(); expect(f.requests.some(r => r.path.startsWith("/partner-workspace"))).toBe(false); expect(f.requests.some(r => r.path === "/broker/ai-underwriter-leads")).toBe(true); expect(f.errors).toEqual([]);
});

test("same-account firm and administrator changes discard private editors and pending writes", async ({ page }) => {
  const f = await fixture(page); await openManagement(page); await page.getByRole("button", { name: "Manage Alpha Holdings", exact: true }).click(); await page.getByLabel("Reason for file change").fill("Pending firm transfer test"); await page.evaluate(() => { (window as unknown as {holdToken:Promise<void>;releaseToken:()=>void}).holdToken = new Promise(resolve => { (window as unknown as {releaseToken:()=>void}).releaseToken = resolve; }); }); await page.getByRole("button", { name: "Save changes", exact: true }).click(); await page.getByRole("button", { name: "Switch audit firm", exact: true }).evaluate((button:HTMLButtonElement) => button.click()); await expect(page.getByRole("dialog")).toHaveCount(0); expect(f.requests.filter(r => r.method === "PATCH")).toHaveLength(0); await page.evaluate(() => { (window as unknown as {releaseToken:()=>void}).releaseToken(); delete (window as unknown as {holdToken?:Promise<void>}).holdToken; }); await openManagement(page); await page.getByRole("button", { name: "Manage Alpha Holdings", exact: true }).click(); await page.getByLabel("Client contact name").fill("Private unsaved correction"); await page.getByRole("button", { name: "Switch audit administrator", exact: true }).evaluate((button:HTMLButtonElement) => button.click()); await expect(page.getByRole("dialog")).toHaveCount(0); expect(f.requests.filter(r => r.method === "PATCH")).toHaveLength(0); expect(f.errors).toEqual([]);
});

function exportedEarningsPage(offset: number, total = 205, limit = 100) {
  return { items: Array.from({ length: Math.min(limit, total - offset) }, (_, index) => ({ id: `payable-${offset + index}`, intake_id: `export-intake-${offset + index}`, business_name: `Export business ${offset + index}`, program_key: "dscr", agreement_id: "agreement", agreement_status: "approved", method: "percent", value: 1.5, basis: "funded_principal", projected_cents: 10000, earned_cents: 5000, paid_cents: 2500, outstanding_cents: 2500, requires_review: false, expected_version: 1, beneficiary_company_id: "firm-one", origin_user_id: "partner-one", ledger: [] })), total, offset, limit, summary: { projected_cents: total * 10000, known_projected_cents: total * 10000, unknown_count: 0, earned_cents: total * 5000, paid_cents: total * 2500, outstanding_cents: total * 2500, currency: "USD" }, agreements: [{ id: "agreement", company_id: "firm-one", program_key: "dscr", method: "percent", value: 1.5, basis: "funded_principal", effective_from: "2026-12-01" }] };
}

test("earnings statement downloads every page and preserves complete server totals", async ({ page }) => {
  const f = await fixture(page, { route: "/broker/earnings", handler: async r => r.path === "/partner-workspace/earnings/statement" ? { body: exportedEarningsPage(Number(r.query.get("offset"))) } : undefined });
  await expect(page.getByRole("button", { name: "Download partner earnings statement", exact: true })).toBeEnabled();
  const downloading = page.waitForEvent("download"); await page.getByRole("button", { name: "Download partner earnings statement", exact: true }).click(); const download = await downloading;
  expect(download.suggestedFilename()).toBe("partner-earnings-statement.json"); const saved = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(saved.items).toHaveLength(205); expect(saved.total).toBe(205); expect(saved.limit).toBe(205); expect(saved.items[0].intake_id).toBe("export-intake-0"); expect(saved.items.at(-1).intake_id).toBe("export-intake-204"); expect(saved.summary).toEqual(exportedEarningsPage(0).summary);
  expect(f.requests.filter(r => r.path === "/partner-workspace/earnings/statement").map(r => Object.fromEntries(r.query))).toEqual([{ offset: "0", limit: "100" }, { offset: "100", limit: "100" }, { offset: "200", limit: "100" }]); expect(f.errors).toEqual([]);
});

test("earnings statement never downloads a partial first page when the next page fails", async ({ page }) => {
  let downloads = 0; page.on("download", () => { downloads += 1; });
  const f = await fixture(page, { route: "/broker/earnings", handler: async r => r.path === "/partner-workspace/earnings/statement" ? Number(r.query.get("offset")) ? { status: 400, body: { detail: "The next earnings page could not be loaded." } } : { body: exportedEarningsPage(0) } : undefined });
  await page.getByRole("button", { name: "Download partner earnings statement", exact: true }).click(); await expect(page.getByText("The next earnings page could not be loaded.", { exact: false })).toBeVisible(); await expect(page.getByRole("button", { name: "Download partner earnings statement", exact: true })).toBeEnabled(); expect(downloads).toBe(0); expect(f.requests.filter(r => r.path === "/partner-workspace/earnings/statement").map(r => r.query.get("offset"))).toEqual(["0", "100"]); expect(f.errors).toEqual([]);
});

test("an account change during statement collection cancels the old download", async ({ page }) => {
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; }); let downloads = 0; page.on("download", () => { downloads += 1; });
  const f = await fixture(page, { route: "/broker/earnings", handler: async r => { if (r.path !== "/partner-workspace/earnings/statement") return; const offset = Number(r.query.get("offset")); if (offset) await held; return { body: exportedEarningsPage(offset) }; } });
  await page.getByRole("button", { name: "Download partner earnings statement", exact: true }).click(); await expect.poll(() => f.requests.some(r => r.path === "/partner-workspace/earnings/statement" && r.query.get("offset") === "100")).toBe(true); await page.getByRole("button", { name: "Switch audit account", exact: true }).click(); release(); await page.waitForTimeout(100); expect(downloads).toBe(0); expect(f.requests.filter(r => r.path === "/partner-workspace/earnings/statement").map(r => r.query.get("offset"))).toEqual(["0", "100"]); expect(f.errors).toEqual([]);
});
