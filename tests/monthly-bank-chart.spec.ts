import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://statement-balance-trends.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-monthly-bank-trend-"));
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React from'react';import{createRoot}from'react-dom/client';import{MonthlyStatementChart}from'@/components/file/financials/MonthlyStatementChart';
    const query=new URLSearchParams(location.search),type=query.get('fixture'),dark=query.has('dark');
    const month=(key,deposits,withdrawals,beginning,average,ending,accepted=true)=>({month:key,label:new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'-15T00:00:00Z')),accounts:['Operating •1234'],file_ids:['statement-'+key],accepted,deposits,withdrawals,net:deposits==null||withdrawals==null?null:Math.round((deposits-withdrawals)*100)/100,beginning_balance:beginning,average_balance:average,ending_balance:ending,low_balance:null,deposit_count:null,nsf:null,returned_checks:null,negative_days:null,negative_dates:[],overdraft_items:[],fees:null,outflow_ratio:null});
    let months=[month('2026-01',105123.45,100000,10000,12500,15123.45),month('2026-02',0,15123.45,15123.45,0,0),month('2026-03',null,95000,0,null,-3000,false),month('2026-04',95000,100000,-3000,-2500,-8000),month('2026-05',90000,85000,-8000,null,-3000),month('2026-06',95000,87000,-3000,22000,5000)],accounts;
    if(type==='gap')months=months.filter(row=>row.month!=='2026-03');
    if(type==='cohort'){
      const a=[month('2026-01',80000,75000,5000,5000,10000),month('2026-02',80000,79000,10000,10000,11000),month('2026-03',80000,79000,11000,11000,12000)];
      const b=[month('2026-01',20000,19000,3000,3500,4000),month('2026-03',20000,19000,5000,5500,6000)].map(row=>({...row,accounts:['Reserve •9876'],file_ids:['reserve-'+row.month]}));
      accounts=[{key:'operating',label:'Operating •1234',counted:true,series:a,months:a.map(row=>row.month),summary:{}},{key:'reserve',label:'Reserve •9876',counted:true,series:b,months:b.map(row=>row.month),summary:{}}];
      months=a.map(row=>({...row,accounts:['Operating •1234','Reserve •9876'],deposits:100000,withdrawals:95000,net:5000,average_balance:999999}));
    }
    if(type==='none')months=months.map(row=>({...row,deposits:null,withdrawals:null,net:null,beginning_balance:null,average_balance:null,ending_balance:null}));
    if(type==='scope-mismatch'){accounts=[{key:'operating',label:'Operating •1234',series:months,months:months.map(row=>row.month),summary:{},counted:true}];months=months.map(row=>({...row,accounts:['Operating •1234','Reserve •9876']}))}
    if(type==='currency-conflict')months=months.map(row=>({...row,currency:'EUR'}));
    if(type==='signed')months=months.map(row=>row.month==='2026-06'?{...row,deposits:-500,withdrawals:-250,net:-250}:row);
    if(type==='dense')months=Array.from({length:18},(_,index)=>{const at=new Date(Date.UTC(2025,index,15));return month(at.toISOString().slice(0,7),100000+index*1000,90000+index*500,index*1000,index*1000+500,index*1000+1000)});
    createRoot(document.getElementById('root')).render(<main className='app' data-dark={dark?'1':'0'}><section className='fixture'><header><h1>Monthly statement activity and balances</h1><p>Synthetic saved statement figures · one selected operating account</p></header><MonthlyStatementChart months={months} accounts={accounts} currency={type==='unknown'?null:'USD'} compact={query.has('compact')} activity={query.has('net')?'net':'gross'}/></section></main>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, logLevel: "silent" });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const globals = await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
  css = Buffer.from([globals.css, await readFile(path.join(root, "src/app/app-extras.css"), "utf8"), await readFile(path.join(directory, "app.css"), "utf8")].join("\n"));
});

async function open(page: Page, query = "") {
  const errors: string[] = [], external: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) { external.push(url.origin + url.pathname); return route.abort(); }
    return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>.app{display:block;min-height:100vh;padding:24px}.fixture{max-width:920px;margin:auto;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:24px}.fixture header{margin-bottom:24px}.fixture h1{font-size:20px;margin:0 0 8px}.fixture p{color:var(--mut);font-size:12px}@media(max-width:600px){.app{padding:12px}.fixture{padding:14px}.fixture h1{font-size:17px}}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(ORIGIN + "/" + query); await expect(page.getByRole("heading", { name: "Monthly statement activity and balances", exact: true })).toBeVisible();
  return { errors, external };
}
const chart = (page: Page) => page.getByRole("img", { name: /^Monthly (?:statement activity|net cash movement) and balance trends$/ });
const hit = (page: Page, month: string) => chart(page).locator(`rect[data-month="${month}"]`);
const line = (page: Page, series: string) => chart(page).locator(`path[data-series="${series}"]`);
const tooltip = (page: Page) => page.getByRole("status");
function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const channels = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels.length === 3 ? channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 : 0;
  };
  const a = luminance(first), b = luminance(second); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
async function value(page: Page, label: string, amount: string) { await expect(tooltip(page).locator("div").filter({ has: page.getByText(label, { exact: true }) })).toContainText(amount); }
async function tidy(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  const box = await chart(page).boundingBox(); expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  if (await tooltip(page).isVisible()) { const tip = await tooltip(page).boundingBox(); expect(tip!.x).toBeGreaterThanOrEqual(0); expect(tip!.x + tip!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1); }
}
async function screenshot(page: Page, name: string, project: string) { const folder = process.env.QC_BANK_TREND_SHOT_DIR; if (!folder) return; await mkdir(folder, { recursive: true }); await page.screenshot({ path: path.join(folder, `monthly-balances-${name}-${project}.png`), fullPage: true }); }

test("activity bars and three balance lines retain distinct axes and exact focus and hover values", async ({ page }, info) => {
  const f = await open(page); await expect(chart(page)).toBeVisible();
  for (const series of ["deposits", "withdrawals"]) expect(await chart(page).locator(`[data-series="${series}"]`).count()).toBeGreaterThan(0);
  for (const series of ["average", "beginning", "ending"]) await expect(line(page, series)).toHaveAttribute("d", /M/);
  await expect(chart(page).getByText("Activity", { exact: true })).toBeVisible(); await expect(chart(page).getByText("Balances", { exact: true })).toBeVisible();
  await hit(page, "2026-01").focus(); await expect(tooltip(page)).toContainText("January 2026");
  for (const [label, amount] of [["Deposits", "$105,123.45"], ["Withdrawals", "$100,000"], ["Beginning balance", "$10,000"], ["Reported average balance", "$12,500"], ["Ending balance", "$15,123.45"]]) await value(page, label, amount);
  await page.keyboard.press("Escape"); await expect(tooltip(page)).toBeHidden(); await page.keyboard.press("Enter"); await value(page, "Deposits", "$105,123.45"); await page.keyboard.press("Escape"); await page.keyboard.press("Space"); await value(page, "Beginning balance", "$10,000"); await page.keyboard.press("Escape"); await hit(page, "2026-01").hover(); await value(page, "Deposits", "$105,123.45");
  await page.getByText("Statement figures · 6 months", { exact: true }).click(); const table = page.getByRole("table", { name: "Statement activity and reported balances · USD", exact: true }); await expect(table.getByRole("columnheader", { name: "Reported average balance", exact: true })).toBeVisible(); await expect(table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "January 2026", exact: true }) })).toContainText("$105,123.45");
  await page.getByText("Statement figures · 6 months", { exact: true }).click(); await tidy(page); await screenshot(page, "light", info.project.name); expect(f.errors).toEqual([]); expect(f.external).toEqual([]);
});

test("zero and negative reported amounts remain visible while missing averages are not replaced by endings", async ({ page }) => {
  const f = await open(page, "?fixture=signed"); await expect(chart(page).locator('[data-series="deposits"][data-value="0"]')).toHaveAttribute("height", "1"); await expect(chart(page).locator('[data-series="average-point"][data-value="0"]')).toHaveCount(1);
  await expect(chart(page).locator('[data-series="average-point"][data-value="-2500"]')).toHaveCount(1); await expect(chart(page).locator('[data-series="ending-point"][data-value="-8000"]')).toHaveCount(1);
  await expect(chart(page).locator('[data-series="deposits"][data-value="-500"]')).toHaveCount(1);
  expect(((await line(page, "average").getAttribute("d"))!.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(3);
  await hit(page, "2026-05").focus(); await value(page, "Reported average balance", "—"); await value(page, "Ending balance", "-$3,000");
  await hit(page, "2026-03").focus(); await expect(tooltip(page)).toContainText("in review"); await value(page, "Ending balance", "—"); await expect(tooltip(page)).toContainText("acceptance"); await tidy(page); expect(f.errors).toEqual([]);
});

test("an absent calendar month inserts a real gap and keyboard month navigation keeps exact values", async ({ page }) => {
  await open(page, "?fixture=gap"); await expect(chart(page).locator("rect[data-month]")).toHaveCount(6); await hit(page, "2026-03").focus(); await expect(tooltip(page)).toContainText("missing"); await expect(tooltip(page)).toContainText("Statement month missing");
  for (const name of ["Deposits", "Withdrawals", "Beginning balance", "Reported average balance", "Ending balance"]) await value(page, name, "—");
  expect(((await line(page, "ending").getAttribute("d"))!.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2);
  await page.keyboard.press("ArrowRight"); await expect(hit(page, "2026-04")).toBeFocused(); await value(page, "Ending balance", "-$8,000"); await page.keyboard.press("Home"); await expect(hit(page, "2026-01")).toBeFocused(); await page.keyboard.press("End"); await expect(hit(page, "2026-06")).toBeFocused(); await tidy(page);
});

test("selected account cohorts require every source month before a combined balance is plotted", async ({ page }) => {
  await open(page, "?fixture=cohort"); await hit(page, "2026-01").focus(); await value(page, "Reported average balance", "$8,500"); await value(page, "Ending balance", "$14,000"); await expect(tooltip(page)).not.toContainText("999,999");
  await hit(page, "2026-02").focus(); await value(page, "Deposits", "$100,000"); await value(page, "Reported average balance", "—"); await value(page, "Ending balance", "—"); await expect(tooltip(page)).toContainText("selected account");
  expect(((await line(page, "ending").getAttribute("d"))!.match(/M/g) ?? []).length).toBe(2); await hit(page, "2026-03").focus(); await value(page, "Ending balance", "$18,000"); await tidy(page);
});

test("unknown currency and unavailable data do not manufacture dollars, zeros or balances", async ({ page }) => {
  await open(page, "?fixture=unknown"); await hit(page, "2026-01").focus(); await expect(tooltip(page)).not.toContainText("$"); await value(page, "Deposits", "105,123.45"); await expect(page.getByText(/Source currency unconfirmed/)).toBeVisible();
  await page.getByText("Statement figures · 6 months", { exact: true }).click(); await expect(page.getByRole("table")).not.toContainText("$"); await page.goto(ORIGIN + "/?fixture=none"); await expect(chart(page)).toHaveCount(0); await expect(page.getByText("No usable monthly statement figures yet.", { exact: true })).toBeVisible(); await page.getByText("Statement figures · 6 months", { exact: true }).click(); await expect(page.getByRole("table")).not.toContainText("$0");
});

test("balance toggles preserve the scale and table values with legible dark mobile controls", async ({ page }, info) => {
  const f = await open(page, "?dark&compact"); await expect(chart(page)).toBeVisible(); const ending = await line(page, "ending").getAttribute("d"), button = page.getByRole("button", { name: "Reported average balance", exact: true }); await expect(button).toHaveAttribute("aria-pressed", "true"); await button.click(); await expect(button).toHaveAttribute("aria-pressed", "false"); await expect(line(page, "average")).toHaveCount(0); await expect(line(page, "ending")).toHaveAttribute("d", ending!);
  await page.getByText("Statement figures · 6 months", { exact: true }).click(); await expect(page.getByRole("table")).toContainText("$12,500"); await page.getByText("Statement figures · 6 months", { exact: true }).click(); await button.focus(); await page.keyboard.press("Space"); await expect(button).toHaveAttribute("aria-pressed", "true"); await expect(line(page, "average")).toHaveAttribute("d", /M/);
  if (page.viewportSize()!.width < 600) { const box = await button.boundingBox(); expect(box!.height).toBeGreaterThanOrEqual(44); }
  const average = await line(page, "average").evaluate(element => getComputedStyle(element).stroke), endingColor = await line(page, "ending").evaluate(element => getComputedStyle(element).stroke); expect(average).not.toBe(endingColor);
  const background = await page.locator(".fixture").evaluate(element => getComputedStyle(element).backgroundColor);
  const axisColor = await chart(page).getByText("Activity", { exact: true }).evaluate(element => getComputedStyle(element).fill);
  const beginningColor = await chart(page).locator('[data-series="beginning-point"]').first().evaluate(element => getComputedStyle(element).fill);
  expect(contrast(axisColor, background), "axis labels remain readable in the dark theme").toBeGreaterThanOrEqual(3);
  expect(contrast(beginningColor, background), "beginning balances remain visible in the dark theme").toBeGreaterThanOrEqual(3);
  await hit(page, "2026-06").focus(); await tidy(page); await screenshot(page, "dark", info.project.name); expect(f.errors).toEqual([]);
});

test("a year of statements stays bounded and preserves year labels and readable axes on phones", async ({ page }, info) => {
  await open(page, "?fixture=dense"); await expect(chart(page).locator("rect[data-month]")).toHaveCount(12); await expect(hit(page, "2025-01")).toHaveCount(0); await expect(hit(page, "2025-07")).toHaveCount(1); await expect(hit(page, "2026-06")).toHaveCount(1);
  await hit(page, "2026-06").focus(); await value(page, "Ending balance", "$18,000");
  const glyphHeight = await chart(page).getByText("Balances", { exact: true }).evaluate(element => element.getBoundingClientRect().height); expect(glyphHeight).toBeGreaterThanOrEqual(9);
  await tidy(page); await screenshot(page, "year", info.project.name);
});

test("net activity preserves positive and negative bars alongside reported balance overlays", async ({ page }, info) => {
  await open(page, "?net&dark"); await expect(chart(page)).toHaveAccessibleName("Monthly net cash movement and balance trends");
  await expect(chart(page).locator('[data-series="net"][data-value="5123.45"]')).toHaveCount(1); await expect(chart(page).locator('[data-series="net"][data-value="-15123.45"]')).toHaveCount(1);
  const kept = await chart(page).locator('[data-series="net"][data-value="5123.45"]').evaluate(element => getComputedStyle(element).fill), shortfall = await chart(page).locator('[data-series="net"][data-value="-15123.45"]').evaluate(element => getComputedStyle(element).fill); expect(kept).not.toBe(shortfall);
  await expect(line(page, "ending")).toHaveAttribute("d", /M/); await hit(page, "2026-02").focus(); await value(page, "Net movement", "-$15,123.45"); await value(page, "Reported average balance", "$0"); await value(page, "Ending balance", "$0"); await tidy(page); await screenshot(page, "net-dark", info.project.name);
});

test("mismatched account scopes and explicit currency conflicts cannot produce misleading overlays", async ({ page }) => {
  await open(page, "?fixture=scope-mismatch"); await expect(chart(page)).toBeVisible(); await hit(page, "2026-01").focus(); await value(page, "Deposits", "$105,123.45"); await value(page, "Ending balance", "—"); await expect(tooltip(page)).toContainText(/account|cohort|scope/i); await expect(chart(page).locator('[data-series="ending-point"]')).toHaveCount(0);
  await page.goto(ORIGIN + "/?fixture=currency-conflict"); await expect(chart(page)).toHaveCount(0); await expect(page.getByText(/Currency conflict: amounts are not comparable/)).toBeVisible(); await page.getByText("Statement figures · 6 months", { exact: true }).click(); await expect(page.getByRole("table")).not.toContainText("$105,123"); await expect(page.getByRole("table")).not.toContainText("$15,123");
});
