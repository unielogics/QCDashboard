import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { WORKSPACE_INTAKE as INTAKE, WORKSPACE_PROFILE as PROFILE } from "./fixtures/fileWorkspaceNavigation";

const ORIGIN = "https://room-invitation-actions.test";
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
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-room-invitation-actions-"));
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
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useMemo,useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{LeadDetailPanel}from'@/components/file/LeadDetailPanel';import{workspaceDetail}from'./tests/fixtures/fileWorkspaceNavigation';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:'synthetic-staff-token'});const noop=async()=>{};function App(){const[id,setId]=useState('${INTAKE}'),[revision,setRevision]=useState(0),[shown,setShown]=useState(true);window.fixtureSwitchFile=()=>setId(x=>x==='${INTAKE}'?'${OTHER_INTAKE}':'${INTAKE}');window.fixtureCloseFile=()=>setShown(false);window.fixtureRerender=()=>setRevision(x=>x+1);window.fixtureHoldToken=()=>{let release;const pending=new Promise(resolve=>{release=resolve});window.fixtureToken=()=>pending;window.fixtureReleaseToken=()=>release('synthetic-staff-token');setRevision(x=>x+1)};window.fixtureChurnToken=()=>{window.fixtureToken=async()=> 'synthetic-staff-token';setRevision(x=>x+1)};window.fixtureActorChange=change=>{window.fixtureActor={...window.fixtureActor,...change};window.dispatchEvent(new Event('fixture-actor-change'))};const detail=useMemo(()=>{const d=workspaceDetail(id==='${INTAKE}'?'${PROFILE}':'${OTHER_PROFILE}');return{...d,intake:{...d.intake,id,business_name:id==='${INTAKE}'?'Example one LLC':'Example two LLC',...(window.fixtureEconomics?{profile_id:d.application_profile_id,projected_fee_economics:window.fixtureEconomics,closing_milestone:{date:'2026-01-01',label:'Planned funding',source:'saved_plan',is_actual:false,status:'planned',edit_action:'edit_plan'}}:{})}}},[id]);return <main className='app' style={{display:'block',padding:12,maxWidth:1440,margin:'auto'}}><div style={{display:'flex',gap:10,marginBottom:10}}><button onClick={window.fixtureRerender}>Render unrelated state</button><button onClick={window.fixtureChurnToken}>Churn token callback</button><button onClick={window.fixtureSwitchFile}>Switch synthetic file</button><button onClick={()=>setShown(true)}>Reopen synthetic file</button><output aria-label='Unrelated revision'>{revision}</output></div>{shown?<LeadDetailPanel detail={detail} loading={false} initialView='workspace' initialActiveTab='workspace' canGovern canDelete onClose={()=>setShown(false)} onExport={noop} onRefresh={noop} onGenerateSummary={noop} onGeneratePacket={noop} onGeneratePackage={noop} onGeneratePrequalification={noop} onPreviewEmail={noop} onSendEmail={noop} onIngestFromDrive={noop} onRerun={()=>{}} rerunning={false} cockpitResponse={null} cockpitAdapter={null} onCockpitResponse={()=>{}} onDownloadZip={noop} onLinkBucketIntake={()=>{}} onPostNote={noop} onUpdateOutcomeStatus={noop} onUpdateLanguage={noop} onUpdateContact={noop} onCancelDeletionRequest={noop} onConfirmDeletion={noop}/>:<p>File closed</p>}</main>};const tree=<QueryClientProvider client={client}><ConfirmationProvider><App/></ConfirmationProvider></QueryClientProvider>;createRoot(document.getElementById('root')).render(location.search.includes('strict')?<React.StrictMode>{tree}</React.StrictMode>:tree);` }, outfile:path.join(directory,'app.js'),bundle:true,platform:'browser',format:'iife',jsx:'automatic',nodePaths:[path.join(root,'node_modules')],alias:{'@/app/globals.css':path.join(directory,'globals.css'),'@':path.join(root,'src')},define:{'process.env':JSON.stringify({NODE_ENV:'development',NEXT_PUBLIC_API_URL:ORIGIN})},external:['node:module','node:fs','node:fs/promises','node:url','node:path','@napi-rs/canvas'],loader:{'.module.css':'local-css'},logLevel:'silent',plugins:[{name:'synthetic-related-workspaces',setup(build:{onResolve:(o:{filter:RegExp},cb:(a:{path:string})=>unknown)=>void;onLoad:(o:{filter:RegExp;namespace:string},cb:(a:{path:string})=>unknown)=>void}){build.onResolve({filter:/.*/},a=>a.path in mocks?{path:a.path,namespace:'synthetic'}:undefined);build.onLoad({filter:/.*/,namespace:'synthetic'},a=>({contents:mocks[a.path as keyof typeof mocks],loader:'tsx',resolveDir:root}));}}]});
  [script,css]=await Promise.all([readFile(path.join(directory,'app.js')),readFile(path.join(directory,'app.css'))]);
});

type ReplyMode = "eligible" | "missing" | "legacy409" | "outage";
type Observed = { method: string; path: string; body?: Record<string, unknown> };
async function fixture(page: Page, initial: ReplyMode = "eligible", options: { holdRead?: boolean; holdPost?: boolean; strict?: boolean; economics?: boolean } = {}) {
  const projection={source:"deal_budget",budget_revision:7,currency:"USD",amount_basis:"requested_amount",basis_amount:200000,pricing_loan_amount:200000,origination_amount:8000,consulting_amount:0,total_amount:8000,known_subtotal:8000,complete:true,origination_pricing:{row_id:"fee",method:"percent",value:4,editable:true},consulting_pricing:{row_id:null,method:"fixed",value:0,editable:true},rows:[{id:"fee",label:"QC origination",category:"origination",method:"percent",value:4,basis:"loan_amount",amount:8000,enabled:true,payer:"borrower",recipient_role:"platform",applicability:"all",applies:true}]};
  await page.addInitScript(value=>{(window as unknown as {fixtureEconomics:unknown}).fixtureEconomics=value;}, options.economics?projection:null);
  let mode = initial;
  let releaseRead: (() => void) | undefined, releasePost: (() => void) | undefined;
  const readGate = options.holdRead ? new Promise<void>(resolve => { releaseRead = resolve; }) : null;
  const postGate = options.holdPost ? new Promise<void>(resolve => { releasePost = resolve; }) : null;
  const requests: Observed[] = [], errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" && /Maximum update depth|Cannot update a component|React has detected/i.test(message.text())) errors.push(message.text()); });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script>window.fixtureActor={id:"staff-one",role:"super_admin",email:"operator@example.test",full_name:"Example operator"};window.fixtureToken=async()=>"synthetic-staff-token";</script><script src="/app.js"></script></body></html>' });
    const p = url.pathname.slice(7);
    requests.push({ method, path: p, ...(method === "POST" ? { body: request.postDataJSON() } : {}) });
    expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body }).catch(() => { /* An obsolete, deliberately held read can be aborted on scope change. */ });
    if (p.endsWith("/room/invitation")) {
      expect(method).toBe("GET");
      if (requests.filter(row => row.path.endsWith("/room/invitation")).length > 12) throw new Error("Unbounded invitation read loop");
      const actor = await page.evaluate(() => (window as unknown as { fixtureActor: { id: string } }).fixtureActor.id);
      const eligible = mode === "eligible" && p.includes(PROFILE) && actor === "staff-one";
      const result = mode === "legacy409" ? { detail: "This application room is archived." } : mode === "outage" ? { detail: "Invitation availability is temporarily unavailable." } : { room_available: eligible, unavailable_reason: eligible ? null : "No active application room is available.", can_resend: eligible, recipient_email: eligible ? "client.one@example.test" : null, client_has_signed_in: false };
      const status = mode === "legacy409" ? 409 : mode === "outage" ? 503 : 200;
      if (readGate && p.includes(PROFILE)) await readGate;
      return json(result, status);
    }
    if (p.endsWith("/room/reminders")) {
      expect(method).toBe("POST");
      if (postGate) await postGate;
      return json({ overall_status: "success", deliveries: [{ id: "synthetic-invitation", recipient_masked: "c***@example.test", detail: "Synthetic provider accepted the invitation.", status: "accepted", channel: "email" }] });
    }
    expect(method).toBe("GET");
    const profile = p.includes(OTHER_PROFILE) ? OTHER_PROFILE : PROFILE;
    if(p.endsWith("/fee-pricing")) return json({fee_economics:{...projection,amount_basis:"accepted_amount",basis_amount:50000,origination_amount:2000,total_amount:2000},projected_fee_economics:projection,default_origination_percent:4,default_program_key:null,qc_fee_cap_percent:null});
    if (p.includes("/underwriting")) return json({...(options.economics?{projected_fee_economics:projection,closing_milestone:{date:"2026-01-01",label:"Planned funding",source:"saved_plan",is_actual:false,status:"planned",edit_action:"edit_plan"}}:{}), profile_id: profile, underwriting_status: "review_pending", approved_amount: null, accepted_amount: null, financing: null });
    if (p.endsWith("/program-readiness")) return json({ profile_id: profile, selections: [], programs: [], candidates: [], requirements: [], evidence_policies: [], available_evidence_files: [], evidence_summary: {}, automation: {}, can_advance: false });
    if (p.endsWith("/marketplace-publication")) return json({ profile_id: profile, can_manage: true, listing: null });
    throw new Error("Unexpected invitation fixture API " + p);
  });
  await page.goto(ORIGIN + (options.strict ? "/?strict" : "/"));
  await expect(page.getByRole("button", { name: "More actions for this file", exact: true })).toBeVisible();
  return { requests, errors, setMode: (next: ReplyMode) => { mode = next; }, releaseRead: () => releaseRead?.(), releasePost: () => releasePost?.() };
}
const reads = (f: Awaited<ReturnType<typeof fixture>>) => f.requests.filter(row => row.path.endsWith("/room/invitation"));
const posts = (f: Awaited<ReturnType<typeof fixture>>) => f.requests.filter(row => row.method === "POST");
const drawer = (page: Page) => page.getByRole("dialog", { name: "Resend invitation", exact: true });
async function menu(page: Page) { await page.getByRole("button", { name: "More actions for this file", exact: true }).click(); return page.getByRole("menu", { name: "More actions for this file", exact: true }); }
async function openResend(page: Page) { await (await menu(page)).getByRole("menuitem", { name: "Resend invitation", exact: true }).click(); await expect(drawer(page)).toBeVisible(); }
async function rerender(page: Page, churn = false) { await page.evaluate(changeToken => (window as unknown as { fixtureRerender: () => void; fixtureChurnToken: () => void })[changeToken ? "fixtureChurnToken" : "fixtureRerender"](), churn); }

test("an eligible invitation has bounded reads across renders and the real drawer closes without sending", async ({ page }) => {
  const f = await fixture(page); await expect.poll(() => reads(f).length).toBe(1); await openResend(page); await expect(drawer(page)).toContainText("client.one@example.test");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).click(); await expect(drawer(page)).toBeHidden();
  for (let i = 0; i < 4; i++) await rerender(page, i % 2 === 0);
  await openResend(page); await drawer(page).getByRole("button", { name: "Cancel", exact: true }).click(); await expect(drawer(page)).toBeHidden();
  expect(reads(f)).toHaveLength(1); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("a missing room and a legacy 409 remain terminal capability answers without automatic retries", async ({ page }) => {
  for (const mode of ["missing", "legacy409"] as const) {
    const f = await fixture(page, mode); await expect.poll(() => reads(f).length).toBe(1);
    const actions = await menu(page); await expect(actions.getByRole("menuitem", { name: "Resend invitation", exact: true })).toHaveCount(0); await expect(actions.getByRole("menuitem", { name: "Check invitation status", exact: true })).toHaveCount(0); await page.keyboard.press("Escape");
    for (let i = 0; i < 3; i++) await rerender(page, true);
    await page.clock.install(); await page.clock.runFor(65_000); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await page.clock.runFor(250);
    expect(reads(f)).toHaveLength(1); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("a failed availability read retries only on explicit status refresh and never sends automatically", async ({ page }) => {
  const f = await fixture(page, "outage"); await (await menu(page)).getByRole("menuitem", { name: "Check invitation status", exact: true }).click();
  await expect(drawer(page)).toContainText("No invitation has been sent"); expect(reads(f)).toHaveLength(3);
  await expect(drawer(page).getByRole("button", { name: "Resend invitation", exact: true })).toHaveCount(0);
  f.setMode("eligible"); await drawer(page).getByRole("button", { name: "Retry invitation status", exact: true }).click(); await expect(drawer(page)).toContainText("client.one@example.test"); await expect(drawer(page).getByRole("button", { name: "Resend invitation", exact: true })).toBeEnabled();
  expect(reads(f)).toHaveLength(4); expect(posts(f)).toEqual([]); await drawer(page).getByRole("button", { name: "Close", exact: true }).click(); expect(f.errors).toEqual([]);
});

test("an explicit resend uses the checked recipient and current exact profile once", async ({ page }) => {
  const f = await fixture(page); await expect.poll(() => reads(f).length).toBe(1); await openResend(page); await drawer(page).getByRole("button", { name: "Resend invitation", exact: true }).click(); await expect(drawer(page)).toContainText("Synthetic provider accepted the invitation");
  expect(posts(f)).toHaveLength(1); expect(posts(f)[0]).toMatchObject({ path: `/application-profiles/${PROFILE}/room/reminders`, body: { purpose: "invitation", recipient_email: "client.one@example.test", email_room_link: true, sms_reminder: false } });
  await drawer(page).getByRole("button", { name: "Done", exact: true }).click(); await expect(drawer(page)).toBeHidden(); expect(f.errors).toEqual([]);
});

test("switching profiles discards a late capability response and does not expose the old invitation", async ({ page }) => {
  const f = await fixture(page, "eligible", { holdRead: true }); await expect.poll(() => reads(f).length).toBe(1); await page.getByRole("button", { name: "Switch synthetic file", exact: true }).click(); await expect.poll(() => reads(f).filter(row => row.path.includes(OTHER_PROFILE)).length).toBe(1); f.releaseRead();
  const actions = await menu(page); await expect(actions.getByRole("menuitem", { name: "Resend invitation", exact: true })).toHaveCount(0); await expect(drawer(page)).toBeHidden(); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("account changes and role loss close an open invitation and cannot send from stale eligibility", async ({ page }) => {
  const f = await fixture(page); await expect.poll(() => reads(f).length).toBe(1); await openResend(page);
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ id: "staff-two" })); await expect(drawer(page)).toBeHidden(); await expect.poll(() => reads(f).length).toBe(2);
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ id: "staff-one" })); await openResend(page);
  await page.evaluate(() => (window as unknown as { fixtureActorChange: (change: object) => void }).fixtureActorChange({ role: "dealer_partner" })); await expect(drawer(page)).toBeHidden();
  const actions = await menu(page); await expect(actions.getByRole("menuitem", { name: "Resend invitation", exact: true })).toHaveCount(0); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("closing a file during an invitation read leaves no late dialog or send action", async ({ page }) => {
  const f = await fixture(page, "eligible", { holdRead: true }); await expect.poll(() => reads(f).length).toBe(1); await page.evaluate(() => (window as unknown as { fixtureCloseFile: () => void }).fixtureCloseFile()); f.releaseRead(); await expect(page.getByText("File closed", { exact: true })).toBeVisible(); await expect(drawer(page)).toHaveCount(0); await expect(page.getByRole("button", { name: "More actions for this file", exact: true })).toHaveCount(0); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
});


test("StrictMode setup remains bounded and eligible after token callback churn", async ({ page }) => {
  const f = await fixture(page, "eligible", { strict: true });
  await openResend(page); await expect(drawer(page)).toContainText("client.one@example.test");
  const initialReads = reads(f).length; expect(initialReads).toBeGreaterThanOrEqual(1); expect(initialReads).toBeLessThanOrEqual(2);
  for (let i = 0; i < 4; i++) await rerender(page, true);
  expect(reads(f)).toHaveLength(initialReads); expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
  await drawer(page).getByRole("button", { name: "Close", exact: true }).click(); await expect(drawer(page)).toBeHidden();
});

test("a profile change while authentication is pending prevents the old invitation POST", async ({ page }) => {
  const f = await fixture(page); await openResend(page);
  await page.evaluate(() => (window as unknown as { fixtureHoldToken: () => void }).fixtureHoldToken());
  await drawer(page).getByRole("button", { name: "Resend invitation", exact: true }).click();
  await expect(drawer(page).getByRole("button", { name: /^Sending/ })).toBeDisabled();
  await page.evaluate(() => (window as unknown as { fixtureSwitchFile: () => void }).fixtureSwitchFile());
  await expect(drawer(page)).toBeHidden();
  await page.evaluate(() => (window as unknown as { fixtureReleaseToken: () => void }).fixtureReleaseToken());
  await expect.poll(() => reads(f).filter(row => row.path.includes(OTHER_PROFILE)).length).toBe(1);
  expect(posts(f)).toEqual([]); expect(f.errors).toEqual([]);
});

test("a late send receipt cannot appear on another profile or after returning to the old profile", async ({ page }) => {
  const f = await fixture(page, "eligible", { holdPost: true }); await openResend(page);
  await drawer(page).getByRole("button", { name: "Resend invitation", exact: true }).click(); await expect.poll(() => posts(f).length).toBe(1);
  await page.evaluate(() => (window as unknown as { fixtureSwitchFile: () => void }).fixtureSwitchFile()); await expect(drawer(page)).toBeHidden();
  f.releasePost(); await expect(page.getByText("Synthetic provider accepted the invitation.", { exact: true })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { fixtureSwitchFile: () => void }).fixtureSwitchFile()); await openResend(page);
  await expect(drawer(page)).not.toContainText("Synthetic provider accepted"); await expect(drawer(page).getByRole("button", { name: "Resend invitation", exact: true })).toBeEnabled();
  expect(posts(f)).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("the actual file header shows requested projected earnings and opens the scoped direct fee editor",async({page},info)=>{
  const f=await fixture(page,"eligible",{economics:true}); const header=page.locator(".intake-file-head"); const edit=header.getByRole("button",{name:/Edit projected earnings for Example one LLC/});
  await expect(edit).toContainText("$8,000"); await expect(edit).toContainText("4%"); await expect(header).not.toContainText("Accepted not recorded"); await expect(header.getByText("Jan 1, 2026",{exact:true})).toBeVisible();
  expect(f.requests.filter(x=>x.path.endsWith("/fee-pricing"))).toHaveLength(0); await edit.focus(); await page.keyboard.press("Enter");
  const economics=page.getByRole("dialog",{name:"Edit deal economics",exact:true}); await expect(economics).toBeVisible(); await expect(economics.getByRole("spinbutton",{name:"Origination fee percentage",exact:true})).toHaveValue("4"); await expect(economics.getByLabel("Deal economics summary",{exact:true})).toContainText("$8,000");
  await page.screenshot({path:info.outputPath("file-header-projected-economics.png"),fullPage:false}); await page.evaluate(()=>(window as unknown as {fixtureSwitchFile:()=>void}).fixtureSwitchFile()); await expect(economics).toHaveCount(0);
  expect(f.requests.every(x=>x.method==="GET")).toBe(true); expect(f.errors).toEqual([]);
});
