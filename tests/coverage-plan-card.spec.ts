import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The coverage plan card the Financials tab opens on, in a real browser.
//
// The real coverage component holds the plan and evaluates it, and draws the
// real card: the loans on the debt schedule with a tick for each one the new
// loan pays off, and what the ticks do to the monthly payments, the payoff
// total and the coverage. Only the services are stand-ins. The business, the
// lenders and every figure are made up.
let script: Buffer, css: Buffer, globalCss: Buffer, extrasCss: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-coverage-plan-card-"));
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `const call=(...args)=>window.fixtureApi(...args);${names.map((name) => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useSaveFinancialPlan" ? "export const useSaveFinancialPlan=()=>({isPending:new URLSearchParams(location.search).has('busy'),mutateAsync:value=>window.fixtureSave(value)});" : name === "useCurrentUser" ? "export const useCurrentUser=()=>({data:{id:'desk-1'},authReady:true,authScope:'desk-1'});" : `export const ${name}=()=>({isPending:false,mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;",
    "@/store/role": "export const useActiveProfile=()=>({email:'qa@example.test'});",
    "@/components/application/FinancialWorkspace": "export function FinancialWorkspace(props){return <section role='dialog' aria-label={'Financial workspace: '+props.initialKind}><button type='button' onClick={props.onClose}>Close workspace</button></section>}",
    // The real balance-editor request/scope behavior has its own browser tests.
    // This stand-in holds a session-owned background task to exercise the real plan owner.
    "@/components/file/financials/BalanceEditDrawer": "import{useBackgroundSaves}from'@/components/shell/BackgroundSaveProvider';export function BalanceEditDrawer(p){const b=useBackgroundSaves();return p.open?<section role='dialog' aria-label='Synthetic balance save'><button onClick={()=>b.start({id:'test-'+p.profileId,entityKey:'synthetic-balance',profileId:p.profileId,label:'Synthetic balance',context:{},save:()=>new Promise(resolve=>{window.fixtureFinishBalance=resolve}),refresh:async()=>{}})}>Hold balance save</button><button onClick={()=>window.fixtureFinishBalance({})}>Finish balance save</button></section>:null}",
    "@/components/file/financials/ClosingPayoffDrawer": "import{useBackgroundSaves}from'@/components/shell/BackgroundSaveProvider';export function ClosingPayoffDrawer(p){const b=useBackgroundSaves();return p.open?<section role='dialog' aria-label='Synthetic payoff save'><button onClick={()=>b.start({id:'test-'+p.profileId,entityKey:'synthetic-payoff',profileId:p.profileId,label:'Synthetic payoff',context:{},save:()=>new Promise(resolve=>{window.fixtureFinishPayoff=resolve}),refresh:async()=>{}})}>Hold payoff save</button><button onClick={()=>window.fixtureFinishPayoff({})}>Finish payoff save</button></section>:null}",
    "./EbitdaRefinanceComparison": "export const EbitdaRefinanceComparison=()=>null;",
    "./RevenueTrendPanel": "export const RevenueTrendPanel=()=>null;",
    "./FinancialReviewDrawer": "export function FinancialReviewDrawer(p){return p.open?<section role='dialog' aria-label='Coverage plan review'><header>{p.tab==='plan'?p.planActions:null}</header><p>Tab: {p.tab}</p>{new URLSearchParams(location.search).has('expanded')?p.planContent:null}<button type='button' onClick={p.onClose}>Close review</button></section>:null}",
    // The action re-entry regression exercises CoverageCard's retained state;
    // the full terms editor and saved-PDF behavior have their own fixtures.
    "./ClientTermsStrip": "export const ClientTermsStrip=()=>null;export function ClientTermsDrawer(p){return p.open?<section role='dialog' aria-label='Synthetic client terms editor'><button type='button' onClick={p.onClose}>Close terms</button></section>:null}",
    "./CockpitCharts": "export const SERIES={};export const ChartCard=()=>null;export const ColumnChart=()=>null;export const LineChart=()=>null;export const Meter=()=>null;",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{CoverageCard}from'@/components/file/cockpit/CoverageCard';import{BackgroundSaveProvider}from'@/components/shell/BackgroundSaveProvider';import{FileWorkspaceProvider}from'@/components/file/FileWorkspaceContext';import{prepareMarketplaceFinancing}from'@/lib/marketplacePreparation';import{evaluatePlanLocally}from'@/lib/cockpitSimulation';import{coveragePayoffRange}from'@/lib/coveragePayoffRange';import overview from'@/components/file/financials/FinancialsOverview.module.css';
    const query=new URLSearchParams(location.search);
    const today=(changes)=>({on:'2026-12-01',as_of:'2026-09-01',days:91,kind:'advance',status:'estimated',stated_balance:60000,balance:28500,payments:63,payment:500,frequency:'daily',paid_since:31500,paid_since_pct:52.5,paid_pct:79.6,paid_pct_basis:'payback',payoff_on:'2027-02-22',months_left:2.7,paid_off:false,matured:false,origination:null,note:null,...changes});
    const loan=(id,lender,changes)=>({id,kind:'row',lender,category:'merchant_cash_advance',is_mca:true,monthly:10500,balance:60000,payoff:60000,original_amount:100000,originated_on:'2026-03-02',in_debt_service:true,count_in_dscr:true,linked_payee_key:null,linked_payee:null,observed_monthly:null,cadence:'daily',source:'debt_schedule_row',origin:'admin',balance_as_of:'2026-09-01',today:today(),...changes});
    const obligations=query.has('empty')?[]:[
      loan('row:a','Sample Funding',{}),
      loan('row:b','Example Capital',{monthly:8400,balance:90000,payoff:90000,cadence:'weekly',today:today({stated_balance:90000,balance:61200,paid_since:28800,paid_pct:42,payoff_on:'2027-07-12',payment:1940,frequency:'weekly'})}),
      loan('row:c','Example Bank',{category:'term_loan',is_mca:false,balance_as_of:'2026-06-01',monthly:4151.67,balance:120000,payoff:120000,original_amount:200000,cadence:'monthly',today:today({kind:'amortizing',as_of:'2026-06-01',days:183,stated_balance:120000,balance:99800,paid_since:20200,paid_pct:50.1,paid_pct_basis:'original',payoff_on:'2029-02-01',payment:4151.67,frequency:'monthly',note:'Past its maturity date: what is left may be due in full.',matured:true})}),
      loan('row:d','Sample Credit Union',{category:'line_of_credit',is_mca:false,monthly:1200,balance:40000,payoff:40000,original_amount:null,cadence:'monthly',today:today({kind:'revolving',status:'revolving',balance:null,stated_balance:40000,paid_since:null,paid_pct:null,paid_pct_basis:null,payoff_on:null,note:'A revolving balance moves with use, so it is shown as stated.'})}),
    ];
    if(query.has('balanceguard'))obligations[0].id='row:99000000-0000-0000-0000-000000000001';
    // The schedule says this advance starts tomorrow, so no payment is counted and no share is claimed.
    if(query.has('notstarted'))obligations[1]=loan('row:b','Example Capital',{monthly:8400,balance:90000,payoff:90000,cadence:'weekly',originated_on:'2026-12-02',today:today({status:'not_started',stated_balance:90000,balance:null,payments:null,paid_since:null,paid_since_pct:null,paid_pct:null,paid_pct_basis:null,payoff_on:null,months_left:null,payment:1940,frequency:'weekly',note:'The start date on the schedule has not come yet, so no payment is counted. Check that date.'})});
    if(query.has('noadvances'))obligations.splice(0,2);
    const empty={retire:[],exclude:[],add_backs:[],overrides:null,terms_ref:null,note:null,new_loan_amount:null,new_loan_rate_pct:null,new_loan_term_months:null,new_loan_interest_only:false,new_loan_structure:null,new_loan_interest_only_months:null,new_loan_repayment_config:null,new_loan_payments_per_year:null,new_payment_monthly:null,new_payment_source:null,updated_at:'2026-11-30T12:00:00Z'};
    // A recorded refinance: the client terms pay off both advances, and the plan carries what is left of the old debt service.
    const refinance={...empty,retire:['row:a','row:b'],new_loan_amount:150000,new_loan_rate_pct:12,new_loan_term_months:36,new_loan_structure:'amortizing',new_payment_source:'recorded_terms',
      terms_ref:{kind:'client_terms',id:'terms-1',version:1,label:'client terms v1',treatment:'refinance',retained_annual_debt_service:64220.04,amount:150000,rate_pct:12,term_months:36},
      overrides:{income_annual:null,income_note:null,debt_service_monthly:5351.67,debt_service_note:'Refinance per Client terms v1: Sample refinance: 5,351.67 a month of existing debt is retained.'}};
    const initial=query.has('refinance')?refinance:query.has('payment')?{...empty,new_payment_monthly:9000,new_payment_source:'manual'}:empty;
    const loss=query.has('loss');
    const basis={key:'tax_return',label:'Tax return 2025',period:'2025',numerator:loss?-50000:360000,numerator_label:'Made-up earnings',value:loss?-0.17:1.24,annual_debt_service:291020.04,status:'acceptable',confidence:'filed',currency_comparable:true,numerator_currency:'USD',denominator_currency:'USD',currency_status:'comparable'};
    const outlook=obligations.length?{on:'2026-12-01',status:'ready',debts:4,tracked:3,as_of_earliest:'2026-06-01',as_of_latest:'2026-09-01',stated_total:310000,estimated_total:229500,paid_since:80500,paid_since_pct:26,monthly_stated:24251.67,monthly_freed:0,signals:[{key:'advance_halfway',debt_id:'a',lender:'Sample Funding',label:'Sample Funding is about 80% of the payback repaid'}],headline:'Sample Funding is about 80% of the payback repaid.'}:null;
    const make=(record,active)=>({profile_id:'synthetic-a',generated_at:'2026-12-01T14:00:00Z',tax:{years:[]},bank:{accounts:[],recurring:{payees:[],months_read:[]}},
      debt:{obligations,rows:query.has('manualquote')?obligations.map(o=>({id:o.id.replace(/^row:/,''),balance:o.balance,payoff_amount:o.published_payoff_amount??null,payoff_requires_review:false})):[],documented:[],document:null,service:{schedule_authoritative:!query.has('provisional'),observed_additions_suppressed:false,monthly:obligations.length?24251.67:null,annual:obligations.length?291020.04:null,source:obligations.length?'debt_schedule_rows':'none'},reconciliation:[],schedule:{status:obligations.length?'rows':'missing',label:obligations.length?'4 rows':'Not requested yet',rows:obligations.length,voided:null,requested_at:null,can_void:true},outlook},
      dscr:{headline:obligations.length?basis:null,candidates:obligations.length?[basis]:[],thresholds:{acceptable:1,healthy:1.25,very_strong:1.5},no_debt:false,annual_debt_service:obligations.length?291020.04:null,debt_service_source:'debt_schedule_rows',reason:null,proposed:null},
      plan:{record,evaluation:{active},levers:[],modifications:active?[{kind:'retire',label:'Pay off'}]:[]},profit_and_loss:null,balance_sheet:null});
    window.__saves=[];
    window.__statementRequests=[];
    const budget={profile_id:'synthetic-a',revision:1,can_edit:true,funding_mode:'single_investor',costs_confirmed:true,investor_funding_amount:null,minimum_investor_contribution:null,currency:'USD',rows:[],calculation:{}};
    // The server prices the plan with the deal's costs. Here it has nothing to add, so the browser's own evaluation stands.
    window.fixtureApi=async(url)=>{if(window.__failPreview&&String(url).endsWith('/deal-budget/preview'))throw Error('preview unavailable');if(String(url).endsWith('/deal-budget/preview'))return{...budget,financial_plan_evaluation:null};if(String(url).endsWith('/debt-schedule/balance-dates'))return{today:'2026-12-01',earliest:'2016-11-24',rows:[]};if(String(url).endsWith('/deal-budget'))return{profile_id:'synthetic-a',revision:1,can_edit:true,funding_mode:'single_investor',costs_confirmed:true,investor_funding_amount:null,minimum_investor_contribution:null,currency:'USD',rows:[],calculation:{}};if(String(url).endsWith('/collateral'))return{profile_id:'synthetic-a',enabled:false,properties:[],assets:[],revision:1,can_edit:true,property_options:[],source_file_options:[]};throw Error('Unexpected fixture API: '+url)};
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const months=[],summary={months:0};
    const captureMarketplace=controls=>{window.__marketplaceControls=controls};
    const captureWorking=value=>{window.__working=value};
    window.__listingWrites=0;
    window.fixtureMarketplace=async action=>{try{const controls=window.__marketplaceControls;if(action==='prepare'){await prepareMarketplaceFinancing('synthetic-a',{profileId:'synthetic-a',needsSave:false,busy:false,blocker:null,persist:async()=>{throw Error('Unexpected budget save')}},controls,()=>{});window.__listingWrites++}else if(action==='assert'){controls.assertCurrent();window.__listingWrites++}else if(action==='receipt'){await controls.persist({planSaved:true,budget:{financial_plan:{profile_id:'synthetic-a',record:initial,evaluation:{active:false},levers:[],obligations:[]}},submittedPlan:null})}return{error:null,writes:window.__listingWrites}}catch(error){return{error:error.message,writes:window.__listingWrites}}};
    function App(){
      const[cockpit,setCockpit]=useState(()=>make(initial,query.has('refinance')));
      const[workspaceTool,setWorkspaceTool]=useState('coverage');window.fixtureWorkspaceTool=setWorkspaceTool;
      const[financialAction,setFinancialAction]=useState(null);window.fixtureFinancialAction=setFinancialAction;
      window.fixtureSetPayoff=value=>{obligations[0]={...obligations[0],payoff:value??obligations[0].balance,published_payoff_amount:value};setCockpit(current=>make(current.plan.record,current.plan.evaluation.active))};
      window.fixtureProbeClosing=()=>{const plan=window.__working?.plan??initial,evaluated=evaluatePlanLocally(cockpit,plan,[]);return{payoffTotal:evaluated.payoffTotal,loanAmountNeeded:evaluated.loanAmountNeeded,balance:obligations[0].balance,estimate:obligations[0].today.balance,range:coveragePayoffRange({obligations,retire:plan.retire,currency:'USD',on:'2026-12-01'}).range}};
      window.fixtureSave=async(value)=>{window.__saves.push(value);if(window.__failSave)throw new Error('The plan changed in another tab. Reload it and try again.');const record={...value,updated_at:'2026-12-01T15:00:00Z'};setCockpit(make(record,true));return{profile_id:'synthetic-a',record}};
      const card=<CoverageCard workspaceTool={query.has('workspace')?workspaceTool:undefined} initialFinancialAction={financialAction} profileId='synthetic-a' businessName='Sample Fabrication LLC' cockpit={cockpit} months={months} summary={summary} accountLabel='All accounts' canEdit={!query.has('readonly')} canReviewDebt canRecordTerms={false} onRecordTerms={()=>{}} onMarketplaceSaveControlsChange={captureMarketplace} onWorkingPlanChange={captureWorking} onRequestStatement={query.has('workspace')?kind=>window.__statementRequests.push(kind):undefined} termsKind='client' programSelection={query.has('workspace')?<section aria-label='Program selection context'><label><input type='checkbox' aria-label='Keep program selection' disabled={query.has('readonly')}/>Synthetic program review selection</label></section>:undefined} showSummary={false} entry entryActions={<button type='button' className='btn sm' onClick={()=>{window.__terms=(window.__terms||0)+1}}>Open loan terms</button>} entryEmpty={<button type='button' className='btn sm'>Enter the schedule</button>}/>;
      return <QueryClientProvider client={client}><BackgroundSaveProvider><main className='content content--wide'><div className={'fin-cockpit '+overview.overview}>{query.has('inpage')?card:<FileWorkspaceProvider value={{intakeId:'intake-1',profileId:'synthetic-a',pageMode:false}}>{card}</FileWorkspaceProvider>}</div></main></BackgroundSaveProvider></QueryClientProvider>}
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, plugins: [{ name: "synthetic-services", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const PAGE = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head>
<body><div id="shell"><div id="rail"></div><div id="root"></div></div>
<style>#shell{display:grid;grid-template-columns:242px minmax(0,1fr);min-height:100vh}@media(max-width:900px){#shell{grid-template-columns:minmax(0,1fr)}#rail{display:none}}</style>
<script src="/app.js"></script></body></html>`;

async function open(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route("http://coverage.test/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: PAGE });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`http://coverage.test/${query}`);
  await expect(page.getByRole("region", { name: new URLSearchParams(query.replace(/^\?/, "")).has("workspace") ? "Coverage plan workspace" : "Coverage plan", exact: true })).toBeVisible();
  return errors;
}

const card = (page: Page) => page.getByRole("region", { name: "Coverage plan", exact: true });
const result = (page: Page) => page.getByRole("group", { name: "What the plan does" });
const row = (page: Page, lender: string) => page.getByRole("table", { name: "Loans on the debt schedule" }).getByRole("row").filter({ hasText: lender });
const advancePicker = (page: Page) => page.getByRole("table", { name: "Loans on the debt schedule" }).getByRole("columnheader").first().getByRole("checkbox");
const tableActions = (page: Page) => card(page).getByRole("button", { name: "Actions", exact: true });
const actionMenu = (page: Page) => page.getByRole("menu", { name: "Actions", exact: true });
async function openActions(page: Page) {
  await tableActions(page).click();
  await expect(actionMenu(page)).toBeVisible();
  return actionMenu(page);
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** A picture for a person to look at, kept only when a folder is named for it. */
const shot = (page: Page, name: string, project: string) =>
  process.env.QC_SHOT_DIR ? page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, `${name}-${project}.png`), fullPage: true }) : Promise.resolve();

for (const action of ["terms", "coverage", "use-of-funds"] as const) test(`a repeated ${action} financial action reopens the retained editor without losing the plan draft`, async ({ page }) => {
  const errors = await open(page, "?inpage");
  const selection = row(page, "Example Bank").getByRole("checkbox");
  await selection.check();
  const retainedCard = await card(page).elementHandle();
  const changeAction = (value: typeof action | null) => page.evaluate(next => {
    (window as unknown as { fixtureFinancialAction: (value: string | null) => void }).fixtureFinancialAction(next);
  }, value);
  const editor = page.getByRole("dialog", { name: action === "terms" ? "Synthetic client terms editor" : "Coverage plan review", exact: true });
  const close = () => editor.getByRole("button", { name: action === "terms" ? "Close terms" : "Close review", exact: true }).click();
  await changeAction(action);
  await expect(editor).toBeVisible();
  await close();
  await changeAction(null);
  // Observe the cleared-action render before requesting the same destination again.
  await expect(editor).toBeHidden();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await changeAction(action);
  await expect(editor).toBeVisible({ timeout: 2_000 });
  await close();
  await expect(selection).toBeChecked();
  expect(await retainedCard!.evaluate(node => node.isConnected)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
  expect(errors).toEqual([]);
});

for (const edit of ["balance", "payoff"]) test(`a clean marketplace plan waits for a ${edit} save before prepare, acknowledgment or publish assertion`, async ({ page }) => {
  const errors = await open(page, "?balanceguard");
  const state = () => page.evaluate(() => {
    const controls = (window as unknown as { __marketplaceControls?: { busy: boolean; dirty: boolean } }).__marketplaceControls;
    return controls ? { busy: controls.busy, dirty: controls.dirty } : null;
  });
  const attempt = (action: string) => page.evaluate(async selected => {
    const fixture = window as unknown as { fixtureMarketplace: (action: string) => Promise<{ error: string | null; writes: number }> };
    return fixture.fixtureMarketplace(selected);
  }, action);
  await expect.poll(state).toEqual({ busy: false, dirty: false });
  await expect(attempt("prepare")).resolves.toEqual({ error: null, writes: 1 });
  await row(page, "Sample Funding").getByRole("button", { name: edit === "balance" ? /^Edit Sample Funding balance/ : /Sample Funding closing payoff/ }).click();
  const editor = page.getByRole("dialog", { name: `Synthetic ${edit} save`, exact: true });
  await editor.getByRole("button", { name: `Hold ${edit} save`, exact: true }).click();
  // In particular, dirty:false must not bypass preparation's busy check.
  await expect.poll(state).toEqual({ busy: true, dirty: false });
  // Working selections remain available while dependent saves and publishing wait.
  const draftTick = row(page, "Example Bank").getByRole("checkbox");
  await expect(draftTick).toBeEnabled();
  // Source schedule/date editing cannot race the pending canonical row write.
  await expect(tableActions(page)).toHaveCount(0);
  await draftTick.check();
  await expect(card(page).getByRole("button", { name: "Save plan", exact: true })).toBeDisabled();
  await draftTick.uncheck();

  const prepared = await attempt("prepare");
  expect(prepared.error).toMatch(/financial save is in progress/i);
  expect(prepared.writes).toBe(1);
  for (const action of ["assert", "receipt"]) {
    const blocked = await attempt(action);
    expect(blocked.error).toMatch(/loan balance or payoff is being saved or refreshed/i);
    expect(blocked.writes).toBe(1);
  }
  await editor.getByRole("button", { name: `Finish ${edit} save`, exact: true }).click();
  await expect.poll(state).toEqual({ busy: false, dirty: false });
  await expect(attempt("prepare")).resolves.toEqual({ error: null, writes: 2 });
  await expect(attempt("assert")).resolves.toEqual({ error: null, writes: 3 });
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
  expect(errors).toEqual([]);
});

for (const expanded of [false, true]) test(`a saved manual closing payoff changes the funding basis while the ${expanded ? "expanded" : "compact"} balance and estimate remain unchanged`, async ({ page }) => {
  const errors = await open(page, `?balanceguard&manualquote${expanded ? "&expanded&inpage" : ""}`);
  if (expanded) await card(page).getByRole("button", { name: "Open coverage plan", exact: true }).click();
  const scope = expanded ? page.getByRole("dialog", { name: "Coverage plan review", exact: true }) : card(page);
  const debtRow = scope.getByRole("row").filter({ hasText: "Sample Funding" }).first();
  await debtRow.getByRole("checkbox").check();
  if (expanded) {
    const toolbar = scope.getByRole("toolbar", { name: "Coverage plan actions", exact: true });
    await expect(toolbar).toHaveCount(1);
    await expect(toolbar.getByRole("button", { name: "Actions", exact: true })).toHaveCount(1);
    await expect(toolbar.getByRole("button", { name: "Save plan", exact: true })).toHaveCount(1);
    await expect(scope.getByRole("button", { name: "Save plan", exact: true })).toHaveCount(1);
    // The other Actions menu belongs to the debt table, not a duplicate drawer bar.
    await expect(scope.getByRole("button", { name: "Actions", exact: true })).toHaveCount(2);
  }
  const probe = () => page.evaluate(() => (window as unknown as { fixtureProbeClosing: () => unknown }).fixtureProbeClosing());
  await expect.poll(probe).toMatchObject({ payoffTotal: 60000, loanAmountNeeded: 60000, balance: 60000, estimate: 28500,
    range: { estimate: 28500, entered: 60000 } });
  const quote = debtRow.getByRole("group", { name: "Sample Funding closing payoff", exact: true });
  await expect(quote).toContainText("Add closing payoff");
  await page.evaluate(() => (window as unknown as { fixtureSetPayoff: (amount: number | null) => void }).fixtureSetPayoff(58000));
  await expect.poll(probe).toMatchObject({ payoffTotal: 58000, loanAmountNeeded: 58000, balance: 60000, estimate: 28500,
    range: { estimate: 28500, entered: 60000 } });
  await expect(quote).toContainText("$58,000");
  const footer = scope.getByRole("region", { name: "Debt table plan totals", exact: true });
  await expect(footer.getByRole("group", { name: "Selected payoff funding", exact: true })).toContainText("$58,000");
  const range = debtRow.getByRole("group", { name: "Estimate → entered", exact: true });
  await expect(range).toContainText("$28,500");
  await expect(range).toContainText("$60,000");
  await expect(range).not.toContainText("$58,000");
  // One manual quote plus an entered fallback must show the actual evaluator
  // funding basis separately from both reported balances and strict quotes.
  await scope.getByRole("row").filter({ hasText: "Example Capital" }).first().getByRole("checkbox").check();
  await expect.poll(probe).toMatchObject({ payoffTotal: 148000, loanAmountNeeded: 148000,
    balance: 60000, estimate: 28500, range: { estimate: 89700, entered: 150000 } });
  const funding = footer.getByRole("group", { name: "Selected payoff funding", exact: true });
  await expect(funding).toContainText("$148,000");
  await expect(funding).toContainText("Saved closing payoffs where available; otherwise entered balances. Estimates are not used.");
  const selectedRange = footer.getByRole("group", { name: "Selected payoff estimate → entered", exact: true });
  await expect(selectedRange).toContainText("$150,000");
  await expect(selectedRange).toContainText("$89,700");
  await expect(selectedRange).toContainText("Not confirmed");
  if (!expanded) await expect(result(page).getByRole("group", { name: "Selected payoff funding", exact: true })).toContainText("$148,000");
  await page.evaluate(() => (window as unknown as { fixtureSetPayoff: (amount: number | null) => void }).fixtureSetPayoff(null));
  await expect.poll(probe).toMatchObject({ payoffTotal: 150000, loanAmountNeeded: 150000, balance: 60000, estimate: 28500 });
  await expect(funding).toContainText("$150,000");
  await expect(quote).toContainText("Add closing payoff");
  expect(errors).toEqual([]);
});

test("the header checkbox selects only advances and reflects none, mixed and all", async ({ page }, info) => {
  const errors = await open(page);
  const header = advancePicker(page);
  const first = page.getByLabel("Pay off Sample Funding", { exact: true });
  const second = page.getByLabel("Pay off Example Capital", { exact: true });
  const term = page.getByLabel("Pay off Example Bank", { exact: true });
  const credit = page.getByLabel("Pay off Sample Credit Union", { exact: true });
  await expect(header).toHaveAccessibleName("Tick every advance");
  await expect(header).not.toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await header.check();
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await expect(term).not.toBeChecked();
  await expect(credit).not.toBeChecked();
  await expect(header).toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await header.uncheck();
  await expect(first).not.toBeChecked();
  await expect(second).not.toBeChecked();
  await expect(header).not.toBeChecked();

  // SBA, term and revolving selections have their own decisions. The advance
  // header preserves them while completing or removing a mixed advance set.
  await term.check();
  await credit.check();
  await expect(header).not.toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await first.check();
  await expect(header).toHaveJSProperty("indeterminate", true);
  await header.check();
  await expect(second).toBeChecked();
  await expect(header).toHaveJSProperty("indeterminate", false);
  await header.uncheck();
  await expect(first).not.toBeChecked();
  await expect(second).not.toBeChecked();
  await expect(term).toBeChecked();
  await expect(credit).toBeChecked();
  await expect(result(page)).toContainText("2 loans paid off by the new loan");

  // The native checkbox remains usable without a pointer on desktop/mobile.
  await header.focus();
  await page.keyboard.press("Space");
  await expect(header).toBeChecked();
  await second.uncheck();
  await expect(header).toHaveJSProperty("indeterminate", true);
  await expect(result(page)).not.toContainText("Calculating");
  await openActions(page);
  await shot(page, "coverage-plan-card-mixed-advances", info.project.name);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("the advance header cannot change a read-only, busy or advances-free schedule", async ({ page }) => {
  for (const query of ["?readonly", "?busy&refinance", "?noadvances"]) {
    const errors = await open(page, query);
    await expect(advancePicker(page)).toBeDisabled();
    await expect(advancePicker(page)).toHaveJSProperty("indeterminate", false);
    if (query.includes("busy")) {
      await expect(advancePicker(page)).toBeChecked();
      await expect(page.getByLabel("Pay off Sample Funding", { exact: true })).toBeDisabled();
    } else {
      await expect(advancePicker(page)).not.toBeChecked();
    }
    if (query.includes("noadvances")) {
      await page.getByLabel("Pay off Example Bank", { exact: true }).check();
      await expect(advancePicker(page)).toBeDisabled();
      await expect(advancePicker(page)).not.toBeChecked();
    }
    const menu = await openActions(page);
    await expect(menu.getByRole("menuitem", { name: "Edit debt schedule", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Balance dates", exact: true })).toBeVisible();
    if (!query.includes("noadvances")) await expect(menu.getByRole("menuitem", { name: "Untick all", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
    expect(errors).toEqual([]);
  }
});

test("table Actions supports keyboard navigation, dismissal and each existing action", async ({ page }, info) => {
  const errors = await open(page, "?inpage");
  const trigger = tableActions(page);
  await expect(card(page).getByRole("button", { name: "Untick all", exact: true })).toHaveCount(0);
  await expect(card(page).getByRole("button", { name: "Edit debt schedule", exact: true })).toHaveCount(0);
  await expect(card(page).getByRole("button", { name: "Balance dates", exact: true })).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press("Enter");
  let menu = actionMenu(page);
  const edit = menu.getByRole("menuitem", { name: "Edit debt schedule", exact: true });
  const dates = menu.getByRole("menuitem", { name: "Balance dates", exact: true });
  const print = menu.getByRole("menuitem", { name: "Print Debt Schedule", exact: true });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Untick all", exact: true })).toHaveCount(0);
  await expect(edit).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(dates).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(print).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(edit).toBeFocused();
  await page.keyboard.press("End");
  await expect(print).toBeFocused();
  await page.keyboard.press("Home");
  await expect(edit).toBeFocused();
  const box = await menu.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await shot(page, "coverage-plan-card-table-actions", info.project.name);
  await page.keyboard.press("Escape");
  await expect(actionMenu(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // Pointer dismissal leaves all selections alone.
  await openActions(page);
  await page.mouse.click(1, 1);
  await expect(actionMenu(page)).toHaveCount(0);

  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  menu = await openActions(page);
  await expect(menu.getByRole("menuitem", { name: "Untick all", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(actionMenu(page)).toHaveCount(0);
  await expect(page.getByLabel("Pay off Example Bank", { exact: true })).not.toBeChecked();

  await openActions(page);
  await page.keyboard.press("Enter");
  const workspace = page.getByRole("dialog", { name: "Financial workspace: debt_schedule" });
  await expect(workspace).toBeVisible();
  await expect(actionMenu(page)).toHaveCount(0);
  await workspace.getByRole("button", { name: "Close workspace", exact: true }).click();

  await openActions(page);
  await dates.focus();
  await page.keyboard.press("Enter");
  const balanceDates = page.getByRole("dialog", { name: "When each balance is from" });
  await expect(balanceDates).toBeVisible();
  await expect(actionMenu(page)).toHaveCount(0);
  await balanceDates.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("Print Debt Schedule prints the current schedule including unticked debts", async ({ page }) => {
  await open(page, "?inpage");
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await expect(page.getByLabel("Pay off Example Bank", { exact: true })).not.toBeChecked();
  await page.evaluate(() => {
    const nativeOpen = window.open.bind(window);
    window.open = (...args) => {
      const printTab = nativeOpen(...args);
      if (printTab) printTab.print = () => { printTab.document.body.dataset.printRequested = "true"; };
      return printTab;
    };
  });

  const printTabEvent = page.waitForEvent("popup");
  await (await openActions(page)).getByRole("menuitem", { name: "Print Debt Schedule", exact: true }).click();
  const printTab = await printTabEvent;
  await expect(printTab.locator("body")).toHaveAttribute("data-print-requested", "true");
  await expect(printTab.getByRole("heading", { name: "Debt Schedule", exact: true })).toBeVisible();
  await expect(printTab.getByText("Sample Fabrication LLC", { exact: true })).toBeVisible();
  const schedule = printTab.getByRole("table");
  await expect(schedule.getByRole("row")).toHaveCount(5);
  await expect(schedule.getByRole("row").filter({ hasText: "Sample Funding" })).toContainText("60,000");
  await expect(schedule.getByRole("row").filter({ hasText: "Example Bank" })).toContainText("Jun 1, 2026");
  await expect(printTab.getByText("What the plan does", { exact: true })).toHaveCount(0);
  await printTab.close();
  await expect(page.getByLabel("Pay off Sample Funding", { exact: true })).toBeChecked();
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
});

test("a blocked print window can be retried from the Coverage card", async ({ page }) => {
  await open(page, "?inpage");
  await page.evaluate(() => { window.open = () => null; });
  await (await openActions(page)).getByRole("menuitem", { name: "Print Debt Schedule", exact: true }).click();
  await expect(card(page).getByRole("alert")).toContainText("Allow pop-ups");
  await expect((await openActions(page)).getByRole("menuitem", { name: "Print Debt Schedule", exact: true })).toBeEnabled();
});

test("the card lists the loans with where each balance stands today", async ({ page }, info) => {
  const errors = await open(page);
  await expect(card(page).getByRole("heading", { name: "Coverage plan" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Loans on the debt schedule" }).getByRole("row")).toHaveCount(5);

  // The stated balance stays; where it stands today is said under it.
  await expect(row(page, "Sample Funding")).toContainText("$60,000");
  await expect(row(page, "Sample Funding")).toContainText("Entered Sep 1, 2026 · est. Dec 1");
  await expect(row(page, "Sample Funding")).toContainText("80% finishes Feb 22, 2027");
  await expect(row(page, "Sample Funding")).toContainText("Sample Funding Advance · paid daily");
  await expect(row(page, "Example Bank")).toContainText("Entered Jun 1, 2026 · est. Dec 1");
  await expect(row(page, "Example Bank")).toContainText("Past its maturity date: what is left may be due in full.");
  // A revolving balance is not carried forward, and says so.
  await expect(row(page, "Sample Credit Union")).toContainText("$40,000");
  await expect(row(page, "Sample Credit Union")).toContainText("Revolving: moves with use");
  await expect(row(page, "Sample Credit Union")).not.toContainText("today");

  await expect(card(page)).toContainText("Balances are as stated (the oldest on Jun 1, 2026). After the payments since, they stand at about $229,500 today, $80,500 lower.");
  // What stands out is said once, on its own loan (the share repaid, in green), not again in the note.
  await expect(card(page)).not.toContainText("of the payback repaid");

  // Nothing is ticked: nothing stops, coverage is today's.
  await expect(card(page)).toContainText("No plan yet");
  await expect(result(page)).toContainText("No loan ticked yet");
  await expect(result(page)).toContainText("Coverage (DSCR)1.24x → 1.24x");
  await expect(card(page).getByRole("button", { name: "Save plan", exact: true })).toBeDisabled();
  // Source schedule/date controls remain available when no canonical row save is pending.
  await expect(tableActions(page)).toBeVisible();

  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, "coverage-plan-card", info.project.name);
  expect(errors).toEqual([]);
});

test("ticking loans shows the payments that stop, the payoff and the coverage, and saves", async ({ page }, info) => {
  const errors = await open(page);
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await expect(card(page)).toContainText("Unsaved changes");
  await expect(result(page)).toContainText("1 loan paid off by the new loan");
  await expect(result(page)).toContainText("Payments that stop−$10,500 / mo");
  await expect(result(page)).toContainText("New loan paymentNot set yet");
  // The selection total is immediate; the all-in plan waits for its replacement loan.
  await expect(result(page)).toContainText("Needs detailsset the new loan to compare payments");
  await expect(result(page).getByRole("group", { name: "Payoff estimate → entered", exact: true })).toContainText("$60,000");
  await expect(result(page)).toContainText("Coverage (DSCR)1.24x → 2.18x");
  await expect(result(page)).toContainText("Set the new loan in the coverage plan to see what is left after its payment.");

  await advancePicker(page).check();
  await expect(page.getByLabel("Pay off Example Capital", { exact: true })).toBeChecked();
  await expect(result(page)).toContainText("2 loans paid off by the new loan");
  await expect(result(page)).toContainText("Payments that stop−$18,900 / mo");
  await expect(result(page).getByRole("group", { name: "Payoff estimate → entered", exact: true })).toContainText("$150,000");
  await expect(advancePicker(page)).toBeChecked();

  // On the file page the full plan opens from what is saved, and the card says so while ticks are unsaved.
  await expect(card(page)).toContainText("The full plan opens from what is saved, so save these ticks first.");
  await shot(page, "coverage-plan-card-ticked", info.project.name);

  await card(page).getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(card(page)).toContainText("Plan saved");
  await expect(card(page)).toContainText("Plan saved. The debt service, the offer and the advances read it now.");
  const saves = await page.evaluate(() => (window as unknown as { __saves: Array<{ retire: string[] }> }).__saves);
  expect(saves).toHaveLength(1);
  expect(saves[0].retire).toEqual(["row:a", "row:b"]);
  await expect(card(page).getByRole("button", { name: "Save plan", exact: true })).toBeDisabled();
  // Source schedule/date controls remain available when no canonical row save is pending.
  await expect(tableActions(page)).toBeVisible();
  await expect(page.getByLabel("Pay off Sample Funding", { exact: true })).toBeChecked();
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("with a new payment in the plan the card shows what is left after it", async ({ page }) => {
  const errors = await open(page, "?payment");
  // Before any tick the new loan only adds.
  await expect(result(page)).toContainText("New loan payment+$9,000 / mo");
  await expect(result(page)).toContainText("−$9,000more to pay each month");
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await page.getByLabel("Pay off Example Capital", { exact: true }).check();
  await expect(result(page)).toContainText("$9,900cash freed each month");
  await expect(result(page)).not.toContainText("before the new loan's payment");
  await expect(result(page)).toContainText("Coverage (DSCR)1.24x → 2.09x");
  const bars = page.getByLabel("Debt payments a month, today and with the plan");
  await expect(bars).toContainText("Today$24,252");
  await expect(bars).toContainText("Plan$14,352");
  expect(errors).toEqual([]);
});

test("unsaved ticks can be put back, and a save that fails says why", async ({ page }) => {
  const errors = await open(page);
  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await card(page).getByRole("button", { name: "Discard changes", exact: true }).click();
  await expect(page.getByLabel("Pay off Example Bank", { exact: true })).not.toBeChecked();
  await expect(card(page)).toContainText("No plan yet");
  await expect(card(page).getByRole("button", { name: "Discard changes", exact: true })).toHaveCount(0);

  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await (await openActions(page)).getByRole("menuitem", { name: "Untick all", exact: true }).click();
  await expect(page.getByLabel("Pay off Example Bank", { exact: true })).not.toBeChecked();

  await page.evaluate(() => { (window as unknown as { __failSave: boolean }).__failSave = true; });
  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await card(page).getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(card(page).getByRole("alert")).toHaveText("The plan changed in another tab. Reload it and try again.");
  await expect(card(page)).toContainText("Unsaved changes");
  expect(errors).toEqual([]);
});

test("on the file page the full plan and the schedule open in their own tabs", async ({ page }) => {
  const errors = await open(page);
  const open_ = card(page).getByRole("link", { name: "Open coverage plan", exact: true });
  await expect(open_).toHaveAttribute("href", "/files/intake-1/workspace?tool=coverage");
  await expect(open_).toHaveAttribute("target", "_blank");
  await expect(open_).toHaveClass(/pri/);
  const edit = (await openActions(page)).getByRole("menuitem", { name: "Edit debt schedule", exact: true });
  await expect(edit).toHaveAttribute("href", "/files/intake-1/workspace?tool=forms&kind=debt_schedule&view=form");
  await expect(edit).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  await card(page).getByRole("button", { name: "Open loan terms", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __terms: number }).__terms)).toBe(1);
  expect(errors).toEqual([]);
});

test("without the file page around it the full plan and the schedule open in place", async ({ page }) => {
  const errors = await open(page, "?inpage");
  await card(page).getByRole("button", { name: "Open coverage plan", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Coverage plan review" })).toContainText("Tab: plan");
  await page.getByRole("button", { name: "Close review", exact: true }).click();
  await (await openActions(page)).getByRole("menuitem", { name: "Edit debt schedule", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Financial workspace: debt_schedule" })).toBeVisible();
  await page.getByRole("button", { name: "Close workspace", exact: true }).click();
  // In place the plan in the drawer and the card share one draft, so there is nothing to warn about.
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await expect(card(page)).toContainText("Not saved yet. Saving makes the debt service, the offer and the package read this plan.");
  expect(errors).toEqual([]);
});

test("a file with no loans says so and offers the schedule", async ({ page }, info) => {
  const errors = await open(page, "?empty");
  await expect(card(page)).toContainText("Nothing on the schedule yet. Enter it, ask the borrower for it, or record that the business carries no debt.");
  await expect(card(page)).toContainText("Not requested yet");
  await expect(card(page).getByRole("button", { name: "Enter the schedule", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Loans on the debt schedule" })).toHaveCount(0);
  await expect(card(page).getByRole("button", { name: "Save plan", exact: true })).toHaveCount(0);
  await expect(card(page).getByRole("link", { name: "Open coverage plan", exact: true })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, "coverage-plan-card-empty", info.project.name);
  expect(errors).toEqual([]);
});

test("someone who cannot edit sees the plan and cannot change it", async ({ page }) => {
  const errors = await open(page, "?readonly");
  await expect(page.getByLabel("Pay off Sample Funding", { exact: true })).toBeDisabled();
  await expect(card(page).getByRole("button", { name: "Save plan", exact: true })).toHaveCount(0);
  await expect(advancePicker(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("when the plan cannot be priced the card still shows what the ticks alone decide", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __failPreview: boolean }).__failPreview = true; });
  const errors = await open(page, "?payment");
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await expect(result(page)).toContainText("Payments that stop−$10,500 / mo");
  await expect(result(page).getByRole("group", { name: "Payoff estimate → entered", exact: true })).toContainText("$60,000");
  await expect(result(page)).toContainText("New loan paymentNot available");
  await expect(result(page)).toContainText("Coverage (DSCR)1.24x → Not available");
  await expect(result(page)).toContainText("Not availablecash freed each month");
  expect(errors).toEqual([]);
});

test("a recorded refinance is measured against the file's own debt payments", async ({ page }, info) => {
  const errors = await open(page, "?refinance");
  // The plan already carries what is left of the old debt service ($5,352 a month). The cash freed is still
  // today's $24,252 less the payments once the plan is in place, never the new payment read as money owed.
  await expect(card(page)).toContainText("Plan saved");
  await expect(result(page)).toContainText("2 loans paid off by the new loan");
  // Actual responsibilities follow the ticked schedule rows; the loan stays unchanged.
  await expect(result(page)).toContainText("Payments that stop−$18,900 / moNew loan payment");
  await expect(result(page)).toContainText("New loan payment+$4,982 / mo");
  await expect(result(page)).toContainText("$13,918cash freed each month");
  await expect(result(page)).not.toContainText("more to pay each month");
  await expect(result(page)).not.toContainText("Other monthly changes in the plan");
  const bars = page.getByLabel("Debt payments a month, today and with the plan");
  await expect(bars).toContainText("Today$24,252");
  await expect(bars).toContainText("Plan$10,334");
  await expect(result(page)).not.toContainText("Change the remaining debt service");

  // Changing the selected set releases the automatic retained-debt assumption,
  // while preserving the recorded loan and its link to the issued terms.
  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await expect(result(page)).toContainText("3 loans paid off by the new loan");
  await expect(result(page).getByRole("group", { name: "Payoff estimate → entered", exact: true })).toContainText("$270,000");
  await expect(result(page)).toContainText("Payments that stop−$23,052 / mo");
  await expect(result(page)).toContainText("$18,070cash freed each month");
  await expect(bars).toContainText("Plan$6,182");
  await expect(result(page)).not.toContainText("set by Client terms");
  await expect(result(page)).not.toContainText("Change the remaining debt service");
  await expect(result(page)).not.toContainText("Other monthly changes in the plan");
  const footer = card(page).getByRole("region", { name: "Debt table plan totals", exact: true });
  const monthly = footer.getByRole("table", { name: "Before, saved and working plan totals" }).getByRole("row", { name: /^Monthly payments/ });
  await expect(monthly).toContainText("−$4,151.67 / mo");
  await card(page).getByRole("button", { name: "Discard changes", exact: true }).click();
  await expect(page.getByLabel("Pay off Example Bank", { exact: true })).not.toBeChecked();
  await expect(monthly).toContainText("No change");
  await expect(result(page)).toContainText("$13,918cash freed each month");
  await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await card(page).getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(monthly).toContainText("No change");
  await expect(monthly).not.toContainText("−$4,151.67");
  const records = await page.evaluate(() => (window as unknown as { __saves: Array<{ retire: string[]; new_loan_amount: number; new_payment_source: string; terms_ref: { id: string; version: number }; overrides: { debt_service_monthly?: number | null } | null }> }).__saves);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ retire: ["row:a", "row:b", "row:c"], new_loan_amount: 150000, new_payment_source: "recorded_terms", terms_ref: { id: "terms-1", version: 1 } });
  expect(records[0].overrides?.debt_service_monthly ?? null).toBeNull();
  await shot(page, "coverage-plan-card-refinance", info.project.name);
  expect(errors).toEqual([]);
});

test("the expanded plan retains readable totals when its selections are read-only", async ({ page }) => {
  const errors = await open(page, "?readonly&inpage&expanded&refinance");
  await page.getByRole("button", { name: "Open coverage plan", exact: true }).click();
  const review = page.getByRole("dialog", { name: "Coverage plan review", exact: true });
  await expect(review.getByRole("toolbar", { name: "Coverage plan actions", exact: true })).toHaveCount(1);
  await expect(review.getByRole("button", { name: "Save plan", exact: true })).toHaveCount(0);
  const debts = review.getByRole("region", { name: "Debt obligations", exact: true });
  await expect(debts.getByRole("checkbox", { name: /^Pay off .* with the new loan$/ }).first()).toBeDisabled();
  const footer = debts.getByRole("region", { name: "Debt table plan totals", exact: true });
  await expect(footer).toContainText("$150,000");
  await expect(footer.getByRole("table", { name: "Before, saved and working plan totals" })).toContainText("$10,333.82");
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]);
  expect(errors).toEqual([]);
});

test("with earnings at a loss the card compares the yearly shortfall, not the ratio", async ({ page }) => {
  const errors = await open(page, "?loss");
  await expect(result(page)).toContainText("Short of covering debt, a year$341,020 → $341,020");
  await expect(result(page)).toContainText("Earnings are negative, so the ratio (-0.17x today) is not a fair comparison.");
  await expect(result(page)).not.toContainText("Coverage (DSCR)");
  // Paying off an advance lowers what the business falls short by, which a ratio would show as worse.
  await page.getByLabel("Pay off Sample Funding", { exact: true }).check();
  await expect(result(page)).toContainText("Short of covering debt, a year$341,020 → $215,020");
  await expect(result(page)).toContainText("Needs detailsset the new loan to compare payments");
  expect(errors).toEqual([]);
});

test("the day each balance is from is corrected from the card", async ({ page }) => {
  const errors = await open(page);
  // The drawer itself is driven in tests/balance-dates-drawer.spec.ts; here it only has to open from the card and close.
  await (await openActions(page)).getByRole("menuitem", { name: "Balance dates", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "When each balance is from" });
  await expect(drawer).toContainText("No loan on the debt schedule has a balance yet.");
  await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(card(page)).toContainText("No plan yet");
  expect(errors).toEqual([]);
});

test("a loan whose start date has not come yet is shown as stated and says so", async ({ page }, info) => {
  const errors = await open(page, "?notstarted");
  const loan = row(page, "Example Capital");
  await expect(loan).toContainText("$90,000");
  await expect(loan).toContainText("Start date has not come yet: check it");
  // Nothing is carried forward for it, and no share repaid is claimed.
  await expect(loan).not.toContainText("today");
  await expect(loan.getByRole("cell").last()).toHaveText("—");
  await expect(loan.getByRole("cell").last()).toHaveAttribute("title", "The schedule's start date has not come yet, so nothing is counted as repaid.");
  await shot(page, "coverage-plan-card-not-started", info.project.name);
  // It can still be ticked: the plan pays off the balance the schedule states.
  await page.getByLabel("Pay off Example Capital", { exact: true }).check();
  await expect(result(page).getByRole("group", { name: "Payoff estimate → entered", exact: true })).toContainText("$90,000");
  await expect(result(page)).not.toContainText("about $");
  expect(errors).toEqual([]);
});

async function workspaceShot(page: Page, view: string, project: string) {
  const directory = process.env.QC_COVERAGE_WORKSPACE_SHOT_DIR; if (!directory) return;
  if (view === "refinance") {
    await expect(coverageWorkspace(page)).not.toContainText("Calculating");
    await coverageWorkspace(page).getByRole("region", { name: "Loan obligations, scroll across for origination dates and paid-down percentages", exact: true }).evaluate(node => { node.scrollTop = 0; node.scrollLeft = 0; });
  }
  await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, "coverage-workspace-" + view + "-" + project + ".png"), fullPage: true });
}
const coverageWorkspace = (page: Page) => page.getByRole("region", { name: "Coverage plan workspace", exact: true });
const planPanel = (page: Page, name: string) => coverageWorkspace(page).getByRole("tabpanel", { name, exact: true, includeHidden: true });
const setWorkspaceTool = (page: Page, value: "coverage" | "use-of-funds") => page.evaluate(value => (window as unknown as { fixtureWorkspaceTool: (value: string) => void }).fixtureWorkspaceTool(value), value);

async function expectRightAlignedActions(page: Page) {
  const workspace = coverageWorkspace(page), toolbar = workspace.getByRole("toolbar", { name: "Coverage plan actions", exact: true });
  const [frame, actions, save, tabs] = await Promise.all([workspace.boundingBox(), toolbar.boundingBox(), toolbar.getByRole("button", { name: "Save plan", exact: true }).boundingBox(), workspace.getByRole("tablist", { name: "Coverage plan sections", exact: true }).boundingBox()]);
  expect(frame).not.toBeNull(); expect(actions).not.toBeNull(); expect(save).not.toBeNull(); expect(tabs).not.toBeNull();
  expect(frame!.x + frame!.width - actions!.x - actions!.width).toBeGreaterThanOrEqual(0);
  expect(frame!.x + frame!.width - actions!.x - actions!.width).toBeLessThanOrEqual(24);
  expect(actions!.x + actions!.width - save!.x - save!.width).toBeLessThanOrEqual(1);
  expect(save!.x + save!.width / 2).toBeGreaterThan(frame!.x + frame!.width / 2);
  expect(actions!.y + actions!.height).toBeLessThanOrEqual(tabs!.y + 1);
  await expect(page.getByRole("button", { name: "Save plan", exact: true })).toHaveCount(1);
}

test("coverage workspace tabs retain unsaved loan, payoff, program and adjustment inputs", async ({ page }, info) => {
  const errors = await open(page, "?workspace&refinance"), workspace = coverageWorkspace(page);
  const tabs = workspace.getByRole("tablist", { name: "Coverage plan sections", exact: true });
  await expect(tabs.getByRole("tab", { name: "Refinance plan", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(workspace.getByRole("tabpanel", { includeHidden: true })).toHaveCount(4);
  await expect(page.getByRole("region", { name: "Program selection context", exact: true })).toHaveCount(0);
  await setWorkspaceTool(page, "use-of-funds");
  const programSelection = page.getByRole("checkbox", { name: "Keep program selection", exact: true });
  await expect(programSelection).toBeVisible(); await programSelection.check();
  await programSelection.evaluate(node => { (window as unknown as { retainedProgramInput: Element }).retainedProgramInput = node; });
  await expect(workspace).toBeHidden();
  await setWorkspaceTool(page, "coverage"); await expect(workspace).toBeVisible(); await expect(programSelection).toBeHidden();
  const tick = planPanel(page, "Refinance plan").getByRole("checkbox", { name: "Pay off Example Bank with the new loan", exact: true }); await tick.check();
  const amount = workspace.getByRole("spinbutton", { name: "New loan amount", exact: true }); await expect(amount).toHaveValue("150000"); await amount.fill("175000");
  await workspace.getByRole("spinbutton", { name: "New loan rate percent", exact: true }).fill("11.75");
  await amount.evaluate(node => { (window as unknown as { retainedLoanInput: Element }).retainedLoanInput = node; });
  await expectRightAlignedActions(page); await expect(workspace.getByRole("toolbar", { name: "Coverage plan actions", exact: true })).toContainText("Unsaved plan");
  await workspaceShot(page, "refinance", info.project.name);
  await tabs.getByRole("tab", { name: "Financial impact", exact: true }).click();
  await expect(planPanel(page, "Refinance plan")).toBeHidden(); await expect(workspace.getByRole("region", { name: "Coverage today", exact: true })).toBeVisible(); await expect(workspace.getByRole("region", { name: "Coverage with the plan", exact: true })).toBeVisible(); await expect(workspace.getByRole("region", { name: "Plan financial impact", exact: true })).toBeVisible(); await workspaceShot(page, "impact", info.project.name);
  await tabs.getByRole("tab", { name: "Loan & closing details", exact: true }).click(); await expect(workspace.getByRole("region", { name: "Loan supporting details", exact: true })).toBeVisible(); await expect(workspace.getByRole("button", { name: "Edit deal budget", exact: true })).toBeVisible(); await workspaceShot(page, "details", info.project.name);
  await tabs.getByRole("tab", { name: "Adjustments", exact: true }).click(); await workspace.getByRole("spinbutton", { name: "Income override per year", exact: true }).fill("420000"); await workspace.getByRole("textbox", { name: "Income override note", exact: true }).fill("Reviewed working income"); await workspaceShot(page, "adjustments", info.project.name);
  await tabs.getByRole("tab", { name: "Refinance plan", exact: true }).click(); await expect(amount).toHaveValue("175000"); await expect(workspace.getByRole("spinbutton", { name: "New loan rate percent", exact: true })).toHaveValue("11.75"); await expect(tick).toBeChecked();
  expect(await amount.evaluate(node => (window as unknown as { retainedLoanInput: Element }).retainedLoanInput === node)).toBe(true);
  await setWorkspaceTool(page, "use-of-funds"); await expect(programSelection).toBeChecked(); expect(await programSelection.evaluate(node => (window as unknown as { retainedProgramInput: Element }).retainedProgramInput === node)).toBe(true);
  await setWorkspaceTool(page, "coverage"); await expect(amount).toHaveValue("175000"); await expect(tick).toBeChecked();
  await tabs.getByRole("tab", { name: "Adjustments", exact: true }).click(); await expect(workspace.getByRole("spinbutton", { name: "Income override per year", exact: true })).toHaveValue("420000"); await expect(workspace.getByRole("textbox", { name: "Income override note", exact: true })).toHaveValue("Reviewed working income");
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]); expect(await noOverflow(page)).toBeLessThanOrEqual(0); expect(errors).toEqual([]);
});

test("coverage inner tabs support keyboard navigation and debt Actions retains the source route", async ({ page }) => {
  const errors = await open(page, "?workspace&refinance"), workspace = coverageWorkspace(page), tabs = workspace.getByRole("tablist", { name: "Coverage plan sections", exact: true });
  const refinance = tabs.getByRole("tab", { name: "Refinance plan", exact: true }); await refinance.focus(); await page.keyboard.press("ArrowRight"); await expect(tabs.getByRole("tab", { name: "Financial impact", exact: true })).toBeFocused(); await expect(planPanel(page, "Financial impact")).toBeVisible();
  await page.keyboard.press("End"); await expect(tabs.getByRole("tab", { name: "Adjustments", exact: true })).toBeFocused(); await page.keyboard.press("Home"); await expect(refinance).toBeFocused(); await expect(planPanel(page, "Refinance plan")).toBeVisible();
  await planPanel(page, "Refinance plan").getByRole("button", { name: "Actions", exact: true }).click(); const menu = page.getByRole("menu", { name: "Actions", exact: true }); await expect(menu.getByRole("menuitem", { name: "Edit debt schedule", exact: true })).toHaveAttribute("href", "/files/intake-1/workspace?tool=forms&kind=debt_schedule&view=form"); await expect(menu.getByRole("menuitem", { name: "Balance dates", exact: true })).toBeVisible(); await page.keyboard.press("Escape"); await expect(menu).toBeHidden();
  const actions = workspace.getByRole("toolbar", { name: "Coverage plan actions", exact: true });
  await actions.getByRole("button", { name: "Actions", exact: true }).click(); await menu.getByRole("menuitem", { name: "Request P&L", exact: true }).click();
  await actions.getByRole("button", { name: "Actions", exact: true }).click(); await menu.getByRole("menuitem", { name: "Request balance sheet", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __statementRequests: string[] }).__statementRequests)).toEqual(["profit_and_loss", "balance_sheet"]);
  expect(errors).toEqual([]);
});

test("read-only coverage workspace tabs remain navigable while financial inputs stay disabled", async ({ page }) => {
  const errors = await open(page, "?workspace&readonly&refinance"), workspace = coverageWorkspace(page), tabs = workspace.getByRole("tablist", { name: "Coverage plan sections", exact: true });
  await expect(workspace.getByRole("spinbutton", { name: "New loan amount", exact: true })).toBeDisabled(); await expect(planPanel(page, "Refinance plan").getByRole("checkbox", { name: "Pay off Sample Funding with the new loan", exact: true })).toBeDisabled();
  await tabs.getByRole("tab", { name: "Financial impact", exact: true }).click(); await expect(workspace.getByRole("region", { name: "Coverage today", exact: true })).toBeVisible();
  await tabs.getByRole("tab", { name: "Loan & closing details", exact: true }).click(); await expect(workspace.getByRole("button", { name: "Edit deal budget", exact: true })).toBeDisabled();
  await tabs.getByRole("tab", { name: "Adjustments", exact: true }).click(); await expect(workspace.getByRole("spinbutton", { name: "Income override per year", exact: true })).toBeDisabled(); await expect(workspace.getByRole("button", { name: "Add an add-back", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __saves: unknown[] }).__saves)).toEqual([]); expect(errors).toEqual([]);
});
