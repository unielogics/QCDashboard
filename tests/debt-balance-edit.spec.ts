import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { marketplaceBudget, marketplaceCockpit, marketplacePlan } from "./fixtures/marketplacePanel";

const BASE = "http://localhost:9138", PROFILE = "91000000-0000-4000-8000-000000000001", OTHER = "91000000-0000-4000-8000-000000000002", ROW = "92000000-0000-4000-8000-000000000001", TERM = "92000000-0000-4000-8000-000000000002";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-debt-balance-editor-"));
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const special: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "export function useCurrentUser(){const scope=window.fixtureScope;const q=useQuery({queryKey:['auth-me',scope],queryFn:()=>call('/auth/me'),retry:false});return{...q,authReady:Boolean(q.data),authScope:scope};}",
    useFinancialCockpit: "export const useFinancialCockpit=profile=>useQuery({queryKey:['financial-cockpit',profile,window.fixtureScope],queryFn:()=>call('/application-profiles/'+profile+'/financial-cockpit'),retry:false});",
    useSaveFinancialPlan: "export const useSaveFinancialPlan=()=>({isPending:false,mutateAsync:async()=>{throw Error('This fixture must not save the coverage plan')}});",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery}from'@tanstack/react-query';import{api}from'@/lib/api';const call=(url,opts)=>window.fixtureFailRefresh&&url.includes('/deal-budget')&&url.endsWith('/preview')?Promise.reject(Error('Refresh unavailable')):api(url,{...opts,authToken:window.fixtureScope});${names.map(name => special[name] || `export const ${name}=()=>({data:null,isLoading:false,isPending:false,refetch:async()=>({}),mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken:async()=>window.fixtureScope});export const visualQaUser=()=>null;export const isVisualQa=false;",
    "next/link": "export default({href,children,...props})=><a href={href} {...props}>{children}</a>;",
    "next/navigation": "const router={push:()=>{},replace:()=>{}};export const useRouter=()=>router;",
    "next/dynamic": "export default()=>()=>null;",
    "@/components/application/FinancialWorkspace": "export const FinancialWorkspace=p=><section role='dialog' aria-label='Full debt schedule'><button onClick={p.onClose}>Close schedule</button></section>;",
    "./EbitdaRefinanceComparison": "export const EbitdaRefinanceComparison=()=>null;",
    "./RevenueTrendPanel": "export const RevenueTrendPanel=()=>null;",
    "./FinancialReviewDrawer": "export const FinancialReviewDrawer=()=>null;",
    "./CockpitCharts": "export const SERIES={};export const ChartCard=()=>null;export const ColumnChart=()=>null;export const LineChart=()=>null;export const Meter=()=>null;",
  };
  mocks["./useApi"] = mocks["@/hooks/useApi"];
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{useFinancialCockpit,useCurrentUser}from'@/hooks/useApi';import{CoverageCard}from'@/components/file/cockpit/CoverageCard';import{BackgroundSaveProvider}from'@/components/shell/BackgroundSaveProvider';import'@/app/globals.css';import'@/app/app-extras.css';window.fixtureScope='staff-a';window.fixtureFailRefresh=false;
    function App(){const[profile,setProfile]=useState('${PROFILE}'),[expanded,setExpanded]=useState(new URLSearchParams(location.search).has('expanded')),[revision,setRevision]=useState(0);window.fixtureChangeFile=()=>setProfile('${OTHER}');window.fixtureChangeAccount=()=>{window.fixtureScope='staff-b';window.fixtureSessionChange()};const q=useFinancialCockpit(profile),user=useCurrentUser();if(!q.data||!user.data)return <p>Loading file…</p>;return <main style={{maxWidth:1250,padding:16,margin:'auto'}} data-revision={revision}><button onClick={()=>setExpanded(v=>!v)}>Toggle expanded plan</button><CoverageCard cockpit={q.data} profileId={profile} workspaceTool={expanded?'coverage':undefined} months={[]} summary={q.data.bank.summary} accountLabel='All accounts' businessName={'Example Fabrication · '+profile.slice(-1)} canEdit={!new URLSearchParams(location.search).has('readonly')&&user.data.role==='super_admin'} canReviewDebt canRecordTerms={false} onRecordTerms={()=>{}} onRefresh={async()=>{if(window.fixtureFailRefresh)throw Error('Refresh unavailable');const r=await q.refetch();if(r.error)throw r.error}} entry={!expanded} showSummary={false}/></main>}
    function Session(){const[scope,setScope]=useState(window.fixtureScope);window.fixtureSessionChange=()=>setScope(window.fixtureScope);return <BackgroundSaveProvider key={scope}><App/></BackgroundSaveProvider>}createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><Session/></QueryClientProvider>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: BASE }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-unrelated-services", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js")); const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  css = Buffer.from((await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(directory, "app.css"), "utf8"), { from: path.join(directory, "app.css") })).css);
});

for (const expanded of [false, true]) test("close regression: " + (expanded ? "expanded" : "compact") + " balance X works during a delayed read and after repeated reopen", async ({ page }) => {
  const f = await open(page, expanded ? "?expanded" : ""); let finish!: () => void; f.state.delayRead = new Promise(resolve => { finish = resolve; });
  const trigger = page.getByRole("button", { name: /^Edit Example Funding balance/ });
  for (let index = 0; index < 2; index++) {
    const reads = f.state.reads.length; await trigger.click(); await expect(editor(page)).toContainText("Reading the saved balance"); await expect.poll(() => f.state.reads.length).toBeGreaterThan(reads);
    const x = editor(page).getByRole("button", { name: "Close", exact: true }); await expect(x).toBeEnabled(); await x.click(); await expect(editor(page)).toBeHidden(); await expect(trigger).toBeFocused();
  }
  f.state.delayRead = null; finish();
  for (let index = 0; index < 2; index++) { await edit(page); await editor(page).getByRole("button", { name: "Close", exact: true }).click(); await expect(editor(page)).toBeHidden(); }
  expect(f.state.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("close regression: balance Save closes immediately while the held write and refresh finish globally", async ({ page }) => {
  const f = await open(page); const tick = page.getByRole("checkbox", { name: "Pay off Example Funding", exact: true }); await tick.check(); await expect.poll(() => f.state.previews).toBeGreaterThan(0); await edit(page);
  let finishWrite!: () => void, finishRefresh!: () => void; f.state.delaySave = new Promise(resolve => { finishWrite = resolve; }); f.state.delayRefresh = new Promise(resolve => { finishRefresh = resolve; });
  await amount(page).fill("50000"); await editor(page).getByRole("button", { name: "Save balance", exact: true }).click(); await expect(editor(page)).toBeHidden(); await expect(page.getByText("Saving… You can continue working.", { exact: true })).toBeVisible(); expect(f.state.rows[PROFILE].version).toBe(1);
  finishWrite(); await expect(page.getByText("Saved. Updating the financial view…", { exact: true })).toBeVisible(); await expect.poll(() => f.state.refreshReads).toBeGreaterThan(0); await expect(editor(page)).toBeHidden(); expect(f.state.rows[PROFILE].version).toBe(2);
  f.state.delayRefresh = null; finishRefresh(); await saved(page); await expect(tick).toBeChecked(); await expect(page.getByRole("button", { name: /^Edit Example Funding balance/ })).toContainText("$50,000"); expect(f.state.writes).toHaveLength(1); expect(f.errors).toEqual([]);
});
type Saved = { balance: number; date: string; version: number; currency: string | null };
type State = { rows: Record<string, Saved>; writes: Array<{ path: string; body: Record<string, unknown> }>; reads: string[]; previews: number; refreshReads: number; conflict: boolean; conflictCurrency: string | null | undefined; lostResponse: boolean; denied: boolean; dirtyDraft: boolean; delayRead: Promise<void> | null; delaySave: Promise<void> | null; delayRefresh: Promise<void> | null; receipts: Map<string, unknown>; document: boolean };
function cockpit(profile: string, state: State) {
  const saved = state.rows[profile], base = marketplaceCockpit(marketplacePlan(80000));
  const today = { on: "2026-12-03", as_of: saved.date, days: 63, kind: "advance", status: "estimated", stated_balance: saved.balance, balance: saved.balance === 0 ? 0 : saved.version > 1 ? 45000 : 40000, payments: 20, payment: 500, frequency: "daily", paid_since: 20000, paid_pct: 50, paid_pct_basis: "payback", payoff_on: "2027-02-01", months_left: 2, paid_off: false, matured: false, note: null };
  const row = { id: state.document ? "document:read-1" : `row:${ROW}`, kind: state.document ? "document" : "row", lender: "Example Funding", category: "merchant_cash_advance", is_mca: true, monthly: 5000, balance: saved.balance, payoff: 61000, balance_as_of: saved.date, originated_on: "2025-01-01", original_amount: 100000, in_debt_service: true, count_in_dscr: true, cadence: "daily", source: "debt_schedule_row", origin: "admin", today };
  const term = { ...row, id: `row:${TERM}`, kind: "row", lender: "Example Bank", category: "line_of_credit", is_mca: false, monthly: 1000, balance: 40000, payoff: 40000, today: { ...today, kind: "revolving", status: "revolving", stated_balance: 40000, balance: null } };
  return { ...base, profile_id: profile, debt: { ...base.debt, obligations: [row, term], rows: [{ id: ROW, payoff_amount: 61000 }, { id: TERM, payoff_amount: 40000 }], service: { monthly: 6000, annual: 72000, source: "debt_schedule_rows", schedule_authoritative: true, currency: saved.currency } } };
}
function balanceRead(profile: string, state: State) { const saved = state.rows[profile]; return { profile_id: profile, row_id: ROW, lender: "Example Funding", balance: saved.balance, balance_as_of: saved.date, originated_on: "2025-01-01", today: "2026-12-03", earliest: "2016-11-25", can_edit: !state.dirtyDraft, unavailable_reason: state.dirtyDraft ? "The full debt schedule has unrelated draft changes. Review and save it first." : null, source_digest: String(saved.version).repeat(64), family_id: "family-1", current_version_id: `version-${saved.version}`, draft_revision: saved.version, currency: saved.currency, estimate: null, estimated_payoff_low: saved.version > 1 ? 45000 : 40000, estimated_payoff_high: saved.balance }; }
async function open(page: Page, query = "") {
  const errors: string[] = [], state: State = { rows: { [PROFILE]: { balance: 60000, date: "2026-10-01", version: 1, currency: "USD" }, [OTHER]: { balance: 99000, date: "2026-10-01", version: 1, currency: "USD" } }, writes: [], reads: [], previews: 0, refreshReads: 0, conflict: false, conflictCurrency: undefined, lostResponse: false, denied: false, dirtyDraft: false, delayRead: null, delaySave: null, delayRefresh: null, receipts: new Map(), document: query.includes("document") };
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${BASE}/**`, async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname, json = (value: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script }); if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/api/v1/auth/me") return json({ id: request.headers().authorization === "Bearer staff-b" ? "other-user" : "desk-user", role: request.headers().authorization === "Bearer staff-b" ? "client" : "super_admin" });
    const profile = pathname.match(/application-profiles\/([^/]+)/)?.[1] || PROFILE;
    if (pathname.endsWith("/balance")) {
      state.reads.push(pathname); if (state.denied) return json({ detail: "Access revoked" }, 403);
      if (request.method() === "GET") { const value = balanceRead(profile, state); if (state.delayRead) await state.delayRead; return route.fulfill({ json: value }).catch(() => {}); }
      const body = request.postDataJSON(); state.writes.push({ path: pathname, body }); const key = body.idempotency_key;
      if (state.receipts.has(key)) return json({ ...(state.receipts.get(key) as object), replayed: true });
      if (state.conflict) { state.conflict = false; state.rows[profile].balance = 55000; state.rows[profile].version++; if (state.conflictCurrency !== undefined) state.rows[profile].currency = state.conflictCurrency; return json({ detail: "Saved schedule changed" }, 409); }
      if (state.delaySave) await state.delaySave;
      state.rows[profile] = { ...state.rows[profile], balance: body.balance, date: body.balance_as_of, version: state.rows[profile].version + 1 };
      const value = { profile_id: profile, row_id: ROW, balance: body.balance, balance_as_of: body.balance_as_of, saved_version_id: `version-${state.rows[profile].version}`, version_number: state.rows[profile].version, replayed: false, cockpit: cockpit(profile, state) }; state.receipts.set(key, value);
      if (state.lostResponse) { state.lostResponse = false; return json({ detail: "Response unavailable" }, 503); }
      return route.fulfill({ json: value }).catch(() => {});
    }
    if (pathname.endsWith("/financial-cockpit")) return json(cockpit(profile, state));
    if (pathname.includes("/deal-budget")) { if (pathname.endsWith("/preview")) { state.previews++; if (state.delayRefresh && state.rows[profile].version > 1) { state.refreshReads++; await state.delayRefresh; } } return json({ ...marketplaceBudget(80000), profile_id: profile, financial_plan_evaluation: null }); }
    if (pathname.endsWith("/collateral")) return json({ profile_id: profile, enabled: false, properties: [], assets: [], revision: 1, can_edit: true, property_options: [], source_file_options: [] });
    if (pathname.startsWith("/api/")) throw new Error(`Unexpected fixture API ${pathname}`);
    return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${BASE}/${query}`); await expect(page.getByRole("checkbox", { name: /^Pay off Example Funding/ })).toBeVisible(); return { state, errors };
}
const editor = (page: Page) => page.getByRole("dialog", { name: "Edit balance — Example Funding", exact: true });
const amount = (page: Page) => editor(page).getByRole("textbox", { name: /^Entered balance/ });
const asOf = (page: Page) => editor(page).getByLabel(/^Balance as-of date/);
async function edit(page: Page) { await page.getByRole("button", { name: /^Edit Example Funding balance/ }).focus(); await page.keyboard.press("Enter"); await expect(amount(page)).toHaveValue("60000"); }
async function saved(page:Page){await expect(editor(page)).toBeHidden();await expect(page.getByText("Saved and updated.",{exact:true})).toBeVisible();}
async function capture(page: Page, info: TestInfo, name: string) { const dir=process.env.QC_BALANCE_SHOT_DIR;if(!dir)return;await mkdir(dir,{recursive:true});if(name.endsWith("editor")){await editor(page).screenshot({path:path.join(dir,`${name}-${info.project.name}.png`)});return;}if(name.includes("saved"))await page.locator('[class*="tableWrap"],[class*="obligationsScroll"]').evaluateAll(nodes=>nodes.forEach(node=>{node.scrollLeft=0;}));await page.screenshot({path:path.join(dir,`${name}-${info.project.name}.png`),fullPage:true});if(name==="balance-expanded-saved"){await page.getByRole("group",{name:"Selected payoff estimate → entered",exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,`balance-expanded-range-${info.project.name}.png`)});} }

for (const expanded of [false, true]) test(`${expanded ? "expanded" : "compact"} balance save retains unsaved plan ticks and refreshes the payoff range`, async ({ page }, info) => {
  const f = await open(page, expanded ? "?expanded" : ""); const tick = page.getByRole("checkbox", { name: expanded ? "Pay off Example Funding with the new loan" : "Pay off Example Funding", exact: true }); await tick.check();
  expect(f.state.reads).toEqual([]); await expect.poll(()=>f.state.previews).toBeGreaterThan(0); await edit(page); await capture(page, info, expanded ? "balance-expanded-editor" : "balance-compact-editor");
  await amount(page).fill("50000"); await asOf(page).fill("2026-11-01"); const previews = f.state.previews; await editor(page).getByRole("button", { name: "Save balance", exact: true }).click();
  await saved(page);expect(f.state.rows[PROFILE].version).toBe(2);
  expect(f.state.previews).toBeGreaterThan(previews); expect(f.state.writes).toHaveLength(1); expect(Object.keys(f.state.writes[0].body).sort()).toEqual(["balance", "balance_as_of", "expected_balance", "expected_balance_as_of", "expected_draft_revision", "expected_source_digest", "expected_version_id", "idempotency_key"].sort());
  await expect(tick).toBeChecked();
  const rowRange = page.getByRole("group", { name: "Estimate → entered", exact: true }).first(); await expect(rowRange).toContainText("$45,000"); await expect(rowRange).toContainText("$50,000");
  await capture(page, info, expanded ? "balance-expanded-saved" : "balance-compact-saved"); expect(f.errors).toEqual([]);
});

test("stale edit reloads current tokens and confirms against the new source currency",async({page})=>{const f=await open(page);await edit(page);f.state.conflict=true;f.state.conflictCurrency="EUR";await amount(page).fill("50000");await editor(page).getByRole("button",{name:"Save balance",exact:true}).click();await expect(editor(page)).toBeHidden();await expect(page.getByText("Saved schedule changed",{exact:true})).toBeVisible();await page.getByRole("button",{name:/^Edit Example Funding balance/}).click();await expect(amount(page)).toHaveValue("50000");await expect(editor(page)).toContainText("Your previous edit was not saved");await expect(editor(page).getByLabel("Current saved balance")).toContainText("€55,000");await editor(page).getByRole("button",{name:"Save with latest version",exact:true}).click();await saved(page);expect(f.state.rows[PROFILE].balance).toBe(50000);expect(f.state.rows[PROFILE].currency).toBe("EUR");expect(f.state.writes[1].body.expected_balance).toBe(55000);expect(f.state.writes[1].body.expected_version_id).toBe("version-2");});

test("a lost save response retries the same idempotent mutation without another version",async({page})=>{const f=await open(page);await edit(page);f.state.lostResponse=true;await amount(page).fill("50000");await editor(page).getByRole("button",{name:"Save balance",exact:true}).click();await expect(editor(page)).toBeHidden();await expect(page.getByText("Response unavailable",{exact:true})).toBeVisible();await page.getByRole("button",{name:"Confirm save",exact:true}).click();await saved(page);expect(f.state.writes).toHaveLength(2);expect(f.state.writes[0].body).toEqual(f.state.writes[1].body);expect(f.state.rows[PROFILE].version).toBe(2);});

test("committed saves retry refresh without sending another balance mutation",async({page})=>{const f=await open(page);await page.getByRole("checkbox",{name:"Pay off Example Funding",exact:true}).check();await expect.poll(()=>f.state.previews).toBeGreaterThan(0);await edit(page);await page.evaluate(()=>{(window as unknown as{fixtureFailRefresh:boolean}).fixtureFailRefresh=true;});await amount(page).fill("50000");await editor(page).getByRole("button",{name:"Save balance",exact:true}).click();await expect(editor(page)).toBeHidden();await expect(page.getByText("Saved. The financial view still needs to refresh.",{exact:true})).toBeVisible();await page.evaluate(()=>{(window as unknown as{fixtureFailRefresh:boolean}).fixtureFailRefresh=false;});await page.getByRole("button",{name:"Refresh view",exact:true}).click();await saved(page);expect(f.state.writes).toHaveLength(1);expect(f.state.rows[PROFILE].version).toBe(2);});

test("validation permits a real zero and rejects invalid amounts and future dates", async ({ page }) => {
  const f = await open(page); await edit(page); await amount(page).fill("-1"); await expect(editor(page).getByRole("button", { name: "Save balance", exact: true })).toBeDisabled(); await amount(page).fill("0"); await asOf(page).fill("2027-01-01"); await expect(editor(page).getByRole("button", { name: "Save balance", exact: true })).toBeDisabled();
  await asOf(page).fill("2026-11-01"); await editor(page).getByRole("button", { name: "Save balance", exact: true }).click(); await saved(page); expect(f.state.writes[0].body.balance).toBe(0);
});

test("dirty schedule drafts cannot be published by the balance editor", async ({ page }) => {
  const f = await open(page); f.state.dirtyDraft = true; await edit(page); await expect(editor(page)).toContainText("unrelated draft changes"); await expect(amount(page)).toBeDisabled(); await expect(editor(page).getByRole("button", { name: "Save balance", exact: true })).toBeDisabled(); expect(f.state.writes).toEqual([]);
});

test("document-only rows open source guidance without a canonical balance request", async ({ page }) => {
  const f = await open(page, "?document"); await page.getByRole("button", { name: /^Review Example Funding balance source/ }).click(); await expect(editor(page)).toContainText("read from a document or statement"); expect(f.state.reads).toEqual([]); await editor(page).getByRole("button", { name: "Open debt schedule", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Full debt schedule" })).toBeVisible();
});

test("readonly plans expose ranges without active balance-edit controls", async ({ page }) => {
  const f = await open(page, "?readonly"); await expect(page.getByRole("group", { name: "Estimate → entered", exact: true }).first()).toContainText("$40,000"); await expect(page.getByRole("button", { name: /^Edit .* balance/ })).toHaveCount(0); expect(f.state.reads).toEqual([]);
});

test("late balance reads cannot leak into another active file", async ({ page }) => {
  const f = await open(page); let finish!:()=>void; f.state.delayRead=new Promise(resolve=>{finish=resolve;}); await page.getByRole("button", { name: /^Edit Example Funding balance/ }).click(); await expect(editor(page)).toContainText("Reading the saved balance"); await page.evaluate(()=> (window as unknown as {fixtureChangeFile:()=>void}).fixtureChangeFile()); f.state.delayRead=null;finish(); await expect(editor(page)).toBeHidden(); await expect(page.getByRole("button", { name: /^Edit Example Funding balance/ })).toContainText("$99,000"); expect(f.errors).toEqual([]);
});

test("late balance saves cannot update another file or signed-in account", async ({ page }, info) => {
  const f = await open(page); await edit(page); let finish!:()=>void; f.state.delaySave=new Promise(resolve=>{finish=resolve;}); await amount(page).fill("50000"); await editor(page).getByRole("button", { name: "Save balance", exact: true }).click(); await expect.poll(()=>f.state.writes.length).toBe(1); await expect(page.getByText("Saving… You can continue working.",{exact:true})).toBeVisible(); await capture(page,info,"balance-background-pending"); await page.evaluate(()=> (window as unknown as {fixtureChangeFile:()=>void}).fixtureChangeFile()); finish(); await expect(editor(page)).toBeHidden(); await expect(page.getByRole("button", { name: /^Edit Example Funding balance/ })).toContainText("$99,000"); await page.evaluate(()=> (window as unknown as {fixtureChangeAccount:()=>void}).fixtureChangeAccount()); await expect(page.getByRole("button", { name: /^Edit .* balance/ })).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("access revocation clears previously loaded balances",async({page})=>{const f=await open(page);await edit(page);f.state.denied=true;await amount(page).fill("50000");await editor(page).getByRole("button",{name:"Save balance",exact:true}).click();await expect(editor(page)).toBeHidden();await expect(page.getByText("Access revoked",{exact:true})).toBeVisible();await page.getByRole("button",{name:/^Edit Example Funding balance/}).click();await expect(editor(page)).toContainText("no longer available");await expect(amount(page)).toHaveCount(0);await expect(editor(page)).not.toContainText("$60,000");});

test("unconfirmed source currency remains explicit in the editor and saved receipt",async({page})=>{const f=await open(page);f.state.rows[PROFILE].currency=null;await edit(page);await expect(editor(page)).toContainText("Currency is not confirmed");await expect(editor(page).getByLabel("Current saved balance")).not.toContainText("$60,000");await amount(page).fill("50000");await editor(page).getByRole("button",{name:"Save balance",exact:true}).click();await saved(page);await page.getByRole("button",{name:/^Edit Example Funding balance/}).click();await expect(amount(page)).toHaveValue("50000");await expect(editor(page).getByLabel("Current saved balance")).toContainText("50,000");await expect(editor(page).getByLabel("Current saved balance")).not.toContainText("$50,000");expect(f.state.rows[PROFILE].currency).toBeNull();});

test("reopening a balance editor waits for fresh metadata before initializing its draft", async ({ page }) => {
  const f = await open(page); await edit(page); await editor(page).getByRole("button", { name: "Cancel", exact: true }).click();
  f.state.rows[PROFILE] = { ...f.state.rows[PROFILE], balance: 55000, date: "2026-11-01", version: 2 };
  let finish!: () => void; f.state.delayRead = new Promise(resolve => { finish = resolve; });
  await page.getByRole("button", { name: /^Edit Example Funding balance/ }).click(); await expect(editor(page)).toContainText("Reading the saved balance"); await expect(amount(page)).toHaveCount(0);
  f.state.delayRead = null; finish(); await expect(amount(page)).toHaveValue("55000"); await expect(asOf(page)).toHaveValue("2026-11-01"); await expect(editor(page).getByRole("button", { name: "Save balance", exact: true })).toBeDisabled(); expect(f.state.writes).toEqual([]);
});
