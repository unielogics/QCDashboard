import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Actual evidence parent, status overview, requirement triage and banking cards.
// Network, auth, the separately-tested document reader and financial editor are synthetic.
const ORIGIN = "https://evidence-layout.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-evidence-layout-"));
  const hookNames = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const hooks: Record<string, string> = {
    useAuthedApi: "()=>window.fixtureApi",
    useCurrentUser: "()=>({data:{id:'staff-one',role:'super_admin',name:'Example operator'},isLoading:false,authReady:true,authScope:'staff-one:session-one'})",
    useBankAccounts: "()=>({data:window.fixtureAccounts,isLoading:false})",
    useSaveBankAccounts: "()=>({isPending:false,mutateAsync:async value=>{window.fixtureActions.push(['save-accounts',value]);return{...window.fixtureAccounts,...value}}})",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": hookNames.map(name => `export const ${name}=${hooks[name] ?? "()=>({isPending:false,isLoading:false,data:null,mutateAsync:async()=>({}),refetch:async()=>({})})"};`).join("\n"),
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,userId:'staff-one',sessionId:'session-one',getToken:async()=>'synthetic-session'});export const isVisualQa=false;export const visualQaUser=()=>null;",
    "@/lib/api": "export * from './src/lib/api';export const api=(path,options)=>window.fixtureApi(path,options);",
    "@/lib/productionTrainingCall": "export const useProductionCall=()=>window.fixtureApi;",
    "@/components/design-system/ConfirmationProvider": "export const useConfirmAction=()=>async()=>true;",
    "@/hooks/useDebtScheduleReview": "export const useDebtScheduleReviewSummary=()=>({loading:false,read:0,onSchedule:0,missingAnswers:0,draftComplete:true,publishNeeded:false});export const useDebtScheduleWorkspace=()=>({data:null,isLoading:false});export const useEmailDebtScheduleLink=()=>({isPending:false,mutateAsync:async()=>({})});",
    "@/components/application/ApplicationCollectionTasks": "export const useCollectionTasks=()=>({tasks:[],busy:'',error:null,notice:null,collect:async()=>{}});export const ApplicationCollectionTasks=()=>null;export const RequirementRequest=()=>null;",
    "@/components/application/FinancialWorkspace": "export const FinancialWorkspace=p=>p.open?<section role='dialog' aria-label='Financial forms'><p>Source financial forms remain available</p><button onClick={p.onClose}>Close forms</button></section>:null;",
    "@/components/buckets/BucketWorkspaceOverlay": "export const BucketWorkspaceOverlay=p=>p.bucketId?<section role='dialog' aria-label='File room'><button onClick={p.onClose}>Close file room</button></section>:null;",
    "@/components/buckets/BucketFileReviewPanel": "import{useEffect,useState}from'react';export function BucketFileReviewPanel(p){const[value,setValue]=useState(null);useEffect(()=>{let active=true;p.loadReview().then(x=>{if(active)setValue(x)});return()=>{active=false}},[p.loadReview]);return<section role='dialog' aria-label='Evidence review'><h2>{value?.file.file_name??'Loading preview'}</h2><p>Authorized document review</p><button onClick={p.onClose}>Close review</button></section>}",
    "next/link": "export default function Link({href,children,...p}){return<a href={href} {...p}>{children}</a>}",
    "next/navigation": "export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);export const useRouter=()=>({push:()=>{},replace:()=>{}});",
  };
  mocks["./ApplicationCollectionTasks"] = mocks["@/components/application/ApplicationCollectionTasks"];
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{ApplicationEvidenceWorkspace}from'@/components/application/ApplicationEvidenceWorkspace';
    const query=new URLSearchParams(location.search),date='2026-12-01T14:00:00Z',months=['2026-06','2026-07','2026-08','2026-09','2026-10','2026-11'];
    const evidence=(id,name,decision='accepted')=>({file_id:id,file_name:name,bucket_id:'bucket-one',created_at:date,source:'automatic',verified:decision==='accepted',verified_at:decision==='accepted'?date:null,ai_decision:decision,ai_reason_code:decision==='needs_more'?'wrong_period':decision==='processing'?'analysis_pending':'validated',ai_explanation:decision==='needs_more'?'Review the source period before accepting this file.':decision==='processing'?'The AI is reading this file.':'Readable evidence matches the business and requested period.',ai_confidence:'high',decision_actor:'ai',analysis_id:'analysis-'+id,coverage_contribution:{},usability_status:decision==='accepted'?'usable':'needs_review'});
    const requirement=(key,label,files,extra={})=>({requirement_key:key,requirement_kind:'document',label,category:'financials',required_level:'required',status:'received_unverified',requested_document_id:null,evidence_file_id:null,evidence_file_name:null,evidence_files:files,evidence_count:files.length,verified_evidence_count:0,coverage:{current:files.length,required:1,unit:'documents'},verified_coverage:{current:0,required:1,unit:'documents'},coverage_complete:files.length>0,verified_coverage_complete:false,allow_multiple_files:true,verification_required:false,source_program_keys:[],source_policy_keys:[],program_overrides:{},client_visible:true,can_waive:true,state_reason:null,last_requested_at:null,received_at:null,verified_at:null,provenance:{},...extra});
    const requirements=[requirement('review_tax','Business tax return',[evidence('tax','2025 Business tax return.pdf','needs_more')]),requirement('waiting_license','Business license',[],{status:'requested',last_requested_at:date}),requirement('reading_pnl','Current P&L',[evidence('pnl','Current profit and loss.pdf','processing')],{status:'processing'}),requirement('business_bank_statements_6_months','Last 6 months business bank statements',[evidence('bank','Operating bank statements.pdf')],{category:'bank_statement',status:'verified',coverage:{current:6,required:6,unit:'months'},verified_coverage:{current:6,required:6,unit:'months'},verified_coverage_complete:true})];
    const files=[['tax','2025 Business tax return.pdf','tax_return'],['pnl','Current profit and loss.pdf','profit_and_loss'],['bank','Operating bank statements.pdf','bank_statement'],['support','Equipment vendor quote.pdf','vendor_quote']].map(([id,file_name,classification])=>({id,source_id:'source-one',bucket_id:'bucket-one',file_name,content_type:'application/pdf',size_bytes:42000,created_at:date,selected:true,included_in_review:true,preview_url:null,analysis_status:id==='pnl'?'processing':'completed',analysis_classification:classification,analysis_confidence:'high',analysis_summary:'Synthetic document summary for layout review.',document_version_number:1,is_current_document_version:true,is_latest_document_version:true}));
    const readiness={profile_id:'profile-one',lending_applicable:true,selection_mode:'manual',selections:[],evidence_policies:[],candidates:[],programs:[],requirements,available_evidence_files:[],can_advance:false,automatic_stage_status:'not_ready',automation:{enabled:false,eligible:false,next_requirement_key:null,next_send_at:null,last_sent_at:null,attempts:0,max_attempts:3,stop_reason:null}};
    const verification={ownership_total:100,ownership_complete:true,owner_contact_complete:true,owner_count:1,required_credit_owner_count:1,completed_credit_owner_count:0,pending_credit_owner_ids:[],missing_credit_contact_owner_ids:[],bank_linked:false,bank_connection_count:0,bank_statement_months:6,credit_returned:false,owner_credit_complete:false,business_banking_complete:true,evidence_complete:false,ready_for_step_2:true,unlocked:false,ownership_blockers:[],credit_blockers:[],banking_blockers:[],blockers:[]};
    const banking={connections:[],asset_reports:[],manual_statement_files:[{...evidence('bank','Operating bank statements.pdf'),months,analysis_status:'completed',content_type:'application/pdf'}],manual_statement_months:months,manual_statement_file_count:1,manual_statement_accepted_count:1,manual_statement_pending_count:0,manual_statement_rejected_count:0,manual_statement_failed_count:0,evidence_processing_count:0,bank_connection_count:0,statements_enabled:false,assets_enabled:true,can_manage_plaid_settings:false,manual_override:false,manual_override_reason:null};
    window.fixtureAccounts={accounts:[{key:'checking-one',label:'Example operating account ••1234',members:['checking-one'],months,accepted_months:months,sub_accounts:[]}],counted:['checking-one'],aliases:{}};
    Object.assign(banking,{enabled:true,environment:'sandbox',consent_product_scope:['assets'],available_products:['assets'],selected_products:['assets'],items:[]});
    if(query.has('plaid-repair')){
      verification.bank_connection_count=2;
      const item={environment:'sandbox',accounts_label:'Operating account',products:['assets'],pending_products:[],unavailable_products:[],statement_months:[],authorization_state:'authorized',last_pulled_at:date,next_refresh_at:date,auto_refresh:true,status:'active'};
      banking.items=[{...item,id:'a',institution_name:'Example Bank'},{...item,id:'b',institution_name:'Fictional Trust',status:'error',auto_refresh:false,update_mode_reason:'login_required'}];
      banking.asset_reports=['ready','ingested','ingest_error'].map(status=>({id:status,status,environment:'sandbox',days_requested:210,created_at:date}));
    }
    const workspace={profile_id:'profile-one',primary_bucket_id:'bucket-one',primary_bucket_name:'Example Fabrication evidence',program_readiness:readiness,verification,banking,bank_evidence:{source:'manual',connected_institutions:0,banking_access_complete:true,accepted_statement_months:months,required_statement_months:6,statement_coverage_complete:true,processing_files:1,needs_attention_files:1,reconnect_required:false,counted_accounts:['checking-one']},forms:{forms:[],packets:[]},evidence:{profile_id:'profile-one',sources:[],files,total_files:files.length,review_file_count:files.length,blockers:[]},supporting_group:{id:'supporting-one',name:'Supporting / Other',file_count:1},processing:{total_files:files.length,analyzing_files:1,accepted_files:1,needs_attention_files:1,failed_files:0,has_processing:true},can_manage_evidence:true,can_manage_plaid_settings:false,can_upload:!query.has('disabled')};
    if(query.has('pending-bank')){verification.business_banking_complete=false;verification.bank_statement_months=4;workspace.bank_evidence.statement_coverage_complete=false;workspace.bank_evidence.accepted_statement_months=months.slice(0,4);banking.manual_statement_months=months.slice(0,4);const bank=requirements[3];bank.status='received_unverified';bank.verified_coverage_complete=false;bank.coverage={current:4,required:6,unit:'months'};bank.verified_coverage={...bank.coverage};}
    window.fixtureActions=[];window.fixtureCalls=[];window.fixtureApi=async(p,o={})=>{window.fixtureCalls.push([o.method||'GET',p,o.body?JSON.parse(o.body):null]);if(p.endsWith('/evidence-workspace'))return structuredClone(workspace);if(p.endsWith('/document-associations'))return{profile_id:'profile-one',revision:1,expected_entity:'Example Fabrication',documents:[]};if(p.includes('/evidence/files/')&&p.includes('/url'))return{url:location.origin+'/sample.pdf',expires_in:600};if(p.endsWith('/banking/debt-payees'))return{obligations:[],payees:[],schedule_complete:true,available:true};if(p.endsWith('/room/deliveries'))return[];if(p.endsWith('/room/reminders'))return{room_url:'https://room.example.test/secure-bank',overall_status:'created',deliveries:[]};throw Error('Unexpected synthetic API: '+p)};
    const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});const action=name=>()=>window.fixtureActions.push([name]);createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><main className='app' data-dark={query.has('dark')?'1':'0'}><div className='fixture-frame'><ApplicationEvidenceWorkspace profileId='profile-one' intakeId='intake-one' onUploadFiles={async files=>window.fixtureActions.push(['upload',files.map(f=>f.name)])} onNotice={message=>window.fixtureActions.push(['notice',message])} onAddFromDrive={action('drive')} onAttachBucket={action('attach')} onRequestDocument={action('request')} onRunAiReview={action('ai-review')} onOpenFinancials={action('financials')} canAddRequirements canCreatePrograms canViewTermsDocuments={false}/></div></main></QueryClientProvider>);
` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-services", setup(build: { onResolve: (o: { filter: RegExp }, fn: (args: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, fn: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const globals = (await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") })).css;
  css = Buffer.from([globals, await readFile(path.join(root, "src/app/app-extras.css"), "utf8"), await readFile(path.join(directory, "app.css"), "utf8")].join("\n"));
});

async function open(page: Page, query = "") {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, route => {
    const p = new URL(route.request().url()).pathname;
    return route.fulfill(p === "/app.js" ? { contentType: "text/javascript", body: script } : p === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>.app{display:block;padding:24px;min-height:100vh}.fixture-frame{max-width:1360px;margin:auto}@media(max-width:600px){.app{padding:12px}}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${ORIGIN}/${query}`);
  await expect(page.getByRole("heading", { name: "Evidence & banking", exact: true })).toBeVisible().catch(error => { throw new Error([String(error), ...errors].join("\n")); });
  return errors;
}
const tabs = (page: Page) => page.getByRole("tablist", { name: "Evidence workspace sections", exact: true });
async function noOverflow(page: Page) { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); }
async function capture(page: Page, name: string, project: string) {
  const directory = process.env.QC_EVIDENCE_LAYOUT_SHOT_DIR; if (!directory) return;
  await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, `evidence-${name}-${project}.png`), fullPage: true });
}

test("status shortcuts preserve all counters and open the matching document group or banking", async ({ page }, info) => {
  const errors = await open(page), overview = page.getByRole("region", { name: "Where this file stands", exact: true });
  await expect(overview.locator('[data-group="you"]')).toContainText("1"); await expect(overview.locator('[data-group="client"]')).toContainText("1"); await expect(overview.locator('[data-group="ai"]')).toContainText("1"); await expect(overview.locator('[data-group="done"]')).toContainText("1 of 4"); await expect(overview.locator('[data-group="bank"]')).toContainText("6 of 6");
  await overview.getByRole("button", { name: "What do these statuses mean?", exact: true }).click(); await expect(overview.locator("dl dt")).toHaveCount(8); await overview.getByRole("button", { name: "Hide what the statuses mean", exact: true }).click();
  const workspace = page.getByRole("region", { name: "Evidence and banking workspace", exact: true }), actions = workspace.getByRole("group", { name: "Evidence workspace actions", exact: true });
  const [frame, tools] = await Promise.all([workspace.boundingBox(), actions.boundingBox()]); expect(frame!.x + frame!.width - tools!.x - tools!.width).toBeLessThanOrEqual(24);
  await expect(workspace.locator(".ev-actions").first()).toHaveCSS("justify-content", /^(?:flex|flow)-end$/);
  expect(await page.locator("body").evaluate(node => getComputedStyle(node).fontFamily)).toContain("Inter");
  await expect(page.getByRole("dialog", { name: "File room", exact: true })).toHaveCount(0);
  if (page.viewportSize()!.width < 600) {
    const tiles = await overview.locator("button[data-group]").evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { width: box.width, y: box.y, client: node.clientWidth, scroll: node.scrollWidth }; }));
    expect(tiles).toHaveLength(5); expect(tiles[0].width).toBeGreaterThan(110); expect(tiles[2].y).toBeGreaterThan(tiles[0].y); expect(tiles[4].width).toBeGreaterThan(tiles[0].width * 1.8);
    for (const tile of tiles) expect(tile.scroll).toBeLessThanOrEqual(tile.client + 1);
  }
  await capture(page, "documents-light", info.project.name);
  for (const [group, label] of [["client", "Waiting on the client"], ["ai", "AI is working"], ["done", "Complete"], ["you", "Needs you"]]) {
await overview.locator(`[data-group="${group}"]`).click(); await expect(tabs(page).getByRole("tab", { name: /^Documents/ })).toHaveAttribute("aria-selected", "true"); await expect(page.getByRole("region", { name: label, exact: true }).getByRole("button", { name: new RegExp("^" + label + "\\s+\\d+$") })).toHaveAttribute("aria-expanded", "true");
  }
await overview.locator('[data-group="bank"]').click(); await expect(tabs(page).getByRole("tab", { name: /^Banking/ })).toHaveAttribute("aria-selected", "true"); await expect(page.getByRole("heading", { name: "Business bank evidence", exact: true })).toBeVisible(); await expect(page.getByText("Example operating account ••1234", { exact: true })).toBeVisible(); await noOverflow(page); expect(errors).toEqual([]);
});

test("section keyboard navigation and file preview keep the original inventory and actions", async ({ page }, info) => {
  const errors = await open(page), rail = tabs(page), documents = rail.getByRole("tab", { name: /^Documents/ });
  await documents.focus(); await page.keyboard.press("End"); await expect(rail.getByRole("tab", { name: /^All files/ })).toHaveAttribute("aria-selected", "true"); await expect(page.getByText("Equipment vendor quote.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preview Equipment vendor quote.pdf", exact: true }).click(); const reader = page.getByRole("dialog", { name: "Evidence review", exact: true }); await expect(reader).toContainText("Equipment vendor quote.pdf"); await reader.getByRole("button", { name: "Close review", exact: true }).click(); await expect(reader).toHaveCount(0);
  await capture(page, "files-light", info.project.name); await rail.getByRole("tab", { name: /^All files/ }).focus(); await page.keyboard.press("Home"); await expect(documents).toHaveAttribute("aria-selected", "true"); await page.keyboard.press("ArrowRight"); await expect(rail.getByRole("tab", { name: /^Banking/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Business bank evidence", exact: true })).toBeVisible(); await noOverflow(page); expect(errors).toEqual([]);
});

test("accepted uploads retain an optional Plaid request without sending a reminder", async ({ page }) => {
  const errors = await open(page);
  await tabs(page).getByRole("tab", { name: /^Banking/ }).click();
  const bar = page.getByRole("region", { name: "Plaid bank connection" });
  await expect(bar).toContainText("Optional");
  await bar.getByRole("button", { name: "Create banking link" }).click();
  await expect(bar.getByRole("button", { name: "Copy banking link" })).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { fixtureCalls: Array<[string, string, unknown]> }).fixtureCalls);
  expect(calls.filter(([method]) => method !== "GET")).toEqual([["POST", "/application-profiles/profile-one/room/reminders", { purpose: "bank_connect", email_room_link: false, sms_reminder: false }]]);
  expect(errors).toEqual([]);
});

test("banking shows per-connection refresh and repair even on a completed file", async ({ page }) => {
  const errors = await open(page, "?plaid-repair");
  await tabs(page).getByRole("tab", { name: /^Banking/ }).click();
  await expect(page.getByRole("region", { name: "Plaid bank connection" })).toContainText("Needs attention");
  await expect(page.locator(".bank-connection-row").first()).toContainText("Next refresh");
  await expect(page.locator(".bank-connection-row").last()).toContainText("Reconnect");
  await expect(page.locator(".bank-connection-row").last()).toContainText("Automatic refresh off");
  await page.getByRole("button", { name: "Asset reports" }).click();
  const reports = page.locator(".bank-assets-workspace");
  await expect(reports).toContainText("Saved");
  await expect(reports).toContainText("Importing");
  await expect(reports).toContainText("Import failed");
  await expect(reports.getByRole("button", { name: "Refresh report" })).toBeDisabled();
  await page.getByRole("button", { name: "Refresh banking status" }).click();
  const calls = await page.evaluate(() => (window as unknown as { fixtureCalls: Array<[string, string, unknown]> }).fixtureCalls);
  expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test("header tools, upload and no-send banking link remain usable", async ({ page }, info) => {
  const errors = await open(page, "?pending-bank");
  await page.getByRole("button", { name: "Add files from Google Drive", exact: true }).click(); await page.getByRole("button", { name: "Attach an existing bucket to this file", exact: true }).click(); await page.getByRole("button", { name: "Request a document from the client", exact: true }).click();
  await page.getByRole("button", { name: "Forms", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Financial forms", exact: true })).toBeVisible(); await page.getByRole("button", { name: "Close forms", exact: true }).click();
  await page.getByLabel("Upload evidence files", { exact: true }).setInputFiles({ name: "Supporting.csv", mimeType: "text/csv", buffer: Buffer.from("date,amount\n2026-12-01,125") });
  await expect.poll(() => page.evaluate(() => (window as unknown as { fixtureActions: unknown[] }).fixtureActions)).toContainEqual(["upload", ["Supporting.csv"]]);
  await tabs(page).getByRole("tab", { name: /^Banking/ }).click(); await page.getByRole("button", { name: "Create banking link", exact: true }).click(); await expect(page.getByRole("button", { name: "Copy banking link", exact: true })).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { fixtureCalls: Array<[string, string, unknown]> }).fixtureCalls); expect(calls.filter(([method]) => method !== "GET")).toEqual([["POST", "/application-profiles/profile-one/room/reminders", { purpose: "bank_connect", email_room_link: false, sms_reminder: false }]]);
  const actions = await page.evaluate(() => (window as unknown as { fixtureActions: unknown[] }).fixtureActions); expect(actions).toContainEqual(["drive"]); expect(actions).toContainEqual(["attach"]); expect(actions).toContainEqual(["request"]);
  await capture(page, "banking-light", info.project.name); await noOverflow(page); expect(errors).toEqual([]);
});

test("dark evidence, banking and inventory remain readable without horizontal page overflow", async ({ page }, info) => {
  const errors = await open(page, "?dark");
  await capture(page, "documents-dark", info.project.name);
  await tabs(page).getByRole("tab", { name: /^Banking/ }).click(); await expect(page.getByRole("heading", { name: "Business bank evidence", exact: true })).toBeVisible(); await capture(page, "banking-dark", info.project.name); await noOverflow(page);
  await tabs(page).getByRole("tab", { name: /^All files/ }).click(); await expect(page.getByText("Equipment vendor quote.pdf", { exact: true })).toBeVisible(); await capture(page, "files-dark", info.project.name); await noOverflow(page); expect(errors).toEqual([]);
});
