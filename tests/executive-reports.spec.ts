import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { financialsFixture } from "../src/lib/__tests__/executiveFinancials.fixture";

// Run the actual staff entry, reporting tabs, fee query and both console palettes.
// Every loan is synthetic. Only the session and the API responses are fixtures.
const origin = "http://reports.test";
let js: Buffer, css: Buffer, globals: Buffer, extras: Buffer;
test.use({
  serviceWorkers: "block",
  launchOptions: { args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=http://127.0.0.1:9"] },
});

test.beforeAll(async () => {
  const root = process.cwd(), req = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(req.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const dir = await mkdtemp(path.join(os.tmpdir(), "qc-executive-"));
  const mocks: Record<string, string> = {
    "next/link": "export default function Link({prefetch,...props}){return <a {...props}/>}",
    "@/hooks/useApi": `
      import { useQuery } from "@tanstack/react-query";
      export const useCurrentUser = () => ({ data: window.actor, authScope:"fixture", authReady:true });
      export const useAuthedApi = () => window.readFixture;
      function read(path) { return useQuery({queryKey:[path,window.actor.id],queryFn:()=>window.readFixture(path)}) }
      export const useDashboardReport = () => read("/reports/dashboard");
      export const useLoans = () => read("/loans");`,
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
      import Reports from "@/app/reports/page";
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      window.readFixture=async (path,options={}) => {
        const res=await fetch("/api/v1"+path, options);
        if (!res.ok) throw new Error("Fixture unavailable");
        return res.json()
      };
      createRoot(document.getElementById("root")).render(
        <QueryClientProvider client={client}><main className="content"><Reports/></main></QueryClientProvider>
      );` },
    outfile: path.join(dir, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) }, loader: { ".module.css": "local-css" },
    plugins: [{ name: "synthetic-services", setup(build: {
      onResolve: (o: {filter: RegExp}, cb: (a: {path: string}) => unknown) => void;
      onLoad: (o: {filter: RegExp; namespace: string}, cb: (a: {path: string}) => unknown) => void;
    }) {
      build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root }));
    }}],
  });
  execFileSync(process.execPath, [req.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(dir, "globals.css")], { cwd: root, stdio: "ignore" });
  [js, css, globals, extras] = await Promise.all([readFile(path.join(dir, "app.js")), readFile(path.join(dir, "app.css")), readFile(path.join(dir, "globals.css")), readFile("src/app/app-extras.css")]);
});

async function open(page: Page, { dark = false, role = "super_admin", mode = "regular" } = {}) {
  const reads: URL[] = [], errors: string[] = [];
  await page.clock.setFixedTime(new Date("2026-12-23T18:00:00Z"));
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.addInitScript(({role, mode}) => {
    Object.assign(window, { actor: {
      id:"synthetic", role, account_status: mode === "suspended" ? "suspended" : "active",
      can_access_funding: mode === "unverified" ? undefined : mode !== "no-product",
      consoles: [{ key: mode === "no-console" ? "audit" : "funding" }],
    } });
  }, {role, mode});
  page.on("pageerror", error => errors.push(error.message));
  const stages = ["prequalified", "collecting_docs", "lender_connected", "processing", "closing", "funded"];
  const types = ["bridge", "dscr", "fix_and_flip", "portfolio", "ground_up"];
  const loans = stages.flatMap((stage, k) => Array.from({ length: mode === "empty" ? 0 : [8, 10, 4, 9, 6, 24][k] }, (_, i) => ({
    stage, id: stage + i, deal_id: stage + i, address: "Sample address", type: types[(i + k) % 5],
    amount: (50 + (i * 23 + k * 7) % 185) * 1000, dscr: i % 3 ? 1.35 : null,
    close_date: k === 5 ? "2026-" + String([1, 3, 2, 4, 4, 4, 5, 6, 6, 6, 7, 8, 8, 9, 9, 10, 11, 11, 10, 11, 11, 12, 12, 12][i]).padStart(2, "0") + "-10" : null,
  })));
  const sum = (rows: typeof loans) => rows.reduce((n, r) => n + r.amount, 0);
  const totals = (rows: typeof loans) => ({ count: rows.length, value: sum(rows) });
  const funded = loans.filter(row => row.stage === "funded"), pipeline = loans.filter(row => row.stage !== "funded");
  const report = {
    pipeline_count: pipeline.length, pipeline_value: sum(pipeline), funded_ytd: sum(funded),
    pull_through: loans.length ? funded.length / loans.length : null,
    by_stage: stages.map(stage => ({ stage, ...totals(loans.filter(row => row.stage === stage)) })),
    by_type: types.map(type => ({ type, ...totals(loans.filter(row => row.type === type)) })).filter(t => t.count),
  };
  const zero = { total_amount: 0, known_subtotal: 0, known_count: 0, unknown_count: 0, excluded_currency_count: 0, open_file_count: 0, currency: "USD" };
  const ledger = financialsFixture(mode === "empty");
  if (mode === "no-current") ledger.fees = financialsFixture(true).fees;
  if (mode === "undated") ledger.cash = {
    ...financialsFixture(true).cash, status: "incomplete", missing_dates: 1, unreconciled: 2, excluded_currency: 3,
  };
  if (mode === "partial") Object.assign(ledger.fees, {
    obligations: 25, excluded_currency: 1, unreconciled: 2, earned_usd: null, earned_unresolved: 1,
  });
  if (mode === "malformed") Object.assign(ledger.fees, { receipt_label: "private@example.test" });
  if (mode === "waived") Object.assign(ledger.fees, {
    waived_usd: 94300, collectible_usd: 0, collected_usd: 0, ach_usd: 0, bank_direct_usd: 0, external_usd: 0,
    refunded_usd: 0, outstanding_usd: 0, fully_collected: 0, partly_collected: 0, unpaid: 0, noncollectible: 22, earned_usd: 0,
  });
  const fees = {
    period: { date_from: "2026-12-01", date_to: "2026-12-23", timezone: "America/New_York" },
    files: { total: 0, approved: 0, active: 0, funded: 0, closed: 0, archived: 0, denied: 0 },
    requested_loan: { average_amount: null, ...zero }, potential_earnings: zero,
    pipeline_earnings: mode === "empty" ? zero : { ...zero, total_amount: null, known_subtotal: 148250, known_count: 19, unknown_count: 4, excluded_currency_count: 1, open_file_count: 24 },
    missing_items: { total: 0, open_file_count: 0, files_with_missing: 0 },
  };
  await page.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin || req.method() !== "GET") {
      errors.push("Unapproved request");
      return route.abort();
    }
    if (url.pathname === "/reports") return route.fulfill({ contentType:"text/html", body: `<!doctype html><html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css">
      </head><body><div id="root" class="app" style="display:block;min-height:100vh;height:auto" data-dark="${dark ? "1" : "0"}"></div><script src="/app.js"></script></body></html>` });
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: js });
    const style = new Map([["/globals.css", globals], ["/extras.css", extras], ["/app.css", css]]).get(url.pathname);
    if (style) return route.fulfill({ contentType: "text/css", body: style });
    reads.push(url);
    if (mode === "error") return route.fulfill({ status: 503, json: {} });
    if (url.pathname === "/api/v1/reports/financials") {
      if (mode === "legacy") return route.fulfill({ status: 404, json: {} });
      if (mode === "revoked" && reads.filter(u => u.pathname === url.pathname).length > 1) {
        return route.fulfill({ status: 403, json: {} });
      }
      return route.fulfill({ json: ledger });
    }
    if (mode === "no-register") return route.fulfill({ status: 503, json: {} });
    if (url.pathname === "/api/v1/reports/dashboard") return route.fulfill({ json: report });
    if (url.pathname === "/api/v1/loans") return route.fulfill({ json: loans });
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads/overview") return route.fulfill({ json: fees });
    errors.push("Unexpected endpoint");
    return route.abort();
  });
  await page.goto(origin + "/reports");
  return { reads, errors, report, ledger };
}

for (const dark of [false, true]) test("Executive report " + (dark ? "Obsidian" : "Light"), async ({ page }, info) => {
  const { errors, reads, report, ledger } = await open(page, { dark, role: dark ? "loan_exec" : "super_admin" });
  await expect(page.getByRole("heading", {name:"Reports", exact:true})).toBeVisible();
  await expect(page.getByRole("link", {name:"Reports"})).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", {name:"Ads"})).toHaveAttribute("href", "/admin/ads");
  await expect(page.locator("dl > div > dt + dd > span")).toHaveCount(4);
  await expect(page.locator("body")).toContainText("37 active loans");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toContainText("$148,250");
  await expect(page.locator("body")).toContainText("Known subtotal");
  const revenue = page.getByRole("region", { name: "Fee revenue" });
  await expect(revenue).toContainText("$70,500.25");
  await expect(revenue).toContainText("$21,499.75");
  await expect(revenue).toContainText("$92,000");
  await expect(revenue).toContainText("76.6% of $92,000 collected");
  await expect(revenue).toContainText("14 paid in full · 3 partial · 5 unpaid");
  await expect(revenue).toContainText("Current obligations · All dates · USD");
  await expect(revenue).toContainText("Net receipts from all years");
  await expect(revenue).toContainText("Dec 23, 2026, 1:00 PM ET");
  await expect(revenue).not.toContainText("Unavailable");
  expect(reads.filter(u => u.pathname.endsWith("/financials")).map(u => u.search)).toEqual([""]);
  await expect(page.locator("body")).toContainText("19 of 24 open files");
  const feeQuery = reads.find(url => url.pathname.endsWith("/overview"));
  expect(feeQuery?.searchParams.get("include_campaigns")).toBe("false");
  expect(feeQuery?.searchParams.get("timezone")).toBe("America/New_York");
  expect(feeQuery?.searchParams.get("date_from")).toBe("2026-12-01");
  expect(feeQuery?.searchParams.get("date_to")).toBe("2026-12-23");
  await expect(page.locator("body")).toContainText(report.pipeline_value.toLocaleString("en-US"));
  const ytd = page.locator("dt").filter({ hasText: "Funded YTD" }).locator("..");
  await expect(ytd).not.toContainText(report.funded_ytd.toLocaleString("en-US"));
  await expect(ytd).toContainText(ledger.funding.ytd_principal_usd!.toLocaleString("en-US"));
  await expect(page.getByRole("region", { name: "Confirmed funding" })).toContainText(ledger.funding.principal_usd!.toLocaleString("en-US"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  const file = "after-" + (dark ? "obsidian" : "light") + "-" + info.project.name + ".png";
  if (process.env.QC_SHOT_DIR) await page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, "reports-" + file), fullPage: true });
  await revenue.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(revenue.getByText(/exclude cancelled or replaced obligations/)).toBeVisible();
  await expect(revenue.getByText("$53,000.25", {exact:true})).toBeVisible();
  await expect(revenue.getByText("$11,500", {exact:true})).toBeVisible();
  await expect(revenue.getByText("$6,000", {exact:true})).toBeVisible();
  await expect(revenue.getByText(/includes \$1,800/)).toBeVisible();
  const cash = revenue.getByRole("region", {name:"Recorded fee cash"});
  await expect(cash).toContainText("Net YTD $" + ledger.cash.ytd_net_usd!.toLocaleString("en-US"));
  await expect(cash).toContainText("12 months through Dec 23, 2026 ET");
  await expect(cash).not.toContainText("$70,500.25");
  await expect(cash.getByRole("table", {name:"Monthly fee cash in USD"}).getByRole("row")).toHaveCount(13);
  await expect(cash.getByRole("row", {name:/Jan 2026/})).toContainText("-$1,250");
  await expect(cash.getByRole("row", {name:/Jun 2026/})).toContainText("—");
  await expect(cash.getByRole("row", {name:/Aug 2026/}).getByRole("cell").last()).toContainText("$0");
  await expect(cash.getByRole("row", {name:/Dec 2026/})).toContainText("$10,700.25");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  if (process.env.QC_SHOT_DIR) await revenue.screenshot({ path: path.join(process.env.QC_SHOT_DIR, "ledger-" + file) });
  await revenue.locator("summary").click();
  await page.getByRole("button", { name: "Count", exact: true }).click();
  const months = page.getByRole("group", { name: "Monthly loan totals" });
  await expect(months.getByRole("button")).toHaveCount(12);
  await months.getByRole("button", { name: /Nov 2026/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(months.getByRole("button", { name: /Dec 2026, 3 confirmations, \$475,000.55/ })).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("region", { name: "Confirmed funding" }).locator("strong")).toHaveText("3 confirmations");
  await months.getByRole("button", { name: /Feb 2026, 0 confirmations, amount unavailable/ }).click();
  await page.getByRole("button", { name: "Volume", exact: true }).click();
  await expect(page.getByRole("region", { name: "Confirmed funding" }).locator("strong")).toHaveText("—");
  await page.getByRole("button", { name: "Type", exact: true }).click();
  await expect(page.getByRole("table", { name: "Loans by type" })).toContainText("Fix & Flip");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Refresh reports" }).click();
  await expect.poll(() => reads.filter(url => url.pathname.endsWith("/overview")).length).toBe(2);
  await expect.poll(() => reads.filter(url => url.pathname.endsWith("/financials")).length).toBe(2);
  expect(errors).toEqual([]);
});

for (const role of ["broker", "regional_manager"]) test(role + " keeps scoped Reports without company fees or Ads", async ({ page }) => {
  const { reads, errors } = await open(page, { role });
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.locator("body")).toContainText("37 active loans");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Funded loans by close date" })).toContainText("$478,000");
  await expect(page.getByRole("link", { name: "Ads" })).toHaveCount(0);
  expect(reads.map(item => item.pathname).sort()).toEqual(["/api/v1/loans", "/api/v1/reports/dashboard"]);
  expect(errors).toEqual([]);
});

test("failed queries never render invented zeroes", async ({ page }) => {
  const result = await open(page, { mode:"error" });
  await expect(page.getByText(/Some loan figures are unavailable/)).toBeVisible();
  await expect(page.getByText("Could not load projected fees.")).toBeVisible();
  await expect(page.getByText(/fee ledger could not be verified/)).toBeVisible();
  await expect(page.getByRole("button", { name:"Export", exact:true })).toBeDisabled();
  await expect(page.locator("body")).not.toContainText("$0");
  expect(result.errors).toEqual([]);
});

test("a verified empty portfolio renders true zeroes", async ({ page }) => {
  const empty = await open(page, { mode:"empty" });
  await expect(page.locator("body")).toContainText("No loans in this portfolio.");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toContainText("$0");
  await expect(page.getByText("No current fee obligations recorded.")).toBeVisible();
  await page.getByText("Reconcile fees and receipts").click();
  await expect(page.getByText("No dated USD fee activity recorded in these 12 months.")).toBeVisible();
  await expect(page.getByText("No confirmed funding in the past 12 months.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Fee revenue" }).locator("strong")).toHaveText(["—", "—", "—", "$0"]);
  await expect(page.getByRole("button", { name:"Export", exact:true })).toBeDisabled();
  expect(empty.errors).toEqual([]);
});

test("an account outside Reporting cannot request aggregates or export", async ({ page }) => {
  const { reads, errors } = await open(page, { role:"vendor" });
  await expect(page.getByRole("alert")).toContainText("Reports are unavailable");
  expect(reads).toEqual([]);
  expect(errors).toEqual([]);
});

for (const mode of ["suspended", "no-console", "no-product", "unverified"]) test(mode + " staff cannot request financial data", async ({ page }) => {
  const { reads, errors } = await open(page, { mode });
  await expect(page.getByRole("alert")).toContainText("Reports are unavailable");
  expect(reads).toEqual([]);
  expect(errors).toEqual([]);
});

test("partial fee coverage excludes unsupported amounts and flags unresolved earnings", async ({ page }) => {
  const { errors } = await open(page, { mode: "partial" });
  const region = page.getByRole("region", { name:"Fee revenue" });
  await expect(region).toContainText("22 of 25 obligations included");
  await expect(region).toContainText("2 unreconciled · 1 excluded for currency");
  await expect(region).toContainText("1 obligation pending evidence");
  await expect(region.locator("strong")).toHaveText(["$70,500.25", "$21,499.75", "—", "$148,250"]);
  expect(errors).toEqual([]);
});

test("fully waived and deferred obligations have known zero collections and no rate", async ({ page }) => {
  const { errors } = await open(page, { mode: "waived" });
  const region = page.getByRole("region", { name:"Fee revenue" });
  await expect(region).toContainText("22 waived or deferred in full");
  await expect(region).not.toContainText("%");
  await expect(region.locator("strong")).toHaveText(["$0", "$0", "$0", "$148,250"]);
  expect(errors).toEqual([]);
});

for (const mode of ["legacy", "malformed", "revoked"]) test(mode + " ledger cannot substitute the register or keep stale balances", async ({ page }) => {
  const { errors } = await open(page, { mode });
  const region = page.getByRole("region", { name:"Fee revenue" });
  await expect(region).toContainText("$148,250");
  if (mode === "revoked") {
    await expect(region).toContainText("$70,500.25");
    await page.getByRole("button", { name: "Refresh reports" }).click();
  }
  await expect(region).toContainText("fee ledger could not be verified");
  await expect(region.locator("strong")).toHaveText(["—", "—", "—", "$148,250"]);
  await expect(page.locator("dt").filter({ hasText:"Funded YTD" }).locator("..")).toContainText("—");
  await expect(page.getByRole("region", {name: "Funded loans by close date"})).toContainText("Loan register");
  await expect(page.getByRole("region", {name: "Confirmed funding"})).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("private@example.test");
  await expect(page.getByRole("region", {name: "Loan mix"})).toBeVisible();
  expect(errors).toEqual([]);
});

test("ledger remains independently available during a register or projection outage", async ({ page }) => {
  const { errors } = await open(page, { mode: "no-register" });
  const region = page.getByRole("region", { name:"Fee revenue" });
  await expect(region.locator("strong")).toHaveText(["$70,500.25", "$21,499.75", "$92,000", "Unavailable"]);
  await expect(page.getByRole("region", { name: "Confirmed funding" })).toContainText("$475,000.55");
  await expect(page.getByRole("button", { name:"Export", exact:true })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("historical receipts survive replacement of current obligations", async ({ page }, info) => {
  const { errors } = await open(page, { mode:"no-current" });
  await expect(page.getByText("No current fee obligations recorded.")).toBeVisible();
  await page.screenshot({path:info.outputPath("no-obligations.png"),fullPage:true});
  await page.getByText("Reconcile fees and receipts").click();
  await expect(page.getByRole("table", {name:"Monthly fee cash in USD"})).toContainText("$10,700.25");
  expect(errors).toEqual([]);
});

test("missing dates suppress calendar amounts without suppressing known current balances", async ({ page }) => {
  const { errors } = await open(page, { mode:"undated" });
  await page.getByText("Reconcile fees and receipts").click();
  const cash = page.getByRole("region", {name:"Recorded fee cash"});
  await expect(cash).toContainText("Net YTD —");
  await expect(cash).toContainText("3 records excluded for currency");
  await expect(cash).toContainText("Cash totals withheld. Missing dates · 1. Unreconciled · 2.");
  await expect(cash.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("region", {name:"Fee revenue"})).toContainText("$70,500.25");
  expect(errors).toEqual([]);
});
