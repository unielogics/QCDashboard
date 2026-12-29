import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://investor-report.test";
const reportPath = "/servicing/loans/facility-1/investor-report.pdf";
const pdf = Buffer.from("%PDF-1.4\nInvestor loan report\n%%EOF");
let script: string, css: string;

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React,{useSyncExternalStore}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import Detail from'@/app/loans/servicing/[id]/page';import'@/app/globals.css';import'@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      const subscribe=fn=>{window.addEventListener('loan-change',fn);return()=>window.removeEventListener('loan-change',fn)};
      function Fixture(){const id=useSyncExternalStore(subscribe,()=>window.fixtureLoan||'facility-1');return <Detail params={{id}}/>}
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Fixture/></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, external: ["/images/*", "/fonts/*", "/icons/*"],
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(origin) },
    plugins: [{ name: "report-staff-session", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /^@\/components\/loan-portal\/CustomerPortalSettings$/ }, () => ({ path: "CustomerPortalSettings", namespace: "tools" }));
      build.onResolve({ filter: /^@\/components\/loans\/(LoanPayments|LoanDocuments|LoanCollectionPolicy|LoanCommunications|LoanEconomics|LoanInvestorAccess|LoanInvestorDocuments)$/ }, (args: { path: string }) => ({ path: args.path.split("/").at(-1), namespace: "tools" }));
      build.onLoad({ filter: /.*/, namespace: "tools" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: `export function ${args.path === "LoanDocuments" ? "LoanReferences" : args.path}(){return <div>Existing staff tool</div>}` }));
      build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "fixture" }));
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "api", namespace: "fixture" }));
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: args.path === "router" ? "export const useRouter=()=>({push:()=>{}})" : args.path === "link" ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}" : `
        import{useSyncExternalStore}from'react';import{api}from'@/lib/api';
        const snapshot=()=>window.fixtureScope||'staff-a';const subscribe=fn=>{window.addEventListener('auth-change',fn);return()=>window.removeEventListener('auth-change',fn)};
        export function useCurrentUser(){const scope=useSyncExternalStore(subscribe,snapshot,snapshot);return{authReady:true,authScope:scope,data:{id:scope,role:new URLSearchParams(location.search).get('role')||'super_admin',name:'Desk Staff'}}}
        export const useAuthedApi=()=>((p,o)=>api(p,{...o,retryDelaysMs:[],authToken:snapshot()}));` }));
    } }],
  });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js")).text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css")).text;
});

async function setup(page: Page, options: { holdFirst?: boolean; failures?: boolean } = {}) {
  // It is Dec 3 in UTC and Dec 2 in the firm's New York time zone.
  await page.clock.install({ time: new Date("2026-12-03T01:30:00Z") });
  const calls: { path: string; token?: string; method: string; accept?: string }[] = [];
  const errors: string[] = [];
  const downloads: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("download", download => downloads.push(download.suggestedFilename()));
  let reportCount = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/**", async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname;
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/loans/servicing/facility-1") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div class="app" style="display:block;padding:16px"><div id="root"></div></div><script src="/fixture.js"></script></body></html>' });
    if (!pathname.startsWith("/api/v1/")) return route.abort();
    const apiPath = pathname.slice(7);
    calls.push({ path: apiPath + url.search, token: request.headers().authorization, method: request.method(), accept: request.headers().accept });
    if (/^\/servicing\/loans\/facility-[12]$/.test(apiPath)) return route.fulfill({ json: {
      id: apiPath.endsWith("facility-2") ? "facility-2" : "facility-1", closing_reference: apiPath.endsWith("facility-2") ? "LN-118" : "LN-117",
      business_name: "Pilot Hotel", borrower_name: "Avery Carter", status: "current", original_principal_cents: 1000000,
      outstanding_principal_cents: 900000, next_due_cents: 10000, next_due_on: "2027-01-01", past_due_cents: 0,
      days_past_due: 0, maturity_date: "2027-10-01", rate_pct: 8.25,
    } });
    if (apiPath.endsWith("/investor-report.pdf")) {
      reportCount++;
      if (options.holdFirst && reportCount === 1) await gate;
      if (options.failures && reportCount === 1) return route.fulfill({ status: 503, json: { detail: "Report generation is temporarily unavailable. Please retry." } });
      if (options.failures && reportCount === 2) return route.fulfill({ status: 200, contentType: "application/json", body: '{"unexpected":"response"}' });
      return route.fulfill({ contentType: "application/pdf", headers: { "Content-Disposition": 'attachment; filename="server-report.pdf"', "Cache-Control": "private,no-store" }, body: pdf });
    }
    throw new Error("Unexpected API request " + apiPath);
  });
  return { calls, errors, downloads, release, get reports() { return calls.filter(call => call.path.includes("/investor-report.pdf")); } };
}

async function openReport(page: Page) {
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Print report", exact: true }).click();
  await expect(page.getByRole("menu", { name: "Actions", exact: true })).toHaveCount(0);
}

test("Actions groups the loan tools with keyboard navigation and outside dismissal", async ({ page }, info) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  const trigger = page.getByRole("button", { name: "Actions", exact: true });
  await expect(trigger).toHaveText("Actions");
  await expect(page.getByRole("button", { name: "Close loan and return to portfolio", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "List for sale", exact: true })).toHaveCount(0);
  await trigger.focus(); await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions", exact: true });
  const sale = menu.getByRole("menuitem", { name: "List for sale", exact: true });
  const report = menu.getByRole("menuitem", { name: "Print report", exact: true });
  const access = menu.getByRole("menuitem", { name: "Manage customer access", exact: true });
  await expect(menu.getByRole("menuitem")).toHaveCount(3);
  await expect(access).toBeFocused();
  const bounds = await menu.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  const tabs = await page.getByRole("tablist", { name: "Loan workspace" }).boundingBox();
  await page.screenshot({ path: info.outputPath("loan-actions.png"), clip: {
    x: 0, y: 0, width: viewport.width, height: Math.min(viewport.height, Math.ceil(tabs!.y + tabs!.height + 12)),
  } });
  await page.keyboard.press("End"); await expect(report).toBeFocused();
  await page.keyboard.press("Home"); await expect(access).toBeFocused();
  await page.keyboard.press("ArrowDown"); await expect(sale).toBeFocused();
  await page.keyboard.press("ArrowDown"); await expect(report).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0); await expect(trigger).toBeFocused();
  await trigger.click(); await expect(menu).toBeVisible();
  await page.mouse.click(2, 2); await expect(menu).toHaveCount(0);
  await trigger.click(); await expect(access).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Customer access" })).toHaveAttribute("aria-selected", "true");
  await trigger.click(); await expect(access).toBeFocused();
  await page.keyboard.press("End"); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Download investor report" });
  await expect(dialog).toBeVisible();
  await expect(menu).toHaveCount(0);
  await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(fixture.reports).toHaveLength(0);
  expect(fixture.errors).toEqual([]);
});

for (const role of ["super_admin", "loan_exec"]) {
  test(`${role} downloads a full-history PDF from the loan header`, async ({ page }, info) => {
    const fixture = await setup(page);
    await page.goto(origin + "/loans/servicing/facility-1?role=" + role);
    await expect(page.getByRole("button", { name: "List for sale", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Investor report", exact: true })).toHaveCount(0);
    await openReport(page);
    const dialog = page.getByRole("dialog", { name: "Download investor report" });
    await expect(dialog.getByLabel("Activity start date")).toHaveValue("");
    await expect(dialog.getByLabel("Activity end date")).toHaveValue("");
    await expect(dialog.getByLabel("Activity end date")).toHaveAttribute("max", "2026-12-02");
    await expect(dialog).toContainText("Balances and loan status are current when the report is generated");
    expect(fixture.reports).toHaveLength(0);
    await page.screenshot({ path: info.outputPath("investor-report.png") });
    const event = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Download investor report PDF" }).click();
    const download = await event;
    expect(download.suggestedFilename()).toBe("Investor-report-LN-117-2026-12-02.pdf");
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(pdf);
    expect(fixture.reports).toEqual([{ path: reportPath, token: "Bearer staff-a", method: "GET", accept: "application/pdf" }]);
    await expect(dialog.getByRole("status")).toContainText("PDF download started");
    expect(fixture.errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  });
}

test("activity bounds are independently optional and full history clears them", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openReport(page);
  const start = page.getByLabel("Activity start date"), end = page.getByLabel("Activity end date");
  async function download() {
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download investor report PDF" }).click(); await event;
  }
  await start.fill("2026-11-01"); await end.fill("2026-11-30"); await download();
  await end.fill(""); await download();
  await start.fill(""); await end.fill("2026-11-30"); await download();
  await page.getByRole("button", { name: "Use full history" }).click();
  await expect(start).toHaveValue(""); await expect(end).toHaveValue(""); await download();
  expect(fixture.reports.map(call => call.path)).toEqual([
    reportPath + "?from_date=2026-11-01&to_date=2026-11-30", reportPath + "?from_date=2026-11-01",
    reportPath + "?to_date=2026-11-30", reportPath,
  ]);
  expect(fixture.errors).toEqual([]);
});

test("future or reversed dates cannot request a report", async ({ page }) => {
  const fixture = await setup(page);
  await page.goto(origin + "/loans/servicing/facility-1");
  await openReport(page);
  const start = page.getByLabel("Activity start date"), end = page.getByLabel("Activity end date");
  const download = page.getByRole("button", { name: "Download investor report PDF" });
  await start.fill("2026-12-03");
  await expect(download).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("today or earlier in New York");
  await start.fill(""); await end.fill("2026-12-03");
  await expect(download).toBeDisabled();
  await start.fill("2026-11-30"); await end.fill("2026-11-01");
  await expect(download).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("start date must be on or before the end date");
  expect(fixture.reports).toHaveLength(0);
  await end.fill("2026-11-30");
  await expect(download).toBeEnabled();
});

test("failed generation and unreadable PDF responses can be retried with retained dates", async ({ page }) => {
  const fixture = await setup(page, { failures: true });
  await page.goto(origin + "/loans/servicing/facility-1");
  await openReport(page);
  await page.getByLabel("Activity start date").fill("2026-11-01");
  await page.getByRole("button", { name: "Download investor report PDF" }).click();
  await expect(page.getByRole("alert")).toContainText("Report generation is temporarily unavailable");
  await page.getByRole("button", { name: "Retry investor report PDF" }).click();
  await expect(page.getByRole("alert")).toContainText("report PDF could not be read");
  await expect(page.getByLabel("Activity start date")).toHaveValue("2026-11-01");
  expect(fixture.downloads).toHaveLength(0);
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "Retry investor report PDF" }).click(); await event;
  expect(fixture.reports.map(call => call.path)).toEqual(Array(3).fill(reportPath + "?from_date=2026-11-01"));
  expect(fixture.errors).toEqual([]);
});

test("a pending download blocks duplicate submits and closing cancels it", async ({ page }) => {
  const fixture = await setup(page, { holdFirst: true });
  await page.goto(origin + "/loans/servicing/facility-1");
  await openReport(page);
  const dialog = page.getByRole("dialog", { name: "Download investor report" });
  await dialog.getByRole("button", { name: "Download investor report PDF" }).click();
  await expect(dialog.getByRole("button", { name: "Download investor report PDF" })).toBeDisabled();
  await dialog.locator("form").evaluate(form => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await expect.poll(() => fixture.reports.length).toBe(1);
  const aborted = page.waitForEvent("requestfailed", request => request.url().includes("/investor-report.pdf"));
  await page.keyboard.press("Escape"); await aborted;
  fixture.release();
  await expect(dialog).toHaveCount(0);
  expect(fixture.downloads).toHaveLength(0);
  expect(fixture.errors).toEqual([]);
});

for (const change of ["session", "loan"]) {
  test(`a ${change} change cancels the old report request`, async ({ page }) => {
    const fixture = await setup(page, { holdFirst: true });
    await page.goto(origin + "/loans/servicing/facility-1");
    await openReport(page);
    await page.getByRole("button", { name: "Download investor report PDF" }).click();
    await expect.poll(() => fixture.reports.length).toBe(1);
    const aborted = page.waitForEvent("requestfailed", request => request.url().includes("/investor-report.pdf"));
    await page.evaluate(kind => {
      const fixtureWindow = window as Window & { fixtureScope?: string; fixtureLoan?: string };
      if (kind === "session") { fixtureWindow.fixtureScope = "staff-b"; window.dispatchEvent(new Event("auth-change")); }
      else { fixtureWindow.fixtureLoan = "facility-2"; window.dispatchEvent(new Event("loan-change")); }
    }, change);
    await aborted; fixture.release();
    await expect(page.getByRole("dialog", { name: "Download investor report" })).toHaveCount(0);
    expect(fixture.downloads).toHaveLength(0);
    await openReport(page);
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download investor report PDF" }).click();
    expect((await event).suggestedFilename()).toBe(`Investor-report-${change === "loan" ? "LN-118" : "LN-117"}-2026-12-02.pdf`);
    expect(fixture.reports[1]).toMatchObject({ path: change === "loan" ? reportPath.replace("facility-1", "facility-2") : reportPath, token: change === "session" ? "Bearer staff-b" : "Bearer staff-a" });
    expect(fixture.errors).toEqual([]);
  });
}

for (const role of ["capital_partner", "dealer_partner"]) {
  test(`${role} cannot open the staff report action or request servicing data`, async ({ page }) => {
    const fixture = await setup(page);
    await page.goto(origin + "/loans/servicing/facility-1?role=" + role);
    await expect(page.getByText("Loan servicing is available to underwriting staff.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Actions", exact: true })).toHaveCount(0);
    expect(fixture.calls).toHaveLength(0);
    expect(fixture.errors).toEqual([]);
  });
}
