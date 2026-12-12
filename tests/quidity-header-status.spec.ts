import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { statusFixture, deliveryEvent } from "../src/lib/__tests__/fixtures/quidityStatusFixture";
import type { QuidityStatusSummary } from "../src/lib/quidityStatus";
import { WORKSPACE_INTAKE as INTAKE, WORKSPACE_PROFILE as PROFILE } from "./fixtures/fileWorkspaceNavigation";

const ORIGIN = "https://quidity-header.test";
const OTHER_INTAKE = "99000000-0000-4000-8000-000000000099";
const OTHER_PROFILE = "99000000-0000-4000-8000-000000000098";
let script: Buffer, css: Buffer;
const componentMocks: Record<string,string> = {
  "@/components/design-system/PreparationProgress": "export const PreparationProgress=()=>null;",
  "@/components/file/FileTeamStrip": "export const FileTeamStrip=()=>null;",
  "@/components/file/FileTimeline": "export const FileTimeline=()=>null;",
  "@/components/admin/MerchantOfferStrip": "export const MerchantOfferStrip=()=>null;",
  "@/components/admin/DealerTermSheetDocumentActions": "export const DealerTermSheetDocumentActions=()=>null;",
  "@/components/marketplace/MarketplacePublishStrip": "export const MarketplacePublishStrip=()=>null;",
  "@/components/admin/LeadCockpit": "export const LeadCockpit=()=>null;",
  "@/components/admin/LeadCreditPanel": "export const LeadCreditPanel=()=>null;",
  "@/components/admin/LeadContractsPanel": "export const LeadContractsPanel=()=>null;",
  "@/components/admin/LeadProgramFitPanel": "export const LeadProgramFitPanel=()=>null;",
  "@/components/admin/LeadDscrPanel": "export const LeadDscrPanel=()=>null;",
  "@/components/application/FundingRequestControl": "export const FundingRequestControl=()=>null;",
  "@/components/file/FinancingProposalSummary": "export const FinancingProposalSummary=()=>null;",
  "@/components/communications/CommunicationUnreadBadge": "export const CommunicationUnreadBadge=()=>null;\nexport const CommunicationUnreadBar=()=>null;",
  "@/components/file/ContactActions": "export const EmailContact=()=>null;\nexport const PhoneContact=()=>null;",
  "@/components/file/PersonalUseReviewBanner": "export const PersonalUseReviewBanner=()=>null;",
  "@/components/file/ReApplicationPanel": "export const ReApplicationPanel=()=>null;",
  "@/components/file/FileSsnPanel": "export const FileSsnPanel=()=>null;",
  "@/components/operator/PipelineApprovalFields": "export const PipelineApprovalFields=()=>null;",
  "./FundingPackageWorkspace": "export const FundingPackageWorkspace=()=>null;",
  "./InvestorPackageDetails": "export const InvestorPackageDetails=()=>null;\nexport const InvestorReportReferenceButton=()=>null;",
  "./PackageDocumentActions": "export const PackageDocumentActions=()=>null;",
  "@/components/admin/BankerSubmissionModal": "export const BankerSubmissionModal=()=>null;",
  "@/components/admin/IntakeNotificationRoutingDrawer": "export const IntakeNotificationRoutingDrawer=()=>null;",
  "@/components/application/ApplicationVerificationWorkspace": "export const ApplicationVerificationWorkspace=()=>null;",
  "@/components/application/ApplicationEvidenceWorkspace": "export const ApplicationEvidenceWorkspace=()=>null;",
  "@/components/application/ApplicationClassificationPanel": "export const ApplicationClassificationPanel=()=>null;",
  "@/components/application/ApplicationIntelligencePanel": "export const ApplicationIntelligencePanel=()=>null;",
  "@/components/application/CapitalReadinessPanel": "export const CapitalReadinessPanel=()=>null;",
  "@/components/application/ExtractedFactsReview": "export const ExtractedFactsReview=()=>null;",
  "@/components/application/ApplicationAuditTimeline": "export const ApplicationAuditTimeline=()=>null;",
  "@/components/admin/ProductionPackageTab": "export const ProductionPackageTab=()=>null;",
  "@/components/application/ApplicationMissingItemCommunications": "export const ApplicationMissingItemCommunications=()=>null;",
  "@/components/application/ApplicationClientTermsPanel": "export const ApplicationClientTermsPanel=()=>null;",
  "@/components/file/UnderwritingFlow": "export const UnderwritingFlow=props=><output role='status' aria-label='Passive publication status'>{props.publication?.label||'Publication unavailable'}</output>;",
  "@/components/communications/AIIntakeClientCommunications": "export const AIIntakeClientConversation=()=>null;\nexport const AIIntakeEmailWorkspace=()=>null;",
  "@/components/communications/OfferDeliveryComposer": "export const OfferDeliveryComposer=()=>null;",
  "@/components/communications/OfferDeliveryHistory": "export const OfferDeliveryHistory=()=>null;",
  "@/components/broker/LeadNotesPanel": "export const LeadNotesPanel=()=>null;",
  "@/components/buckets/BucketWorkspaceOverlay": "export const BucketWorkspaceOverlay=()=>null;",
  "@/components/payments/PaymentsWorkspace": "export const PaymentsWorkspace=()=>null;",
  "@/components/file/cockpit/FinancialCockpit": "export const FinancialCockpit=()=>null;",
  "@/components/application/ApplicationProgramReadiness": "export const ApplicationProgramReadiness=()=>null;"
};


test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-quidity-header-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks = { ...componentMocks,
    "@/hooks/useApi": `import{useSyncExternalStore}from'react';const call=(...args)=>window.fixtureApi(...args);const subscribe=fn=>{window.addEventListener('fixture-actor-change',fn);return()=>window.removeEventListener('fixture-actor-change',fn)};${names.map(name=>name==='useAuthedApi'?'export const useAuthedApi=()=>call;':name==='useCurrentUser'?"export const useCurrentUser=()=>{const data=useSyncExternalStore(subscribe,()=>window.fixtureActor);return{data,isLoading:false,authReady:true,authScope:data.id+':test-session'}};":name==='useDevUser'?'export const useDevUser=()=>null;':`export const ${name}=()=>({isPending:false,isLoading:false,data:null,mutateAsync:async()=>({}),refetch:async()=>({})});`).join('\n')}`,
    "@/lib/consoleAuth": "const token=async()=> 'synthetic-staff-token';export const isVisualQa=false;export const visualQaUser=()=>null;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,userId:window.fixtureActor.id,sessionId:'test-session',getToken:window.fixtureToken});",
    "@/hooks/usePackageArtifacts": "export const usePackageArtifacts=()=>({snapshot:null,denied:false,loading:false,error:null,refresh:async()=>{}});",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": "export const useParams=()=>({});export const usePathname=()=>'/files/test';export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push:()=>{},replace:()=>{},back:()=>{}});",
    "next/dynamic": "import React,{lazy,Suspense}from'react';export default(loader,options={})=>{const Component=lazy(async()=>{const value=await loader();return typeof value==='function'?{default:value}:value});return props=><Suspense fallback={options.loading?React.createElement(options.loading):null}><Component {...props}/></Suspense>};",
    "@/store/role": "export const useActiveProfile=()=>({email:'operator@example.test'});",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useMemo,useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{LeadDetailPanel}from'@/components/file/LeadDetailPanel';import{workspaceDetail}from'./tests/fixtures/fileWorkspaceNavigation';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureInvalidateStatus=()=>client.invalidateQueries({queryKey:['quidity-status']});window.fixtureCachedStatuses=()=>client.getQueriesData({queryKey:['quidity-status']}).map(row=>row[1]);window.fixtureApi=(p,o={})=>api(p,{...o,authToken:'synthetic-staff-token'});const noop=async()=>{};function App(){const[id,setId]=useState('${INTAKE}'),[revision,setRevision]=useState(0),[shown,setShown]=useState(true);window.fixtureSwitchFile=()=>setId(x=>x==='${INTAKE}'?'${OTHER_INTAKE}':'${INTAKE}');window.fixtureCloseFile=()=>setShown(false);window.fixtureRerender=()=>setRevision(x=>x+1);window.fixtureHoldToken=()=>{let release;const pending=new Promise(resolve=>{release=resolve});window.fixtureToken=()=>pending;window.fixtureReleaseToken=()=>release('synthetic-staff-token');setRevision(x=>x+1)};window.fixtureChurnToken=()=>{window.fixtureToken=async()=> 'synthetic-staff-token';setRevision(x=>x+1)};window.fixtureActorChange=change=>{window.fixtureActor={...window.fixtureActor,...change};window.dispatchEvent(new Event('fixture-actor-change'))};const detail=useMemo(()=>{const d=workspaceDetail(id==='${INTAKE}'?'${PROFILE}':'${OTHER_PROFILE}');return{...d,intake:{...d.intake,id,business_name:id==='${INTAKE}'?'Example one LLC':'Example two LLC',...(window.fixtureEconomics?{profile_id:d.application_profile_id,projected_fee_economics:window.fixtureEconomics,closing_milestone:{date:'2026-01-01',label:'Planned funding',source:'saved_plan',is_actual:false,status:'planned',edit_action:'edit_plan'}}:{})}}},[id]);return <main className='app' style={{display:'block',padding:12,maxWidth:1440,margin:'auto'}}><div style={{display:'flex',gap:10,marginBottom:10}}><button onClick={window.fixtureRerender}>Render unrelated state</button><button onClick={window.fixtureChurnToken}>Churn token callback</button><button onClick={window.fixtureSwitchFile}>Switch synthetic file</button><button onClick={()=>setShown(true)}>Reopen synthetic file</button><output aria-label='Unrelated revision'>{revision}</output></div>{shown?<LeadDetailPanel detail={detail} loading={false} initialView='workspace' initialActiveTab='workspace' canGovern canDelete onClose={()=>setShown(false)} onExport={noop} onRefresh={noop} onGenerateSummary={noop} onGeneratePacket={noop} onGeneratePackage={noop} onGeneratePrequalification={noop} onPreviewEmail={noop} onSendEmail={noop} onIngestFromDrive={noop} onRerun={()=>{}} rerunning={false} cockpitResponse={null} cockpitAdapter={null} onCockpitResponse={()=>{}} onDownloadZip={noop} onLinkBucketIntake={()=>{}} onPostNote={noop} onUpdateOutcomeStatus={noop} onUpdateLanguage={noop} onUpdateContact={noop} onCancelDeletionRequest={noop} onConfirmDeletion={noop}/>:<p>File closed</p>}</main>};const tree=<QueryClientProvider client={client}><ConfirmationProvider><App/></ConfirmationProvider></QueryClientProvider>;createRoot(document.getElementById('root')).render(location.search.includes('strict')?<React.StrictMode>{tree}</React.StrictMode>:tree);` }, outfile:path.join(directory,'app.js'),bundle:true,platform:'browser',format:'iife',jsx:'automatic',nodePaths:[path.join(root,'node_modules')],alias:{'@/app/globals.css':path.join(directory,'globals.css'),'@':path.join(root,'src')},define:{'process.env':JSON.stringify({NODE_ENV:'development',NEXT_PUBLIC_API_URL:ORIGIN})},external:['node:module','node:fs','node:fs/promises','node:url','node:path','@napi-rs/canvas'],loader:{'.module.css':'local-css'},logLevel:'silent',plugins:[{name:'synthetic-related-workspaces',setup(build:{onResolve:(o:{filter:RegExp},cb:(a:{path:string})=>unknown)=>void;onLoad:(o:{filter:RegExp;namespace:string},cb:(a:{path:string})=>unknown)=>void}){build.onResolve({filter:/.*/},a=>a.path in mocks?{path:a.path,namespace:'synthetic'}:undefined);build.onLoad({filter:/.*/,namespace:'synthetic'},a=>({contents:mocks[a.path as keyof typeof mocks],loader:'tsx',resolveDir:root}));}}]});
  [script,css]=await Promise.all([readFile(path.join(directory,'app.js')),readFile(path.join(directory,'app.css'))]);
});


type Observed = { method: string; path: string; action: string | null };
async function fixture(page: Page, options: { summary?: QuidityStatusSummary; role?: string; holdStatus?: boolean; initialLog?: boolean; startedOnlyLog?: boolean; statusFailure?: boolean } = {}) {
  const calls: Observed[] = [], errors: string[] = [], unexpected: string[] = [];
  const first = options.summary ?? statusFixture(), summaries: Record<string, QuidityStatusSummary> = { [PROFILE]: first, [OTHER_PROFILE]: statusFixture({ status: "not_submitted", reference_id: null, app_acknowledged: false, provider_received_count: 0, uncertain_upload_count: 0 }) };
  const events = options.startedOnlyLog ? [deliveryEvent({ id: "started-only-event", attempt_id: "started-only-attempt", attempt_number: null, operation: "get_application", event_type: "started", environment: "live", occurred_at: "2026-12-10T11:00:00Z", http_status: null, outcome: "started", reason: null, request_id: null, request_started_at: null, request_finished_at: null, response_received: false, validation_stage: null, document_type: null, statement_month: null, account_last_four: null })] : [deliveryEvent({ id: "upload-start", event_type: "started", outcome: "started", http_status: null, request_finished_at: null, request_id: null, occurred_at: "2026-12-10T12:00:00Z" }), deliveryEvent({ document_metadata: { ignored: "synthetic-provider-body-sentinel" } })];
  const state = { summaries, statusFailure: options.statusFailure ?? false, statusDenied: 0, logsDenied: 0, providerError: false, holdStatus: options.holdStatus ?? false, releaseStatus: () => {}, completedStatusReplies: 0 };
  await page.addInitScript(role => { Object.assign(window, { fixtureActor: { id: "staff-one", name: "Synthetic operator", email: "operator@example.test", role }, fixtureToken: async () => "synthetic-staff-token" }); }, options.role ?? "super_admin");
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== ORIGIN) { unexpected.push(request.url()); return route.abort("blockedbyclient"); }
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill({ contentType: "text/html", body: '<html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
    const path = url.pathname.slice(7), method = request.method(), match = path.match(/^\/application-profiles\/([^/]+)\/quidity(?:\/(status|delivery-log|refresh))?$/);
    calls.push({ method, path, action: match?.[2] ?? null });
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    if (path.startsWith("/admin/funding-programs/ultraflex-cases/")) return json({ detail: "No staged UltraFlex case" }, 404);
    if (match) {
      const summary = state.summaries[match[1]] ?? first, action = match[2];
      if (action === "status" && method === "GET") {
        if (state.holdStatus && match[1] === PROFILE) { state.holdStatus = false; await new Promise<void>(resolve => { state.releaseStatus = resolve; }); }
        const reply = state.statusDenied ? json({ detail: "Synthetic access denied" }, state.statusDenied) : state.statusFailure ? json({ detail: "Synthetic status unavailable" }, 503) : json(summary); await reply; state.completedStatusReplies++; return;
      }
      if (action === "delivery-log" && method === "GET") { if (state.logsDenied) return json({ detail: "Synthetic log access denied" }, state.logsDenied); return json(url.searchParams.has("cursor") ? { events: [deliveryEvent({ id: "refresh-finished", attempt_id: "refresh-attempt", attempt_number: null, operation: "get_application", http_status: 200, outcome: "checked", document_type: null, statement_month: null, account_last_four: null, request_id: "req_synthetic_refresh", reason: null, validation_stage: "application_metadata" })], next_cursor: null } : { events, next_cursor: "opaque-earlier-cursor" }); }
      if ((!action && method === "GET") || action === "refresh" && method === "POST") {
        if (state.providerError) summary.provider_error = true;
        return json({ configured: true, environment: "sandbox", submission: { id: "synthetic-receipt", status: "submitted", reference_id: summary.reference_id, request_id: null, environment: "sandbox", provider_status: "pending_info_docs", error: null, missing_required: [], recommended: [], attempts: 1 }, draft: {}, missing_fields: [], status_summary: summary, ...(options.initialLog ? { delivery_log: { events, next_cursor: "opaque-earlier-cursor" } } : {}) });
      }
      unexpected.push(`${method} ${path}`); return json({ detail: "Unexpected Quidity action" }, 409);
    }
    if (method !== "GET") { unexpected.push(`${method} ${path}`); return json({ detail: "Writes are blocked" }, 409); }
    if (path.endsWith("/room/reminder-status")) return json({ can_resend: false });
    return json({});
  });
  await page.goto(ORIGIN); return { calls, errors, unexpected, state };
}
const header = (page: Page) => page.locator(".intake-file-head");
const badge = (page: Page) => header(page).getByRole("button", { name: /^Quidity/ });
const drawer = (page: Page) => page.getByRole("dialog", { name: "Submit application to Quidity", exact: true });
const quidityCalls = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.path.includes("/quidity"));
function clean(f: Awaited<ReturnType<typeof fixture>>) { expect(f.errors).toEqual([]); expect(f.unexpected).toEqual([]); }

test("actual file header shows aggregate receipt count and date without loading sensitive draft before click", async ({ page }, info) => {
  const f = await fixture(page); await expect(badge(page)).toContainText("6 received · matching pending"); await expect(badge(page)).toContainText("2026");
  expect(quidityCalls(f).every(call => call.action === "status" && call.method === "GET")).toBe(true);
  await expect(header(page).getByRole("button", { name: "More actions for this file", exact: true })).toBeVisible();
  expect(await header(page).evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("quidity-header-receipt-status.png"), fullPage: false });
  await badge(page).focus(); await page.keyboard.press("Enter"); await expect(drawer(page)).toBeVisible();
  const overview = drawer(page).getByRole("region", { name: "Quidity delivery overview", exact: true });
  await expect(overview).toContainText("6 received · matching pending"); await expect(overview).toContainText("Application received"); await expect(overview).toContainText("Unconfirmed transfers");
  await page.screenshot({ path: info.outputPath("quidity-drawer-status-overview.png"), fullPage: false });
  expect(quidityCalls(f).filter(call => !call.action)).toHaveLength(1); expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});

test("confirmed historical receipts retain count and date with a separate failed-refresh warning", async ({ page }, info) => {
  const summary = statusFixture({ status: "documents_confirmed", confirmed_upload_count: 6, uncertain_upload_count: 0, last_received_at: "2026-12-10T12:00:00Z", provider_error: true });
  const f = await fixture(page, { summary }); await expect(badge(page)).toContainText("6 confirmed receipts"); await expect(badge(page)).toContainText("Refresh failed"); await expect(badge(page)).toContainText("2026");
  await badge(page).click(); await expect(drawer(page)).toContainText("last acknowledged counts and dates");
  await page.screenshot({ path: info.outputPath("quidity-preserved-receipt-refresh-warning.png"), fullPage: false });
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});

test("the collapsed delivery log loads only on expansion and GET200 is not a matched file receipt", async ({ page }, info) => {
  const f = await fixture(page); await expect(badge(page)).toContainText("6 received"); await badge(page).click(); await expect(drawer(page)).toBeVisible();
  expect(quidityCalls(f).filter(call => call.action === "delivery-log")).toHaveLength(0);
  await drawer(page).getByText("Delivery log", { exact: true }).click(); await expect(drawer(page)).toContainText("HTTP response"); await expect(drawer(page)).toContainText("201"); await expect(drawer(page)).toContainText("Result not confirmed"); await expect(drawer(page)).toContainText("req_synthetic_upload"); await expect(drawer(page)).not.toContainText("synthetic-provider-body-sentinel");
  await drawer(page).getByRole("button", { name: "Load earlier requests", exact: true }).click(); await expect(drawer(page)).toContainText("Provider status checked");
  const log = drawer(page).locator("details").filter({ has: page.locator("summary", { hasText: "Delivery log" }) });
  await expect(log.locator(".cellchip.c-ok")).toHaveCount(0); await expect(log).not.toContainText("Attempt null"); await expect(log).toContainText("200");
  await log.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-safe-delivery-log.png"), fullPage: false });
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});

test("late header status cannot cross file or role scope", async ({ page }) => {
  const f = await fixture(page, { holdStatus: true }); await expect.poll(() => quidityCalls(f).length).toBe(1);
  await page.getByRole("button", { name: "Switch synthetic file", exact: true }).click(); await expect(badge(page)).toContainText("Not submitted"); f.state.releaseStatus();
  await expect(badge(page)).not.toContainText("6 received");
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (value: object) => void }).fixtureActorChange({ role: "broker" })); await expect(badge(page)).toHaveCount(0);
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});

test("queued work polls saved status but does not refresh or send to the provider", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-10T12:10:00Z") });
  const f = await fixture(page, { summary: statusFixture({ status: "sending", pending_upload_count: 2, uncertain_upload_count: 0 }) }); await expect(badge(page)).toContainText("Sending / pending");
  const before = quidityCalls(f).length; await page.clock.fastForward(7100); await expect.poll(() => quidityCalls(f).length).toBeGreaterThan(before);
  expect(quidityCalls(f).every(call => call.action === "status" && call.method === "GET")).toBe(true); clean(f);
});

test("status errors do not invent an acknowledgement or expose an ACL-denied cached count", async ({ page }) => {
  const f = await fixture(page, { statusFailure: true }); await expect(badge(page)).toContainText("Status unavailable"); await expect(badge(page)).not.toContainText("received");
  f.state.statusFailure = false; await badge(page).click(); await expect(drawer(page)).toBeVisible(); await expect(badge(page)).toContainText("6 received");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).last().click(); f.state.statusDenied = 403;
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (value: object) => void }).fixtureActorChange({ id: "staff-two" })); await expect(badge(page)).toHaveCount(0);
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});


for (const status of [401, 403, 404]) test(`same-file summary access ${status} clears the cached receipt badge`, async ({ page }) => {
  const f = await fixture(page); await expect(badge(page)).toContainText("6 received"); f.state.statusDenied = status;
  await page.evaluate(() => (window as unknown as { fixtureInvalidateStatus: () => void }).fixtureInvalidateStatus());
  await expect(badge(page)).toHaveCount(0); expect(await page.evaluate(() => JSON.stringify((window as unknown as { fixtureCachedStatuses: () => unknown }).fixtureCachedStatuses()))).not.toContain("QDS-HEADER-SYNTHETIC"); expect(quidityCalls(f).every(call => call.action === "status" && call.method === "GET")).toBe(true); clean(f);
});

for (const status of [401, 403, 404]) test(`delivery-log access ${status} removes cached log and file summary`, async ({ page }) => {
  const f = await fixture(page); await expect(badge(page)).toContainText("6 received"); await badge(page).click(); await drawer(page).getByText("Delivery log", { exact: true }).click(); await expect(drawer(page)).toContainText("req_synthetic_upload");
  f.state.logsDenied = status; f.state.statusDenied = status; await drawer(page).getByRole("button", { name: "Refresh log", exact: true }).click();
  await expect(drawer(page)).not.toContainText("req_synthetic_upload"); await expect(badge(page)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify((window as unknown as { fixtureCachedStatuses: () => unknown }).fixtureCachedStatuses()))).not.toContain("QDS-HEADER-SYNTHETIC");
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});

test("temporary summary read failure keeps cached confirmed receipts with an amber warning", async ({ page }) => {
  const f = await fixture(page, { summary: statusFixture({ status: "documents_confirmed", confirmed_upload_count: 6, uncertain_upload_count: 0, last_received_at: "2026-12-10T12:00:00Z" }) });
  await expect(badge(page)).toContainText("6 confirmed receipts"); f.state.statusFailure = true;
  await page.evaluate(() => (window as unknown as { fixtureInvalidateStatus: () => void }).fixtureInvalidateStatus());
  await expect(badge(page)).toContainText("6 confirmed receipts"); await expect(badge(page)).toContainText("2026"); await expect(badge(page)).toContainText("Status check failed");
  expect(quidityCalls(f).every(call => call.action === "status" && call.method === "GET")).toBe(true); clean(f);
});


test("an old delayed status GET cannot regress a newer summary published by the drawer", async ({ page }) => {
  const f = await fixture(page, { holdStatus: true, summary: statusFixture({ status: "not_submitted", app_acknowledged: false, provider_received_count: 0, uncertain_upload_count: 0 }) });
  await expect.poll(() => quidityCalls(f).length).toBe(1); f.state.summaries[PROFILE] = statusFixture({ provider_received_count: 9, uncertain_upload_count: 9 });
  await badge(page).click(); await expect(drawer(page)).toBeVisible(); await expect(badge(page)).toContainText("9 received · matching pending");
  f.state.releaseStatus(); await expect.poll(() => f.state.completedStatusReplies).toBe(1);
  await expect(badge(page)).toContainText("9 received · matching pending"); expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});


test("a started-only log has its recorded date and historical environment without fabricated network times", async ({ page }, info) => {
  const f = await fixture(page, { startedOnlyLog: true }); await expect(badge(page)).toContainText("6 received"); await badge(page).click(); await drawer(page).getByText("Delivery log", { exact: true }).click();
  const log = drawer(page).locator("details").filter({ has: page.locator("summary", { hasText: "Delivery log" }) });
  await expect(log).toContainText("Started · result not recorded"); await expect(log).toContainText("Recorded"); await expect(log.getByText("Live", { exact: true })).toBeVisible();
  const recorded = await page.evaluate(() => new Date("2026-12-10T11:00:00Z").toLocaleString());
  await expect(log.getByText(recorded, { exact: true })).toBeVisible(); await expect(log.getByText("Not recorded", { exact: true })).toHaveCount(4);
  await expect(log).not.toContainText("Request in progress"); await log.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath("quidity-started-only-recorded-log.png"), fullPage: false });
  expect(quidityCalls(f).every(call => call.method === "GET")).toBe(true); clean(f);
});
