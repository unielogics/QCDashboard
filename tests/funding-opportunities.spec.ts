import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Real Files/Pipeline pages, signal cells, scoped query hook and drawer. Only
// navigation, sign-in and unrelated services are stand-ins; all data is fictional.
const BASE = "http://opportunity.test";
let script: Buffer, css: Buffer, globalCss: Buffer, extrasCss: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-funding-opportunities-"));
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const special: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "export function useCurrentUser(){const scope=window.fixtureScope;const query=useQuery({queryKey:['auth-me',scope],queryFn:()=>call('/auth/me'),retry:false});return{...query,authReady:Boolean(scope)&&Boolean(query.data)&&!query.isError,authScope:scope};}",
    useUnifiedOperatorFiles: "export function useUnifiedOperatorFiles(){return useQuery({queryKey:['operator-files',window.fixtureScope],queryFn:()=>call('/operator-files?limit=500'),retry:false});}",
    useIntakeCommunicationUnreadBatch: "export const useIntakeCommunicationUnreadBatch=()=>({data:{items:[]},isPending:false});",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery}from'@tanstack/react-query';import{api}from'@/lib/api';const call=(url,opts)=>api(url,{...opts,authToken:window.fixtureScope});${names.map(name => special[name] || `export const ${name}=()=>({data:undefined,isLoading:false,isPending:false,mutateAsync:async()=>({}),refetch:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "const getToken=async()=>window.fixtureScope;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken});export const visualQaUser=()=>null;export const isVisualQa=false;export const VISUAL_QA_USER_KEY='qa';export const VISUAL_QA_USER_COOKIE='qa';",
    "next/navigation": "let search,params;const router={push:url=>window.__navigations.push(url),replace:url=>window.__navigations.push(url),refresh:()=>{}};export const useRouter=()=>router;export const usePathname=()=>location.pathname;export const useSearchParams=()=>{if(search!==location.search){search=location.search;params=new URLSearchParams(search)}return params};",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "@/components/admin/AIReviewProvider": "export const useAIReview=()=>({requestReview:async()=>({})});",
    "@/components/file/LeadDetailPanel": "export const ConfirmDeleteLeadModal=()=>null;export const Stat=({title,value})=><div>{title} {value}</div>;",
    "@/components/file/CreateLeadModal": "export const CreateLeadModal=()=>null;",
    "./components/SmartIntakeModal": "export const SmartIntakeModal=()=>null;",
    "./components/ClientFilePipeline": "export const ClientFilePipeline=()=> <p>Your client pipeline</p>;",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
    import Files from '@/app/admin/ai-underwriter-leads/page';import Pipeline from '@/app/pipeline/page';
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});window.fixtureScope='staff-a';window.__navigations=[];
    function App(){const[account,setAccount]=useState('staff-a');window.fixtureScope=account;window.fixtureSwitchAccount=()=>setAccount('staff-b');window.fixtureRefetch=()=>client.invalidateQueries({queryKey:['funding-opportunity']});
      return <QueryClientProvider client={client}><main className='content content--wide'>{location.pathname==='/pipeline'?<Pipeline/>:<Files/>}</main></QueryClientProvider>}
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(BASE) }, loader: { ".module.css": "local-css" }, plugins: [{ name: "fixture-services", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [globalCss, extrasCss] = await Promise.all([readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css"))]);
});

const at = "2026-12-02T15:00:00Z";
const financialMetrics = (id: string): Record<string, unknown> => ({
  monthly_responsibility: id === "yellow" ? 6400 : 18750, monthly_responsibility_complete: true,
  total_debt_balance: id === "yellow" ? 80000 : 310000, total_debt_balance_complete: true,
  debt_totals_currency: "USD", debt_totals_basis: "accepted_debt_schedule", debt_totals_reason: null,
  ebitda_annual: id === "yellow" ? null : 180000, earnings_annual: id === "yellow" ? 120000 : 180000,
  earnings_kind: id === "yellow" ? "tax_estimate" : "profit_and_loss", earnings_label: id === "yellow" ? "Tax-derived earnings estimate" : "Reviewed P&L EBITDA",
  currency: "USD", dscr: id === "yellow" ? 1.1 : 1.35, source_signature: id === "yellow" ? null : "reviewed-source",
  monthly_debt_service: 11111, estimated_debt_balance: 999999,
});
const signal = (id: string, state = "opportunity") => ({ profile_id: `profile-${id}`, revision: 1, state, label: state === "opportunity" ? "Opportunity identified" : state === "improving" ? "Improving" : "Check pending", reason: state === "improving" ? "Tax estimate improved; a reconciled P&L is still needed." : state === "pending" ? "Financial changes are queued for a new check." : "Reviewed earnings and lower debt payments support a funding review.", as_of: at, is_new: state === "opportunity", reviewed_at: null, metrics: financialMetrics(id), changes: state === "opportunity" ? [{ metric: "dscr", label: "DSCR", before: 1.05, after: 1.35, delta: 0.3, unit: "x", comparable: true }, { metric: "ebitda_annual", label: "Annual EBITDA", before: 120000, after: 180000, delta: 60000, unit: "currency/year", comparable: true }] : [] });
const lead = (id: string, name: string, state?: string) => ({ id, variant: "main_street_v1", bucket_id: `bucket-${id}`, bucket_name: `${name} room`, full_name: "Fictional Owner", email: "owner@example.test", business_name: name, phone: "+17025550101", status: "reviewed", outcome_status: "submitted", underwriting_status: "in_underwriting", workspace_state: "active", preferred_language: "en", booking_recommended: false, call_booked: false, file_count: 4, missing_required_count: 0, requested_loan_amount: 250000, created_at: at, updated_at: at, archived_at: null, funding_opportunity: state ? signal(id, state) : null });
const feeProjection = (basis = 250000) => ({source:"deal_budget",budget_revision:7,currency:"USD",amount_basis:"requested_amount",basis_amount:basis,pricing_loan_amount:basis,origination_amount:basis*.04,consulting_amount:0,total_amount:basis*.04,known_subtotal:basis*.04,complete:true,origination_pricing:{row_id:"fee",method:"percent",value:4,editable:true},consulting_pricing:{row_id:null,method:"fixed",value:0,editable:true},rows:[{id:"fee",label:"QC origination",category:"origination",method:"percent",value:4,basis:"loan_amount",amount:basis*.04,enabled:true,payer:"borrower",recipient_role:"platform",applicability:"all",applies:true}]});
const leads = [lead("green", "Sample Fabrication LLC", "opportunity"), lead("yellow", "Example Therapy LLC", "improving"), lead("pending", "Sample Distribution LLC", "pending"), lead("missing", "Unscored Workshop LLC"), lead("outside", "Outside projection LLC", "opportunity")];
const unified = leads.slice(0, 4).map(row => ({ ...row, source_kind: "intake", source_id: row.id, intake_id: row.id, profile_id: `profile-${row.id}`, ref: `QC-${row.id}`, title: row.business_name, label: row.business_name, subtitle: null, client_id: null, client_name: null, vertical: "main_street", vertical_label: "Main Street", origin: "console", origin_label: "House desk", stage: { key: "in_underwriting", label: "In underwriting", index: 2, total: 5, family: "working" }, amount: 250000, pipeline_status: "in_underwriting", health: "On track", health_tone: "ok", coverage: "Complete", program_tags: [], owner_name: null, rep_name: null, dealer_name: null, bucket_id: row.bucket_id, loan_id: null, deal_id: null, dealer_id: null, source_url: null, document_progress: { docs_uploaded: 4, docs_total: 4, signatures_uploaded: 0, signatures_total: 0, bucket_progress_label: "4 files" } }));
type State = { role: string; revoked: boolean; detailReads: number; listReads: number; feeReads: string[]; filters: string[]; writes: Array<{ path: string; body: unknown }>; conflict: boolean; refreshed: boolean; complete: boolean; revision: number; reviewed: boolean; delay: Promise<void> | null; detailState: string | null; delayedReadsSettled: number; listDelay: Promise<void> | null };
type InlineFixture = { state?: string; metrics: Record<string, unknown> };
const capitalId = "00000000-0000-4000-8000-000000000001";
const playbookId = "00000000-0000-4000-8000-000000000002";
const alertId = "00000000-0000-4000-8000-000000000003";
const nextAlertId = "00000000-0000-4000-8000-000000000004";
const capitalIntakeId = "00000000-0000-4000-8000-000000000005";
async function open(page: Page, view: "files" | "pipeline" = "files", role = "super_admin", inline?: InlineFixture, applications: boolean | "ultraflex" = false) {
  const capital = { id: capitalId, intake_id: capitalIntakeId, revision: 7, created_at: at, received_at: at, screening: "review", screen: "review",
    status: "received", review_status: "received", email_status: "failed", business_name: "Sample Fabrication LLC", full_name: "Fictional Owner", public_page: "/working-capital" };
  const playbook = { stage: "signup", alert_id: alertId, received_at: at, email_status: "delivered", emailed_at: at, acknowledged_at: null as null | string };
  const errors: string[] = [];
  const state: State = { role, revoked: false, detailReads: 0, listReads: 0, feeReads: [], filters: [], writes: [], conflict: false, refreshed: false, complete: false, revision: 1, reviewed: false, delay: null, detailState: null, delayedReadsSettled: 0, listDelay: null };
  page.on("pageerror", error => errors.push(error.message));
  const detail = (id: string) => {
    const base = signal(id, id === "yellow" ? "improving" : "opportunity");
    const summary = { ...base, revision: state.revision, reviewed_at: state.reviewed ? at : null, is_new: !state.reviewed, ...(state.refreshed && !state.complete ? { state: "pending", label: "Check pending", reason: "A new funding check is queued." } : {}), ...(state.detailState ? { state: state.detailState, label: state.detailState } : {}) };
    const metrics = { dscr: 1.35, ebitda_annual: id === "yellow" ? null : 180000, earnings_annual: 180000, annual_debt_service: 133333, monthly_debt_service: 11111, annual_shortfall: 0, earnings_kind: id === "yellow" ? "tax_estimate" : "profit_and_loss", earnings_label: id === "yellow" ? "Tax-derived earnings estimate" : "Reviewed P&L EBITDA", currency: "USD", basis: "accrual", period: "Jan–Nov 2026", source_refs: [{ file_id: "fictional-file", file_name: id === "yellow" ? "Example tax return.pdf" : "Reviewed financial statement.pdf", pages: [1, 2], period_start: "2026-01-01", period_end: "2026-11-30", currency: "USD", basis: "accrual" }] };
    const current = { id: `receipt-${state.revision}`, ...summary, state: base.state, label: base.label, reason: base.reason, evaluated_at: at, input_signature: "fixture-signature", metrics, reasons: [{ code: "source_review", message: "Review the recorded earnings basis and current debt service." }], supported_programs: ["Working capital review"] };
    return { summary, current, history: [] };
  };
  const projected = <T extends (typeof leads)[number]>(row: T) => {
    const summary = row.id === "green" && state.refreshed ? detail("green").summary : row.funding_opportunity;
    const source = applications === "ultraflex" ? {
      public_page: "/es/ultraflex", ultraflex_last_saved_at: at,
      acquisition: {
        source: row.id === "green" ? "instagram" : row.id === "yellow" ? "facebook" : "meta",
        ad_id: row.id === "green" ? "9123456789012345678" : null,
        utm_campaign: "ultraflex_retarget", utm_content: "image_b",
        evidence: "url_tagged", funnel: "ultraflex", acquired_at: at,
      },
      ultraflex_progress_stage: row.id === "green" ? "banking" : row.id === "yellow" ? "enhanced" : "submitted",
      ultraflex_completion_pct: row.id === "green" ? 40 : row.id === "yellow" ? 60 : 100,
      ultraflex_guide_source: row.id === "green" ? "application_checklist" : "loan_basics",
    } : !applications ? {} : row.id === "green"
      ? { working_capital_review: capital, public_page: capital.public_page }
      : row.id === "yellow" ? { id: playbookId, intake_id: playbookId, playbook_lead: playbook, public_page: "/funding-playbook", public_page_inferred: true }
      : {};
    return { ...row, ...source, profile_id: `profile-${row.id}`, projected_fee_economics: feeProjection(), closing_milestone:{date:"2026-01-01",source:"saved_plan",label:"Planned funding",is_actual:false,status:"planned",edit_action:"edit_plan"}, funding_opportunity: row.id === "green" && inline && summary ? { ...summary, state: inline.state || summary.state, metrics: inline.metrics } : summary };
  };
  if (applications === "ultraflex") await page.route("**/*", route => route.abort("blockedbyclient"));
  await page.route(`${BASE}/**`, async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/v1/auth/me") return json({ account_status: "active", id: request.headers().authorization === "Bearer staff-b" ? "other-user" : "desk-user", email: "desk@example.test", role: state.revoked || request.headers().authorization === "Bearer staff-b" ? "client" : state.role });
    if (pathname.endsWith("/client-follow-up")) return json({ detail: "Unavailable" }, pathname.includes(playbookId) ? 503 : 404);
    if (applications && pathname === `/api/v1/operator-files/${playbookId}/playbook-review`) {
      state.writes.push({ path: pathname, body: request.postDataJSON() });
      if (state.conflict) {
        state.conflict = false;
        playbook.alert_id = nextAlertId;
        playbook.stage = "completed";
        return json({ detail: "Activity changed" }, 409);
      }
      playbook.acknowledged_at = at;
      return json(playbook);
    }
    if (applications && pathname.startsWith(`/api/v1/admin/working-capital/reviews/${capitalId}`)) {
      if (request.method() === "PATCH") {
        state.writes.push({ path: pathname, body: request.postDataJSON() });
        capital.status = capital.review_status = "needs_information";
        capital.revision += 1;
      } else state.detailReads += 1;
      return json(capital);
    }
    if (pathname.includes("/funding-opportunities/")) {
      const id = pathname.split("/")[5]?.replace("profile-", "") || "green";
      const captured = detail(id), delayed = state.delay;
      if (request.method() === "GET") { state.detailReads += 1; if (delayed) await delayed; }
      if (state.revoked) return json({ detail: "Access revoked" }, 403);
      if (request.method() === "GET") { try { await json(captured); } finally { if (delayed) state.delayedReadsSettled += 1; } return; }
      if (request.method() === "POST") {
        state.writes.push({ path: pathname, body: request.postDataJSON() });
        if (pathname.endsWith("/review")) {
          if (state.conflict) { state.conflict = false; state.revision += 1; return json({ detail: "Signal changed" }, 409); }
          state.reviewed = true;
        } else { state.refreshed = true; }
      }
      return json(detail(id), pathname.endsWith("/refresh") ? 202 : 200);
    }
    if (pathname === "/api/v1/operator-files") { state.listReads += 1; return json({ items: unified.map(projected), rollup: { total: 4, needs_attention: 0 } }); }
    if (pathname === "/api/v1/admin/ai-underwriter-leads") {
      const filter = url.searchParams.get("opportunity_filter") || "all"; state.filters.push(filter);
      const items = leads.map(projected).filter(row => filter === "all" || (filter === "unavailable" ? !row.funding_opportunity : row.funding_opportunity?.state === filter));
      if (state.listDelay) await state.listDelay;
      return json({ items, total: items.length, limit: 20, offset: 0 });
    }
    if (pathname.endsWith("/fee-pricing")) { state.feeReads.push(pathname); return json({fee_economics:feeProjection(),projected_fee_economics:feeProjection(),default_origination_percent:4,default_program_key:null,qc_fee_cap_percent:null}); }
    if (pathname.endsWith("/program-readiness")) return json({profile_id:"profile-outside",selection_mode:"auto",selections:[],candidates:[],requirements:[],programs:[],evidence_policies:[],available_evidence_files:[],automation:{}});
    if (pathname.startsWith("/api/v1/")) return json([]);
    return route.fulfill({ contentType: "text/html", body: '<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${BASE}/${view === "files" ? "admin/ai-underwriter-leads" : "pipeline"}`);
  return { state, errors };
}
const review = (page: Page, name = "Sample Fabrication LLC") => page.getByRole("button", { name: `Review funding opportunity for ${name}`, exact: true });
const drawer = (page: Page, name = "Sample Fabrication LLC") => page.getByRole("dialog", { name: `Funding opportunity — ${name}`, exact: true });
const financials = (page: Page, name = "Sample Fabrication LLC") => page.getByLabel(`Inline financials for ${name}`, { exact: true });
const shot = (page: Page, name: string, project: string) => process.env.QC_SHOT_DIR ? page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, `${name}-${project}.png`) }) : Promise.resolve();
test("Staff can filter source separately from Pipeline origin and search an exact ad ID", async ({ page }) => {
  const { state, errors } = await open(page, "pipeline", "loan_exec", undefined, "ultraflex");
  const select = page.getByLabel("Acquisition source");
  await expect(page.getByText("Sample Fabrication LLC", { exact: true })).toBeVisible();
  await select.selectOption("instagram");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("Instagram");
  await select.selectOption("facebook");
  await expect(page.locator("tbody")).toContainText("Facebook");
  await page.getByLabel("Search pipeline").fill("ad:9123456789012345678");
  await expect(page.locator("tbody")).not.toContainText("Sample Fabrication LLC");
  await select.selectOption("");
  await expect(page.locator("tbody")).toContainText("Sample Fabrication LLC");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(errors).toEqual([]);
  expect(state.writes).toEqual([]);
});
test("Incomplete UltraFlex shows guide and saved progress in the staff Pipeline", async ({ page }, info) => {
  const { state, errors } = await open(page, "pipeline", "loan_exec", undefined, "ultraflex");
  await page.getByRole("button", { name: /1 Incomplete UltraFlex/ }).click();
  await expect(page.getByLabel("Application review filter")).toHaveValue("ultraflex_incomplete");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByText("Guide · Application checklist")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "UltraFlex application completion" })).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByRole("link", { name: "/es/ultraflex" })).toHaveAttribute("href", "https://qualifiedcommercial.com/es/ultraflex");
  await shot(page, "ultraflex-pipeline", info.project.name);
  await page.getByLabel("Search pipeline").fill("loan basics");
  await expect(page.getByText("Guide · Application checklist")).toHaveCount(0);
  await page.getByLabel("Search pipeline").fill("checklist");
  await expect(page.getByText("Guide · Application checklist")).toBeVisible();
  expect(state.writes).toEqual([]);
  expect(errors).toEqual([]);
});
test("UltraFlex Files pairs saved contact with the correct incomplete record", async ({ page }, info) => {
  const { state, errors } = await open(page, "files", "super_admin", undefined, "ultraflex");
  const row = page.locator("tbody tr").filter({ hasText: "Sample Fabrication LLC" });
  await expect(row.getByText("Guide · Application checklist")).toBeVisible();
  await expect(row.getByText("owner@example.test")).toBeVisible();
  await expect(row.getByRole("progressbar", { name: "UltraFlex application completion" })).toHaveAttribute("aria-valuenow", "40");
  await shot(page, "ultraflex-files", info.project.name);
  expect(state.writes).toEqual([]);
  expect(errors).toEqual([]);
});
test("UltraFlex private projections stay hidden from non-staff Pipeline users", async ({ page }) => {
  const { state } = await open(page, "pipeline", "agent", undefined, "ultraflex");
  await expect(page.getByText("Sample Fabrication LLC", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Acquisition source")).toHaveCount(0);
  await expect(page.getByTitle(/ad click unverified/)).toHaveCount(0);
  await expect(page.getByLabel("Application review filter")).toHaveCount(0);
  await expect(page.getByText(/Incomplete UltraFlex|Guide ·/)).toHaveCount(0);
  await expect(page.getByRole("progressbar", { name: "UltraFlex application completion" })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
test("Pipeline surfaces both public submissions, filters failures and opens the real review form", async ({ page }, info) => {
  const { state, errors } = await open(page, "pipeline", "super_admin", undefined, true);
  await page.getByRole("button", { name: /2 Awaiting review/i }).click();
  await expect(page.getByLabel("Application review filter")).toHaveValue("attention");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "/working-capital" })).toHaveAttribute("href", "https://qualifiedcommercial.com/working-capital");
  await expect(page.getByText("Likely page · inferred")).toBeVisible();
  await expect(page.getByText("Email failed")).toBeVisible();
  await expect(page.getByText("Email delivered")).toBeVisible();
  await shot(page, "pipeline-applications", info.project.name);
  await page.getByLabel("Public page filter").selectOption("/funding-playbook");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /Review Funding Playbook/ })).toHaveAttribute("href", "/pipeline?playbook=" + playbookId);
  await page.getByRole("button", { name: "1 email alert needs attention" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Actions for Sample Fabrication LLC" }).click();
  await expect(page.getByRole("menuitem", { name: "Open documents" })).toHaveAttribute("href", "/files/green?section=documents");
  await page.getByRole("menuitem", { name: "Review working capital" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("link", { name: "Open file" })).toHaveAttribute("href", "/files/" + capitalIntakeId);
  expect(state.writes).toEqual([]);
  await panel.getByRole("button", { name: "Verify application" }).click();
  await panel.getByLabel("Verification note").fill("Additional documents required.");
  await panel.getByRole("button", { name: "Save staff review" }).click();
  await expect(panel.getByText("Staff review saved.")).toBeVisible();
  await expect(panel.getByRole("region", { name: "Client email follow-up" })).toHaveCount(0);
  expect(state.writes).toEqual([{ path: `/api/v1/admin/working-capital/reviews/${capitalId}/verification`, body: expect.objectContaining({ expected_revision: 7, disposition: "needs_information" }) }]);
  expect(errors).toEqual([]);
});

test("Files and pending email links open Playbook, require explicit review of a new milestone", async ({ page }) => {
  const { state, errors } = await open(page, "files", "loan_exec", undefined, true);
  await expect(page.getByRole("link", { name: "/funding-playbook" })).toHaveAttribute("href", "https://qualifiedcommercial.com/funding-playbook");
  await expect(page.getByRole("link", { name: /Review working capital for/ })).toHaveAttribute("href", "/pipeline?review=" + capitalId);
  await expect(page.getByText("Email failed")).toHaveCount(0);
  await page.goto(BASE + "/pipeline?attention=pending");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByLabel("Application email status")).toHaveCount(0);
  await page.getByRole("link", { name: /Review Funding Playbook/ }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("Playbook signup")).toBeVisible();
  await expect(panel.getByRole("region", { name: "Client email follow-up" })).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "Open file" })).toHaveAttribute("href", "/files/" + playbookId);
  expect(state.writes).toEqual([]);
  state.conflict = true;
  await panel.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(panel.getByText(/The lead changed/)).toBeVisible();
  await expect(panel.getByText("Playbook completed")).toBeVisible();
  await panel.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(panel.getByRole("button", { name: "Mark reviewed" })).toHaveCount(0);
  expect(state.writes.map(item => item.body)).toEqual([{ alert_id: alertId }, { alert_id: nextAlertId }]);
  expect(errors).toEqual([]);
});

for (const kind of ["playbook", "review"] as const) {
  test(`${kind} previews are inert, refresh on staff review and stop only after confirmation`, async ({ page }, info) => {
    const { state, errors } = await open(page, "pipeline", kind === "review" ? "super_admin" : "loan_exec", undefined, true);
    const id = kind === "review" ? capitalIntakeId : playbookId;
    const endpoint = "/api/v1/operator-files/" + id + "/client-follow-up";
    let stopped = false, reads = 0;
    const calls: string[] = [];
    const assetRequests: string[] = [];
    const assets = "https://api.qualifiedcommercial.com/api/v1/public/mail-assets/v1/";
    await page.route(/^https:\/\/(resources\.example\.test|api\.qualifiedcommercial\.com)\//, async route => {
      assetRequests.push(route.request().url());
      await route.abort();
    });
    await page.route(BASE + endpoint + "**", async route => {
      const request = route.request();
      if (request.method() === "GET") reads++;
      else {
        calls.push(request.method() + " " + new URL(request.url()).pathname);
        expect(request.postData()).toBeNull();
        stopped = true;
      }
      await route.fulfill({ json: {
        status: stopped ? "stopped" : "scheduled", reason: stopped ? "Staff contacted client." : null, next_at: stopped ? null : "2027-01-02T15:00:00Z",
        sent_count: 1, locale: "en", reference: "QC-TEST", emails: [1, 2, 3].map(step => ({
          step, subject: "Follow-up " + step, text: "Plain message " + step, sent_at: step === 1 ? at : null,
          html: `<!doctype html><html lang="es"><head><style>@media (max-width: 900px){.copy{color:#117765}}</style></head>
            <body><table role="presentation" width="100%" style="max-width:624px"><tr><td class="copy"><h1>Email body ${step}</h1></td></tr></table>
            <img src="${assets}qc-light.png" alt="QC" width="34" onload="alert(1)" srcset="https://resources.example.test/alternate 2x">
            <a href="https://wa.me/1234567"><img src="${assets}whatsapp.png" alt="WhatsApp" width="24">Start a chat</a>
            <img src="${assets}instagram.png?tracking=1"><img src="${assets}qc.png#tracker">
            <img src="${assets}../v1/qc.png"><img src="${assets}unexpected.png">
            <img src="https://resources.example.test/tracker"><a href="https://resources.example.test/unsubscribe">Unsubscribe</a>
            <style>@import "https://resources.example.test/css";</style><div style="background-image:url(https://resources.example.test/bg)"></div>
            <meta http-equiv="refresh" content="0;url=https://resources.example.test/redirect"></body></html>`,
        })),
      } });
    });
    await page.goto(BASE + "/pipeline?" + kind + "=" + (kind === "review" ? capitalId : id));
    const dialog = page.getByRole("dialog");
    const followUp = dialog.getByRole("region", { name: "Client email follow-up" });
    await expect(followUp).toContainText("1 of 3 sent");
    await expect(followUp).toContainText("Next email");
    const previousReads = reads;
    if (kind === "playbook") await dialog.getByRole("button", { name: "Mark reviewed" }).click();
    else {
      await dialog.getByRole("button", { name: "Verify application" }).click();
      await dialog.getByLabel("Verification note").fill("Additional documents required.");
      await dialog.getByRole("button", { name: "Save staff review" }).click();
    }
    await expect.poll(() => reads).toBeGreaterThan(previousReads);
    for (const step of [1, 2, 3]) {
      await followUp.getByRole("button", { name: new RegExp("Follow-up " + step) }).click();
      const frame = followUp.frameLocator("iframe");
      await expect(frame.getByRole("heading", { name: "Email body " + step })).toBeVisible();
      await expect(frame.locator("a[href], img[srcset], img[onload], [style*=url], meta[http-equiv=refresh]")).toHaveCount(0);
      await expect(frame.getByRole("link", { name: "Unsubscribe" })).toHaveAttribute("aria-disabled", "true");
      await expect(frame.locator("img")).toHaveCount(2);
      await expect(frame.getByAltText("WhatsApp")).toHaveAttribute("src", /^data:image\/png;base64,/);
      await expect.poll(() => frame.locator("img").evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
      await expect(frame.locator("table")).toHaveAttribute("role", "presentation");
      await expect(frame.locator("table")).toHaveCSS("max-width", "624px");
      await expect(frame.locator("html")).toHaveAttribute("lang", "es");
      await expect(frame.locator(".copy")).toHaveCSS("color", "rgb(17, 119, 101)");
      expect(await frame.locator("html").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(followUp.locator("iframe")).toHaveAttribute("sandbox", "");
      await followUp.getByRole("button", { name: "Plain text" }).click();
      await expect(followUp.getByText("Plain message " + step)).toBeVisible();
    }
    await shot(page, "follow-up-" + kind, info.project.name);
    expect(assetRequests).toEqual([]);
    await followUp.getByRole("button", { name: "Stop follow-up" }).click();
    await followUp.getByRole("button", { name: "Cancel" }).click();
    expect(calls).toEqual([]);
    await followUp.getByRole("button", { name: "Stop follow-up" }).click();
    await followUp.getByRole("button", { name: "Confirm stop" }).click();
    await expect(followUp.getByText("Stopped", { exact: true })).toBeVisible();
    await expect(followUp.getByText("Staff contacted client.")).toBeVisible();
    await expect(followUp.getByText(/Next email/)).toHaveCount(0);
    await expect(followUp.getByRole("button", { name: "Stop follow-up" })).toHaveCount(0);
    expect(calls).toEqual(["POST " + endpoint + "/stop"]);
    expect(state.writes.length).toBe(1);
    expect(errors).toEqual([]);
  });
}

test("Other roles cannot access review data or review actions", async ({ page }) => {
  const { state } = await open(page, "pipeline", "agent", undefined, true);
  const followUpRequests: string[] = [];
  page.on("request", request => { if (request.url().includes("/client-follow-up")) followUpRequests.push(request.url()); });
  await page.goto(BASE + "/pipeline?review=" + capitalId);
  await expect(page.getByText("Sample Fabrication LLC", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Acquisition source")).toHaveCount(0);
  await expect(page.getByTitle(/ad click unverified/)).toHaveCount(0);
  await expect(page.getByLabel("Application review filter")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("/working-capital")).toHaveCount(0);
  await page.goto(BASE + "/pipeline?playbook=" + playbookId);
  await expect(page.getByText("Example Therapy LLC", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(followUpRequests).toEqual([]);
  expect(state.detailReads).toBe(0);
  expect(state.writes).toEqual([]);
});

async function financialGrid(page: Page) {
  const items = financials(page).locator(":scope > div");
  await expect(items).toHaveCount(4);
  const boxes = await items.evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom }; }));
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThanOrEqual(1);
  expect(Math.abs(boxes[2].y - boxes[3].y)).toBeLessThanOrEqual(1);
  expect(boxes[1].x).toBeGreaterThanOrEqual(boxes[0].right);
  expect(boxes[2].y).toBeGreaterThanOrEqual(boxes[0].bottom);
  const cell = await financials(page).locator("..").boundingBox();
  expect(cell).not.toBeNull();
  expect(cell!.height).toBeLessThanOrEqual(130);
}

test("Files uses each paged row's signal and server filter without detail requests", async ({ page }, info) => {
  const { state, errors } = await open(page);
  await expect(page.getByRole("columnheader", { name: "Financials / opportunity", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveCount(11); // Ten original columns plus the one existing opportunity column.
  await financialGrid(page);
  await expect(financials(page).locator("dd")).toHaveText(["$18,750", "$310,000", "$180,000", "1.35x"]);
  await expect(review(page)).toHaveAccessibleDescription(/Reviewed earnings and lower debt payments.*Last checked:/);
  await expect(financials(page).locator(":scope > div").first()).toHaveAttribute("title", /All active saved contractual monthly payments/);
  await expect(financials(page, "Example Therapy LLC").getByText("Annual earnings (tax est.)", { exact: true })).toBeVisible();
  await expect(financials(page, "Example Therapy LLC").getByText("Annual EBITDA", { exact: true })).toHaveCount(0);
  await expect(financials(page, "Unscored Workshop LLC").locator("dd")).toHaveText(["—", "—", "—", "—"]);
  await expect(review(page, "Outside projection LLC")).toContainText("Opportunity identified");
  await expect(page.getByText("Not evaluated", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(state.detailReads).toBe(0);
  await shot(page, "funding-files", info.project.name);
  if (page.viewportSize()!.width < 600) { await review(page).scrollIntoViewIfNeeded(); await shot(page, "funding-files-signals", info.project.name); }
  await page.getByRole("combobox", { name: "Funding opportunity filter" }).selectOption("improving");
  await expect(review(page, "Example Therapy LLC")).toBeVisible();
  await expect(review(page)).toHaveCount(0);
  expect(state.filters.at(-1)).toBe("improving");
  expect(state.detailReads).toBe(0);
  await review(page, "Example Therapy LLC").click();
  const panel = drawer(page, "Example Therapy LLC");
  await expect(panel.getByRole("region", { name: "Financial context" })).toContainText("Tax-derived earnings estimate");
  await expect(panel.getByRole("region", { name: "Financial context" })).not.toContainText("EBITDA");
  await expect(panel.getByRole("region", { name: "Financial context" }).getByText("Annual earnings", { exact: true })).toBeVisible();
  await expect(panel.getByRole("region", { name: "Source evidence" })).toContainText("Example tax return.pdf");
  await expect(panel.getByRole("link", { name: "Open financials" })).toHaveAttribute("href", "/files/yellow?section=financials");
  expect(state.detailReads).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __navigations: string[] }).__navigations)).toEqual([]);
  expect(errors).toEqual([]);
});

test("Pipeline filters both table and board and opens the shared review from a keyboard", async ({ page }, info) => {
  const { state, errors } = await open(page, "pipeline", "loan_exec");
  await expect(review(page)).toBeVisible();
  expect(state.detailReads).toBe(0);
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Financials / opportunity", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveCount(12); // Eleven original pipeline columns plus the same single opportunity column.
  await financialGrid(page);
  await expect(financials(page).locator("dd")).toHaveText(["$18,750", "$310,000", "$180,000", "1.35x"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if (page.viewportSize()!.width < 600) await review(page).scrollIntoViewIfNeeded();
  await shot(page, "funding-pipeline-table", info.project.name);
  await page.getByRole("combobox", { name: "Funding opportunity filter" }).selectOption("pending");
  await expect(review(page, "Sample Distribution LLC")).toBeVisible();
  await expect(review(page)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Funding opportunity filter" }).selectOption("opportunity");
  await expect(review(page)).toBeVisible();
  await expect(review(page, "Sample Distribution LLC")).toHaveCount(0);
  expect(state.detailReads).toBe(0);
  await review(page).focus(); await page.keyboard.press("Enter");
  const panel = drawer(page);
  await expect(panel.getByRole("region", { name: "Financial changes" })).toContainText("1.05x");
  await expect(panel.getByRole("region", { name: "Financial changes" })).toContainText("1.35x");
  await expect(panel.getByRole("region", { name: "Financial changes" })).toContainText("+$60,000/yr");
  await expect(panel.getByRole("region", { name: "Financial context" })).toContainText("Annual coverage shortfall");
  await expect(panel.getByRole("region", { name: "Financial context" }).getByText("Annual EBITDA", { exact: true })).toBeVisible();
  await expect(panel.getByRole("region", { name: "Financial context" }).getByText("Annual earnings", { exact: true })).toHaveCount(0);
  await expect(panel.getByRole("region", { name: "Opportunity reasons" })).toContainText("Review the recorded earnings basis and current debt service.");
  await expect(panel.getByRole("region", { name: "Source evidence" })).toContainText("2026-01-01 – 2026-11-30");
  await shot(page, "funding-drawer", info.project.name);
  await panel.getByRole("region", { name: "Source evidence" }).scrollIntoViewIfNeeded();
  await shot(page, "funding-drawer-evidence", info.project.name);
  expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(review(page)).toBeFocused();
  expect(state.detailReads).toBe(1);
  expect(state.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("inline metrics preserve known zero and independently incomplete saved totals", async ({ page }) => {
  let result = await open(page, "files", "super_admin", { metrics: { ...financialMetrics("green"), monthly_responsibility: 0, total_debt_balance: 0, ebitda_annual: 0, earnings_annual: 0, dscr: 0, debt_totals_basis: "declared_none" } });
  await expect(financials(page).locator("dd")).toHaveText(["$0", "$0", "$0", "0.00x"]);
  expect(result.state.detailReads).toBe(0);
  expect(result.errors).toEqual([]);
  result = await open(page, "files", "super_admin", { metrics: { ...financialMetrics("green"), total_debt_balance_complete: false, total_debt_balance: 999999 } });
  await expect(financials(page).locator("dd")).toHaveText(["$18,750", "—", "$180,000", "1.35x"]);
  await expect(financials(page)).toContainText("Review schedule");
  expect(result.state.detailReads).toBe(0);
  expect(result.errors).toEqual([]);
});

test("inline metrics hide old values in pending, failed and inactive signals", async ({ page }) => {
  for (const state of ["pending", "error", "inactive"]) {
    const result = await open(page, "files", "super_admin", { state, metrics: financialMetrics("green") });
    await expect(financials(page).locator("dd")).toHaveText(["—", "—", "—", "—"]);
    expect(result.state.detailReads).toBe(0);
    expect(result.errors).toEqual([]);
  }
});

test("visible list polling preserves the current filter and stops in a hidden tab", async ({ page }) => {
  await page.clock.install();
  for (const view of ["files", "pipeline"] as const) {
    const { state, errors } = await open(page, view);
    await expect(review(page)).toBeVisible();
    await page.getByRole("combobox", { name: "Funding opportunity filter" }).selectOption("opportunity");
    await expect(review(page, "Example Therapy LLC")).toHaveCount(0);
    const count = () => view === "files" ? state.filters.length : state.listReads;
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); });
    const hiddenReads = count();
    await page.clock.runFor(61_000);
    expect(count()).toBe(hiddenReads);
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); });
    await page.clock.runFor(61_000);
    await expect.poll(count).toBeGreaterThan(hiddenReads);
    if (view === "files") expect(state.filters.at(-1)).toBe("opportunity");
    expect(state.detailReads).toBe(0);
    expect(errors).toEqual([]);
  }
});

test("a late same-account detail read cannot undo queued or reviewed mutation results", async ({ page }) => {
  for (const action of ["refresh", "review"] as const) {
    const { state, errors } = await open(page);
    await review(page).click();
    await expect(drawer(page)).toContainText("Annual EBITDA");
    let release!: () => void; state.delay = new Promise<void>(resolve => { release = resolve; });
    await page.evaluate(() => { void (window as unknown as { fixtureRefetch: () => Promise<void> }).fixtureRefetch(); });
    await expect.poll(() => state.detailReads).toBe(2);
    await drawer(page).getByRole("button", { name: action === "refresh" ? "Refresh check" : "Mark reviewed", exact: true }).click();
    if (action === "refresh") await expect(drawer(page)).toContainText("A new funding check is queued");
    else await expect(drawer(page).getByRole("button", { name: "Reviewed", exact: true })).toBeDisabled();
    release();
    await expect.poll(() => state.delayedReadsSettled).toBe(1);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    if (action === "refresh") {
      await expect(drawer(page)).toContainText("A new funding check is queued");
      await expect(drawer(page).getByRole("region", { name: "Financial context" })).toHaveCount(0);
    } else await expect(drawer(page).getByRole("button", { name: "Reviewed", exact: true })).toBeDisabled();
    expect(state.writes).toHaveLength(1);
    expect(errors).toEqual([]);
  }
});

test("slow Files reads are not aborted by background polling and loading completes", async ({ page }) => {
  await page.clock.install();
  const { state, errors } = await open(page);
  await expect(review(page)).toBeVisible();
  let release!: () => void; state.listDelay = new Promise<void>(resolve => { release = resolve; });
  await page.getByRole("textbox", { name: "Search leads" }).fill("Sample");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("Loading AI intake...", { exact: true })).toBeVisible();
  const foregroundReads = state.filters.length;
  await page.clock.runFor(21_000);
  expect(state.filters).toHaveLength(foregroundReads);
  release();
  await expect(review(page)).toBeVisible();
  await expect(page.getByText("Loading AI intake...", { exact: true })).toHaveCount(0);
  state.listDelay = new Promise<void>(resolve => { release = resolve; });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(200);
  await expect.poll(() => state.filters.length).toBe(foregroundReads + 1);
  const backgroundReads = state.filters.length;
  await page.clock.runFor(31_000);
  expect(state.filters).toHaveLength(backgroundReads);
  release();
  await expect.poll(() => state.filters.length).toBe(backgroundReads + 1);
  await expect(review(page)).toBeVisible();
  await expect(page.getByText("Loading AI intake...", { exact: true })).toHaveCount(0);
  expect(state.detailReads).toBe(0);
  expect(errors).toEqual([]);
});

test("review conflict loads the latest revision and requires a second explicit review", async ({ page }) => {
  const { state, errors } = await open(page); state.conflict = true;
  await review(page).click();
  await expect(drawer(page)).toContainText("revision 1");
  await drawer(page).getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Review the latest check");
  await expect(drawer(page)).toContainText("revision 2");
  expect(state.writes[0].body).toEqual({ expected_revision: 1 });
  await drawer(page).getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await expect(drawer(page).getByRole("button", { name: "Reviewed", exact: true })).toBeDisabled();
  expect(state.writes[1].body).toEqual({ expected_revision: 2 });
  expect(errors).toEqual([]);
});

test("refresh queues one check and polls to update projected rows", async ({ page }) => {
  const { state, errors } = await open(page);
  await review(page).click();
  await expect(drawer(page)).toContainText("Reviewed P&L EBITDA");
  await drawer(page).getByRole("button", { name: "Refresh check", exact: true }).click();
  await expect(drawer(page)).toContainText("A new funding check is queued");
  await expect(drawer(page).getByRole("button", { name: "Refresh check", exact: true })).toBeDisabled();
  await expect(drawer(page).getByRole("button", { name: "Mark reviewed", exact: true })).toBeDisabled();
  await expect(drawer(page).getByRole("region", { name: "Financial context" })).toHaveCount(0);
  await expect(drawer(page).getByText("$180,000", { exact: true })).toHaveCount(0);
  expect(state.writes.filter(item => item.path.endsWith("/refresh"))).toHaveLength(1);
  state.complete = true; state.revision = 2;
  await expect(drawer(page)).toContainText("revision 2", { timeout: 10_000 });
  await expect(drawer(page).getByRole("button", { name: "Refresh check", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(review(page)).toContainText("Opportunity identified");
  expect(state.listReads).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test("pending, failed and inactive summaries do not show old receipt metrics as current", async ({ page }) => {
  for (const status of ["pending", "error", "inactive"]) {
    const { state, errors } = await open(page); state.detailState = status;
    await review(page).click();
    await expect(drawer(page)).toContainText("The previous completed check is not current");
    await expect(drawer(page).getByRole("region", { name: "Financial context" })).toHaveCount(0);
    await expect(drawer(page).getByText("$180,000", { exact: true })).toHaveCount(0);
    await expect(drawer(page).getByRole("button", { name: "Mark reviewed", exact: true })).toBeDisabled();
    expect(state.writes).toEqual([]);
    expect(errors).toEqual([]);
  }
});

test("revoked access removes the displayed financial signal", async ({ page }) => {
  const { state, errors } = await open(page);
  await review(page).click();
  await expect(drawer(page)).toContainText("$180,000");
  state.revoked = true;
  await page.evaluate(() => (window as unknown as { fixtureRefetch: () => Promise<void> }).fixtureRefetch());
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByText("$180,000", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Financials / opportunity" })).toHaveCount(0);
  expect(state.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("a delayed response cannot expose the previous account's figures", async ({ page }) => {
  const { state, errors } = await open(page);
  let release!: () => void; state.delay = new Promise<void>(resolve => { release = resolve; });
  await review(page).click();
  await expect(drawer(page)).toContainText("Loading funding opportunity");
  await page.evaluate(() => (window as unknown as { fixtureSwitchAccount: () => void }).fixtureSwitchAccount());
  release();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByText("$180,000", { exact: true })).toHaveCount(0);
  expect(state.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test("non-staff roles see no signal controls or detail requests", async ({ page }) => {
  for (const role of ["client", "broker", "regional_manager"]) {
    const { state, errors } = await open(page, "pipeline", role);
    await expect(page.getByText(role === "client" ? "Your client pipeline" : "Pipeline", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Funding opportunity filter" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Review funding opportunity/ })).toHaveCount(0);
    await expect(page.locator('dl[aria-label^="Inline financials for"]')).toHaveCount(0);
    expect(state.detailReads).toBe(0);
    expect(errors).toEqual([]);
  }
});

test("paged Files economics uses its own canonical projection beyond the 500-row unified join", async ({page}, info) => {
  const {state,errors}=await open(page); const row=page.getByRole("row").filter({has:page.getByRole("button",{name:"Outside projection LLC",exact:true})});
  const economics=row.getByRole("button",{name:/Edit projected earnings for Outside projection LLC/}); await expect(economics).toContainText("$10,000"); await expect(economics).toContainText("4%"); await expect(row).not.toContainText("Accepted not recorded");
  await expect(row.getByText("Jan 1, 2026",{exact:true})).toBeVisible(); expect(state.feeReads).toEqual([]); expect(state.writes).toEqual([]);
  await economics.scrollIntoViewIfNeeded(); await page.screenshot({path:info.outputPath("files-projected-economics.png"),fullPage:false}); await economics.focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog",{name:"Edit deal economics",exact:true})).toBeVisible(); await expect(page.getByRole("spinbutton",{name:"Origination fee percentage",exact:true})).toHaveValue("4");
  expect(state.feeReads).toEqual(["/api/v1/application-profiles/profile-outside/fee-pricing"]); expect(await page.evaluate(()=>(window as unknown as {__navigations:unknown[]}).__navigations)).toEqual([]); expect(state.writes).toEqual([]); expect(errors).toEqual([]);
});
