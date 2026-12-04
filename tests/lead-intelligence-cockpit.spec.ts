import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://financial-intelligence.test";
let script: Buffer, css: Buffer;

const FIXTURES = String.raw`
  const params=new URLSearchParams(location.search),source={file_id:'pl-file',file_name:'Accepted profit and loss.pdf',accepted:true,currency:'USD',period_start:'2026-01-01',period_end:'2026-06-30',pages:[2],version_id:'form-v3'};
  const monthly=(month,deposits,withdrawals)=>({month,label:month,accounts:['Operating •1234'],file_ids:['bank-'+month],accepted:true,deposits,withdrawals,net:deposits-withdrawals,beginning_balance:20000,ending_balance:20000+deposits-withdrawals,average_balance:25000,low_balance:8000,deposit_count:12,nsf:0,returned_checks:0,negative_days:0,negative_dates:[],overdraft_items:[],fees:0,outflow_ratio:withdrawals/deposits});
  const months=[monthly('2026-04',100000,80000),monthly('2026-05',110000,85000),monthly('2026-06',120000,90000)];
  const obligations=[{id:'row:a',kind:'row',lender:'Sample Term Bank',category:'term_loan',is_mca:false,balance:120000,monthly:8000,payoff:120000,in_debt_service:true,count_in_dscr:true,balance_as_of:'2026-06-30',source:'debt_schedule_row'},{id:'row:b',kind:'row',lender:'Sample Equipment Lease',category:'equipment',is_mca:false,balance:30000,monthly:2000,payoff:30000,in_debt_service:false,count_in_dscr:false,balance_as_of:'2026-06-30',source:'debt_schedule_row'}];
  const earnings={key:'profit_and_loss',label:'EBITDA',value:90000,annualized_value:180000,currency:'USD',kind:'computed_ebitda',complete:true,provisional:false,period:'Jan–Jun 2026',months_covered:6,annualization_factor:2,source_refs:[source],missing_inputs:[],notes:[],formula:'Net income + interest + income taxes + depreciation and amortization',input_keys:['profit_and_loss.net_income']};
  const baseline={policy_version:'fixture-v1',source:{kind:'profit_and_loss',label:'Accepted P&L',file_id:'pl-file',file_name:source.file_name,currency:'USD',period_start:'2026-01-01',period_end:'2026-06-30',months_covered:6,annualized:true,accepted:true},figures:{revenue:900000,ebitda:180000,noi:150000},ladder:[],staff_adjustments:[],groups:{rows:[],outside_plan:[],status:'reconciled',reconciles:true},debt_service:{current_annual:96000,current_monthly:8000,currency:'USD'},metrics:{current:{ebitda:180000,noi:150000,dscr:1.875,debt_service:96000},with_terms:null},sources:[],notes:[]};
  const cockpit={profile_id:'profile-a',generated_at:'2026-12-04T16:00:00Z',requested_amount:200000,coverage:{files_analyzed:5,files_accepted:5,bank_months:3,bank_months_accepted:3,bank_months_required:3,bank_gaps:[],tax_years:[],has_profit_and_loss:true,has_balance_sheet:true,debt_schedule_status:'rows',debt_rows:2},
    bank:{months,summary:{months:3,accepted_months:3,required_months:3,avg_deposits:110000,avg_withdrawals:85000,avg_net:25000,currency:'USD',estimates_available:true,nsf_total:0,negative_days_total:0,gaps:[]},accounts:[],recurring:{payees:[],months_read:['2026-04','2026-05','2026-06'],files_need_reread:[]},overdrafts:{nsf_total:0,returned_total:0,negative_days_total:0,items:[],by_month:[]}},tax:{years:[]},
    profit_and_loss:{file_id:'pl-file',currency:'USD',accepted:true,typed:true,basis:'accrual',period_label:'Jan–Jun 2026',months_covered:6,annualized_ebitda:180000,annualized_revenue:900000,ebitda:90000,net_income:70000,interest:5000,income_taxes:5000,depreciation_and_amortization:10000,owner_salaries:24000,statements:[]},balance_sheet:{file_id:'balance-file',accepted:true,currency:'USD',as_of_date:'2026-06-30',total_assets:500000,total_liabilities:200000,total_equity:300000},
    debt:{rows:obligations.map(o=>({id:o.id.slice(4),lender_name:o.lender,debt_type:o.category,balance:o.balance,monthly_payment:o.monthly,count_in_dscr:o.count_in_dscr,balance_as_of:o.balance_as_of})),obligations,documented:[],document:null,service:{currency:'USD',schedule_authoritative:true,observed_additions_suppressed:true,monthly:8000,annual:96000,source:'accepted_debt_schedule',schedule_monthly:8000,schedule_balance:150000,schedule_rows_counted:1,declared_none:false,declaration_conflict:false},schedule:{status:'rows',label:'2 saved rows',rows:2,documented:0,has_document:false,voided:null,requirement_present:true,requirement_status:'verified'},reconciliation:{rows:[],unmatched_documented:[],unmatched_observed:[],months_read:3,matches:2,differs:0,not_seen:0}},
    ebitda:{headline:earnings,candidates:[earnings],reason:null},baseline,dscr:{headline:{key:'profit_and_loss',label:'P&L coverage',numerator:180000,numerator_label:'Annualized EBITDA',annual_debt_service:96000,value:1.875,currency_comparable:true,currency_status:'comparable',numerator_currency:'USD',denominator_currency:'USD',period:'Jan–Jun 2026',status:'healthy',confidence:'statement'},candidates:[],annual_debt_service:96000,no_debt:false,thresholds:{acceptable:1,healthy:1.25,very_strong:1.5}},
    plan:{record:{retire:[],exclude:[],add_backs:[],overrides:null,updated_at:'2026-12-03T12:00:00Z'},evaluation:{active:false},levers:[]},metric_review:{source_stamp:'saved-source',revision:1,inputs:[{key:'profit_and_loss.owner_salaries',label:'Owner salary',value:24000,original_value:24000,source_refs:[source],unit:'currency',period:'Jan–Jun 2026',missing:false,correction:null}],calculations:[],history:[],stale_corrections:[]},expenses:{lines:[{key:'owner_salaries',label:'Officer compensation',amount:24000,annualized:48000,source:'profit_and_loss',period:'Jan–Jun 2026'}]},net_profit:{candidates:[],conclusion:null,note:null},notes:[]};
  const summary={has_plan:false,state:'working_draft',expense_count:0,action_count:0,reviewed_action_count:0,missing_count:0,version_number:null,cost_mix:[],evaluation:null,form_presence:{kind:'operating_plan',state:'working_draft',family_id:'earnings-family',draft_revision:4,draft_updated_at:'2026-12-03T12:00:00Z',published_version_id:null,published_saved_at:null,has_saved_draft:true,has_published_version:false}};
  cockpit.bank.accounts=[{key:'operating',label:'Operating •1234',months:months.map(row=>row.month),accepted_months:months.map(row=>row.month),series:months,summary:cockpit.bank.summary,counted:true}];
  cockpit.operating_plan={available:false,form_presence:summary.form_presence};
  cockpit.financial_forms={debt_schedule:[{state:'published',has_saved_draft:true,has_published_version:true}],p_and_l:[{state:'published',has_saved_draft:true,has_published_version:true}],balance_sheet:[{state:'published',has_saved_draft:true,has_published_version:true}],operating_plan:[summary.form_presence]};
  cockpit.debt.rows=obligations.map(o=>({id:o.id.slice(4),lender:o.lender,category:o.category,category_label:o.category==='term_loan'?'Term loan':'Equipment lease',is_mca:o.is_mca,balance:o.balance,monthly_payment:o.monthly,count_in_dscr:o.count_in_dscr,balance_as_of:o.balance_as_of,source:'debt_schedule_row',origin:'accepted'}));
  baseline.figures.depreciation_amortization=20000;baseline.figures.interest=10000;
  cockpit.tax.years=[{year:'2024',file_id:'tax-2024',ebitda:120000,ebitda_complete:true,accepted:true,currency:'USD'},{year:'2025',file_id:'tax-2025',ebitda:150000,ebitda_complete:true,accepted:true,currency:'USD'}];
  summary.evaluation={actions:[{id:'move-cost',label:'One-time relocation cost',kind:'one_time',review_state:'pending',net_annual_impact:12000,included_in_approved_projection:false,source_file_ids:['relocation-source']}],all_actions_reviewed:false};
  const legacyResult={probability_status:'Promising but needs one clarification',key_metrics:{estimated_dscr:0.5,estimated_ebitda_or_cash_flow:999999,estimated_debt_burden:999999},strengths:['Old unsupported AI claim'],risks:[],missing_or_incomplete_items:[{title:'Debt schedule',detail:'Upload the debt schedule PDF',priority:'high'}],one_next_step:'Upload a debt schedule PDF'};
  const response={intake:{id:'intake-a',variant:'dealer_gatekeeper_v1',full_name:'Jordan Sample',business_name:'Sample Manufacturing',requested_loan_amount:200000,status:'reviewed',result_snapshot:params.has('no-review')?null:legacyResult,intake_state:{},asset_rows:[]},requested_documents:[{id:'debt-request',name:'Business debt schedule',category:'debt_schedule',required:true,status:'requested'}],files:[],messages:[],latest_review:params.has('no-review')?null:{status:'completed',result:legacyResult},assistant_message:''};
  const readiness={can_advance:true,requirements:[{id:'debt-r',requirement_key:'business_debt_schedule',label:'Business debt schedule',category:'debt_schedule',requested_document_id:'debt-request',required_level:'required',client_visible:true,status:'verified',verified_coverage_complete:true}]};
  if(params.has('tax')){earnings.kind='tax_estimate';earnings.label='Tax earnings estimate';earnings.value=75000;earnings.annualized_value=75000;earnings.annualization_factor=1;earnings.months_covered=12;earnings.period='2025';cockpit.profit_and_loss=null;baseline.source.kind='tax_return';baseline.figures.ebitda=null;baseline.metrics.current.ebitda=null;cockpit.dscr.headline.numerator_label='Tax earnings estimate'}
  if(params.has('unknown')){cockpit.debt.service.currency=null;cockpit.dscr.headline.currency_comparable=false;cockpit.dscr.headline.currency_status='unknown';cockpit.dscr.headline.value=null;cockpit.debt.service.schedule_authoritative=false;cockpit.debt.service.observed_additions_suppressed=false;cockpit.debt.rows[1].balance=null;cockpit.debt.rows[1].monthly_payment=null}
  if(params.has('negative')){earnings.annualized_value=-12000;baseline.figures.ebitda=-12000;baseline.metrics.current.ebitda=-12000;baseline.metrics.current.dscr=-0.125;cockpit.dscr.headline.value=-0.125;cockpit.dscr.headline.numerator=-12000}
  if(params.has('zero')){earnings.annualized_value=0;baseline.figures.ebitda=0;baseline.metrics.current.ebitda=0;baseline.metrics.current.dscr=0;cockpit.dscr.headline.value=0;cockpit.dscr.headline.numerator=0}
  if(params.has('bank-review')){cockpit.bank.summary.currency=null;cockpit.bank.summary.accepted_months=2;months[0].accepted=false;months[0].withdrawals=300000;months[0].net=-200000;cockpit.bank.summary.avg_withdrawals=158333.33;cockpit.bank.summary.avg_net=-48333.33}
  if(params.has('missing-balance')){cockpit.balance_sheet=null;cockpit.coverage.has_balance_sheet=false;cockpit.financial_forms.balance_sheet=[]}
  if(params.has('no-plan')){summary.form_presence={kind:'operating_plan',state:'not_started',has_saved_draft:false,has_published_version:false};summary.evaluation=null;cockpit.operating_plan={available:false,form_presence:summary.form_presence};cockpit.financial_forms.operating_plan=[]}
  if(params.has('goal'))summary.goal={status:'set',metric:'annual_noi',amount:250000,currency:'USD',revision:1,updated_at:'2026-12-04T12:00:00Z'};
  window.fixture={cockpit,summary,response,readiness};window.fixtureActions=[];
`;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-financial-intelligence-"));
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery}from'@tanstack/react-query';import{ApiError}from'@/lib/api';const api=async(url,options={})=>{const response=await fetch(url,{...options,headers:{Authorization:'Bearer synthetic-staff'}});if(!response.ok)throw new ApiError(response.status,'Financial data unavailable');return response.json()};export const useAuthedApi=()=>api;export const useCurrentUser=()=>({data:{id:'staff-a',role:'super_admin'},authScope:'staff-a:session-1',authReady:true});export const useFinancialCockpit=(profileId,enabled=true)=>useQuery({queryKey:['financial-cockpit',profileId,'staff-a'],enabled:Boolean(profileId)&&enabled,queryFn:({signal})=>api('/application-profiles/'+profileId+'/financial-cockpit',{signal}),retry:false});${names.filter(name => !["useAuthedApi", "useCurrentUser", "useFinancialCockpit"].includes(name)).map(name => `export const ${name}=()=>({});`).join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({getToken:async()=>null,isSignedIn:false,isLoaded:true});export const isVisualQa=()=>false;",
    "@/components/design-system/ConfirmationProvider": "export const useConfirmAction=()=>async()=>true;",
    "@/components/application/FinancialWorkspace": "export function FinancialWorkspace(p){return p.open?<section role='dialog' aria-label={'Financial workspace '+p.initialKind}><button onClick={()=>{window.fixture.cockpit.financial_forms[p.initialKind]=[{state:'working_draft',has_saved_draft:true,has_published_version:false}]}}>Save synthetic form draft</button><button onClick={p.onClose}>Close financial workspace</button></section>:null}",
    "@/components/application/RequestFilesDialog": "export function RequestFilesDialog(p){return p.open?<section role='dialog' aria-label='Request financial forms'><pre>{JSON.stringify(p.prefill)}</pre><button onClick={p.onClose}>Close form request</button></section>:null}",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{LeadCockpit}from'@/components/admin/LeadCockpit';import{FinancialIntelligenceView}from'@/components/admin/FinancialIntelligence';import{buildFinancialIntelligence}from'@/lib/financialIntelligence';
    ${FIXTURES}
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});window.fixtureClient=client;
    const record=(kind,value)=>window.fixtureActions.push({kind,value});
    const adapter={sendChat:async()=>window.fixture.response,uploadInit:async()=>{throw Error('Unexpected upload')},uploadComplete:async()=>{},runReview:async()=>window.fixture.response,reload:async()=>{record('file-reload',true);return window.fixture.response},loadClientThread:async()=>({messages:[]}),replyClientThread:async()=>({messages:[]})};
    function App(){const[revision,setRevision]=React.useState(0);window.fixtureUpdate=changes=>{Object.assign(window.fixture,changes);setRevision(x=>x+1)};const model=buildFinancialIntelligence(window.fixture.cockpit,{response:window.fixture.response,readiness:window.fixture.readiness,planSummary:window.fixture.summary});window.fixtureModel=model;const fallback=new URLSearchParams(location.search).has('fallback');return<div className='app' data-dark={params.has('dark')?'1':'0'} style={{display:'block',padding:16,minHeight:'100vh'}}><div style={{maxWidth:1400,margin:'auto'}}>{params.has('view')?<FinancialIntelligenceView model={model} onOpenAction={action=>record('open',action)} onRequestForm={kind=>record('request',kind)} onPreviewSource={source=>record('preview',source)} onRefresh={()=>record('refresh',true)} refreshing={false}/>:<LeadCockpit response={window.fixture.response} adapter={adapter} hideFinancialForms financialProfileId={fallback?null:'profile-a'} canEditFinancials={!fallback} programReadiness={window.fixture.readiness} initialMessages={[]} onRequestRerun={()=>record('rerun',true)}/>}</div></div>};createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "https://api.financial-intelligence.test" }) }, external: ["node:module", "node:fs", "node:fs/promises", "node:url", "node:path", "@napi-rs/canvas"], loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "intelligence-fixtures", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "intelligence-fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "intelligence-fixture" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const global = await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
  css = Buffer.from([global.css, await readFile(path.join(root, "src/app/app-extras.css"), "utf8"), await readFile(path.join(directory, "app.css"), "utf8")].join("\n"));
});

async function start(page: Page, query = "?view") {
  const errors: string[] = [], requests: string[] = [], methods: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/application-profiles/")) {
      requests.push(url.pathname);
      methods.push(route.request().method());
      if (new URL(page.url()).searchParams.has("denied")) return route.fulfill({ status: 403, json: { detail: "No access to this file" } });
      const payload = await page.evaluate((pathname) => (window as unknown as { fixture: { cockpit: unknown; summary: unknown } }).fixture[pathname.endsWith("financial-cockpit") ? "cockpit" : "summary"], url.pathname);
      return route.fulfill({ json: payload });
    }
    return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${ORIGIN}/${query}`);
  return { errors, requests, methods };
}

async function snapshot(page: Page, name: string, project: string) {
  const directory = process.env.QC_INTELLIGENCE_SHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `live-intelligence-${name}-${project}.png`), fullPage: true });
}

const financialTab = (page: Page) => page.getByRole("tabpanel", { name: "Financials", exact: true });
const metric = (page: Page, label: string) => financialTab(page).getByRole("article").filter({ has: page.getByText(label, { exact: true }) });
const actions = (page: Page) => page.evaluate(() => (window as unknown as { fixtureActions: Array<{ kind: string; value: unknown }> }).fixtureActions);
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  for (const tab of await page.getByRole("tab").all()) { const box = await tab.boundingBox(); expect(box?.width).toBeGreaterThan(0); expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width); }
}

test("current saved financials display without an AI review and include obligations outside DSCR", async ({ page }, info) => {
  const f = await start(page, "?view&no-review");
  await expect(metric(page, "Current DSCR")).toContainText("1.88x");
  await expect(metric(page, "Annualized source EBITDA")).toContainText("$180,000");
  await expect(metric(page, "Monthly responsibility")).toContainText("$10,000");
  await expect(metric(page, "Reported debt balance")).toContainText("$150,000");
  await expect(page.getByRole("region", { name: "EBITDA source trend" }).getByText("2024", { exact: true })).toHaveAttribute("title", "2024 · tax-derived EBITDA");
  await expect(page.getByRole("region", { name: "EBITDA source trend" })).toContainText("$120,000");
  await expect(page.getByRole("region", { name: "EBITDA source trend" })).toContainText("$150,000");
  await expect(page.getByRole("region", { name: "Debt schedule overview" })).toContainText("Sample Equipment Lease");
  await expect(page.getByRole("region", { name: "Debt schedule overview" })).toContainText("outside coverage");
  const activity = page.getByRole("region", { name: "Monthly bank activity" });
  await activity.getByText("Statement figures · 3 months", { exact: true }).click();
  const june = activity.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "2026-06", exact: true }) });
  await expect(june.getByRole("cell").nth(0)).toHaveText("$120,000.00"); await expect(june.getByRole("cell").nth(1)).toHaveText("$90,000.00"); await expect(june.getByRole("cell").nth(2)).toHaveText("$30,000.00");
  await expect(activity.locator('path[data-series="average"]')).toHaveAttribute("d", /M/); await expect(activity.locator('circle[data-series="ending-point"]')).toHaveCount(3);
  await expect(activity).toContainText("not a revenue or EBITDA measure");
  expect(f.requests).toEqual([]); expect(f.errors).toEqual([]); await noOverflow(page);
  await snapshot(page, "financials", info.project.name);
});

test("saved forms and an unpublished earnings draft remain available instead of requesting PDF duplicates", async ({ page }, info) => {
  const f = await start(page);
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  const forms = page.getByRole("tabpanel", { name: "Forms & evidence", exact: true });
  for (const label of ["Debt schedule", "Profit and loss", "Balance sheet", "Operating expenses and earnings plan"]) {
    await expect(forms.getByRole("button", { name: `Open ${label} form`, exact: true })).toBeVisible();
    await expect(forms.getByRole("button", { name: `Request ${label} form`, exact: true })).toHaveCount(0);
  }
  await expect(forms).toContainText("working draft"); await expect(forms).toContainText("A saved draft is already on file");
  await expect(forms.locator('input[type="file"]')).toHaveCount(0);
  await forms.getByRole("button", { name: "Open Operating expenses and earnings plan form", exact: true }).click();
  expect(await actions(page)).toEqual([{ kind: "open", value: { tool: "operating-plan" } }]);
  await page.getByRole("tab", { name: "Observations", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Observations", exact: true })).not.toContainText("Upload the debt schedule PDF");
  expect(f.errors).toEqual([]); await noOverflow(page); await snapshot(page, "forms", info.project.name);
});

test("observations keep evidence, baseline add-backs and unapproved one-time candidates distinct", async ({ page }, info) => {
  const f = await start(page, "?view&dark");
  await page.getByRole("tab", { name: "Observations", exact: true }).click();
  const observations = page.getByRole("tabpanel", { name: "Observations", exact: true });
  const depreciation = observations.getByRole("listitem").filter({ has: page.getByText("Depreciation and amortization", { exact: true }) });
  await expect(depreciation).toContainText("$20,000"); await expect(depreciation).toContainText("Already in baseline"); await expect(depreciation).toContainText("do not add it again");
  const candidate = observations.getByRole("listitem").filter({ has: page.getByText("One-time relocation cost", { exact: true }) });
  await expect(candidate).toContainText("$12,000"); await expect(candidate).toContainText("Needs review"); await expect(candidate).toContainText("no adjustment has been applied");
  await candidate.getByText("1 source", { exact: true }).click(); await candidate.getByRole("button", { name: "Preview source", exact: true }).click();
  expect(await actions(page)).toContainEqual({ kind: "preview", value: { file_id: "relocation-source", file_name: null } });
  await candidate.getByRole("button", { name: "Review One-time relocation cost", exact: true }).click(); expect(await actions(page)).toContainEqual({ kind: "open", value: { tool: "operating-plan" } });
  await page.getByRole("tab", { name: "Financials", exact: true }).click(); await expect(metric(page, "Annualized source EBITDA")).toContainText("$180,000");
  await page.getByRole("tab", { name: "Observations", exact: true }).click(); expect(f.errors).toEqual([]); await noOverflow(page); await snapshot(page, "observations-dark", info.project.name);
});

test("tax estimates, signed losses and incomplete source totals remain explicit", async ({ page }) => {
  const tax = await start(page, "?view&tax"); await expect(metric(page, "Tax-derived annual earnings")).toContainText("$75,000");
  await expect(financialTab(page).getByText("Annual EBITDA", { exact: true })).toHaveCount(0); expect(tax.errors).toEqual([]);
  await page.goto(`${ORIGIN}/?view&negative`); await expect(metric(page, "Annualized source EBITDA")).toContainText("-$12,000"); await expect(metric(page, "Current DSCR")).toContainText("-0.13x"); await expect(page.getByRole("region", { name: "DSCR comparison" })).toContainText("Negative earnings");
  await page.goto(`${ORIGIN}/?view&zero`); await expect(metric(page, "Annualized source EBITDA")).toContainText("$0"); await expect(metric(page, "Current DSCR")).toContainText("0.00x");
  await page.goto(`${ORIGIN}/?view&unknown`); await expect(metric(page, "Current DSCR")).toContainText("—"); await expect(metric(page, "Monthly responsibility")).toContainText("—"); await expect(metric(page, "Reported debt balance")).toContainText("—");
  await expect(page.getByRole("region", { name: "Debt schedule overview" })).toContainText("unknown balances are not treated as zero"); await noOverflow(page);
});

test("tabs expose ARIA panels and retain the selected source and action semantics with keyboard navigation", async ({ page }) => {
  const f = await start(page), tabs = page.getByRole("tablist", { name: "Financial intelligence", exact: true });
  const financials = tabs.getByRole("tab", { name: "Financials", exact: true }); await financials.focus(); await page.keyboard.press("ArrowRight");
  const observations = tabs.getByRole("tab", { name: "Observations", exact: true }); await expect(observations).toBeFocused(); await expect(observations).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End"); await expect(tabs.getByRole("tab", { name: "Forms & evidence", exact: true })).toBeFocused();
  await page.keyboard.press("Home"); await expect(financials).toBeFocused(); await expect(metric(page, "Annualized source EBITDA")).toContainText("$180,000");
  const controls = await financials.getAttribute("aria-controls"); await expect(page.locator(`[id="${controls}"]`)).toHaveAttribute("role", "tabpanel");
  await page.getByRole("button", { name: "Review Monthly responsibility", exact: true }).click(); expect(await actions(page)).toContainEqual({ kind: "open", value: { tool: "forms", kind: "debt_schedule" } });
  expect(f.errors).toEqual([]); await noOverflow(page);
});

test("connected cockpit reads saved data on direct open while tabs preserve the private chat draft", async ({ page }, info) => {
  const f = await start(page, "?no-review");
  await expect(metric(page, "Current DSCR")).toContainText("1.88x"); await expect(metric(page, "Annualized source EBITDA")).toContainText("$180,000");
  expect(f.requests.filter(url => url.endsWith("financial-cockpit"))).toEqual(["/application-profiles/profile-a/financial-cockpit"]);
  expect(f.requests.filter(url => url.endsWith("operating-plan/summary"))).toEqual(["/application-profiles/profile-a/operating-plan/summary"]);
  const chat = page.getByRole("textbox", { name: "Message the AI underwriter", exact: true }); await chat.fill("Keep this unsent underwriting question");
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  await expect(page.getByRole("button", { name: "Request Debt schedule form", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Open Debt schedule form", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Financial workspace debt_schedule", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close financial workspace", exact: true }).click();
  await page.getByRole("tab", { name: "Observations", exact: true }).click(); await page.getByRole("tab", { name: "Financials", exact: true }).click(); await expect(chat).toHaveValue("Keep this unsent underwriting question");
  await expect(metric(page, "Monthly responsibility")).toContainText("$10,000"); expect(f.methods.every(method => method === "GET")).toBe(true); expect(f.errors).toEqual([]); await noOverflow(page);
  await snapshot(page, "connected", info.project.name);
});

test("a missing form opens the correct online request composer without dispatching anything", async ({ page }) => {
  const f = await start(page, "?missing-balance"); await expect(metric(page, "Current DSCR")).toContainText("1.88x");
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click(); await page.getByRole("button", { name: "Request Balance sheet form", exact: true }).click();
  const request = page.getByRole("dialog", { name: "Request financial forms", exact: true }); await expect(request).toBeVisible(); await expect(request).toContainText('"document_type":"balance_sheet"'); await expect(request).toContainText('"collection_mode":"form"'); await expect(request).toContainText("Complete or update the online Balance sheet form");
  await expect(request.locator('input[type="file"]')).toHaveCount(0); expect(f.methods.every(method => method === "GET")).toBe(true); await page.getByRole("button", { name: "Close form request", exact: true }).click(); await expect(request).toBeHidden(); expect(f.errors).toEqual([]);
});

test("broker fallback makes no admin financial calls and denied source reads expose no financial actions", async ({ page }) => {
  const f = await start(page, "?fallback"); await expect(metric(page, "Historical DSCR estimate")).toContainText("0.50x"); expect(f.requests).toEqual([]);
  await expect(page.getByRole("button", { name: "Refresh financial intelligence", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "Review Monthly responsibility", exact: true })).toHaveCount(0);
  await page.goto(`${ORIGIN}/?denied`); await expect(page.getByText("Financial access is unavailable for this file.", { exact: true })).toBeVisible(); await expect(metric(page, "Current DSCR")).toContainText("—"); await expect(page.getByRole("button", { name: "Review Current DSCR", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click(); await expect(page.getByRole("button", { name: /^Open .* form$/ })).toHaveCount(0); await expect(page.getByRole("button", { name: /^Request .* form$/ })).toHaveCount(0); expect(f.errors).toEqual([]); await noOverflow(page);
});

test("bank review charts preserve signed activity and unconfirmed currency without clipping", async ({ page }, info) => {
  const f = await start(page, "?view&bank-review&dark"), bank = page.getByRole("region", { name: "Monthly bank activity", exact: true });
  await expect(bank).toContainText("Source currency unconfirmed"); await bank.getByText("Statement figures · 3 months", { exact: true }).click();
  const april = bank.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /^2026-04/ }) });
  await expect(april.getByRole("cell").nth(0)).toHaveText("100,000"); await expect(april.getByRole("cell").nth(1)).toHaveText("300,000"); await expect(april.getByRole("cell").nth(2)).toHaveText("-200,000"); await expect(april.getByRole("cell").nth(5)).toHaveText("—");
  await expect(bank.getByRole("table")).not.toContainText("$");
  const dots = await bank.locator("svg circle").evaluateAll(nodes => nodes.map(node => Number(node.getAttribute("cy"))));
  expect(dots).toHaveLength(6); expect(dots.every(y => y >= 0 && y <= 235)).toBe(true);
  const typeSize = await bank.getByRole("img", { name: "Monthly statement activity and balance trends", exact: true }).getByText("Activity", { exact: true }).evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize) * ((element as SVGTextElement).getScreenCTM()?.a ?? 0));
  expect(typeSize).toBeGreaterThanOrEqual(9);
  expect(await bank.locator('rect[data-series="deposits"][data-value="100000"]').locator("..").getAttribute("opacity")).toBe("0.5");
  expect(f.errors).toEqual([]); await noOverflow(page); await snapshot(page, "bank-review-dark", info.project.name);
});

test("requesting an earnings plan requires a staff NOI goal while its existing form remains available", async ({ page }) => {
  const f = await start(page, "?no-plan"); await expect(metric(page, "Current DSCR")).toContainText("1.88x");
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  const requestName = "Request Operating expenses and earnings plan form";
  await expect(page.getByRole("button", { name: requestName, exact: true })).toHaveCount(0);
  await expect(page.getByRole("tabpanel", { name: "Forms & evidence", exact: true })).toContainText("Set the annual NOI goal");
  await page.getByRole("button", { name: "Open Operating expenses and earnings plan form", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Financial workspace operating_plan", exact: true })).toBeVisible(); await page.getByRole("button", { name: "Close financial workspace", exact: true }).click();
  await page.goto(`${ORIGIN}/?no-plan&goal`); await expect(metric(page, "Current DSCR")).toContainText("1.88x"); await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  await page.getByRole("button", { name: requestName, exact: true }).click();
  const request = page.getByRole("dialog", { name: "Request financial forms", exact: true }); await expect(request).toBeVisible(); await expect(request).toContainText('"document_type":"operating_plan"'); await expect(request).toContainText('"collection_mode":"form"');
  expect(f.methods.every(method => method === "GET")).toBe(true); expect(f.errors).toEqual([]);
});

test("closing a saved form draft refreshes presence without reloading the file or discarding the chat draft", async ({ page }) => {
  const f = await start(page, "?missing-balance"); await expect(metric(page, "Current DSCR")).toContainText("1.88x");
  const chat = page.getByRole("textbox", { name: "Message the AI underwriter", exact: true }); await chat.fill("Keep my unsent question after saving the balance sheet draft");
  await page.getByRole("tab", { name: "Forms & evidence", exact: true }).click();
  await expect(page.getByRole("button", { name: "Request Balance sheet form", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open Balance sheet form", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Financial workspace balance_sheet", exact: true });
  await editor.getByRole("button", { name: "Save synthetic form draft", exact: true }).click(); await editor.getByRole("button", { name: "Close financial workspace", exact: true }).click(); await expect(editor).toBeHidden();
  const form = page.getByRole("tabpanel", { name: "Forms & evidence", exact: true }).getByRole("article").filter({ has: page.getByText("Balance sheet", { exact: true }) });
  await expect(form).toContainText("working draft"); await expect(form).toContainText("Existing working draft on file"); await expect(form.getByRole("button", { name: "Request Balance sheet form", exact: true })).toHaveCount(0);
  await expect(chat).toHaveValue("Keep my unsent question after saving the balance sheet draft");
  expect(f.requests.filter(url => url.endsWith("financial-cockpit"))).toHaveLength(2); expect(f.requests.filter(url => url.endsWith("operating-plan/summary"))).toHaveLength(2);
  expect(await actions(page)).not.toContainEqual({ kind: "file-reload", value: true }); expect(f.methods.every(method => method === "GET")).toBe(true); expect(f.errors).toEqual([]);
});
