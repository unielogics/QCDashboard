import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The real table, footer and model; the two debts and saved loan are fictional.
const BASE = "http://comparison.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-plan-comparison-"));
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{CoveragePlanCard}from'@/components/file/financials/CoveragePlanCard';import{coveragePlanComparison}from'@/lib/coveragePlanComparison';import'@/app/globals.css';import'@/app/app-extras.css';
    const q=new URLSearchParams(location.search);const empty=q.has('empty')||q.has('unconfirmed-empty');
    const debt=(id,lender,monthly,balance,mca)=>({id,kind:'row',lender,monthly,balance,payoff:balance,category:mca?'merchant_cash_advance':'term_loan',is_mca:mca,in_debt_service:mca,count_in_dscr:mca,cadence:'monthly',source:'debt_schedule_row',origin:'admin'});
    const debts=empty?[]:[debt('a','Example Advance',6000,60000,true),debt('b','Example Bank',q.has('partial')?null:1500,120000,false)];
    function App(){const[retire,setRetire]=useState(empty?[]:['a']),[payment,setPayment]=useState(empty?'0':'3000'),[principal,setPrincipal]=useState(empty?'0':'80000'),[pending,setPending]=useState(false);const dirty=retire.join(',')!==(empty?'':'a')||payment!==(empty?'0':'3000')||principal!==(empty?'0':'80000');
    const common={obligations:debts,existingDebtKnown:!q.has('provisional')&&!q.has('unconfirmed-empty'),noDebtDeclared:q.has('empty'),recordedPayoffs:q.has('unquoted')?{}:{a:58000,b:118000}};
    const comparison=coveragePlanComparison({...common,retire,evaluation:{newRegularPayment:Number(payment)},newLoanSet:!empty,principal:Number(principal),pending,saved:empty?null:{retire:['a'],evaluation:{newRegularPayment:3000},newLoanSet:true,principal:80000,savedAt:'2026-12-03T12:00:00Z'}});
    const totals={selectedCount:retire.length,needsReview:false,monthlyUnknown:0,monthlyRemoved:0,monthlyAdded:Number(payment),payoffTotal:0,payoffUnknown:0};
    return <main style={{maxWidth:1250,margin:'auto',padding:16}}><div className='row'><label>New loan payment<input aria-label='New loan payment input' value={payment} onChange={e=>setPayment(e.target.value)}/></label><label>New loan principal<input aria-label='New loan principal input' value={principal} onChange={e=>setPrincipal(e.target.value)}/></label><button onClick={()=>setPending(v=>!v)}>Toggle pricing</button></div><CoveragePlanCard obligations={debts} retire={retire} onToggle={id=>setRetire(p=>p.includes(id)?p.filter(v=>v!==id):[...p,id])} onPick={setRetire} comparison={comparison} waiting={pending?'calculating':null} canEdit={!q.has('readonly')} busy={false} dirty={dirty} hasPlan={!empty} totals={totals} newLoanSet={!empty} coverage={{before:2,after:3,noDebtBefore:empty,noDebtAfter:false,pending:false}} service={{before:6000,after:3000}} open={<span>Full plan entry</span>} onSave={()=>{}} onReset={()=>setRetire(['a'])}/></main>}
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) }, loader: { ".module.css": "local-css" }, plugins: [{ name: "next-links", setup(build: { onResolve: (options: { filter: RegExp }, callback: () => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: () => unknown) => void }) { build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "next/link", namespace: "synthetic" })); build.onLoad({ filter: /.*/, namespace: "synthetic" }, () => ({ contents: "export default({href,children,...p})=><a href={href} {...p}>{children}</a>", loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  css = Buffer.from((await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(directory, "app.css"), "utf8"), { from: path.join(directory, "app.css") })).css);
});
async function open(page: Page, query = "") {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route(`${BASE}/**`, route => {
    const pathname = new URL(route.request().url()).pathname;
    return pathname === "/app.js" ? route.fulfill({ contentType: "text/javascript", body: script }) : pathname === "/app.css" ? route.fulfill({ contentType: "text/css", body: css }) : route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(BASE + "/" + query); await expect(footer(page)).toBeVisible(); return errors;
}
const footer = (page: Page) => page.getByRole("region", { name: "Debt table plan totals", exact: true });
const matrix = (page: Page) => footer(page).getByRole("table", { name: "Before, saved and working plan totals" });
const monthly = (page: Page) => matrix(page).getByRole("row", { name: /^Monthly payments/ });
const balances = (page: Page) => matrix(page).getByRole("row", { name: /^Balance \/ principal/ });

test("table footer compares saved and working actual responsibilities and selected balances", async ({ page }, info) => {
  const errors = await open(page);
  await expect(monthly(page)).toContainText("$7,500"); await expect(monthly(page)).toContainText("$4,500"); await expect(monthly(page)).toContainText("No change"); await expect(balances(page)).toContainText("$180,000"); await expect(balances(page)).toContainText("$200,000");
  const bridge = footer(page).getByLabel("Selected obligations totals", { exact: true }); await expect(bridge).toContainText("$60,000"); await expect(bridge).toContainText("$58,000");
  await page.getByLabel("Pay off Example Bank", { exact: true }).check(); await expect(bridge).toContainText("$7,500"); await expect(bridge).toContainText("$180,000"); await expect(monthly(page)).toContainText("−$1,500 / mo"); await expect(monthly(page)).toContainText("Less to pay vs saved");
  await expect(balances(page)).toContainText("−$120,000"); await expect(balances(page)).toContainText("Less balance / principal vs saved");
  await expect(page.getByRole("group", { name: "What the plan does" })).toContainText("Payments that stop−$7,500 / mo");
  const boxes = await page.evaluate(() => { const table=document.querySelector('table[aria-label="Loans on the debt schedule"]')!,footer=document.querySelector('section[aria-label="Debt table plan totals"]')!;return{table:table.getBoundingClientRect().toJSON(),footer:footer.getBoundingClientRect().toJSON(),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}; });
  expect(boxes.footer.y - (boxes.table.y + boxes.table.height)).toBeLessThan(20); expect(boxes.overflow).toBeLessThanOrEqual(0);
  await expect(matrix(page).getByRole("columnheader", { name: "Last saved", exact: true })).toHaveCount(1);
  if (process.env.QC_PLAN_COMPARISON_SHOT_DIR) { await mkdir(process.env.QC_PLAN_COMPARISON_SHOT_DIR, { recursive: true }); await footer(page).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.QC_PLAN_COMPARISON_SHOT_DIR, `compact-${info.project.name}.png`), fullPage: true }); }
  expect(errors).toEqual([]);
});

test("loan changes show higher monthly responsibility honestly and balance deltas stay neutral", async ({ page }) => {
  const errors = await open(page); await page.getByLabel("New loan payment input").fill("5000"); await page.getByLabel("New loan principal input").fill("100000");
  await expect(monthly(page)).toContainText("+$2,000 / mo"); await expect(monthly(page)).toContainText("More to pay vs saved"); await expect(balances(page)).toContainText("+$20,000");
  const colors = await page.evaluate(() => {const rows=document.querySelectorAll('table[aria-label="Before, saved and working plan totals"] tbody tr');return[...rows].map(row=>getComputedStyle(row.querySelector('td:last-child b')!).color);});
  expect(colors[0]).not.toBe(colors[1]); expect(errors).toEqual([]);
});

test("pending loan pricing preserves immediate selection totals and known principal", async ({ page }) => {
  const errors = await open(page); await page.getByRole("button", { name: "Toggle pricing" }).click(); await page.getByLabel("Pay off Example Bank", { exact: true }).check();
  await expect(monthly(page)).toContainText("Calculating…"); await expect(footer(page).getByLabel("Selected obligations totals")).toContainText("$7,500"); await expect(footer(page).getByLabel("New loan totals")).toContainText("$80,000");
  await page.getByRole("button", { name: "Toggle pricing" }).click(); await expect(monthly(page)).toContainText("$3,000"); expect(errors).toEqual([]);
});

test("missing values and missing quotes remain unavailable rather than partial totals or zero", async ({ page }) => {
  const errors = await open(page, "?partial&unquoted"); const cells = monthly(page).getByRole("cell"); await expect(cells.nth(0)).toContainText("—"); await expect(cells.nth(2)).toContainText("—");
  await expect(footer(page).getByLabel("Selected obligations totals")).toContainText("$6,000"); await expect(footer(page).getByLabel("Selected obligations totals")).toContainText("$60,000"); await expect(footer(page).getByLabel("Selected obligations totals")).not.toContainText("$58,000");
  await expect(footer(page)).toContainText("1 amount missing"); expect(errors).toEqual([]);
});

test("provisional service totals cannot make an incomplete obligation universe look complete", async ({ page }) => {
  const errors = await open(page, "?provisional"); await expect(monthly(page).getByRole("cell").nth(0)).toContainText("—"); await expect(monthly(page).getByRole("cell").nth(2)).toContainText("—");
  await expect(footer(page).getByLabel("Selected obligations totals")).toContainText("$6,000"); expect(errors).toEqual([]);
});

test("read-only schedules keep the same visible comparison without editable selections", async ({ page }) => {
  const errors = await open(page, "?readonly"); await expect(page.getByLabel("Pay off Example Advance", { exact: true })).toBeDisabled(); await expect(monthly(page)).toContainText("$4,500"); await expect(footer(page).getByRole("button")).toHaveCount(0); expect(errors).toEqual([]);
});

for (const [query, expected] of [["?empty", "$0"], ["?unconfirmed-empty", "—"]]) test(`empty schedule distinguishes ${query} from unknown obligations`, async ({ page }) => {
  const errors = await open(page, query); await expect(monthly(page).getByRole("cell").nth(0)).toContainText(expected); await expect(footer(page)).toContainText("Not saved"); expect(errors).toEqual([]);
});
