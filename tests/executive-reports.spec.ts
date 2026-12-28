import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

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
  await page.addInitScript(role => {
    Object.assign(window, { actor: { id:"synthetic", role, account_status:"active" } });
  }, role);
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
    if (url.pathname === "/api/v1/reports/dashboard") return route.fulfill({ json: report });
    if (url.pathname === "/api/v1/loans") return route.fulfill({ json: loans });
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads/overview") return route.fulfill({ json: fees });
    errors.push("Unexpected endpoint");
    return route.abort();
  });
  await page.goto(origin + "/reports");
  return { reads, errors, report };
}

for (const dark of [false, true]) test("Executive report " + (dark ? "Obsidian" : "Light"), async ({ page }, info) => {
  const { errors, reads, report } = await open(page, { dark, role: dark ? "loan_exec" : "super_admin" });
  await expect(page.getByRole("heading", {name:"Reports", exact:true})).toBeVisible();
  await expect(page.getByRole("link", {name:"Reports"})).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", {name:"Ads"})).toHaveAttribute("href", "/admin/ads");
  await expect(page.locator("dl > div > dt + dd > span")).toHaveCount(4);
  await expect(page.locator("body")).toContainText("37 active loans");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toContainText("$148,250");
  await expect(page.locator("body")).toContainText("Known subtotal");
  await expect(page.locator("body")).toContainText("Unavailable");
  await expect(page.locator("body")).toContainText("19 of 24 open files");
  const feeQuery = reads.find(url => url.pathname.endsWith("/overview"));
  expect(feeQuery?.searchParams.get("include_campaigns")).toBe("false");
  expect(feeQuery?.searchParams.get("timezone")).toBe("America/New_York");
  expect(feeQuery?.searchParams.get("date_from")).toBe("2026-12-01");
  expect(feeQuery?.searchParams.get("date_to")).toBe("2026-12-23");
  await expect(page.locator("body")).toContainText(report.pipeline_value.toLocaleString("en-US"));
  await expect(page.locator("body")).toContainText(report.funded_ytd.toLocaleString("en-US"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  const file = "after-" + (dark ? "obsidian" : "light") + "-" + info.project.name + ".png";
  if (process.env.QC_SHOT_DIR) await page.screenshot({ path: path.join(process.env.QC_SHOT_DIR, "reports-" + file), fullPage: true });
  await page.getByRole("button", { name: "Count", exact: true }).click();
  const months = page.getByRole("group", { name: "Monthly loan totals" });
  await expect(months.getByRole("button")).toHaveCount(12);
  await months.getByRole("button", { name: /Nov 2026/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(months.getByRole("button", { name: /Dec 2026, 3 loans, \$478,000/ })).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button", { name: "Type", exact: true }).click();
  await expect(page.getByRole("table", { name: "Loans by type" })).toContainText("Fix & Flip");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Refresh reports" }).click();
  await expect.poll(() => reads.filter(url => url.pathname.endsWith("/overview")).length).toBe(2);
  expect(errors).toEqual([]);
});

for (const role of ["broker", "regional_manager"]) test(role + " keeps scoped Reports without company fees or Ads", async ({ page }) => {
  const { reads, errors } = await open(page, { role });
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.locator("body")).toContainText("37 active loans");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ads" })).toHaveCount(0);
  expect(reads.map(item => item.pathname).sort()).toEqual(["/api/v1/loans", "/api/v1/reports/dashboard"]);
  expect(errors).toEqual([]);
});

test("failed queries never render invented zeroes", async ({ page }) => {
  const result = await open(page, { mode:"error" });
  await expect(page.getByText(/Some loan figures are unavailable/)).toBeVisible();
  await expect(page.getByText("Could not load projected fees.")).toBeVisible();
  await expect(page.getByRole("button", { name:"Export", exact:true })).toBeDisabled();
  await expect(page.locator("body")).not.toContainText("$0");
  expect(result.errors).toEqual([]);
});

test("a verified empty portfolio renders true zeroes", async ({ page }) => {
  const empty = await open(page, { mode:"empty" });
  await expect(page.locator("body")).toContainText("No loans in this portfolio.");
  await expect(page.getByRole("region", { name: "Fee revenue" })).toContainText("$0");
  await expect(page.getByRole("button", { name:"Export", exact:true })).toBeDisabled();
  expect(empty.errors).toEqual([]);
});

test("an account outside Reporting cannot request aggregates or export", async ({ page }) => {
  const { reads, errors } = await open(page, { role:"vendor" });
  await expect(page.getByRole("alert")).toContainText("Reports are unavailable");
  expect(reads).toEqual([]);
  expect(errors).toEqual([]);
});
