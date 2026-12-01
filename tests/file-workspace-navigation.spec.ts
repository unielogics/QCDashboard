import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SheetKind } from "../src/components/sheet/types";
import { WORKSPACE_INTAKE as INTAKE, WORKSPACE_PROFILE as PROFILE, WORKSPACE_BUSINESS as BUSINESS, workspaceDetail, workspaceFinancial, workspaceForms, marketplaceBudget, marketplaceCockpit, marketplacePlan } from "./fixtures/fileWorkspaceNavigation";
import { marketplaceProduct, marketplaceListing } from "./fixtures/marketplacePanel";

const ORIGIN = "https://file-workspaces.test";
let script: Buffer, css: Buffer;
type Json = Record<string, unknown>;

/** A synthetic earnings plan with nothing left to finish: one source line confirmed, a revenue model that reconciles, the plan confirmed. */
function earningsPlan() {
  return {
    kind: "operating_plan", model: "operating-plan-v2", origin: "saved", family_id: "99000000-0000-4000-8000-000000000050",
    body: {
      schema_version: "operating-plan-v2", business_name: BUSINESS, period_start: "2025-01-01", period_end: "2025-12-31", currency: "USD", plan_start: "2027-01",
      source: { stamp: null, confirmations: { rent: "confirmed" }, corrections: {} },
      streams: [{ id: "s1", name: "All revenue", type: "custom", added: false, factors: [{ id: "f0", label: "Sales", value: 1, unit: "count", volume: true, custom: false }, { id: "f1", label: "Revenue per month", value: 20_000, unit: "$", volume: false, custom: false }] }],
      lines: [{ id: "rent", group: "rent", label: "Rent", base: 60_000, behavior: "fixed", link: "all", added: false }],
      category_answers: {}, changes: [], growth: [], activities: [], allocations: [], carried_over: [], attestation: true, notes: "",
    },
    evaluation: { context_stamp: "a".repeat(64), plan: {
      baseline: { available: true, revenue: 240_000, cogs: 0, operating_expenses: 60_000, noi: 180_000, ebitda: 180_000, debt_service_current: 24_000, debt_service_with_terms: null, released_monthly: null,
        source_name: "P&L", source: { kind: "profit_and_loss", label: "P&L · 2025", currency: "USD" }, groups: [{ key: "rent", label: "Rent", amount: 60_000 }] },
      questions: [], source_stamp: null, source_changed: false, stale_reviews: [], warnings: [] } },
    goal: { status: "set", metric: "annual_noi", amount: 200_000, currency: "USD", revision: 1, updated_at: null },
    context_stamp: "a".repeat(64), stream_templates: {},
    draft: { revision: 4, base_version_id: null as string | null, updated_at: "2026-11-11T17:00:00Z", stored_model: "operating-plan-v2", dirty: true },
    current_version_id: null as string | null, versions: [] as Json[],
  };
}

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-file-workspaces-"));
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery,useMutation,useQueryClient}from'@tanstack/react-query';const call=(...args)=>window.fixtureApi(...args);${names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>({data:{id:'example-staff',role:window.fixtureRole},isLoading:false,authReady:true,authScope:'example-staff:session-1'});" : name === "useFinancialCockpit" ? "export const useFinancialCockpit=id=>useQuery({queryKey:['financial-cockpit',id],queryFn:()=>call('/application-profiles/'+id+'/financial-cockpit')});" : name === "useSaveFinancialPlan" ? "export function useSaveFinancialPlan(id){const q=useQueryClient();return useMutation({mutationFn:body=>call('/application-profiles/'+id+'/financial-plan',{method:'PUT',body:JSON.stringify(body)}),onSuccess:()=>q.invalidateQueries({queryKey:['financial-cockpit',id]})})}" : name === "useClientTermsSummary" ? "export const useClientTermsSummary=id=>useQuery({queryKey:['application-client-terms',id],queryFn:()=>call('/application-profiles/'+id+'/client-terms')});" : name === "useDevUser" ? "export const useDevUser=()=>null;" : `export const ${name}=()=>({isPending:false,data:null,mutateAsync:async()=>({}),refetch:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "export const isVisualQa=false;export const visualQaUser=()=>null;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,userId:'example-staff',sessionId:'session-1',getToken:async()=> 'synthetic-staff-token'});",
    "@/components/file/useLeadFile": `import{useQuery}from'@tanstack/react-query';export const useLeadFile=({leadId})=>{const q=useQuery({queryKey:['lead-file',leadId],queryFn:()=>window.fixtureApi('/admin/ai-underwriter-leads/'+leadId+'?include_derived=false'),enabled:!!leadId});return{detail:q.data??null,loading:q.isPending,refreshing:q.isFetching,reload:()=>q.refetch(),requestDerived:()=>{}}};`,
    "@/components/file/LeadDetailPanel": `import React,{useState}from'react';import{BusinessProfileFields}from'@/components/intake/BusinessProfileFields';import{UnderwritingFlow}from'@/components/file/UnderwritingFlow';import{RequirementUseOfFundsActions}from'@/components/application/RequirementUseOfFundsActions';import{emptyUnderwritingDraft}from'@/components/file/leadFile';import{FundingPackageWorkspace}from'@/components/file/FundingPackageWorkspace';import{EarningsPlanCard,usePlanSummary}from'@/components/file/financials/EarningsPlanCard';import{marketplaceCockpit}from'./tests/fixtures/marketplacePanel';function PlanEntry({profileId,businessName}){const summary=usePlanSummary(profileId);return<EarningsPlanCard cockpit={marketplaceCockpit()} summary={summary} profileId={profileId} businessName={businessName} onRefresh={()=>{}} onRequested={()=>{}} canEdit/>}import{FinancialFormsPanel}from'@/components/application/FinancialFormsPanel';import{FinancialCockpit}from'@/components/file/cockpit/FinancialCockpit';export function LeadDetailPanel({detail,initialView,onCommunicationNavigate,onEmailThreadNavigate}){window.fixtureFileProps={initialView,onCommunicationNavigate,onEmailThreadNavigate};const[draft,setDraft]=useState({business_street:'',business_city:'',business_state:'',business_zip:'',industry:'',business_website:'',business_description:''});if(!detail)return<p>Loading synthetic file</p>;return<><h1>{detail.intake.business_name}</h1><BusinessProfileFields value={draft} onChange={patch=>setDraft(old=>({...old,...patch}))} includeWebsiteDescription={false} includeIndustry={false}/><UnderwritingFlow profileId={detail.application_profile_id} terms={null} termsLoading={false} onEditTerms={()=>{throw new Error('Expected terms new-tab link')}} underwriting={null} statusLabel='Working file' draft={emptyUnderwritingDraft()} onDraftChange={()=>{}} saving={false} error={null} onRecordAcceptance={()=>{}} onStatusChange={()=>{}} onEditFees={()=>{}} forecastEarnings={null} feeInfo={{}} offer={{termsSelection:null,merchantSelection:null,merchantStatus:null,merchantStrip:null,selectedKeys:[],onSelectedKeys:()=>{},onCompose:()=>{},receipt:null,contactSuppressed:true}} loanId={null} onCreateFundingFile={()=>{}} canUnderwrite/><FinancialFormsPanel profileId={detail.application_profile_id} intakeId={detail.intake.id}/>{window.fixtureRequirementActions?<RequirementUseOfFundsActions profileId={detail.application_profile_id} canEdit onFill={()=>{throw new Error('Expected requirement owner new-tab link')}}/>:null}{window.fixtureSimpleParent?<PlanEntry profileId={detail.application_profile_id} businessName={detail.intake.business_name}/>:<FinancialCockpit profileId={detail.application_profile_id} businessName={detail.intake.business_name} canPublish canUnderwrite canRecordTerms={false} programReadiness={window.fixtureReadiness} termSheet={null} packageState={{generated:false,inSync:false,summaryVersion:null,packetVersion:null}} focus={null} onFocusHandled={()=>{}} onRecordTerms={()=>{}} onOpenEvidence={()=>{}} onOpenPackage={()=>{}}/>}<div style={{height:900}}>End of synthetic file</div>{initialView==='financials'?<FundingPackageWorkspace profileId={detail.application_profile_id} cockpit={marketplaceCockpit()} activeTab='summary' onTab={()=>{}} busy={false} generated={false} current={false} onGenerate={()=>{throw new Error('Passive package navigation must not generate PDFs')}} packageContent={<p>No synthetic package generated.</p>} marketplaceContent={null} deliveryContent={null} historyContent={null}/>:null}</>}`,
    "./ClosingStipulationsPanel": "export const ClosingStipulationsPanel=()=>null;",
    "@/components/payments/FeeAllocationEditor": "export const FeeAllocationEditor=()=>null;",
    "@/components/communications/OfferDeliveryHistory": "export const OfferDeliveryHistory=()=>null;",
    "@/components/operator/UnifiedOperator": "export const BucketIntakeLinkDrawer=()=>null;",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": `import{useSyncExternalStore}from'react';const listeners=new Set(),searchCache=new Map();const snapshot=()=>location.pathname+location.search;const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn)};const change=(url,replace=false)=>{history[replace?'replaceState':'pushState']({},'',url);listeners.forEach(fn=>fn())};const router={push:url=>change(url),replace:url=>change(url,true),back:()=>history.back()};export const useRouter=()=>router;export const useParams=()=>{useSyncExternalStore(subscribe,snapshot);return{id:location.pathname.split('/')[2]}};export const useSearchParams=()=>{const key=useSyncExternalStore(subscribe,snapshot);if(!searchCache.has(key))searchCache.set(key,new URLSearchParams(location.search));return searchCache.get(key)};export const usePathname=()=>{useSyncExternalStore(subscribe,snapshot);return location.pathname};`,
    "next/dynamic": "import React,{lazy,Suspense}from'react';export default(loader,options={})=>{const Component=lazy(async()=>{const value=await loader();return typeof value==='function'?{default:value}:value});return props=><Suspense fallback={options.loading?React.createElement(options.loading):null}><Component {...props}/></Suspense>};",
    "@/store/role": "export const useActiveProfile=()=>({email:'operator@example.test'});",
    "@/lib/financialKpiReview": "export const metricEntries=()=>[];",
    "@/components/application/ApplicationLenderSubmissions": "export const ApplicationLenderSubmissions=()=>null;",
    "./FinancialMetricReviewWorkspace": "export const FinancialMetricReviewWorkspace=()=>null;",
    "./EbitdaRefinanceComparison": "export const EbitdaRefinanceComparison=()=>null;",
    "./RevenueTrendPanel": "export const RevenueTrendPanel=()=>null;",
    "./CockpitCharts": "export const SERIES={};export const ChartCard=()=>null;export const ColumnChart=()=>null;export const LineChart=()=>null;export const Meter=()=>null;export const HBarList=()=>null;export const Sparkline=()=>null;",
  };
  mocks["./useApi"] = mocks["@/hooks/useApi"];
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import FilePage from'@/app/files/[id]/page';import WorkspacePage from'@/app/files/[id]/workspace/page';import{EarningsPlanCard,usePlanSummary}from'@/components/file/financials/EarningsPlanCard';import{marketplaceCockpit}from'./tests/fixtures/marketplacePanel';function LegacyPlanEntry(){const summary=usePlanSummary('${PROFILE}');return<EarningsPlanCard cockpit={marketplaceCockpit()} summary={summary} profileId='${PROFILE}' businessName='${BUSINESS}' onRefresh={()=>{}} onRequested={()=>{}} canEdit/>}import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import'@/app/globals.css';import'@/app/app-extras.css';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=async(path,options={})=>{const response=await fetch('${ORIGIN}/api/v1'+path,{...options,headers:{Authorization:'Bearer synthetic-staff-token','Content-Type':'application/json'}});const data=await response.json();if(!response.ok){const error=new Error(typeof data.detail==='string'?data.detail:data.detail?.message||'Synthetic API failure');error.status=response.status;error.body=data;throw error}return data};const Page=location.pathname.endsWith('/workspace')?WorkspacePage:FilePage;createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><main style={{padding:16,maxWidth:1320,margin:'auto',minHeight:2200}}><ConfirmationProvider>{location.pathname==='/legacy'?<LegacyPlanEntry/>:<Page/>}</ConfirmationProvider></main></QueryClientProvider>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, external: ["node:module", "node:fs", "node:fs/promises", "node:url", "node:path", "@napi-rs/canvas"], loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-file-services", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path === "./useApi" ? "@/hooks/useApi" : args.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

async function fixture(page: Page, options: { role?: string; notesLayout?: boolean; missingProfile?: boolean; conflict?: boolean; holdPlan?: boolean; existingListing?: boolean; lookupFailure?: boolean; simpleParent?: boolean; requirementActions?: boolean; linkedDebt?: boolean; url?: string } = {}) {
  const requests: Array<{ method: string; path: string; body: Json }> = [], errors: string[] = [];
  let record = marketplacePlan(), current = workspaceFinancial(), plan = earningsPlan(), created = 0, lookupFailed = false, savedName = "Example workspace financing", savedSummary = "Operator summary retained";
  let releasePlan = () => {}; const planGate = options.holdPlan ? new Promise<void>(resolve => { releasePlan = resolve; }) : Promise.resolve();
  page.context().on("page", child => child.on("pageerror", error => errors.push(error.message))); page.on("pageerror", error => errors.push(error.message));
  await page.context().route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    if (url.origin !== ORIGIN) throw new Error(`Unexpected workspace traffic: ${url.origin}`);
    if (url.pathname.startsWith("/admin/marketplace/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head><meta name=viewport content=width=device-width></head><body>Intercepted synthetic marketplace editor destination</body></html>" });
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div>${options.notesLayout ? '<nav class="mobile-bottom-nav" aria-label="Primary mobile navigation"><div class="mobile-bottom-nav-scroll"><button type="button">Files</button><button type="button">Messages</button></div></nav>' : ""}<script>window.fixtureSimpleParent=${JSON.stringify(Boolean(options.simpleParent))};window.fixtureRequirementActions=${JSON.stringify(Boolean(options.requirementActions))};window.fixtureMessages=[];window.fixtureDeliveries=0;const RealChannel=window.BroadcastChannel;window.BroadcastChannel=class extends RealChannel{constructor(...args){super(...args);this.addEventListener('message',()=>window.fixtureDeliveries++)}postMessage(data){window.fixtureMessages.push(structuredClone(data));super.postMessage(data)}};window.fixtureRole=${JSON.stringify(options.role ?? "super_admin")};window.fixtureReadiness=${JSON.stringify({ profile_id: PROFILE, lending_applicable: true, selections: [], candidates: [], requirements: [], programs: [], evidence_policies: [], available_evidence_files: [], evidence_summary: {}, can_advance: false, automation: {} })};</script><script src="/app.js"></script></body></html>` });
    const p = url.pathname.slice(7), body = request.postData() ? request.postDataJSON() as Json : {}; requests.push({ method, path: p + url.search, body });
    expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
    const json = (value: unknown, status = 200) => route.fulfill({ status, json: value });
    if (method === "GET" && decodeURIComponent(p) === `/communications/threads/intake:${INTAKE}:internal`) return json({
      thread: { id: `intake:${INTAKE}:internal`, title: "Internal notes", participant_name: BUSINESS, participant_email: null, participant_phone: null,
        participant_type: "client", source_kind: "intake", source_id: INTAKE, source_ref: null, source_label: BUSINESS, channel: "internal", transport: "internal",
        unread_count: 0, message_count: 0, latest_snippet: null, latest_at: "2026-11-25T12:00:00Z", assigned_desk: null, href: `/files/${INTAKE}`, can_reply: true }, messages: [],
    });
    if (p.startsWith("/admin/ai-underwriter-leads/")) return json(workspaceDetail(options.missingProfile ? null : PROFILE));
    if (p === "/application-profiles/resolve") return json({ id: PROFILE, intake_id: INTAKE, vertical: "mca", program_selections: [] });
    if (p.endsWith("/financial-forms")) return json({ forms: workspaceForms, packets: [] });
    if (p.endsWith("/financial-cockpit")) return json(marketplaceCockpit(record));
    if (p.endsWith("/program-readiness")) return json({ profile_id: PROFILE, lending_applicable: true, selection_mode: "auto", selections: [], evidence_policies: [], candidates: [], programs: [], requirements: [], available_evidence_files: [], evidence_summary: {}, can_advance: false, automatic_stage_status: "not_ready", automation: {} });
    if (p.endsWith("/operating-plan/summary")) return json({ has_plan: false, expense_count: 0, action_count: 0, reviewed_action_count: 0, missing_count: 0, cost_mix: [], evaluation: null });
    // The earnings plan: read in the current model, drafts checked against the revision, a version cut from the stored draft.
    if (p.endsWith("/operating-plan/v2")) return json(plan);
    if (p.endsWith("/operating-plan/v2/draft")) {
      if (options.conflict) return json({ detail: { code: "financial_draft_conflict", current_revision: 9, message: "This draft changed. Reload before saving." } }, 409);
      expect(body.expected_revision).toBe(plan.draft.revision); expect(body.family_id).toBe(plan.family_id);
      plan = { ...plan, body: body.body as typeof plan.body, draft: { ...plan.draft, revision: plan.draft.revision + 1, dirty: true } }; return json(plan);
    }
    if (p.endsWith("/financial-workspace/versions") && body.kind === "operating_plan") {
      expect(body.expected_revision).toBe(plan.draft.revision); expect(body.submit).toBe(false);
      const version = { id: "99000000-0000-4000-8000-000000000040", version_number: 2, created_at: "2026-11-11T17:05:00Z", actor_name: "Example operator", source: "form", source_file_id: null, pdf_file_id: "99000000-0000-4000-8000-000000000041", status: "published" };
      plan = { ...plan, versions: [version], current_version_id: version.id, draft: { ...plan.draft, base_version_id: version.id, dirty: false } };
      return json({ kind: "operating_plan", family_id: plan.family_id, draft: plan.draft, versions: plan.versions, current_version_id: version.id, saved_version: version });
    }
    if (p.endsWith("/financial-workspace")) { current = workspaceFinancial((url.searchParams.get("kind") ?? "debt_schedule") as SheetKind, 4, false, options.linkedDebt); return json(current); }
    if (p.endsWith("/financial-workspace/draft")) {
      if (options.conflict) return json({ detail: { code: "financial_draft_conflict", message: "Financial draft changed; reload before saving" } }, 409);
      expect(body.expected_revision).toBe(current.draft.revision); current = { ...current, body: body.body as Json, draft: { ...current.draft, revision: current.draft.revision + 1 } }; return json(current);
    }
    if (p.endsWith("/financial-workspace/versions")) { const saved = workspaceFinancial(current.kind, current.draft.revision, true); current = { ...saved, body: current.body }; return json(current); }
    if (p.endsWith("/financial-workspace/debt-batch-imports")) return json({ items: [] });
    if (p.endsWith("/deal-budget/preview")) { const amount = Number((body.loan as Json | undefined)?.amount ?? record.new_loan_amount); return json({ ...marketplaceBudget(amount), ...body, calculation: marketplaceBudget(amount).calculation }); }
    if (p.endsWith("/deal-budget")) { const value = marketplaceBudget(record.new_loan_amount); return json({ ...value, financing_context: { ...value.financing_context, plan_updated_at: record.updated_at } }); }
    if (p.endsWith("/collateral")) return json({ profile_id: PROFILE, enabled: false, revision: 1, can_edit: true, properties: [], assets: [], property_options: [], source_file_options: [] });
    if (p.endsWith("/client-terms")) return json({ profile_id: PROFILE, version: 0, status: "not_started", conditions: [], loan_type_options: [], calculation: {} });
    if (p.endsWith("/use-of-funds")) return json({ profile_id: PROFILE, revision: 1, currency: "USD", requested_amount: 175000, can_edit: true, items: [], complete: false, allocated_amount: 0, remaining_amount: 175000, warnings: [], requires_exact_allocation: false });
    if (p.endsWith("/sources/lookup") && options.lookupFailure && !lookupFailed) { lookupFailed = true; return json({ detail: "Synthetic offer lookup temporarily unavailable" }, 503); }
    if (p.endsWith("/sources/lookup")) return json({ listing: options.existingListing || created ? { id: "synthetic-listing", ref: "CP-SYNTHETIC", status: "draft" } : null });
    if (p.endsWith("/sources/suggest-terms")) return json({ profile_id: PROFILE, income_annual: 180000, existing_debt_service_monthly: 2000, products: [marketplaceProduct(record.new_loan_amount)] });
    if (p.endsWith("/marketplace-publication")) return json({ profile_id: PROFILE, listing: options.existingListing || created ? marketplaceListing(record.new_loan_amount) : null, can_manage: options.role !== "loan_exec" });
    if (p.endsWith("/listings/ai-draft")) return json({ profile_id: PROFILE, draft_id: "example-ai-listing-draft", source_fingerprint: `source-${record.updated_at}`, deal_budget_revision: 1, draft: { name: body.current_title || "Example workspace financing", summary: body.current_summary || "Synthetic financing draft", vertical: "main_street" }, field_provenance: [], missing: [], warnings: [], preserved_fields: ["name", "summary"] });
    if (p.endsWith("/listings/prefill")) return json({ profile_id: PROFILE, source_kind: "profile", name: "Example workspace financing", vertical: "main_street", summary: "Saved synthetic financing", products: [marketplaceProduct(record.new_loan_amount)], existing_listing: null });
    if (p.endsWith("/listings") && method === "POST") { created += 1; savedName = String(body.name); savedSummary = String(body.summary); return json({ ...marketplaceListing(record.new_loan_amount), name: savedName, summary: savedSummary }); }
    if (p === "/capital/admin/listings/synthetic-listing") return json({ ...marketplaceListing(record.new_loan_amount), name: savedName, summary: savedSummary });
    if (p.endsWith("/refresh-snapshot")) return json({ ...marketplaceListing(record.new_loan_amount), name: savedName, summary: savedSummary });
    if (p.endsWith("/financial-plan") && method === "PUT") { await planGate; record = { ...record, ...body, updated_at: "2026-11-11T17:00:02Z" }; return json({ profile_id: PROFILE, record }); }
    if (p === `/application-profiles/${PROFILE}`) return json({ id: PROFILE, intake_id: INTAKE, vertical: "mca" });
    throw new Error(`Unexpected workspace API: ${method} ${p}`);
  });
  await page.goto(ORIGIN + (options.url ?? `/files/${INTAKE}`));
  return { requests, errors, created: () => created, releasePlan };
}
const mutations = (f: Awaited<ReturnType<typeof fixture>>) => f.requests.filter(row => row.method !== "GET" && !/\/preview|\/evaluate|\/resolve|\/ai-draft/.test(row.path));
async function popup(page: Page, linkName: string) { const ready = page.waitForEvent("popup"); await page.getByRole("link", { name: linkName, exact: true }).click(); const child = await ready; await child.waitForLoadState(); expect(await child.evaluate(() => window.opener === null)).toBe(true); return child; }

// Cases below exercise actual page/context/editor trees; only auth/services and
// the unrelated intake-detail adapter are synthetic. No replacement editor buttons.

test("the file opens the selected small business program and its intake terms", async ({ page }) => {
  const desk = await fixture(page);
  await expect(page.getByRole("link", { name: "All files" })).toBeVisible();
  expect(desk.requests.some((request) => request.path.startsWith("/admin/small-business-loans/"))).toBe(false);
  await page.route(`**/api/v1/admin/ai-underwriter-leads/${INTAKE}*`, (route) => route.fulfill({
    json: { ...workspaceDetail(PROFILE), application_source: { campaign: "small_business_loans", recorded: true } },
  }));
  await page.route(`**/api/v1/admin/small-business-loans/reviews/${INTAKE}`, (route) => route.fulfill({ json: {
    intake_id: INTAKE,
    requested_funding_program: { program_key: "example_term", name: "Example Term Loan", requested_amount: 70000,
      minimum_amount: 25000, maximum_amount: 65000, minimum_term_months: 12, maximum_term_months: 36,
      amount_status: "outside_published_range", terms_version: 1 },
    small_business_loan_facts: { sic_code: "8021", naics_code: "621210", industry_description: "Example dental practice" },
  } }));
  await page.reload();
  const summary = page.locator("summary").filter({ hasText: "Example Term Loan" });
  await expect(summary).toContainText("Amount outside published range");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("$70,000", { exact: true })).toBeVisible();
  await expect(page.getByText("SIC 8021 · NAICS 621210", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "View current program" })).toHaveAttribute("href", "/settings?section=funding_programs&program=example_term");
});

test("internal notes stay available in every standalone file workspace and preserve a collapsed draft", async ({ page }, info) => {
  const f = await fixture(page, { notesLayout: true });
  for (const tool of ["forms", "operating-plan", "coverage", "terms", "use-of-funds", "marketplace"]) {
    await page.goto(`${ORIGIN}/files/${INTAKE}/workspace?tool=${tool}`);
    const access = page.getByRole("complementary", { name: "File internal notes access", exact: true });
    const toggle = access.getByRole("button", { name: "Internal notes", exact: true });
    await expect(toggle).toBeVisible();
    await toggle.click();
    const panel = access.getByRole("region", { name: "Internal file notes", exact: true });
    const draft = panel.getByRole("textbox", { name: "Write an internal note…", exact: true });
    await draft.fill(`Example unsent ${tool} note.`);
    const bounds = await panel.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    const mobileNav = page.getByRole("navigation", { name: "Primary mobile navigation", exact: true });
    if (await mobileNav.isVisible()) {
      const navBounds = await mobileNav.boundingBox();
      const toggleBounds = await access.getByRole("button", { name: "Close internal notes", exact: true }).boundingBox();
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(navBounds!.y);
      expect(toggleBounds!.y + toggleBounds!.height).toBeLessThanOrEqual(navBounds!.y);
    }
    if (tool === "coverage") await page.screenshot({ path: info.outputPath("internal-notes-workspace.png") });
    await panel.getByRole("button", { name: "Collapse internal notes", exact: true }).click();
    await expect(panel).toBeHidden();
    await access.getByRole("button", { name: "Internal notes", exact: true }).click();
    await expect(draft).toHaveValue(`Example unsent ${tool} note.`);
  }
  expect(f.requests.filter(row => row.method === "POST" && row.path.startsWith("/communications/"))).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("actual file editor links open internal workspaces in new tabs without mutating", async ({ page }) => {
  const f = await fixture(page, { requirementActions: true, linkedDebt: true, existingListing: true }); await expect(page.getByRole("heading", { name: BUSINESS, exact: true })).toBeVisible();
  for (const tool of ["forms", "operating-plan", "coverage", "terms", "use-of-funds"]) {
    const link = page.locator(`a[href^="/files/${INTAKE}/workspace?tool=${tool}"]`).first(); await expect(link).toHaveAttribute("target", "_blank"); await expect(link).toHaveAttribute("rel", /noopener/);
  }
  const offer = page.getByRole("link", { name: "Review and publish offer", exact: true }); await expect(offer).toHaveCount(1); await expect(offer).toHaveAttribute("href", "/admin/marketplace/synthetic-listing"); await expect(offer).toHaveAttribute("target", "_blank"); await expect(offer).toHaveAttribute("rel", /noopener/); await expect(page.getByRole("link", { name: /Open marketplace setup|Manage listing|Documents and publish/ })).toHaveCount(0);
  const contact = page.getByRole("textbox", { name: /Business street address/ }); await contact.fill("Unsaved original file contact detail"); await offer.click({ trial: true }); const parentUrl = page.url(), parentAnchor = (await offer.boundingBox())!.y;
  const offerReady = page.waitForEvent("popup"); await offer.click(); const offering = await offerReady; await offering.waitForURL(`${ORIGIN}/admin/marketplace/synthetic-listing`);
  expect(await offering.evaluate(() => window.opener === null)).toBe(true); expect(page.url()).toBe(parentUrl); expect(Math.abs((await offer.boundingBox())!.y - parentAnchor)).toBeLessThan(4); await expect(contact).toHaveValue("Unsaved original file contact detail"); expect(mutations(f)).toEqual([]); await offering.close();
  const link = page.getByRole("link", { name: "Open worksheet", exact: true }); const ready = page.waitForEvent("popup"); await link.click(); const child = await ready;
  await expect(child.getByRole("heading", { name: "Financial forms", exact: true })).toBeVisible(); expect(child.url()).toContain("kind=debt_schedule"); expect(child.url()).toContain("view=worksheet"); expect(await child.evaluate(() => window.opener === null)).toBe(true);
  await expect(child.getByRole("tab", { name: "Worksheet", exact: true })).toHaveAttribute("aria-selected", "true"); await expect(child).toHaveTitle(`Financial forms · ${BUSINESS}`); await expect(child.getByRole("button", { name: "Documents for Example lender: 1 linked", exact: true })).toBeVisible(); await expect(child.getByRole("button", { name: /Restore workspace size|Expand workspace/ })).toHaveCount(0); await expect(child.getByRole("link", { name: "Back to file", exact: true })).toHaveAttribute("href", `/files/${INTAKE}`);
  expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]); await child.close();
  const requirement = page.getByRole("link", { name: "Fill in use of proceeds", exact: true }); await expect(requirement).toHaveAttribute("href", `/files/${INTAKE}/workspace?tool=use-of-funds`);
  const budgetChild = await popup(page, "Fill in use of proceeds"); await expect(budgetChild.getByRole("heading", { name: "Program criteria and use of funds", exact: true })).toBeVisible(); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]); await budgetChild.close();
});

test("a child saved version announces IDs only while the original file URL scroll and an unrelated contact draft stay intact", async ({ page }, info) => {
  const f = await fixture(page, { simpleParent: true }); await expect(page.getByText("No plan yet", { exact: true })).toBeVisible(); const title = page.getByRole("textbox", { name: /Business street address/ }); await title.fill("Unsubmitted operator street");
  const launch = page.getByRole("link", { name: "Open earnings plan", exact: true }); await launch.scrollIntoViewIfNeeded(); const original = { url: page.url(), scroll: await page.evaluate(() => scrollY), anchorTop: (await launch.boundingBox())!.y, inputTop: (await title.boundingBox())!.y };
  const child = await popup(page, "Open earnings plan"); await title.evaluate(node => (node as HTMLInputElement).focus({ preventScroll: true })); expect(await page.evaluate(() => scrollY)).toBe(original.scroll); await expect(child.getByRole("heading", { name: "Operating expenses and earnings plan", exact: true }).first()).toBeVisible();
  // The plan draws its own header on its page: one title, the business, the way back; the console page adds no second one.
  await expect(child.getByRole("heading", { level: 1 })).toHaveCount(1); await expect(child.locator("[data-earnings-plan]")).toContainText(BUSINESS); await expect(child.locator("[data-earnings-plan]")).toContainText("Staff view");
  await child.getByRole("navigation", { name: "Plan steps" }).getByRole("button").nth(3).click(); await child.getByLabel("Plan and handoff notes").fill("Example edited workspace business");
  await expect.poll(() => f.requests.filter(row => row.path.endsWith("/operating-plan/v2/draft")).length).toBe(1);
  await child.getByRole("button", { name: "Save version and PDF", exact: true }).click(); await expect(child.getByText(/Version 2 saved/).first()).toBeVisible(); await expect(child.locator("[data-save-state]")).toHaveText("Saved as v2");
  // The draft went first, then the version; the plan itself is not sent again with the version.
  const writes = f.requests.filter(row => row.method !== "GET" && /operating-plan\/v2\/draft|financial-workspace\/versions/.test(row.path)); expect(writes.map(row => row.path.split("/").slice(-2).join("/"))).toEqual(["v2/draft", "financial-workspace/versions"]); expect(Object.keys(writes[1].body).sort()).toEqual(["base_version_id", "expected_revision", "family_id", "idempotency_key", "kind", "submit"]);
  await expect(page.getByText("Changes were saved in another tab.", { exact: true })).toBeVisible(); expect(page.url()).toBe(original.url); await info.attach("parent-position", { body: JSON.stringify({ before: original, after: { scroll: await page.evaluate(() => scrollY), anchorTop: (await launch.boundingBox())!.y, inputTop: (await title.boundingBox())!.y } }), contentType: "application/json" }); expect(Math.abs((await launch.boundingBox())!.y - original.anchorTop)).toBeLessThanOrEqual(1); expect(Math.abs((await title.boundingBox())!.y - original.inputTop)).toBeLessThanOrEqual(1); await expect(title).toHaveValue("Unsubmitted operator street"); await expect(title).toBeFocused();
  const messages = await child.evaluate(() => (window as unknown as { fixtureMessages: Json[] }).fixtureMessages); expect(messages.length).toBeGreaterThan(0);
  for (const event of messages) { expect(Object.keys(event).sort()).toEqual(["authScope", "eventId", "intakeId", "profileId", "tool", "type", "version"]); expect(event.intakeId).toBe(INTAKE); expect(event.profileId).toBe(PROFILE); expect(JSON.stringify(event)).not.toContain("Example edited workspace business"); }
  const bannerLink = page.getByRole("link", { name: "Refresh file in a new tab", exact: true }); await expect(bannerLink).toHaveAttribute("href", `/files/${INTAKE}`); await expect(bannerLink).toHaveAttribute("target", "_blank"); await expect(bannerLink).toHaveAttribute("rel", /noopener/);
  await child.getByRole("heading", { name: "Operating expenses and earnings plan", exact: true }).first().evaluate(node => node.scrollIntoView({ block: "start", behavior: "instant" })); await child.screenshot({ path: info.outputPath("operating-workspace.png"), fullPage: false });
  await child.getByRole("link", { name: "Back to file", exact: true }).click(); await child.waitForURL(`${ORIGIN}/files/${INTAKE}`); await expect(child.getByRole("heading", { name: BUSINESS, exact: true })).toBeVisible(); expect(f.errors).toEqual([]); await child.close();
});

for (const [tool, label, control] of [
  ["coverage", "Coverage plan", "New loan amount"], ["terms", "Loan terms", null],
  ["use-of-funds", "Program criteria and use of funds", null], ["marketplace", "Review and publish offer", null],
] as const) test(`direct ${tool} workspace renders the actual owner without passive save create or publication`, async ({ page }, info) => {
  const f = await fixture(page, { url: `/files/${INTAKE}/workspace?tool=${tool}` }); await expect(page.getByRole("heading", { name: label, exact: true }).first()).toBeVisible(); await expect(page.getByRole("link", { name: "Back to file", exact: true })).toHaveAttribute("href", `/files/${INTAKE}`);
  if (control) await expect(page.getByLabel(control, { exact: true })).toBeVisible();
  if (tool === "use-of-funds") await expect(page.getByRole("heading", { name: "How will the requested funds be used?", exact: true })).toBeVisible();
  if (tool === "marketplace") { await expect(page.getByRole("button", { name: "Save & create listing draft", exact: true })).toBeEnabled(); expect(f.created()).toBe(0); }
  await expect(page.getByRole("dialog")).toHaveCount(0); expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe("hidden");
  const before = await page.evaluate(() => scrollY); await page.mouse.move(180, 450); await page.mouse.wheel(0, 450); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual((await page.viewportSize())!.width); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
  if (tool === "marketplace") { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: info.outputPath("marketplace-workspace.png"), fullPage: false }); }
});

test("authorized staff resolves the intake profile and ignores forged profile query authority", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec", missingProfile: true, url: `/files/${INTAKE}/workspace?tool=operating-plan&profile_id=forged-profile` }); await expect(page.getByRole("navigation", { name: "Plan steps" }).getByRole("button")).toHaveCount(4);
  const resolve = f.requests.filter(row => row.path === "/application-profiles/resolve"); expect(resolve).toHaveLength(1); expect(resolve[0].body).toEqual({ source_kind: "intake", source_id: INTAKE });
  const planReads = f.requests.filter(row => row.path.includes("/operating-plan/")); expect(planReads.map(row => `${row.method} ${row.path}`)).toEqual([`GET /application-profiles/${PROFILE}/operating-plan/v2`]);
  // Opening the plan reads it once and creates nothing: no draft, no form family, no version.
  expect(f.requests.some(row => row.path.includes("/financial-workspace"))).toBe(false); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("non-desk role cannot render a standalone financial editor", async ({ page }) => {
  const f = await fixture(page, { role: "field_rep", url: `/files/${INTAKE}/workspace?tool=operating-plan` }); await expect(page.getByText("This workspace requires file access.", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Plan steps" })).toHaveCount(0); await expect(page.getByRole("button", { name: /Save version|Complete required items/ })).toHaveCount(0);
  await expect.poll(() => f.requests.filter(row => /\/financial-workspace|\/financial-cockpit|\/operating-plan/.test(row.path)).length).toBe(0); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("draft revision conflict retains entered values and never emits a saved-version notice", async ({ page }) => {
  const f = await fixture(page, { conflict: true, url: `/files/${INTAKE}/workspace?tool=operating-plan` }); await page.getByRole("navigation", { name: "Plan steps" }).getByRole("button").nth(3).click(); await page.getByLabel("Plan and handoff notes").fill("Retained conflicted business");
  await expect(page.getByRole("alert").filter({ hasText: "changed somewhere else" })).toBeVisible(); await expect(page.getByLabel("Plan and handoff notes")).toHaveValue("Retained conflicted business"); await expect(page.getByRole("button", { name: "Save version and PDF", exact: true })).toBeDisabled();
  // Saving stops for good until the plan is reloaded: the one refused draft is the only write.
  await page.waitForTimeout(2500); expect(f.requests.filter(row => row.path.endsWith("/operating-plan/v2/draft"))).toHaveLength(1);
  expect(await page.evaluate(() => (window as unknown as { fixtureMessages: unknown[] }).fixtureMessages)).toEqual([]); expect(f.requests.filter(row => row.path.endsWith("/financial-workspace/versions"))).toEqual([]); expect(f.errors).toEqual([]);
});

test("cross-tab receiver rejects wrong authority and financial payloads without replaying actions", async ({ page }) => {
  const f = await fixture(page); await expect(page.getByRole("heading", { name: BUSINESS, exact: true })).toBeVisible();
  await page.evaluate(({ intakeId, profileId }) => { const channel = new BroadcastChannel("qc-file-workspaces-v1"), base = { version: 1, type: "saved", eventId: "test-event", intakeId, profileId, authScope: "example-staff:session-1", tool: "forms" }; for (const value of [{ ...base, authScope: "other-staff:session" }, { ...base, intakeId: "other-file" }, { ...base, profileId: "other-profile" }, { ...base, body: { loan_amount: 999999 } }]) channel.postMessage(value); channel.close(); }, { intakeId: INTAKE, profileId: PROFILE });
  await expect.poll(() => page.evaluate(() => (window as unknown as { fixtureDeliveries: number }).fixtureDeliveries)).toBeGreaterThanOrEqual(4); await expect(page.getByText("Changes were saved in another tab.", { exact: true })).toHaveCount(0); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("non-file callers retain their existing financial workspace drawer and restore native page scrolling", async ({ page }) => {
  const f = await fixture(page, { url: "/legacy" }); await page.getByRole("button", { name: "Open earnings plan", exact: true }).click(); const dialog = page.getByRole("dialog", { name: "Earnings plan", exact: true }); await expect(dialog).toBeVisible(); await expect(dialog.getByRole("navigation", { name: "Plan steps" }).getByRole("button")).toHaveCount(4); await expect(dialog.getByRole("link", { name: "Back to file", exact: true })).toHaveCount(0); await dialog.getByRole("button", { name: "Close", exact: true }).first().click(); await expect(dialog).toHaveCount(0);
  await page.mouse.move(180, 450); await page.mouse.wheel(0, 400); await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0); expect(await page.evaluate(() => document.body.style.overflow)).not.toBe("hidden"); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("standalone marketplace reuses the real guarded loan save before creating a draft", async ({ page }) => {
  const f = await fixture(page, { holdPlan: true, url: `/files/${INTAKE}/workspace?tool=marketplace` }); await page.getByLabel("New loan amount", { exact: true }).fill("225000");
  const summary = page.getByLabel("Listing summary", { exact: true }); await summary.fill("Retained first-offer workspace wording"); const original = page.url();
  for (const [name, expected] of [["Structure loan / Coverage plan", `/files/${INTAKE}/workspace?tool=terms`], ["Package readiness", `/files/${INTAKE}?workspace=package`], ["Open the evidence room", `/files/${INTAKE}?section=evidence`]] as const) {
    const child = await popup(page, name); const url = new URL(child.url()), destination = new URL(ORIGIN + expected); expect(url.pathname).toBe(destination.pathname); expect(url.search).toBe(destination.search);
    if (name === "Package readiness") { await expect(child.getByRole("heading", { name: "Investor package & capital partners", exact: true })).toBeVisible(); await expect(child.locator("#package-readiness")).toBeInViewport(); }
    await expect(summary).toHaveValue("Retained first-offer workspace wording"); expect(page.url()).toBe(original); await child.close();
  }
  const create = page.getByRole("button", { name: "Save & create listing draft", exact: true }); await expect(create).toBeEnabled(); await create.click();
  try { await expect.poll(() => f.requests.filter(row => row.method === "PUT" && row.path.endsWith("/financial-plan")).length).toBe(1); expect(f.created()).toBe(0); await expect(create).toBeDisabled(); }
  finally { f.releasePlan(); }
  await expect.poll(() => f.created()).toBe(1); const write = f.requests.find(row => row.method === "POST" && row.path.endsWith("/listings"))!; expect((write.body.products as Json[])[0].amount).toBe(225000); expect(write.body.summary).toBe("Retained first-offer workspace wording");
  await expect(summary).toHaveValue("Retained first-offer workspace wording"); expect(page.url()).toBe(original);
  expect(f.requests.filter(row => /\/publish|\/issue|\/send/.test(row.path))).toEqual([]); expect(f.errors).toEqual([]);
});

test("the package link holds the package section in view until the person takes over", async ({ page }) => {
  const f = await fixture(page, { url: `/files/${INTAKE}?workspace=package` });
  const section = page.locator("#package-readiness");
  const settle = () => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(section).toBeInViewport();
  // The cards above are still filling in. Whatever they push down is brought back into view.
  await page.evaluate(() => { document.body.style.paddingTop = "1800px"; document.body.append(document.createElement("i")); });
  await settle();
  await expect(section).toBeInViewport();
  // A key press (or a wheel, a click, a touch) hands the page back: the person goes to the top,
  // the page keeps changing, and nothing pulls it back to the section.
  await page.keyboard.press("Shift");
  await page.evaluate(() => { window.scrollTo(0, 0); document.body.append(document.createElement("i")); });
  await settle();
  await expect(section).not.toBeInViewport();
  expect(f.errors).toEqual([]);
});

test("coverage cross-tool debt and full-terms links open working owners while preserving its unsaved loan", async ({ page }) => {
  const f = await fixture(page, { url: `/files/${INTAKE}/workspace?tool=coverage` }); const amount = page.getByLabel("New loan amount", { exact: true }); await amount.fill("225000"); const original = page.url();
  for (const [name, tool, heading] of [["Open working debt schedule", "forms", "Financial forms"], ["Expand full loan terms", "terms", "Loan terms"]] as const) {
    const ready = page.waitForEvent("popup"); await page.getByRole("link", { name, exact: true }).click(); const child = await ready; await expect(child.getByRole("heading", { name: heading, exact: true })).toBeVisible(); expect(new URL(child.url()).searchParams.get("tool")).toBe(tool); expect(await child.evaluate(() => window.opener === null)).toBe(true); await expect(amount).toHaveValue("225000"); expect(page.url()).toBe(original); await child.close();
  }
  expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("legacy marketplace workspace looks up the canonical offer and never treats a failed read as first creation", async ({ page }) => {
  const f = await fixture(page, { existingListing: true, lookupFailure: true, url: `/files/${INTAKE}/workspace?tool=marketplace` });
  await expect(page.getByText("The saved offer could not be checked. No draft was created.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save & create listing draft", exact: true })).toHaveCount(0); await expect(page.getByLabel("New loan amount", { exact: true })).toHaveCount(0);
  expect(mutations(f)).toEqual([]); await page.getByRole("button", { name: "Retry offer lookup", exact: true }).click();
  await page.waitForURL(`${ORIGIN}/admin/marketplace/synthetic-listing`); expect(f.created()).toBe(0); expect(mutations(f)).toEqual([]); expect(f.errors).toEqual([]);
});
