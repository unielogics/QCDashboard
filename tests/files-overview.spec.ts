import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FilesOverviewRead } from "../src/lib/filesOverview";

// Actual Files page, reporting controls/cards and scoped query hook. Every API
// request is synthetic; the overview represents rows beyond this table page.
const ORIGIN = "https://files-overview.test";
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-files-overview-"));
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const special: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "const subscribe=fn=>{window.addEventListener('actor',fn);return()=>window.removeEventListener('actor',fn)};export const useCurrentUser=()=>{const data=useSyncExternalStore(subscribe,()=>window.actor);return{data,isLoading:false,authReady:data.ready,authScope:data.scope}};",
    useUnifiedOperatorFiles: "export const useUnifiedOperatorFiles=()=>useQuery({queryKey:['operator-files',window.actor.id],queryFn:()=>call('/operator-files?limit=500'),retry:false});",
    useIntakeCommunicationUnreadBatch: "export const useIntakeCommunicationUnreadBatch=()=>({data:{items:[]},isPending:false});",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery}from'@tanstack/react-query';import{useSyncExternalStore}from'react';const call=(...args)=>window.fixtureApi(...args);${names.map(name => special[name] || `export const ${name}=()=>({data:undefined,isLoading:false,isPending:false,refetch:async()=>({}),mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "const getToken=async()=>window.actor.id;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken});export const isVisualQa=false;export const visualQaUser=()=>null;",
    "next/navigation": "import{useSyncExternalStore}from'react';const navigate=value=>{history.pushState({},'',value);window.dispatchEvent(new Event('route'))};const router={push:navigate,replace:navigate};const subscribe=fn=>{window.addEventListener('route',fn);return()=>window.removeEventListener('route',fn)};export const useRouter=()=>router;export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(subscribe,()=>location.search));",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "@/components/file/LeadDetailPanel": "export const ConfirmDeleteLeadModal=()=>null;",
    "@/components/file/CreateLeadModal": "export const CreateLeadModal=()=>null;",
    "@/components/admin/WhatsNewRail": "export const WhatsNewRail=()=>null;",
    "@/components/operator/FileEconomicsDrawer": "export function FileEconomicsDrawer({open,onFeesSaved,onClose}){return open?<section role='dialog' aria-label='Synthetic fee save'><button onClick={()=>{window.overviewFeeSaved=true;onFeesSaved();onClose()}}>Complete synthetic fee save</button></section>:null}",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Files from'@/app/admin/ai-underwriter-leads/page';import{api}from'@/lib/api';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:window.actor.id});function App(){const[revision,setRevision]=useState(0);window.changeActor=change=>{window.actor={...window.actor,...change};window.dispatchEvent(new Event('actor'));setRevision(x=>x+1)};return <main className='content content--wide' data-revision={revision}><Files/></main>}createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-services", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")), readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css"))]);
});

type Mode = "partial" | "known" | "unknown" | "empty" | "error" | "malformed";
type Read = { path: string; params: Record<string, string>; actor: string };
async function fixture(page: Page, options: { mode?: Mode; partner?: boolean; dark?: boolean; blocked?: boolean } = {}) {
  await page.clock.setFixedTime(new Date("2026-12-05T16:00:00Z"));
  await page.addInitScript(blocked => { (window as unknown as { actor: object }).actor = { id: "staff-a", role: blocked ? "broker" : "super_admin", scope: "same-session", ready: true }; }, options.blocked ?? false);
  const reads: Read[] = [], errors: string[] = [];
  const state = { mode: options.mode ?? "partial" as Mode, holdNext: false, release: () => {}, completed: 0 };
  page.on("pageerror", error => errors.push(error.message));
  const response = (params: URLSearchParams, actor: string, feeSaved: boolean): FilesOverviewRead => {
    const scale = actor === "staff-b" ? 5 : params.get("date_from") === "2026-11-06" ? 2 : params.get("date_from") === "2026-10-07" ? 3 : params.get("date_from") === "2026-09-07" ? 4 : params.get("date_from") === "2026-12-03" ? 6 : feeSaved ? 7 : 1;
    const empty = state.mode === "empty", known = state.mode === "known", unknown = state.mode === "unknown";
    return { period: { date_from: params.get("date_from")!, date_to: params.get("date_to")!, timezone: "America/New_York", starts_at: "2026-12-01T05:00:00Z", ends_before: "2026-12-06T05:00:00Z" }, files: { total: empty ? 0 : 20 * scale, active: empty ? 0 : 7 * scale, approved: empty ? 0 : 3 * scale, denied: empty ? 0 : 4 * scale, archived: empty ? 0 : 2 * scale, funded: empty ? 0 : 3 * scale, closed: empty ? 0 : scale }, requested_loan: { average_amount: empty ? null : 125000 * scale, total_amount: empty ? 0 : 2000000 * scale * scale, known_count: empty ? 0 : 16 * scale, unknown_count: empty ? 0 : 3 * scale, excluded_currency_count: empty ? 0 : scale, currency: "USD" }, potential_earnings: { total_amount: empty ? 0 : known ? 80000 * scale : null, known_subtotal: empty || unknown ? 0 : 80000 * scale, known_count: empty || unknown ? 0 : (known ? 10 : 8) * scale, unknown_count: empty || known ? 0 : (unknown ? 10 : 1) * scale, excluded_currency_count: empty || known || unknown ? 0 : scale, open_file_count: empty ? 0 : 10 * scale, currency: "USD" }, missing_items: { total: empty ? 0 : 42 * scale, files_with_missing: empty ? 0 : 6 * scale, open_file_count: empty ? 0 : 10 * scale } };
  };
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : url.pathname === "/globals.css" ? { contentType: "text/css", body: globals } : url.pathname === "/extras.css" ? { contentType: "text/css", body: extras } : { contentType: "text/html", body: `<!doctype html><html data-theme="${options.dark ? "dark" : "light"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    expect(request.method()).toBe("GET");
    const actor = request.headers().authorization?.replace("Bearer ", "") ?? "";
    reads.push({ path: url.pathname, params: Object.fromEntries(url.searchParams), actor });
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body }).catch(() => { /* Obsolete scoped reads are canceled. */ });
    if (url.pathname.endsWith("/overview")) {
      if (state.mode === "error") return json({ detail: "Synthetic overview unavailable." }, 503);
      if (state.mode === "malformed") return json({ files: { total: 999 } });
      const result = response(url.searchParams, actor, await page.evaluate(() => Boolean((window as unknown as { overviewFeeSaved: boolean }).overviewFeeSaved)));
      if (state.holdNext) { state.holdNext = false; await new Promise<void>(resolve => { state.release = resolve; }); }
      state.completed += 1; return json(result);
    }
    if (url.pathname === "/api/v1/operator-files") return json({ items: [], rollup: {} });
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads") {
      const offset = Number(url.searchParams.get("offset") ?? 0), queried = Boolean(url.searchParams.get("q"));
      const row = (index: number) => ({ id: `intake-${index}`, variant: "main_street_v1", bucket_id: `bucket-${index}`, bucket_name: "Example files", full_name: "Fictional Owner", email: "owner@example.test", business_name: `Example file ${index}`, status: "reviewed", outcome_status: "submitted", underwriting_status: "in_underwriting", workspace_state: "active", preferred_language: "en", file_count: 4, missing_required_count: 99, requested_loan_amount: 999, call_booked: true, created_at: "2024-01-01T00:00:00Z" });
      return json({ items: [row(offset + 1), row(offset + 2)], total: queried ? 120 : 2450, limit: 50, offset });
    }
    throw new Error(`Unexpected Files overview fixture API ${url.pathname}`);
  });
  await page.goto(`${ORIGIN}/admin/ai-underwriter-leads${options.partner ? "?partner=partner-example" : ""}`);
  if (!options.blocked) { await expect(page.getByRole("table", { name: "AI intake files", exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible(); }
  return { reads, errors, state };
}
const overview = (page: Page) => page.getByRole("region", { name: "Files overview", exact: true });
const card = (page: Page, name: string) => overview(page).getByRole("article", { name, exact: true });
const value = (page: Page, name: string) => card(page, name).locator(":scope > strong");
const reportReads = (f: Awaited<ReturnType<typeof fixture>>) => f.reads.filter(row => row.path.endsWith("/overview"));
const tableReads = (f: Awaited<ReturnType<typeof fixture>>) => f.reads.filter(row => row.path === "/api/v1/admin/ai-underwriter-leads");

test("all four cards use the cross-page creation cohort while header and table totals stay independent", async ({ page }, info) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); await expect(overview(page).getByRole("article")).toHaveCount(4);
  await expect(value(page, "Avg request")).toHaveText("$125,000"); await expect(value(page, "Potential earnings")).toHaveText("$80,000known"); await expect(value(page, "Missing items")).toHaveText("42");
  await expect(card(page, "Files").locator("dt")).toHaveText(["Active", "Approved", "Denied", "Archived", "Funded", "Closed"]); await expect(card(page, "Files").locator("dd")).toHaveText(["7", "3", "4", "2", "3", "1"]);
  await expect(overview(page)).toContainText("Files created Dec 1, 2026 – Dec 5, 2026"); await expect(overview(page)).toContainText("Current figures"); await expect(card(page, "Potential earnings")).toContainText("10 open files"); await expect(card(page, "Potential earnings")).toContainText("1 unavailable · 1 excluded for currency");
  await expect(page.locator(".ckhead").getByText("2450 files", { exact: true })).toBeVisible(); expect(reportReads(f)[0].params).toMatchObject({ date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York" });
  expect(reportReads(f)).toHaveLength(1); expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("files-overview.png"), fullPage: false }); expect(f.errors).toEqual([]);
});

test("rolling periods update every summary card without resetting or refetching the table page", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(page.getByRole("button", { name: "Example file 51", exact: true })).toBeVisible(); const before = tableReads(f).length;
  for (const [preset, from, scale] of [["last_30", "2026-11-06", 2], ["last_60", "2026-10-07", 3], ["last_90", "2026-09-07", 4]] as const) {
    await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption(preset); await expect(value(page, "Files")).toHaveText(String(20 * scale)); await expect(value(page, "Avg request")).toHaveText(`$${(125000 * scale).toLocaleString("en-US")}`); await expect(value(page, "Potential earnings")).toHaveText(`$${(80000 * scale).toLocaleString("en-US")}known`); await expect(value(page, "Missing items")).toHaveText(String(42 * scale)); expect(reportReads(f).at(-1)?.params.date_from).toBe(from);
    await expect(page.getByRole("button", { name: "Example file 51", exact: true })).toBeVisible(); expect(tableReads(f)).toHaveLength(before);
  }
  expect(new URL(page.url()).searchParams.has("visibility")).toBe(false); expect(f.errors).toEqual([]);
});

test("custom inclusive dates require explicit valid Apply and remain separate from table visibility and status", async ({ page }, info) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); const initial = reportReads(f).length;
  await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption("custom"); await page.getByLabel("Overview from date", { exact: true }).fill("2026-12-06"); await page.getByLabel("Overview through date", { exact: true }).fill("2026-12-05"); await page.getByRole("button", { name: "Apply", exact: true }).click(); await expect(page.getByRole("alert")).toContainText("on or before"); expect(reportReads(f)).toHaveLength(initial);
  await page.getByLabel("Overview from date", { exact: true }).fill("2026-12-03"); await page.getByLabel("Overview through date", { exact: true }).fill("2026-12-03"); expect(reportReads(f)).toHaveLength(initial); await page.getByRole("button", { name: "Apply", exact: true }).click(); await expect(value(page, "Files")).toHaveText("120"); expect(reportReads(f).at(-1)?.params).toMatchObject({ date_from: "2026-12-03", date_to: "2026-12-03" });
  const reports = reportReads(f).length; const status = page.getByRole("combobox", { name: "Status", exact: true }); await status.selectOption({ index: 1 }); await page.getByRole("combobox", { name: "Record visibility", exact: true }).selectOption("archived"); await expect.poll(() => tableReads(f).at(-1)?.params.archived_filter).toBe("archived"); await expect(value(page, "Files")).toHaveText("120"); expect(reportReads(f)).toHaveLength(reports);
  for (const read of tableReads(f)) { expect(read.params).not.toHaveProperty("date_from"); expect(read.params).not.toHaveProperty("date_to"); }
  for (const read of reportReads(f)) { for (const key of ["status_filter", "archived_filter", "offset", "limit"]) expect(read.params).not.toHaveProperty(key); }
  await page.screenshot({ path: info.outputPath("files-overview-custom.png"), fullPage: false }); expect(f.errors).toEqual([]);
});

test("global directory scope reaches reporting, including submitted search and partner, without table-only filters", async ({ page }) => {
  const f = await fixture(page, { partner: true }); await expect(value(page, "Files")).toHaveText("20"); await page.getByRole("tab", { name: "Dealer", exact: true }).click(); await page.getByRole("combobox", { name: "Probability", exact: true }).selectOption({ index: 1 }); await page.getByRole("combobox", { name: "Funding opportunity filter", exact: true }).selectOption("opportunity"); await page.getByRole("textbox", { name: "Search leads", exact: true }).fill("sample");
  expect(reportReads(f).at(-1)?.params.q).toBeUndefined(); await page.getByRole("button", { name: "Search", exact: true }).click(); await expect.poll(() => reportReads(f).at(-1)?.params.q).toBe("sample"); expect(reportReads(f).at(-1)?.params).toMatchObject({ partner_user_id: "partner-example", variant_filter: "dealer", opportunity_filter: "opportunity" }); expect(reportReads(f).at(-1)?.params.probability_status).not.toBe("all"); await expect(page.locator(".ckhead").getByText("120 files", { exact: true })).toBeVisible(); expect(f.errors).toEqual([]);
});

test("unknown, confirmed and empty earnings never collapse into a fabricated zero", async ({ page }) => {
  for (const mode of ["unknown", "known", "empty"] as const) { const f = await fixture(page, { mode }); await expect(value(page, "Potential earnings")).toHaveText(mode === "unknown" ? "Not available" : mode === "known" ? "$80,000" : "$0"); if (mode === "empty") { await expect(value(page, "Files")).toHaveText("0"); await expect(value(page, "Avg request")).toHaveText("—"); await expect(value(page, "Missing items")).toHaveText("0"); } expect(f.errors).toEqual([]); }
});

test("a reporting failure masks stale cards, retries explicitly and never blocks the table", async ({ page }) => {
  const f = await fixture(page, { mode: "malformed" }); await expect(overview(page).getByRole("alert")).toContainText("could not refresh"); await expect(value(page, "Files")).toHaveText("—"); await expect(value(page, "Potential earnings")).toHaveText("—"); await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible();
  f.state.mode = "known"; await overview(page).getByRole("button", { name: "Retry Files overview", exact: true }).click(); await expect(value(page, "Files")).toHaveText("20"); await expect(value(page, "Potential earnings")).toHaveText("$80,000"); expect(f.errors).toEqual([]);
});

test("a delayed previous period or account cannot restore stale financial cards", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); f.state.holdNext = true; await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption("last_30"); await expect.poll(() => reportReads(f).at(-1)?.params.date_from).toBe("2026-11-06"); await expect(value(page, "Files")).toHaveText("—");
  await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption("last_60"); await expect(value(page, "Files")).toHaveText("60"); f.state.release(); await expect(value(page, "Files")).toHaveText("60");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ id: "staff-b" })); await expect(value(page, "Files")).toHaveText("100"); expect(reportReads(f).at(-1)?.actor).toBe("staff-b"); await expect(value(page, "Avg request")).toHaveText("$625,000");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "broker" })); await expect(overview(page)).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("an explicit fee-save callback refreshes the overview without waiting for polling", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); const before = reportReads(f).length; await page.getByRole("button", { name: /Edit projected earnings for Example file 1:/ }).click(); await page.getByRole("button", { name: "Complete synthetic fee save", exact: true }).click(); await expect(value(page, "Files")).toHaveText("140"); expect(reportReads(f).length).toBeGreaterThan(before); expect(f.errors).toEqual([]);
});

test("dark mobile reporting controls and all four cards retain readable targets", async ({ page }, info) => {
  const f = await fixture(page, { dark: true }); await expect(value(page, "Files")).toHaveText("20"); await expect(overview(page).getByRole("article")).toHaveCount(4); expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1); await page.screenshot({ path: info.outputPath("files-overview-dark.png"), fullPage: false }); expect(f.errors).toEqual([]);
});
