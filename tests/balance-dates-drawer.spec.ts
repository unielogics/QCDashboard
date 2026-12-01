import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The drawer where the desk says which day each debt balance is from, in a
// real browser: the real drawer with the app's own stylesheets and a stand-in
// API. The business, the lenders, the people and every figure are made up.
let script: Buffer, css: Buffer, globalCss: Buffer, extrasCss: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-balance-dates-"));
  const hooks = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const names = [...hooks.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `const call=(...args)=>window.fixtureApi(...args);${names.map((name) => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : `export const ${name}=()=>({});`).join("\n")}`,
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{BalanceDatesDrawer}from'@/components/file/financials/BalanceDatesDrawer';
    const saved={source:'saved',basis:null,by_name:null,at:null,file_id:null,file_name:null};
    window.__dates={today:'2026-12-01',earliest:'2016-11-24',rows:location.search.includes('empty')?[]:[
      {id:'row-a',lender:'Sample Funding',debt_type_label:'Merchant cash advance (MCA)',balance:60000,balance_as_of:'2026-11-20',originated_on:'2026-03-02',source:saved,suggestion:{day:'2026-10-31',basis:'printed',file_name:'Debt schedule.pdf'}},
      {id:'row-b',lender:'Example Capital',debt_type_label:'Merchant cash advance (MCA)',balance:90000,balance_as_of:'2026-11-20',originated_on:'2026-11-10',source:saved,suggestion:{day:'2026-11-12',basis:'uploaded',file_name:'Advance terms.pdf'}},
      {id:'row-c',lender:'Example Bank',debt_type_label:'Term loan',balance:120000,balance_as_of:'2026-06-01',originated_on:null,source:{...saved,source:'desk',by_name:'Avery Example',at:'2026-11-28T15:00:00Z'},suggestion:null},
    ]};
    window.__puts=[];window.__saved=0;
    // How the screen the drawer is opened from names one of the loans; the others fall back to the schedule's own type.
    window.__words={'row-a':'Advance · paid daily'};
    window.fixtureApi=async(url,options)=>{
      if(!String(url).endsWith('/application-profiles/synthetic-a/debt-schedule/balance-dates'))throw Error('Unexpected fixture API: '+url);
      if(options?.method==='PUT'){const body=JSON.parse(options.body);window.__puts.push(body);if(window.__refuse)throw Error(window.__refuse);
        for(const item of body.dates){const row=window.__dates.rows.find(row=>row.id===item.row_id);row.balance_as_of=item.balance_as_of;row.source={...saved,source:'desk',by_name:'Avery Example',at:'2026-12-01T15:00:00Z'};row.suggestion=null}
        return{profile_id:'synthetic-a'}}
      return structuredClone(window.__dates)};
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    function App(){const[open,setOpen]=useState(true);return <QueryClientProvider client={client}><main className='content content--wide'><button type='button' className='btn' onClick={()=>setOpen(true)}>Open balance dates</button><BalanceDatesDrawer open={open} profileId='synthetic-a' loanWords={window.__words} onClose={()=>setOpen(false)} onSaved={()=>{window.__saved+=1}}/></main></QueryClientProvider>}
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, plugins: [{ name: "synthetic-services", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined); build.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
  execFileSync(path.join(root, "node_modules/.bin/tailwindcss"), ["-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const PAGE = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head>
<body><div id="root"></div><script src="/app.js"></script></body></html>`;

async function open(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route("http://dates.test/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: PAGE });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`http://dates.test/${query}`);
  await expect(page.getByRole("dialog", { name: "When each balance is from" })).toBeVisible();
  return errors;
}

const drawer = (page: Page) => page.getByRole("dialog", { name: "When each balance is from" });
const row = (page: Page, lender: string) => drawer(page).getByRole("row").filter({ hasText: lender });
const day = (page: Page, lender: string) => page.getByLabel(`The day the ${lender} balance is from`, { exact: true });
const save = (page: Page) => drawer(page).getByRole("button", { name: "Save dates", exact: true });
const puts = (page: Page) => page.evaluate(() => (window as unknown as { __puts: Array<{ dates: Array<{ row_id: string; balance_as_of: string }> }> }).__puts);
const shot = (page: Page, name: string, project: string) =>
  process.env.QC_SHOT_DIR ? page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, `${name}-${project}.png`), fullPage: true }) : Promise.resolve();

test("the drawer lists each balance with its day, where the day came from and what an upload offers", async ({ page }, info) => {
  const errors = await open(page);
  await expect(drawer(page).getByRole("table", { name: "The day each balance is from" }).getByRole("row")).toHaveCount(4);
  await expect(day(page, "Sample Funding")).toHaveValue("2026-11-20");
  await expect(row(page, "Sample Funding")).toContainText("$60,000");
  await expect(row(page, "Sample Funding")).toContainText("Started Mar 2, 2026");
  await expect(row(page, "Sample Funding")).toContainText("The day the balance was saved");
  await expect(row(page, "Sample Funding")).toContainText('"Debt schedule.pdf" states this balance as of Oct 31, 2026.');
  await expect(row(page, "Example Capital")).toContainText('"Advance terms.pdf" states this balance and was uploaded on Nov 12, 2026.');
  await expect(row(page, "Example Bank")).toContainText("Set by Avery Example on Nov 28, 2026");
  await expect(day(page, "Example Bank")).toHaveValue("2026-06-01");
  await expect(drawer(page)).toContainText("Nothing changed yet.");
  await expect(save(page)).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "balance-dates", info.project.name);
  expect(errors).toEqual([]);
});

test("taking an upload's date changes one day, and saving sends only that", async ({ page }) => {
  const errors = await open(page);
  await row(page, "Sample Funding").getByRole("button", { name: "Use Oct 31, 2026", exact: true }).click();
  await expect(day(page, "Sample Funding")).toHaveValue("2026-10-31");
  await expect(row(page, "Sample Funding")).toContainText("Changed here, not saved yet");
  // The offer is gone once it is taken.
  await expect(row(page, "Sample Funding").getByRole("button", { name: "Use Oct 31, 2026", exact: true })).toHaveCount(0);
  await expect(drawer(page)).toContainText("1 day changed. The balances themselves stay as they are.");
  await save(page).click();
  await expect(drawer(page)).toHaveCount(0);
  expect(await puts(page)).toEqual([{ dates: [{ row_id: "row-a", balance_as_of: "2026-10-31" }] }]);
  expect(await page.evaluate(() => (window as unknown as { __saved: number }).__saved)).toBe(1);

  // Opened again it reads what is on file now: the desk set this day.
  await page.getByRole("button", { name: "Open balance dates", exact: true }).click();
  await expect(day(page, "Sample Funding")).toHaveValue("2026-10-31");
  await expect(row(page, "Sample Funding")).toContainText("Set by Avery Example on Dec 1, 2026");
  await expect(save(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("every loan can be put on one day, and a day before a loan started is caught", async ({ page }, info) => {
  const errors = await open(page);
  await page.getByLabel("Every balance is from", { exact: true }).fill("2026-10-31");
  await drawer(page).getByRole("button", { name: "Apply to every loan", exact: true }).click();
  for (const lender of ["Sample Funding", "Example Bank"]) await expect(day(page, lender)).toHaveValue("2026-10-31");
  // Example Capital started on Nov 10, so its balance cannot be from October: it is left as it was, and the drawer says so.
  await expect(day(page, "Example Capital")).toHaveValue("2026-11-20");
  await expect(drawer(page).getByText("Example Capital started after that day, so its date was left as it was.")).toBeVisible();
  await expect(drawer(page)).toContainText("2 days changed.");
  await expect(save(page)).toBeEnabled();
  // Typed by hand, the same day is caught on the row itself, and the note about leaving it alone is no longer true.
  await day(page, "Example Capital").fill("2026-10-31");
  await expect(row(page, "Example Capital").getByRole("alert")).toHaveText("The loan started on Nov 10, 2026; its balance cannot be from before that.");
  await expect(drawer(page).getByText("left as it was")).toHaveCount(0);
  await expect(save(page)).toBeDisabled();
  await shot(page, "balance-dates-problem", info.project.name);
  await day(page, "Example Capital").fill("2026-11-12");
  await expect(row(page, "Example Capital").getByRole("alert")).toHaveCount(0);
  await expect(drawer(page)).toContainText("3 days changed.");
  await save(page).click();
  await expect(drawer(page)).toHaveCount(0);
  expect((await puts(page))[0].dates).toEqual([
    { row_id: "row-a", balance_as_of: "2026-10-31" },
    { row_id: "row-b", balance_as_of: "2026-11-12" },
    { row_id: "row-c", balance_as_of: "2026-10-31" },
  ]);
  expect(errors).toEqual([]);
});

test("a day that has not come yet is refused before it is sent", async ({ page }) => {
  const errors = await open(page);
  await day(page, "Example Bank").fill("2026-12-09");
  await expect(row(page, "Example Bank").getByRole("alert")).toHaveText("A balance cannot be from a day that has not come yet.");
  await expect(save(page)).toBeDisabled();
  // The control for every loan has the same check.
  await page.getByLabel("Every balance is from", { exact: true }).fill("2026-12-09");
  await expect(drawer(page).getByRole("button", { name: "Apply to every loan", exact: true })).toBeDisabled();
  expect(await puts(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("every upload's date can be taken at once", async ({ page }) => {
  const errors = await open(page);
  await drawer(page).getByRole("button", { name: "Use the uploaded schedule's dates (2)", exact: true }).click();
  await expect(day(page, "Sample Funding")).toHaveValue("2026-10-31");
  await expect(day(page, "Example Capital")).toHaveValue("2026-11-12");
  await expect(day(page, "Example Bank")).toHaveValue("2026-06-01");
  await expect(drawer(page)).toContainText("2 days changed.");
  await expect(drawer(page).getByRole("button", { name: /Use the uploaded schedule's dates/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a refusal from the server is shown and nothing typed is lost", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { (window as unknown as { __refuse: string }).__refuse = "Example Bank: that date is more than ten years back. Check the year."; });
  await day(page, "Example Bank").fill("2026-05-01");
  await save(page).click();
  await expect(drawer(page)).toContainText("Example Bank: that date is more than ten years back. Check the year.");
  await expect(day(page, "Example Bank")).toHaveValue("2026-05-01");
  await expect(save(page)).toBeEnabled();
  expect(await page.evaluate(() => (window as unknown as { __saved: number }).__saved)).toBe(0);
  expect(errors).toEqual([]);
});

test("days typed and abandoned are gone when the drawer is opened again", async ({ page }) => {
  const errors = await open(page);
  await day(page, "Example Bank").fill("2026-05-01");
  await drawer(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(drawer(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Open balance dates", exact: true }).click();
  await expect(day(page, "Example Bank")).toHaveValue("2026-06-01");
  expect(await puts(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("a schedule with no balances says so", async ({ page }) => {
  const errors = await open(page, "?empty");
  await expect(drawer(page)).toContainText("No loan on the debt schedule has a balance yet.");
  await expect(save(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("a start date that has not come yet is pointed out and does not block the balance's day", async ({ page }) => {
  const errors = await open(page);
  // The schedule says this loan starts tomorrow, which cannot be right.
  await page.evaluate(() => { const data = (window as unknown as { __dates: { rows: Array<{ id: string; originated_on: string | null }> } }).__dates; data.rows.find((item) => item.id === "row-c")!.originated_on = "2026-12-02"; });
  await drawer(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Open balance dates", exact: true }).click();
  await expect(row(page, "Example Bank")).toContainText("That start date has not come yet. Correct it on the debt schedule.");
  await day(page, "Example Bank").fill("2026-05-01");
  await expect(row(page, "Example Bank").getByRole("alert")).toHaveCount(0);
  await expect(save(page)).toBeEnabled();
  // One day for every loan reaches this one too: nothing is left alone on account of that start date.
  await page.getByLabel("Every balance is from", { exact: true }).fill("2026-11-25");
  await drawer(page).getByRole("button", { name: "Apply to every loan", exact: true }).click();
  for (const lender of ["Sample Funding", "Example Capital", "Example Bank"]) await expect(day(page, lender)).toHaveValue("2026-11-25");
  await expect(drawer(page).getByText("left as")).toHaveCount(0);
  await expect(save(page)).toBeEnabled();
  expect(errors).toEqual([]);
});

test("a loan reads the way the screen it was opened from names it, and two loans from one lender are told apart", async ({ page }) => {
  const errors = await open(page);
  // The card's own words for the first loan; the schedule's type for the ones the card did not name.
  await expect(row(page, "Sample Funding")).toContainText("Advance · paid daily");
  await expect(row(page, "Sample Funding")).not.toContainText("Merchant cash advance (MCA)");
  await expect(row(page, "Example Capital")).toContainText("Merchant cash advance (MCA)");
  // Two loans from the same lender: each is named with its balance.
  await page.evaluate(() => { const data = (window as unknown as { __dates: { rows: Array<{ id: string; lender: string }> } }).__dates; data.rows.find((item) => item.id === "row-b")!.lender = "Sample Funding"; });
  await drawer(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Open balance dates", exact: true }).click();
  await expect(page.getByLabel("The day the Sample Funding ($60,000) balance is from", { exact: true })).toHaveValue("2026-11-20");
  await expect(page.getByLabel("The day the Sample Funding ($90,000) balance is from", { exact: true })).toHaveValue("2026-11-20");
  await page.getByLabel("Every balance is from", { exact: true }).fill("2026-10-31");
  await drawer(page).getByRole("button", { name: "Apply to every loan", exact: true }).click();
  await expect(drawer(page).getByText("Sample Funding ($90,000) started after that day, so its date was left as it was.")).toBeVisible();
  await expect(page.getByLabel("The day the Sample Funding ($60,000) balance is from", { exact: true })).toHaveValue("2026-10-31");
  await expect(page.getByLabel("The day the Sample Funding ($90,000) balance is from", { exact: true })).toHaveValue("2026-11-20");
  expect(errors).toEqual([]);
});
