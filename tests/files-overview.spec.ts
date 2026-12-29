import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FilesOverviewRead } from "../src/lib/filesOverview";
import type { ApplicationCohort } from "../src/lib/applicationFunnel";
import { demo, type Mode as AcquisitionMode } from "./fixtures/acquisition";
import { syntheticGoogle } from "./fixtures/googleSpend";

// Actual Files and Ads pages, reporting controls/cards and scoped query hook. Every API
// request is synthetic; the overview represents rows beyond this table page.
const ORIGIN = "https://files-overview.test";
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer;
test.use({
  serviceWorkers: "block",
  launchOptions: { args: ["--disable-background-networking", "--disable-quic", "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=http://127.0.0.1:9"] },
});
test.beforeEach(async ({ page }) => { await page.routeWebSocket("**/*", socket => socket.close()); });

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
    "next/link": "export default function Link({href,children,prefetch,...props}){return <a href={href} {...props}>{children}</a>}",
    "@/components/file/LeadDetailPanel": "export const ConfirmDeleteLeadModal=()=>null;",
    "@/components/file/CreateLeadModal": "export const CreateLeadModal=()=>null;",
    "@/components/admin/WhatsNewRail": "export const WhatsNewRail=()=>null;",
    "@/components/operator/FileEconomicsDrawer": "export function FileEconomicsDrawer({open,onFeesSaved,onClose}){if(open)window.latestFeeAck=onFeesSaved;return open?<section role='dialog' aria-label='Synthetic fee save'><button onClick={()=>{window.overviewFeeSaved=true;onFeesSaved();onClose()}}>Complete synthetic fee save</button></section>:null}",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Files from'@/app/admin/ai-underwriter-leads/page';import Ads from'@/app/admin/ads/page';import Reports from'@/app/reports/page';import{api}from'@/lib/api';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:window.actor.id});function App(){const[revision,setRevision]=useState(0);window.changeActor=change=>{window.actor={...window.actor,...change};window.dispatchEvent(new Event('actor'));setRevision(x=>x+1)};return <main className='content content--wide' data-revision={revision}>{location.pathname==='/admin/ads'?<Ads/>:location.pathname==='/reports'?<Reports/>:<Files/>}</main>}createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-services", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")), readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css"))]);
});

type Mode = "partial" | "known" | "unknown" | "empty" | "period_empty" | "legacy" | "error" | "malformed";
type Read = { path: string; params: Record<string, string>; actor: string };
type Snapshot = () => {body: unknown; status?: number};
async function fixture(page: Page, options: { google?: Snapshot; polling?: boolean; search?: Snapshot; meta?: Snapshot; cockpit?: AcquisitionMode; acquisition?: boolean; ads?: boolean; funnel?: boolean; mode?: Mode; campaigns?: "mixed" | "meta" | "empty" | "invalid" | "pmax" | "search" | "mislabelled"; partner?: boolean; dark?: boolean; blocked?: boolean; large?: boolean } = {}) {
  if(options.polling) await page.clock.install({time:new Date("2026-12-28T16:15:00Z")});
  else await page.clock.setFixedTime(new Date(options.cockpit?"2026-12-28T16:15:00Z":"2026-12-05T16:00:00Z"));
  await page.addInitScript(blocked => { (window as unknown as { actor: object }).actor = {
    id: "staff-a", role: blocked ? "broker" : "super_admin", scope: "same-session", ready: true,
    account_status: "active", can_access_funding: true, consoles:[{key:"funding"}],
  }; }, options.blocked ?? false);
  const reads: Read[] = [], metaReads: Read[] = [], searchReads: Read[] = [], googleReads: Read[] = [], errors: string[] = [];
  const state = { mode: options.mode ?? "partial" as Mode, holdNext: false, release: () => {}, completed: 0, holdListNext: false, releaseList: () => {}, completedLists: 0 };
  page.on("pageerror", error => errors.push(error.message));
  const response = (params: URLSearchParams, actor: string, feeSaved: boolean): FilesOverviewRead => {
    const scale = (options.large ? 10 : 1) * (actor === "staff-b" ? 5 : params.get("date_from") === "2026-11-06" ? 2 : params.get("date_from") === "2026-10-07" ? 3 : params.get("date_from") === "2026-09-07" ? 4 : params.get("date_from") === "2026-12-03" ? 6 : feeSaved ? 7 : 1);
    const scoped = Boolean(params.get("q")?.trim()) || ["variant_filter", "probability_status", "opportunity_filter"].some(key => Boolean(params.get(key)) && params.get(key) !== "all");
    const pipelineScale = (options.large ? 10 : 1) * (actor === "staff-b" ? 5 : feeSaved ? 7 : 1) * (scoped ? 2 : 1) * 10;
    const empty = state.mode === "empty" || state.mode === "period_empty", known = ["known", "period_empty", "legacy"].includes(state.mode), unknown = state.mode === "unknown";
    const earnings = (multiplier: number, noFiles: boolean): FilesOverviewRead["potential_earnings"] => ({ total_amount: noFiles ? 0 : known ? 80000 * multiplier : null, known_subtotal: noFiles || unknown ? 0 : 80000 * multiplier, known_count: noFiles || unknown ? 0 : (known ? 10 : 8) * multiplier, unknown_count: noFiles || known ? 0 : (unknown ? 10 : 1) * multiplier, excluded_currency_count: noFiles || known || unknown ? 0 : multiplier, open_file_count: noFiles ? 0 : 10 * multiplier, currency: "USD" });
    return { period: { date_from: params.get("date_from")!, date_to: params.get("date_to")!, timezone: "America/New_York", starts_at: "2026-12-01T05:00:00Z", ends_before: "2026-12-06T05:00:00Z" }, files: { total: empty ? 0 : 20 * scale, active: empty ? 0 : 7 * scale, approved: empty ? 0 : 3 * scale, denied: empty ? 0 : 4 * scale, archived: empty ? 0 : 2 * scale, funded: empty ? 0 : 3 * scale, closed: empty ? 0 : scale }, requested_loan: { average_amount: empty ? null : 125000 * scale, total_amount: empty ? 0 : 2000000 * scale * scale, known_count: empty ? 0 : 16 * scale, unknown_count: empty ? 0 : 3 * scale, excluded_currency_count: empty ? 0 : scale, currency: "USD" }, potential_earnings: earnings(scale, empty), ...(state.mode === "legacy" ? {} : { pipeline_earnings: earnings(pipelineScale, state.mode === "empty") }), missing_items: { total: empty ? 0 : 42 * scale, files_with_missing: empty ? 0 : 6 * scale, open_file_count: empty ? 0 : 10 * scale } };
  };
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : url.pathname === "/globals.css" ? { contentType: "text/css", body: globals } : url.pathname === "/extras.css" ? { contentType: "text/css", body: extras } : { contentType: "text/html", body: `<!doctype html><html data-theme="${options.dark ? "dark" : "light"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    expect(request.method()).toBe("GET");
    const actor = request.headers().authorization?.replace("Bearer ", "") ?? "";
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body }).catch(() => { /* Obsolete scoped reads are canceled. */ });
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads/google-spend") {
      expect(url.search).toBe("");
      googleReads.push({path:url.pathname,params:{},actor});
      const response = options.google?.() ?? {body:{},status:404};
      return json(response.body,response.status);
    }
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads/meta-spend") {
      expect(url.search).toBe("");
      metaReads.push({ path: url.pathname, params: {}, actor });
      const response = options.meta?.() ?? { body: {}, status: 404 };
      return json(response.body, response.status);
    }
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads/ultraflex-search") {
      searchReads.push({path:url.pathname,params:Object.fromEntries(url.searchParams),actor});
      const response = options.search?.() ?? {body:{},status:404};
      return json(response.body,response.status);
    }
    reads.push({ path: url.pathname, params: Object.fromEntries(url.searchParams), actor });
    if (url.pathname==="/api/v1/reports/financials") return json({},404);
    if (url.pathname.endsWith("/acquisition")) {
      if (!options.cockpit) return json({}, 404);
      if (options.cockpit==="denied") return json({},403);
      return json(demo(url.searchParams,options.cockpit));
    }
    if (url.pathname.endsWith("/application-funnel")) {
      const period = response(url.searchParams, actor, false).period;
      const report = { period, small_groups_hidden: false, minimum: 5, rows: [] as ApplicationCohort[] };
      if (!options.funnel) return json(report);
      if (period.date_from !== "2026-12-01") return json({ ...report, rows: [{ source: "private@example.test" }] });
      const stage = (reached: number, median_minutes: number | null = null) => ({ reached, median_minutes });
      report.rows.push({
        product: "ultraflex", source: "google_search", starts: 120, unavailable: [],
        milestones: {
          verified: stage(105, 1), verification: stage(105, 1), access: stage(100, 2), business: stage(90),
          bank: stage(70), plaid: stage(50, 6), manual: stage(25), statements: stage(58), bank_check: stage(52, 23),
          roster: stage(46), owner_ids: stage(38), submitted: stage(30, 95), reviewed: stage(18, 1650), funded: null,
        },
        gaps: { verified: 15, verification: 0, access: 5, business: 10, bank: 20, statements: 12,
          bank_check: 6, roster: 6, owner_ids: 8, submitted: 8, other: 0 },
      }, {
        product: "ez_term", source: "unknown", starts: 15, unavailable: [], gaps: {},
        milestones: { verified: stage(15), submitted: stage(10, 18), reviewed: null, funded: stage(0) },
      });
      return json(report);
    }
    if (url.pathname.endsWith("/overview")) {
      if (state.mode === "error") return json({ detail: "Synthetic overview unavailable." }, 503);
      if (state.mode === "malformed") return json({ files: { total: 999 } });
      const result = response(url.searchParams, actor, await page.evaluate(() => Boolean((window as unknown as { overviewFeeSaved: boolean }).overviewFeeSaved)));
      if (options.campaigns) {
        const scale = url.searchParams.get("date_from") === "2026-11-06" ? 2 : 1;
        result.paid_campaigns = options.campaigns === "empty" ? [] : [{
          source: "meta", medium: "paid_social", campaign: "underwriting_secrets", content: "earnings_gap",
          playbook_signups: 4, playbook_converted: 2, application_starts: 0, application_submissions: 1, funding_confirmations: 1,
        }, {
          source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a",
          playbook_signups: 0, playbook_converted: 0, application_starts: 5, application_submissions: 3, funding_confirmations: 1,
        }];
        if (options.campaigns !== "meta") result.google_campaigns = options.campaigns === "empty" || options.campaigns === "search" ? [] : [{
          source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en",
          tagged_files: 8 * scale, playbook_signups: 0, playbook_converted: 0, application_starts: 7 * scale,
          application_submissions: 4 * scale, funding_confirmations: scale,
        }];
        if (options.campaigns !== "meta" && options.campaigns !== "pmax") {
          result.google_search_campaigns = options.campaigns === "empty" ? [] : [{
            source: "google", medium: "cpc", campaign: "ultraflex_search", content: "core_en",
            tagged_files: 3 * scale, playbook_signups: 0, playbook_converted: 0, application_starts: 2 * scale,
            application_submissions: scale, funding_confirmations: 0,
          }];
        }
        if (options.campaigns === "mislabelled") return json({ ...result, google_search_campaigns: result.google_campaigns });
        if (options.campaigns === "invalid") return json({ ...result, google_campaigns: [{ ...result.google_campaigns![0], content: "unknown@example.test" }] });
      }
      if (state.holdNext) { state.holdNext = false; await new Promise<void>(resolve => { state.release = resolve; }); }
      state.completed += 1; return json(result);
    }
    if (url.pathname === "/api/v1/operator-files") return json({ items: [], rollup: {} });
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads") {
      const offset = Number(url.searchParams.get("offset") ?? 0), queried = Boolean(url.searchParams.get("q")), drilldown = url.searchParams.get("overview_status");
      const row = (index: number) => ({ acquisition: options.acquisition ? { source: index === 1 ? "instagram" : "facebook", evidence: "url_tagged", acquired_at: "2026-12-02T12:30:00Z", funnel: "ultraflex", utm_campaign: "ultraflex_retarget", utm_content: "video_a", ad_id: index === 1 ? "123" : "456" } : undefined, id: `intake-${index}`, variant: "main_street_v1", bucket_id: `bucket-${index}`, bucket_name: "Example files", full_name: "Fictional Owner", email: "owner@example.test", business_name: drilldown ? `${drilldown} file ${index}` : `Example file ${index}`, status: "reviewed", outcome_status: "submitted", underwriting_status: drilldown === "approved" ? "approved" : drilldown === "denied" ? "denied" : "in_underwriting", workspace_state: drilldown === "archived" ? "archived" : "active", preferred_language: "en", file_count: 4, missing_required_count: 99, requested_loan_amount: 999, call_booked: true, created_at: "2024-01-01T00:00:00Z" });
      const count = drilldown ? response(url.searchParams, actor, false).files[drilldown as keyof FilesOverviewRead["files"]] : queried ? 120 : 2450;
      const result = {items: count > offset ? [row(offset+1), ...(count > offset+1 ? [row(offset+2)] : [])] : [], total:count,limit:50,offset};
      if (options.acquisition) {
        const source = url.searchParams.get("acquisition_source"), ad = url.searchParams.get("ad_id");
        result.items = result.items.filter(r => (!source || r.acquisition?.source === source) && (!ad || r.acquisition?.ad_id === ad));
        result.total = result.items.length;
      }
      if(state.holdListNext){state.holdListNext=false;await new Promise<void>(resolve=>{state.releaseList=resolve;});}
      state.completedLists+=1; return json(result);
    }
    throw new Error(`Unexpected Files overview fixture API ${url.pathname}`);
  });
  await page.goto(`${ORIGIN}${options.ads ? "/admin/ads" : "/admin/ai-underwriter-leads"}${options.partner ? "?partner=partner-example" : ""}`);
  if (!options.blocked && !options.ads) { await expect(page.getByRole("table", { name: "AI intake files", exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible(); }
  return { reads, metaReads, searchReads, googleReads, errors, state };
}
const overview = (page: Page) => page.getByRole("region", { name: "Files overview", exact: true });
const card = (page: Page, name: string) => overview(page).getByRole("article", { name, exact: true });
const earningsRegion = (page: Page, scope: "Pipeline" | "Selected period") => card(page, "Potential earnings").getByRole("region", { name: `${scope} potential earnings`, exact: true });
const pipelineValue = (page: Page) => earningsRegion(page, "Pipeline").locator("strong");
const value = (page: Page, name: string) => name === "Potential earnings" ? earningsRegion(page, "Selected period").locator("strong") : card(page, name).locator(":scope > strong");
const reportReads = (f: Awaited<ReturnType<typeof fixture>>) => f.reads.filter(row => row.path.endsWith("/overview"));
const tableReads = (f: Awaited<ReturnType<typeof fixture>>) => f.reads.filter(row => row.path === "/api/v1/admin/ai-underwriter-leads");

test("Application drop-off compares verified saves and staged starts without private rows", async ({ page }, info) => {
  const mobile = (page.viewportSize()?.width ?? 0) <= 540;
  const f = await fixture(page, { ads: true, funnel: true, partner: true, dark: info.project.name === "compact-1280" });
  const section = page.getByRole("region", { name: "Application drop-off", exact: true });
  const selected = section.getByRole("region", { name: "Selected source" });
  await expect(selected).toContainText("90 of 120 unfinished · 75%");
  await expect(selected).toContainText("20 · 22.2%");
  await expect(section).toContainText("Funding confirmed");
  await expect(section).toContainText("Hidden");
  await expect(selected).toContainText("1.6 hr");
  await expect(section.getByText("All owner IDs received", { exact: true }).last()).toBeVisible();
  expect(f.reads.filter(item => item.path.endsWith("/application-funnel"))).toEqual([{
    actor: "staff-a", path: "/api/v1/admin/ai-underwriter-leads/application-funnel",
    params: { date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York" },
  }]);
  expect(tableReads(f)).toHaveLength(0);
  expect(await section.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await section.screenshot({ path: info.outputPath("application-funnel.png") });
  if (mobile) await section.getByRole("combobox", { name: "Source" }).selectOption("ez_term/unknown");
  else await section.getByRole("button", { name: /EZ Term/ }).click();
  await expect(selected).toContainText("5 of 15 unfinished · 33.3%");
  await expect(selected).not.toContainText("Secure PIN");
  await page.getByLabel("Overview reporting period").selectOption("last_30");
  await expect(section.getByRole("alert")).toContainText("Application stages are unavailable");
  await expect(section).not.toContainText("private@example.test");
  await expect(selected).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "broker" }));
  await expect(section).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("UltraFlex offer reports each platform and stage against landing dates only", async ({ page }) => {
  const f = await fixture(page, { ads: true, partner: true });
  const panel = page.getByRole("region", { name: "UltraFlex offer", exact: true });
  const requests: Read[] = [];
  const row = {
    source: "facebook", medium: "paid_social", campaign: "ultraflex_retarget", content: "image_b",
    landing_visits: 46, application_starts: 8, application_submissions: 3, funding_confirmations: 2,
    spend_usd: 96, cost_per_lead_usd: 12, cost_per_submission_usd: 32, cost_per_funded_usd: 48,
  };
  const missing = { spend_usd: null, cost_per_lead_usd: null, cost_per_submission_usd: null, cost_per_funded_usd: null };
  await page.route("**/api/v1/admin/ai-underwriter-leads/ultraflex-offer?*", async route => {
    const request = route.request(), url = new URL(request.url());
    expect(request.method()).toBe("GET");
    expect(url.origin).toBe(ORIGIN);
    const params = Object.fromEntries(url.searchParams), actor = request.headers().authorization?.replace("Bearer ", "") ?? "";
    requests.push({ path: url.pathname, params, actor });
    const rows = actor === "staff-b" ? [] : params.date_from === "2026-11-06" ? [{ ...row, content: "private@example.test" }] : [
      { ...row, apply_clicks: 15 }, { ...row, source: "instagram", apply_clicks: 9, ...missing }, { ...row, source: "meta", ...missing },
      { ...row, source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en", apply_clicks: 0, spend_usd: 48,
        cost_per_lead_usd: 6, cost_per_submission_usd: 16, cost_per_funded_usd: 24 },
      { ...row, source: "google", medium: "cpc", campaign: "ultraflex_search", content: "core_en",
        landing_visits: 29, apply_clicks: 11, application_starts: 5, application_submissions: 2, funding_confirmations: 1,
        bank_prequalified_submissions: 1, cost_per_bank_prequalified_submission_usd: 75,
        spend_usd: 75, cost_per_lead_usd: 15, cost_per_application_start_usd: 15, cost_per_submission_usd: 37.5, cost_per_funded_usd: 75 },
      { ...row, source: "unattributed", medium: "", campaign: "", content: "", ...missing, apply_clicks: 4, application_starts: 0, application_submissions: 0, funding_confirmations: 0 },
    ];
    await route.fulfill({ json: { period: { ...params, starts_at: params.date_from + "T05:00:00Z", ends_before: "2026-12-06T05:00:00Z" }, rows } });
  });
  await panel.getByRole("button", { name: /UltraFlex offer/ }).click();
  const creative = (name: string) => panel.getByRole("article", { name, exact: true }).locator("dd");
  await expect(panel.getByRole("article", { name: "Facebook · Image B" }).locator("dt")).toHaveText([
    "Landing visits", "QC Apply Now clicks", "Applications started", "Applications submitted", "Bank-prequalified submissions", "Funded loans",
    "Matched spend", "Cost per application start", "Cost per submitted application", "Cost per bank-prequalified submission", "Cost per funded loan",
  ]);
  await expect(panel).toContainText("QC counts Apply Now once per website visit.");
  await expect(panel).toContainText("Ad platforms count clicks on the ad separately.");
  await expect(creative("Facebook · Image B")).toHaveText(["46", "15", "8", "3", "Unknown", "2", "$96.00", "$12.00", "$32.00", "Unknown", "$48.00"]);
  await expect(creative("Instagram · Image B")).toHaveText(["46", "9", "8", "3", "Unknown", "2", "Unknown", "Unknown", "Unknown", "Unknown", "Unknown"]);
  await expect(creative("Meta · placement unknown · Image B")).toHaveText(["46", "No data", "8", "3", "Unknown", "2", "Unknown", "Unknown", "Unknown", "Unknown", "Unknown"]);
  await expect(creative("Google Performance Max · English asset")).toHaveText(["46", "0", "8", "3", "Unknown", "2", "$48.00", "$6.00", "$16.00", "Unknown", "$24.00"]);
  await expect(creative("Google Search · English search")).toHaveText(["29", "11", "5", "2", "1", "1", "$75.00", "$15.00", "$37.50", "$75.00", "$75.00"]);
  await expect(creative("Unattributed")).toHaveText(["46", "4", "0", "0", "Unknown", "0", "Unknown", "N/A", "N/A", "Unknown", "N/A"]);
  const compare = panel.getByRole("combobox", { name: "Compare", exact: true });
  const bar = (name: string) => panel.getByRole("article", { name, exact: true }).locator("strong");
  await expect(panel).toContainText("Spend matched for 3 of 5 paid rows");
  await expect(bar("Facebook · Image B")).toHaveText("37.5%");
  await compare.focus();
  await compare.press("ArrowDown");
  await expect(bar("Facebook · Image B")).toHaveText("32.6%");
  await expect(bar("Google Performance Max · English asset")).toHaveText("0%");
  await expect(bar("Meta · placement unknown · Image B")).toHaveText("No data");
  await compare.press("ArrowDown");
  await expect(bar("Google Search · English search")).toHaveText("20%");
  await expect(bar("Unattributed")).toHaveText("N/A");
  await compare.press("Home");
  await expect(bar("Facebook · Image B")).toHaveText("37.5%");
  expect(requests).toEqual([{ path: "/api/v1/admin/ai-underwriter-leads/ultraflex-offer",
    params: { date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York" }, actor: "staff-a" }]);
  expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await expect(panel).toContainText("Qualified lead counts and costs are unavailable.");
  await expect(panel).not.toContainText("Cost per lead");
  expect(tableReads(f)).toHaveLength(0);
  const viewport = page.viewportSize()!;
  if (viewport.width < 600) {
    await panel.evaluate(el => el.scrollIntoView({ block: "start" }));
    await expect(creative("Facebook · Image B").last()).toBeInViewport();
    await page.screenshot({ path: test.info().outputPath("offer-mobile.png") });
    await page.setViewportSize({ ...viewport, height: 2200 });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await panel.screenshot({ path: test.info().outputPath("offer-report.png") });
  await page.setViewportSize(viewport);
  await page.locator("#root").evaluate(el => {
    el.classList.add("app");
    el.setAttribute("data-dark", "1");
    el.style.display = "block";
    el.style.height = "auto";
    document.body.style.background = getComputedStyle(el).backgroundColor;
  });
  await expect(panel).toHaveCSS("background-color", "rgb(20, 28, 38)");
  await panel.evaluate(el => el.scrollIntoView({ block: "start" }));
  await expect(creative("Facebook · Image B").last()).toBeInViewport();
  await (viewport.width < 600 ? page : panel).screenshot({ path: test.info().outputPath("offer-obsidian.png") });
  await panel.locator("summary").press("Enter");
  await expect(panel.getByText(/Operations supplies reviewed daily USD spend/)).toBeVisible();
  expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByLabel("Overview reporting period").selectOption("last_30");
  await expect(panel.getByRole("alert")).toContainText("Offer reporting is unavailable.");
  await expect(panel.getByRole("article")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("private@example.test");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ id: "staff-b", role: "loan_exec" }));
  await expect(panel).toContainText("No UltraFlex offer activity for these dates.");
  expect(requests.at(-1)?.actor).toBe("staff-b");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "broker" }));
  await expect(panel).toHaveCount(0);
  expect(requests).toHaveLength(3);
  expect(f.errors).toEqual([]);
});

test("period cards and the full pipeline use cross-page scopes while header and table totals stay independent", async ({ page }, info) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); await expect(overview(page).getByRole("article")).toHaveCount(4);
  await expect(value(page, "Avg request")).toHaveText("$125,000"); await expect(value(page, "Potential earnings")).toHaveText("$80,000known"); await expect(value(page, "Missing items")).toHaveText("42");
  await expect(pipelineValue(page)).toHaveText("$800,000known"); await expect(earningsRegion(page, "Pipeline")).toContainText("100 open files");
  await expect(earningsRegion(page, "Pipeline")).toContainText("10 unavailable · 10 excluded for currency");
  const pipelineBox = await earningsRegion(page, "Pipeline").boundingBox(), periodBox = await earningsRegion(page, "Selected period").boundingBox(); expect(pipelineBox!.y).toBeLessThan(periodBox!.y);
  await expect(card(page, "Files").locator("dt")).toHaveText(["Active", "Approved", "Denied", "Archived", "Funded", "Closed"]); await expect(card(page, "Files").locator("dd")).toHaveText(["7", "3", "4", "2", "3", "1"]);
  await expect(overview(page)).toContainText("Files created Dec 1, 2026 – Dec 5, 2026"); await expect(overview(page)).toContainText("Current figures"); await expect(card(page, "Potential earnings")).toContainText("10 open files"); await expect(card(page, "Potential earnings")).toContainText("1 unavailable · 1 excluded for currency");
  await expect(page.locator(".ckhead").getByText("2450 files", { exact: true })).toBeVisible(); expect(reportReads(f)[0].params).toMatchObject({ date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York" });
  expect(reportReads(f)).toHaveLength(1); expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("files-overview.png"), fullPage: false }); expect(f.errors).toEqual([]);
});

test("rolling periods update period earnings while the full pipeline and table page stay independent", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(page.getByRole("button", { name: "Example file 51", exact: true })).toBeVisible(); const before = tableReads(f).length;
  for (const [preset, from, scale] of [["last_30", "2026-11-06", 2], ["last_60", "2026-10-07", 3], ["last_90", "2026-09-07", 4]] as const) {
    await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption(preset); await expect(value(page, "Files")).toHaveText(String(20 * scale)); await expect(value(page, "Avg request")).toHaveText(`$${(125000 * scale).toLocaleString("en-US")}`); await expect(value(page, "Potential earnings")).toHaveText(`$${(80000 * scale).toLocaleString("en-US")}known`); await expect(value(page, "Missing items")).toHaveText(String(42 * scale)); expect(reportReads(f).at(-1)?.params.date_from).toBe(from);
    await expect(pipelineValue(page)).toHaveText("$800,000known"); await expect(earningsRegion(page, "Pipeline")).toContainText("100 open files");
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
  await expect(pipelineValue(page)).toHaveText("$1,600,000known");
});

test("an empty selected period still shows older open pipeline earnings", async ({ page }) => {
  const f = await fixture(page, { mode: "period_empty" });
  await expect(value(page, "Files")).toHaveText("0"); await expect(value(page, "Potential earnings")).toHaveText("$0");
  await expect(pipelineValue(page)).toHaveText("$800,000"); await expect(earningsRegion(page, "Pipeline")).toContainText("100 open files");
  await expect(earningsRegion(page, "Selected period")).toContainText("0 open files"); expect(f.errors).toEqual([]);
});

test("a legacy overview cannot substitute dated earnings for an unavailable pipeline", async ({ page }) => {
  const f = await fixture(page, { mode: "legacy" });
  await expect(value(page, "Potential earnings")).toHaveText("$80,000");
  await expect(earningsRegion(page, "Pipeline")).toContainText("Not available");
  await expect(pipelineValue(page)).not.toContainText("$0"); await expect(pipelineValue(page)).not.toContainText("$80,000"); expect(f.errors).toEqual([]);
});

test("unknown, confirmed and empty earnings never collapse into a fabricated zero", async ({ page }) => {
  for (const mode of ["unknown", "known", "empty"] as const) { const f = await fixture(page, { mode }); await expect(value(page, "Potential earnings")).toHaveText(mode === "unknown" ? "Not available" : mode === "known" ? "$80,000" : "$0"); await expect(pipelineValue(page)).toHaveText(mode === "unknown" ? "Not available" : mode === "known" ? "$800,000" : "$0"); if (mode === "empty") { await expect(value(page, "Files")).toHaveText("0"); await expect(value(page, "Avg request")).toHaveText("—"); await expect(value(page, "Missing items")).toHaveText("0"); } expect(f.errors).toEqual([]); }
});

test("a reporting failure masks stale cards, retries explicitly and never blocks the table", async ({ page }) => {
  const f = await fixture(page, { mode: "malformed" }); await expect(overview(page).getByRole("alert")).toContainText("could not refresh"); await expect(value(page, "Files")).toHaveText("—"); await expect(value(page, "Potential earnings")).toHaveText("—"); await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible();
  f.state.mode = "known"; await overview(page).getByRole("button", { name: "Retry Files overview", exact: true }).click(); await expect(value(page, "Files")).toHaveText("20"); await expect(value(page, "Potential earnings")).toHaveText("$80,000"); expect(f.errors).toEqual([]);
  await expect(pipelineValue(page)).toHaveText("$800,000");
});

test("a delayed previous period or account cannot restore stale financial cards", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); f.state.holdNext = true; await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption("last_30"); await expect.poll(() => reportReads(f).at(-1)?.params.date_from).toBe("2026-11-06"); await expect(value(page, "Files")).toHaveText("—");
  await expect(pipelineValue(page)).toHaveText("—");
  await page.getByRole("combobox", { name: "Overview reporting period", exact: true }).selectOption("last_60"); await expect(value(page, "Files")).toHaveText("60"); f.state.release(); await expect(value(page, "Files")).toHaveText("60");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ id: "staff-b" })); await expect(value(page, "Files")).toHaveText("100"); expect(reportReads(f).at(-1)?.actor).toBe("staff-b"); await expect(value(page, "Avg request")).toHaveText("$625,000");
  await expect(pipelineValue(page)).toHaveText("$4,000,000known");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "broker" })); await expect(overview(page)).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("an explicit fee-save callback refreshes the overview without waiting for polling", async ({ page }) => {
  const f = await fixture(page); await expect(value(page, "Files")).toHaveText("20"); const before = reportReads(f).length; await page.getByRole("button", { name: /Edit projected earnings for Example file 1:/ }).click(); await page.getByRole("button", { name: "Complete synthetic fee save", exact: true }).click(); await expect(value(page, "Files")).toHaveText("140"); expect(reportReads(f).length).toBeGreaterThan(before); expect(f.errors).toEqual([]);
  await expect(pipelineValue(page)).toHaveText("$5,600,000known");
});

test("dark mobile reporting controls and all four cards retain readable targets", async ({ page }, info) => {
  const f = await fixture(page, { dark: true }); await expect(value(page, "Files")).toHaveText("20"); await expect(overview(page).getByRole("article")).toHaveCount(4); expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1); await page.screenshot({ path: info.outputPath("files-overview-dark.png"), fullPage: false }); expect(f.errors).toEqual([]);
});

const statusButton=(page:Page,status:string)=>overview(page).locator(`button[data-overview-status="${status}"]`);
const context=(page:Page)=>page.locator('[class*="drilldownContext"]');

test("each status count filters the exact summary range with native keyboard selection and coherent totals",async({page},info)=>{
 const f=await fixture(page);await expect(value(page,"Files")).toHaveText("20"); const reports=reportReads(f).length;
 for(const [status,count] of [["active",7],["approved",3],["denied",4],["archived",2]] as const){
  const button=statusButton(page,status);await expect(button).toHaveAccessibleName(`Filter ${status[0].toUpperCase()+status.slice(1)} files: ${count}`);await button.focus();await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed","true");await expect(page.getByRole("button",{name:`${status} file 1`,exact:true})).toBeVisible();await expect(page.locator('.ckhead').getByText(`${count} files`,{exact:true})).toBeVisible();
  expect(tableReads(f).at(-1)?.params).toMatchObject({overview_status:status,date_from:"2026-12-01",date_to:"2026-12-05",timezone:"America/New_York",offset:"0"});expect(tableReads(f).at(-1)?.params).not.toHaveProperty("archived_filter");expect(tableReads(f).at(-1)?.params).not.toHaveProperty("status_filter");
  await expect(context(page)).toContainText("Files created Dec 1, 2026");await expect(value(page,"Files")).toHaveText("20");expect(reportReads(f)).toHaveLength(reports);
 }
 await expect(overview(page).getByRole('button',{name:/Filter Funded|Filter Closed/})).toHaveCount(0);await page.screenshot({path:info.outputPath('status-drilldown.png'),fullPage:false});expect(f.errors).toEqual([]);
});

test("toggle and clear restore browsing while manual denied and visibility controls exit the mode atomically",async({page})=>{
 const f=await fixture(page);await expect(value(page,'Files')).toHaveText('20');await statusButton(page,'active').click();await expect(page.getByRole('button',{name:'active file 1',exact:true})).toBeVisible();await statusButton(page,'active').click();await expect(page.getByRole('button',{name:'Example file 1',exact:true})).toBeVisible();expect(new URL(page.url()).searchParams.has('overview_status')).toBe(false);
 await statusButton(page,'approved').click();await expect(page.getByRole('combobox',{name:'Status',exact:true})).toHaveValue('overview');await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('denied');await expect.poll(()=>tableReads(f).at(-1)?.params.status_filter).toBe('denied');expect(tableReads(f).at(-1)?.params.archived_filter).toBe('archived');expect(tableReads(f).at(-1)?.params).not.toHaveProperty('overview_status');
 await statusButton(page,'approved').click();await expect(statusButton(page,'approved')).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'Clear status drilldown',exact:true}).click();await expect(page.getByRole('combobox',{name:'Record visibility',exact:true})).toHaveValue('archived');await expect(page.getByRole('combobox',{name:'Status',exact:true})).toHaveValue('denied');
 await statusButton(page,'denied').click();await page.getByRole('combobox',{name:'Record visibility',exact:true}).selectOption('funded');await expect.poll(()=>tableReads(f).at(-1)?.params.archived_filter).toBe('funded');expect(tableReads(f).at(-1)?.params.status_filter).toBe('all');expect(tableReads(f).at(-1)?.params).not.toHaveProperty('date_from');expect(f.errors).toEqual([]);
});

test("pagination resets on status change and selected periods and directory scope refresh both summaries and rows",async({page})=>{
 const f=await fixture(page,{large:true,partner:true});await expect(value(page,'Files')).toHaveText('200');await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByRole('button',{name:'Example file 51',exact:true})).toBeVisible();await statusButton(page,'active').click();await expect(page.getByRole('button',{name:'active file 1',exact:true})).toBeVisible();expect(tableReads(f).at(-1)?.params.offset).toBe('0');
 await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.getByRole('button',{name:'active file 51',exact:true})).toBeVisible();await statusButton(page,'approved').click();await expect(page.getByRole('button',{name:'approved file 1',exact:true})).toBeVisible();expect(tableReads(f).at(-1)?.params.offset).toBe('0');
 await page.getByRole('combobox',{name:'Overview reporting period',exact:true}).selectOption('last_30');await expect(value(page,'Files')).toHaveText('400');await expect(page.locator('.ckhead').getByText('60 files',{exact:true})).toBeVisible();expect(tableReads(f).at(-1)?.params.date_from).toBe('2026-11-06');expect(reportReads(f).at(-1)?.params.date_from).toBe('2026-11-06');
 await page.getByRole('tab',{name:'Dealer',exact:true}).click();await page.getByRole('textbox',{name:'Search leads',exact:true}).fill('sample');await page.getByRole('button',{name:'Search',exact:true}).click();await expect.poll(()=>tableReads(f).at(-1)?.params.q).toBe('sample');expect(tableReads(f).at(-1)?.params).toMatchObject({overview_status:'approved',partner_user_id:'partner-example',variant_filter:'dealer'});expect(reportReads(f).at(-1)?.params).not.toHaveProperty('overview_status');expect(new URL(page.url()).searchParams.get('overview_status')).toBe('approved');expect(f.errors).toEqual([]);
});

test("zero counts remain selectable and an empty drilldown never runs unrelated history discovery",async({page})=>{
 const f=await fixture(page,{mode:'empty'});await expect(value(page,'Files')).toHaveText('0');await expect(statusButton(page,'active')).toBeEnabled();await statusButton(page,'active').click();await expect(page.getByText('No AI intake files match these filters.',{exact:true})).toBeVisible();await page.getByRole('textbox',{name:'Search leads',exact:true}).fill('missing');await page.getByRole('button',{name:'Search',exact:true}).click();await expect.poll(()=>tableReads(f).at(-1)?.params.q).toBe('missing');expect(tableReads(f).filter(x=>x.params.overview_status).every(x=>!x.params.archived_filter)).toBe(true);expect(f.reads.some(x=>x.path==='/api/v1/search')).toBe(false);expect(f.errors).toEqual([]);
});

test("obsolete status and auth responses cannot restore earlier rows and mobile targets cover the whole count",async({page},info)=>{
 const f=await fixture(page);await expect(value(page,'Files')).toHaveText('20');f.state.holdListNext=true;await statusButton(page,'active').click();await expect.poll(()=>tableReads(f).at(-1)?.params.overview_status).toBe('active');await expect(page.getByRole('button',{name:'Example file 1',exact:true})).toHaveCount(0);await statusButton(page,'denied').click();await expect(page.getByRole('button',{name:'denied file 1',exact:true})).toBeVisible();f.state.releaseList();await expect(page.getByRole('button',{name:'active file 1',exact:true})).toHaveCount(0);
 f.state.holdListNext=true;await statusButton(page,'approved').click();await expect.poll(()=>tableReads(f).at(-1)?.params.overview_status).toBe('approved');await page.evaluate(()=>(window as unknown as{changeActor:(x:object)=>void}).changeActor({id:'staff-b'}));await expect(page.locator('.ckhead').getByText('15 files',{exact:true})).toBeVisible();f.state.releaseList();await expect(page.locator('.ckhead').getByText('15 files',{exact:true})).toBeVisible();expect(tableReads(f).at(-1)?.actor).toBe('staff-b');
 const box=await statusButton(page,'approved').boundingBox();expect(box!.height).toBeGreaterThanOrEqual(info.project.name==='mobile-390'?44:32);expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);expect(f.errors).toEqual([]);
});

test("a late fee-save callback cannot stamp its old list params with the current drilldown scope",async({page})=>{
 const f=await fixture(page);await expect(value(page,'Files')).toHaveText('20');await page.getByRole('button',{name:/Edit projected earnings for Example file 1:/}).click();await page.evaluate(()=>(window as unknown as{heldFeeAck:()=>void;latestFeeAck:()=>void}).heldFeeAck=(window as unknown as{latestFeeAck:()=>void}).latestFeeAck);
 await statusButton(page,'denied').click();await expect(page.getByRole('button',{name:'denied file 1',exact:true})).toBeVisible();const before=tableReads(f).length;await page.evaluate(()=>(window as unknown as{heldFeeAck:()=>void}).heldFeeAck());await page.waitForTimeout(150);expect(tableReads(f)).toHaveLength(before);await expect(page.getByRole('button',{name:'denied file 1',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Example file 1',exact:true})).toHaveCount(0);expect(f.errors).toEqual([]);
});

test("File actions show lead notifications for super admins only", async ({ page }) => {
  const f = await fixture(page);
  const menu = page.getByRole("button", { name: "File actions", exact: true });
  const shortcut = page.getByRole("menuitem", { name: "Lead notifications" });
  await menu.click();
  await expect(shortcut).toBeVisible();
  await expect(shortcut).toHaveAttribute("href", "/profile/notifications");
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "loan_exec" }));
  await expect(page.getByRole("button", { name: "New file", exact: true })).toHaveCount(0);
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "What changed" })).toBeVisible();
  await expect(shortcut).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("All reviews and each vertical keep the four cards and file table without any ad reports", async ({ page }, info) => {
  // A legacy API can still return the cohorts even when they are not requested.
  const f = await fixture(page, { campaigns: "mixed" });
  const verticals = page.getByRole("tablist", { name: "File vertical" }).getByRole("tab");
  await expect(page.getByRole("tab", { name: "All reviews", exact: true })).toHaveAttribute("aria-selected", "true");
  for (const tab of await verticals.all()) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(value(page, "Files")).toHaveText("20");
    await expect(overview(page).getByRole("article")).toHaveCount(4);
    await expect(page.getByRole("textbox", { name: "Search leads" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Google Search", exact: true })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/UltraFlex offer|QC paid campaign attribution|Files by campaign|Google Performance Max|Meta · Paid social|ultraflex_pmax|earnings_gap/);
  }
  expect(reportReads(f).every(r => r.params.include_campaigns === "false")).toBe(true);
  expect(f.reads.some(r => r.path.endsWith("/ultraflex-offer"))).toBe(false);
  await page.getByRole("tab", { name: "All reviews", exact: true }).click();
  await expect(page.getByRole("button", { name: "Example file 1", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("reviews-only.png") });
  expect(f.errors).toEqual([]);
});

test("A tagged source badge and exact ad search scope the file rows and cards without a global search", async ({ page }, info) => {
  const f = await fixture(page, { acquisition: true });
  const table = page.getByRole("table", { name: "AI intake files" });
  const badge = table.locator('[data-evidence="url_tagged"]');
  await expect(badge.first()).toHaveAccessibleName("Instagram · URL tag · ad click unverified · video_a · Ad ID 123");
  await expect(badge.last()).toHaveAccessibleName("Facebook · URL tag · ad click unverified · video_a · Ad ID 456");
  await badge.first().scrollIntoViewIfNeeded();
  expect(await badge.first().evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height <= 45)).toBe(true);
  const source = page.getByRole("combobox", { name: "Acquisition source", exact: true });
  await source.selectOption("instagram");
  await expect(badge).toHaveCount(1);
  await expect(badge).toContainText("Instagram");
  const input = page.getByRole("textbox", { name: "Search leads", exact: true });
  const search = page.getByRole("button", { name: "Search", exact: true });
  await input.fill("ad:123");
  await search.click();
  for (const reads of [tableReads, reportReads]) {
    await expect.poll(() => reads(f).at(-1)?.params).toMatchObject({ acquisition_source: "instagram", ad_id: "123" });
    expect(reads(f).at(-1)?.params).not.toHaveProperty("q");
  }
  await expect(badge).toHaveCount(1);
  await expect(badge).toContainText("Tagged");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await badge.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("source-filter.png"), fullPage: false });
  await source.selectOption("");
  await expect.poll(() => tableReads(f).at(-1)?.params.acquisition_source).toBeUndefined();
  await input.fill("ad:987");
  await search.click();
  await expect.poll(() => tableReads(f).at(-1)?.params.ad_id).toBe("987");
  await expect(page.locator(".ckhead").getByText("0 files", { exact: true })).toBeVisible();
  await expect(badge).toHaveCount(0);
  expect(f.reads.some(r => r.path.endsWith("/search") || ["funded", "archived"].includes(r.params.archived_filter))).toBe(false);
  await input.fill("123");
  await search.click();
  for (const reads of [tableReads, reportReads]) {
    await expect.poll(() => reads(f).at(-1)?.params.q).toBe("123");
    expect(reads(f).at(-1)?.params).not.toHaveProperty("ad_id");
  }
  await expect(badge).toHaveCount(2);
  expect(f.errors).toEqual([]);
});

test("invalid legacy campaign data leaves underwriting unaffected", async ({ page }) => {
  const f = await fixture(page, { campaigns: "invalid" });
  await expect(value(page, "Files")).toHaveText("20");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("unknown@example.test");
  expect(f.errors).toEqual([]);
});

test("Ads denies nonoperators before any aggregate request", async ({ page }) => {
  const f = await fixture(page, { ads: true, blocked: true });
  await expect(page.getByRole("alert")).toContainText("Only authorized staff");
  await expect(page.getByRole("navigation", { name: "Reporting" })).toHaveCount(0);
  expect(f.reads).toHaveLength(0);
  expect(f.metaReads).toHaveLength(0);
  expect(f.searchReads).toHaveLength(0);
  expect(f.googleReads).toHaveLength(0);
});

test("Reporting links reach Ads with custom dates, no directory filters or file rows", async ({ page }, info) => {
  const f = await fixture(page, { ads: true, campaigns: "mixed", dark: true, partner: true });
  const tabs = page.getByRole("navigation", { name: "Reporting" });
  await expect(tabs.getByRole("link", { name: "Ads" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Reports" }).click();
  await expect(tabs.getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Ads" }).click();
  await expect(page.getByRole("heading", { name: "Ads" })).toBeVisible();
  await page.getByLabel("Overview reporting period").selectOption("custom");
  await page.getByLabel("Overview from date").fill("2026-12-03");
  await page.getByLabel("Overview through date").fill("2026-12-03");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByRole("region", { name: "Google Search" })).toContainText("core_en");
  await expect(page.locator("body")).toContainText("Files created Dec 3, 2026 – Dec 3, 2026");
  expect(reportReads(f).at(-1)?.params).toMatchObject({ date_from: "2026-12-03", date_to: "2026-12-03", timezone: "America/New_York" });
  expect(reportReads(f).some(r=>r.params.include_campaigns==="false")).toBe(true);
  for (const r of reportReads(f)) {
    expect(r.params).not.toHaveProperty("partner_user_id");
    expect(r.params).not.toHaveProperty("q");
    if (r.params.date_from==="2026-12-03") expect(r.params.include_campaigns).not.toBe("false");
  }
  expect(tableReads(f)).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("ads-custom.png"), fullPage: true });
  expect(f.errors).toEqual([]);
});

test.describe("Acquisition cockpit",()=>{
  const cards=(page:Page)=>page.getByRole("group",{name:"Select a metric"});
  const checkWidth=async(page:Page)=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  const googlePanel=(page:Page)=>page.getByRole("region",{name:"Google Ads account spend"});
  const dollar=(usd:number)=>usd.toLocaleString("en-US",{style:"currency",currency:"USD"});
  test("Google Ads delivery separates account totals from closed Search costs and drillthrough",async({page},info)=>{
    const report=syntheticGoogle();
    const f=await fixture(page,{ads:true,cockpit:"finance",partner:true,
      google:()=>({body:{status:"ready",report}}),meta:()=>({body:synced})});
    const section=googlePanel(page);
    await expect(section).toContainText("Closed through Dec 27, 2026");
    await expect(section).toContainText("Observed Dec 28, 2026, 10:05 AM ET");
    await expect(section).toContainText(dollar(report.spend_cents/100+50));
    await expect(section).toContainText("$50.00 provisional for Dec 28");
    await expect(section).toContainText((report.clicks+15).toLocaleString("en-US"));
    await expect(section).toContainText((report.impressions+200).toLocaleString("en-US"));
    const cost=section.getByRole("group",{name:"UltraFlex Search cost per verified contact"});
    await expect(cost).toContainText(dollar(report.search!.cost_per_verified_usd!));
    await expect(cost).toContainText(dollar(report.search_delivery.spend_cents/100));
    await expect(cost).not.toContainText(dollar(report.spend_cents/100+50));
    await expect(metaPanel(page)).toContainText("$97.50");
    const summary=section.locator("summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    const channels=section.getByRole("table",{name:"Google Ads closed channels"});
    await expect(channels).toContainText("Performance Max");
    await expect(channels).toContainText("$98.00");
    await expect(channels).toContainText(dollar(report.spend_cents/100));
    await expect(section.getByRole("table",{name:"Google Ads daily delivery"}).locator("tbody tr")).toHaveCount(8);
    for(const theme of ["0","1"]){
      await page.locator("#root").evaluate((e,t)=>{
        e.classList.add("app");e.style.display="block";e.style.height="auto";e.dataset.dark=t;
      },theme);
      await checkWidth(page);
      expect(await section.evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1);
      expect(await section.locator('[role="region"]').evaluateAll(rows=>rows.every(n=>n.scrollWidth<=n.clientWidth+1))).toBe(true);
      await section.screenshot({path:info.outputPath("google-ads-"+theme+".png")});
    }
    await page.getByRole("button",{name:"EZ Term",exact:true}).click();
    await expect(cards(page)).toContainText("Verified saves");
    await cost.getByRole("button",{name:/View Search costs/}).click();
    await expect(page.getByRole("heading",{name:"QC acquisition"})).toBeFocused();
    await expect(cards(page)).toContainText(dollar(report.search_delivery.spend_cents/100));
    await expect(page.getByRole("group",{name:"Search cost per verified contact",exact:true}))
      .toContainText(dollar(report.search!.cost_per_verified_usd!));
    expect(f.reads.at(-1)?.params).toMatchObject({product:"ultraflex",source:"google_search",
      date_from:"2026-12-21",date_to:"2026-12-27",compare:"false",financials:"true"});
    expect(f.googleReads).toEqual([{path:"/api/v1/admin/ai-underwriter-leads/google-spend",params:{},actor:"staff-a"}]);
    expect(f.errors).toEqual([]);
  });
  test("Google Ads delivery keeps small, zero and unmatched costs unavailable and rejects private responses",async({page})=>{
    const report=syntheticGoogle();
    const hidden={...report.search,verified:null,cost_per_verified_usd:null};
    let body:unknown={status:"ready",report:{...report,search:hidden}};
    const f=await fixture(page,{ads:true,cockpit:"noFeed",google:()=>({body})});
    const section=googlePanel(page);
    const reload=page.getByRole("button",{name:"Reload Google Ads report"});
    await expect(section).toContainText("Contact count withheld for privacy");
    body={status:"ready",report:{...report,search:{...hidden,verified:0}}};
    await reload.click();
    await expect(section).toContainText("No verified contacts");
    body={status:"ready",report:{...report,search:null,provisional:null}};
    await reload.click();
    await expect(section).toContainText("Requires a complete match");
    await expect(section).not.toContainText("provisional");
    await expect(section.getByRole("button",{name:/View Search costs/})).toHaveCount(0);
    body={status:"ready",report:{...report,owner:"private@example.test"}};
    await reload.click();
    await expect(page.getByRole("alert")).toContainText("Could not verify Google Ads");
    await expect(page.locator("body")).not.toContainText("private@example.test");
    await expect(section).toHaveCount(0);
    body={status:"unconfigured",report:null};
    await reload.click();
    await expect(reload).toHaveCount(0);
    await expect(cards(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });
  test("Google Ads delivery polls QC at five minutes, tracks New York midnight and clears on role change",async({page})=>{
    const report=syntheticGoogle();
    let reply:ReturnType<Snapshot>={body:{status:"ready",report}};
    const f=await fixture(page,{ads:true,cockpit:"finance",google:()=>reply,polling:true});
    const section=googlePanel(page);
    await expect(section).toContainText("provisional");
    reply={body:{status:"ready",report:{...report,provisional:null}}};
    await page.clock.fastForward(301000);
    await expect.poll(()=>f.googleReads.length).toBe(2);
    await expect(section).not.toContainText("provisional");
    await page.clock.setSystemTime(new Date("2026-12-29T05:01:00Z"));
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect.poll(()=>f.googleReads.length).toBeGreaterThanOrEqual(3);
    await expect(section).toContainText("1 day behind");
    reply={body:{},status:403};
    await page.evaluate(()=>(window as unknown as {changeActor:(v:object)=>void}).changeActor({id:"staff-b",role:"loan_exec"}));
    await expect.poll(()=>f.googleReads.at(-1)?.actor).toBe("staff-b");
    await expect(section).toHaveCount(0);
    await expect(cards(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });
  test("Opt-in Search visits stay separate from file costs and follow staff access, scope and dates", async ({page},info)=>{
    const row = {content:"core_en",page:"direct",locale:"en",device:"wide",campaign_id:"90071992547409931234",
      ad_group_id:"456",ad_id:"90071992547409930009",visits:48,apply:28,amount:36,init:17,contact:null};
    const data = {
      period:{date_from:"2026-12-01",date_to:"2026-12-28",timezone:"America/New_York",
        starts_at:"2026-12-01T05:00:00Z",ends_before:"2026-12-29T05:00:00Z"},
      minimum:5,groups_hidden:false,rows:[row,{...row,content:"core_es",page:"loan_basics",
        locale:"es",device:"compact",ad_id:null,visits:30,apply:20,amount:15,init:5,contact:5}],
    };
    let reply:{body:unknown;status?:number}={body:data};
    const f=await fixture(page,{ads:true,partner:true,cockpit:"finance",search:()=>reply});
    const panel=page.getByRole("region",{name:"Anonymous Search visits"});
    const cost=page.getByRole("group",{name:"Search cost per verified contact"});
    const source=page.getByLabel("Acquisition source");
    await expect(panel).toContainText("Spanish campaign");
    await expect(panel).toContainText("Visits before this report launched are unavailable");
    await expect(panel).toContainText("Hidden");
    await expect(panel).not.toContainText("$");
    await expect(cost).toHaveCount(0);
    expect(f.searchReads).toEqual([{path:"/api/v1/admin/ai-underwriter-leads/ultraflex-search",actor:"staff-a",
      params:{date_from:"2026-12-01",date_to:"2026-12-28",timezone:"America/New_York"}}]);
    await panel.getByText("Source labels").first().click();
    await expect(panel).toContainText(row.ad_id);
    for(const theme of ["0","1"]){
      await page.locator("#root").evaluate((e,t)=>{
        e.classList.add("app");e.style.display="block";e.style.height="auto";e.dataset.dark=t;
      },theme);
      await checkWidth(page);
      expect(await panel.locator("dt,dd").evaluateAll(labels=>labels.every(el=>el.scrollWidth <= el.clientWidth + 1))).toBe(true);
      await panel.screenshot({path:info.outputPath("search-visits-"+theme+".png")});
    }
    await source.selectOption("google_pmax");
    await expect(panel).toHaveCount(0);
    await source.selectOption("google_search");
    await expect(cost).toContainText("Unavailable");
    data.period.date_to="2026-12-27";
    data.period.ends_before="2026-12-28T05:00:00Z";
    await page.getByRole("button",{name:"Through yesterday"}).click();
    await expect(cost).toContainText("$");
    await expect(panel).toContainText("Spanish campaign");
    expect(f.searchReads.at(-1)?.params.date_to).toBe("2026-12-27");
    const refresh=page.getByRole("button",{name:"Refresh acquisition report"});
    reply={body:{...data,rows:[],groups_hidden:true}};
    await refresh.click();
    await expect(panel).toContainText("Small groups are hidden");
    reply={body:{...data,rows:[{...row,ad_id:"private@example.test"}]}};
    await refresh.click();
    await expect(panel.getByRole("alert")).toContainText("Could not verify");
    await expect(panel).not.toContainText("private@example.test");
    await expect(panel).not.toContainText(row.ad_id);
    reply={body:{},status:403};
    await page.evaluate(() => (window as unknown as {changeActor:(v:object)=>void}).changeActor({id:"staff-b",role:"loan_exec"}));
    await expect.poll(()=>f.searchReads.at(-1)?.actor).toBe("staff-b");
    await expect(panel).toHaveCount(0);
    await expect(cards(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });
  test("Expired Search visits never query or truncate retained application reporting",async({page})=>{
    const f=await fixture(page,{ads:true,cockpit:"noFeed"});
    const panel=page.getByRole("region",{name:"Anonymous Search visits"});
    await expect.poll(()=>f.searchReads.length).toBe(1);
    await expect(panel).toHaveCount(0);
    await page.getByLabel("Overview reporting period").selectOption("custom");
    await page.getByLabel("Overview from date").fill("2025-12-27");
    await page.getByLabel("Overview through date").fill("2025-12-28");
    await page.getByRole("button",{name:"Apply",exact:true}).click();
    await expect(panel).toContainText("last 366 calendar days");
    await expect(cards(page)).toBeVisible();
    expect(f.reads.at(-1)?.params).toMatchObject({date_from:"2025-12-27",date_to:"2025-12-28"});
    await page.getByRole("button",{name:"Refresh acquisition report"}).click();
    await expect(panel).toContainText("unavailable");
    expect(f.searchReads).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
  const metaPanel = (page: Page) => page.getByRole("region", { name: "Meta account spend" });
  const metaDays = Array.from({ length: 12 }, (_, i) => ({
    day: "2026-12-" + String(i + 1).padStart(2, "0"),
    spend_cents: [400, 1000, 0, 425, 450, 750, 100, 1400, 2200, 400, 825, 1800][i],
  }));
  const metaReport = {
    source: "meta_api", recorded_at: "2026-12-13T14:35:00Z", date_from: "2026-12-01", date_to: "2026-12-12",
    spend_cents: metaDays.reduce((sum, row) => sum + row.spend_cents, 0), clicks: 204, impressions: 10980,
    days: metaDays,
    campaigns: [
      { campaign_id: "90071992547409999", label: null, spend_cents: 7650 },
      { campaign_id: "90071992547409990", label: null, spend_cents: 2100 },
    ],
  };
  const synced = { automation: "scheduled", error: null, last_attempt_at: "2026-12-13T14:30:00Z", report: metaReport };
  async function bothThemes(page: Page, info: import("@playwright/test").TestInfo, scenario: string) {
    for (const t of ["0","1"]) {
      await page.locator("#root").evaluate((e, theme) => {
        e.classList.add("app"); e.style.display = "block"; e.style.height = "auto"; e.dataset.dark = theme;
        document.body.style.background = getComputedStyle(e).backgroundColor;
      }, t);
      await checkWidth(page);
      await expect.poll(() => metaPanel(page).evaluate(n => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath("meta-" + scenario + (t === "1" ? "-obsidian" : "-light") + ".png") });
    }
  }

  test("Meta account delivery has a separate window, keyboard daily chart and campaign amounts", async ({page}, info) => {
    const f = await fixture(page, { ads: true, cockpit: "noFeed", partner: true, meta: () => ({ body: synced }) });
    const section = metaPanel(page);
    await expect(section).toContainText("Meta-reported spend");
    await expect(section).toContainText("Verified daily delivery from Meta");
    await expect(section).toContainText("Dec 1 – Dec 12, 2026 ET");
    await expect(section).toContainText("204 clicks (all)");
    await expect(section).toContainText("10,980 impressions");
    await expect(section).toContainText("Daily refresh scheduled");
    await expect(cards(page)).toBeVisible();
    await bothThemes(page, info, "daily");
    await section.getByLabel("Meta chart period").selectOption("7");
    await expect(section).toContainText("Chart · Dec 6 – Dec 12, 2026 ET");
    const point = section.getByRole("slider", { name: "Meta daily spend" });
    await point.focus();
    await point.press("Home");
    await expect(point).toHaveAttribute("aria-valuetext", "Dec 6, 2026 · $7.50");
    await point.press("Escape");
    await page.getByLabel("Acquisition source").selectOption("google_search");
    await page.getByRole("button", {name:"Delivery", exact:true}).click();
    await expect(cards(page)).toContainText("Unavailable");
    await expect(section).toContainText("$97.50");
    await section.getByText("Campaign breakdown (2)").press("Enter");
    await expect(section.getByRole("table", { name: "Meta spend by campaign" })).toContainText("90071992547409999");
    await section.getByText("Daily amounts (12)").click();
    await expect(section.getByRole("table", { name: "Meta daily amounts" }).locator("tbody tr")).toHaveCount(12);
    await expect(section.getByRole("table", { name:"Meta daily amounts" })).toContainText("$0.00");
    await checkWidth(page);
    expect(f.metaReads).toEqual([{ path:"/api/v1/admin/ai-underwriter-leads/meta-spend", params:{}, actor:"staff-a" }]);
    await page.evaluate(() => (window as unknown as {changeActor:(v:object)=>void}).changeActor({role:"broker"}));
    await expect(section).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test("Meta Ads Manager observations keep partial metrics unknown and distinguish API state from coverage", async ({page}, info) => {
    const combined = { ...metaReport, source: "ads_manager", ads_manager_from: "2026-12-11",
      clicks: null, impressions: null, recorded_at: "2026-12-28T14:00:00Z" };
    let body: unknown = { report: combined, automation: "unconfigured", error: null, last_attempt_at: null };
    const f = await fixture(page, { ads: true, cockpit: "noFeed", meta: () => ({ body }) });
    const section = metaPanel(page);
    await expect(section).toContainText("Verified export + Ads Manager");
    await expect(section).toContainText("Through Dec 12, 2026 · 15 days behind");
    await expect(section).toContainText("Ads Manager from Dec 11, 2026");
    await expect(section).toContainText("API refresh off");
    await expect(section).toContainText("Clicks unavailable");
    await expect(section).toContainText("Impressions unavailable");
    await expect(section).not.toContainText("Daily refresh scheduled");
    await expect(section).toContainText("$97.50");
    await expect(cards(page)).not.toContainText("$97.50");
    await bothThemes(page, info, "manager");
    const reload = section.getByRole("button", { name: "Reload Meta report" });
    body = { ...synced, automation: "attention", error: "authorization", report: { ...combined, clicks: 0 } };
    await reload.click();
    await expect(section).toContainText("API refresh needs attention");
    await expect(section).toContainText("0 clicks (all)");
    await expect(section).toContainText("Impressions unavailable");
    body = { ...synced, report: { ...combined, ads_manager_from: combined.date_from, impressions: 123 } };
    await reload.click();
    await expect(section).toContainText("Ads Manager daily totals");
    await expect(section).not.toContainText("Verified export");
    await expect(section).toContainText("123 impressions");
    await expect(section).toContainText("Clicks unavailable");
    await expect(section).toContainText("API refresh scheduled");
    body = { ...synced, report: { ...combined, ads_manager_from: "2027-01-01" } };
    await reload.click();
    await expect(section.getByRole("alert")).toContainText("Could not verify");
    expect(f.errors).toEqual([]);
  });

  test("Meta period totals never imply daily amounts, clicks or matched product costs", async ({page}, info) => {
    const periodReport = { ...metaReport, source: "reported", clicks: null, impressions: null, days: [],
      campaigns: ["Prior campaign", "Awareness", "Retargeting", "Follower acquisition"].map((label,i) =>
        ({ label, campaign_id: null, spend_cents:[6130,2230,990,400][i] })) };
    const f = await fixture(page, { ads: true, cockpit: "noFeed", meta: () => ({
      body: { report: periodReport, automation: "unconfigured", last_attempt_at: null, error: null },
    }) });
    const section = metaPanel(page);
    await expect(section).toContainText("Reported totals · Ad rows pending verification");
    await expect(section).toContainText("62.9% of spend");
    await expect(section).toContainText("Daily refresh awaits a read-only Meta connection");
    await expect(section).not.toContainText("impressions");
    await expect(section).not.toContainText("clicks");
    await expect(section.getByRole("slider")).toHaveCount(0);
    await expect(section.getByRole("combobox")).toHaveCount(0);
    await expect(cards(page)).toBeVisible();
    await bothThemes(page, info, "summary");
    await section.getByText("Campaign breakdown (4)").click();
    await expect(section).toContainText("Follower acquisition");
    await expect(section).toContainText("$61.30");
    await expect(section.getByRole("table")).toHaveCount(1);
    await bothThemes(page, info, "campaigns");
    await page.getByRole("button", {name:"EZ Term", exact:true}).click();
    await expect(section).toContainText("$97.50");
    await expect(cards(page)).not.toContainText("$97.50");
    expect(f.metaReads).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });

  test("Meta sparse delivery, failed sync and private response guards preserve other reports", async ({page}) => {
    let reply: {body: unknown; status?: number} = { body: { ...synced, error:"authorization", automation:"attention",
      report: { ...metaReport, days:metaDays.filter(item => item.spend_cents !== 0) } } };
    const f = await fixture(page, { ads: true, cockpit: "normal", meta: () => reply });
    const section = metaPanel(page);
    await expect(section).toContainText("11 of 12 dates reported");
    await expect(section).toContainText("Check read-only Meta access");
    await expect(section).toContainText("$97.50");
    await expect(section.getByRole("slider")).toHaveCount(0);
    await section.getByText("Campaign breakdown (2)").click();
    await section.getByText("Daily amounts (11)").click();
    await expect(section.getByRole("table", { name:"Meta daily amounts" })).not.toContainText("$0.00");
    reply = { body: { ...synced, report: null } };
    await section.getByRole("button", { name:"Reload Meta report" }).click();
    await expect(section).toContainText("No spend report available yet");
    await expect(section).not.toContainText("$");
    reply = { body: { ...synced, email:"private@example.test" } };
    await section.getByRole("button", { name:"Reload Meta report" }).click();
    await expect(section.getByRole("alert")).toContainText("Could not verify");
    await expect(section).not.toContainText("private@example.test");
    await expect(section).not.toContainText("$97.50");
    reply = { body: {}, status:403 };
    await page.evaluate(() => (window as unknown as {changeActor:(v:object)=>void}).changeActor({id:"staff-b",role:"loan_exec"}));
    await expect.poll(() => f.metaReads.at(-1)?.actor).toBe("staff-b");
    await expect(section).toHaveCount(0);
    await expect(cards(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });
  test("Spanish campaign rows keep matched counts, costs and IDs separate from totals",async({page},info)=>{
    const f=await fixture(page,{ads:true,cockpit:"spanish"});
    const click=(name:string)=>page.getByRole("button",{name,exact:true}).click();
    await click("Campaigns");
    const language=page.getByLabel("Ad language");
    const table=page.getByRole("table",{name:"Campaigns performance"});
    const totals=await cards(page).innerText();
    await language.selectOption("Spanish");
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await expect(table).toContainText("Google Search · Spanish search");
    await expect(table).toContainText("Facebook · Spanish image A");
    await expect(table).toContainText("Instagram · Spanish image A");
    expect(await cards(page).innerText()).toBe(totals);
    await click("Costs");
    await expect(language).toHaveValue("Spanish");
    await expect(table).toContainText("Unavailable");
    await expect(page.getByText(/Cost per eligible application is unavailable/)).toBeVisible();
    await click("Through yesterday");
    await click("Campaigns");
    await language.selectOption("Spanish");
    await expect(table).toContainText("$14.00");
    await expect(table.getByText("Application starts · 1,567")).toBeVisible();
    await expect(table).toContainText(/Submissions · [1-9]/);
    await expect(table).toContainText(/Funded deals · [1-9]/);
    await checkWidth(page);
    await page.getByRole("region",{name:"Acquisition breakdown"}).screenshot({path:info.outputPath("spanish-costs.png")});
    await click("Ad IDs");
    await expect(language).toHaveValue("Spanish");
    await page.getByRole("button",{name:/Ad 90071992547409931/}).click();
    const drawer=page.getByRole("dialog");
    await expect(drawer).toContainText("ultraflex_es / image_a");
    await expect(drawer).toContainText("Ad set ID");
    await expect(drawer).toContainText("90071992547409931");
    await page.keyboard.press("Escape");
    await language.selectOption("English");
    const ads=page.getByRole("table",{name:"Ad IDs performance"});
    await expect(ads.locator("tbody tr")).toHaveCount(1);
    await expect(ads).toContainText("English asset");
    await language.selectOption("Unknown");
    await expect(page.getByText("No matching visible groups.")).toBeVisible();
    await click("Offer visits");
    await click("Campaigns");
    await expect(language).toHaveCount(0);
    await expect(table).not.toContainText("Spanish");
    expect(f.reads.every(r=>!r.params.language&&!r.params.campaign_language)).toBe(true);
    expect(f.errors).toEqual([]);
  });
  test("Delivery, fees and ROAS use closed dates and the selected source",async({page},info)=>{
    const f=await fixture(page,{ads:true,cockpit:"finance"});
    const group=page.getByRole("group",{name:"Card group"});
    const choose=(name:string)=>group.getByRole("button",{name,exact:true}).click();
    await choose("Delivery");
    await expect(cards(page)).toContainText("Unavailable");
    await page.getByRole("button",{name:"Through yesterday"}).click();
    await expect(cards(page)).toContainText("$1.75");
    expect(f.reads.at(-1)?.params).toMatchObject({financials:"true",date_to:"2026-12-27",source:"all"});
    await choose("Costs");
    await expect(cards(page)).toContainText("Unavailable");
    await page.getByLabel("Acquisition source").selectOption("google_search");
    await expect(cards(page)).toContainText("$14.00");
    for(const theme of ["0","1"]){
      await page.locator("#root").evaluate((e,t)=>{
        e.classList.add("app"); e.style.display="block"; e.style.height="auto"; e.dataset.dark=t;
        document.body.style.background=getComputedStyle(e).backgroundColor;
      },theme);
      for(const panel of ["Delivery","Costs","Revenue"]){
        await choose(panel);
        if(panel==="Revenue"){
          await expect(cards(page)).toContainText("×");
          await cards(page).getByRole("button",{name:/Collected fees/}).click();
          await expect(page.getByRole("slider",{name:"Collected fees by period"})).toBeVisible();
        }
        await checkWidth(page);
        await page.screenshot({path:info.outputPath(panel+"-"+theme+".png"),fullPage:true});
      }
    }
    await page.getByRole("button",{name:"Ad IDs",exact:true}).click();
    await page.getByRole("button",{name:/Ad 90071992547409930/}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toContainText("Cash ROAS");
    await expect(dialog).toContainText("$1.75");
    await page.keyboard.press("Escape");
    await page.locator("summary").filter({hasText:"Data coverage"}).click();
    await expect(page.getByText(/Google Search · exported/)).toBeVisible();
    await page.getByRole("button",{name:"Offer visits",exact:true}).click();
    await choose("Revenue");
    await expect(cards(page)).toContainText("Cash ROAS");
    await page.getByRole("button",{name:"EZ Term",exact:true}).click();
    await choose("Revenue");
    await expect(group.getByRole("button",{name:"Delivery"})).toHaveCount(0);
    await expect(cards(page)).not.toContainText("ROAS");
    expect(f.reads.every(r=>r.path.endsWith("/acquisition")&&r.params.financials==="true")).toBe(true);
    expect(f.errors).toEqual([]);
  });
  test("An unconfigured ad feed never hides confirmed principal", async({page},info)=>{
    await fixture(page,{ads:true,cockpit:"noFeed"});
    await page.getByRole("button",{name:"Delivery",exact:true}).click();
    await expect(page.getByText("No reviewed ad export connected").first()).toBeVisible();
    await expect(cards(page)).not.toContainText("$0");
    await page.screenshot({path:info.outputPath("no-export.png"),fullPage:true});
    await page.getByRole("button",{name:"Revenue",exact:true}).click();
    await expect(cards(page)).toContainText("$");
    await expect(cards(page)).toContainText("Unavailable");
    await checkWidth(page);
    await page.evaluate(()=>(window as unknown as {changeActor:(v:object)=>void}).changeActor({can_access_funding:false}));
    await expect(page.getByRole("alert")).toContainText("Only authorized staff");
    await expect(cards(page)).toHaveCount(0);
  });
  test("Staff Ads page under both themes with scoped drilldown", async ({ page }, info) => {
    const f = await fixture(page,{ads:true,partner:true,cockpit:"normal"});
    await expect(cards(page)).toBeVisible();
    await expect(page.getByText("UltraFlex files by start date")).toBeVisible();
    for (const dark of ["0","1"]) {
      await page.locator("#root").evaluate((e, theme) => {
        e.classList.add("app"); e.style.display = "block"; e.style.height = "auto"; e.dataset.dark = theme;
        document.body.style.background=getComputedStyle(e).backgroundColor;
      }, dark);
      await checkWidth(page);
      await page.screenshot({path: info.outputPath("ads-" + dark + ".png"), fullPage: true });
    }
    await cards(page).getByRole("button",{name:/Submissions/}).click();
    const cursor=page.getByRole("slider",{name:"Submissions by period"});
    await cursor.focus();await cursor.press("Home");await cursor.press("ArrowRight");
    await expect(cursor).toHaveAttribute("aria-valuetext",/Dec 2 .*Nov 4/);
    await cursor.press("Escape");
    await page.getByText("View data table").click();
    await expect(page.getByRole("table",{name:"Submissions"}).locator("tbody tr")).toHaveCount(28);
    await checkWidth(page);
    await page.getByText("View data table").click();
    await page.getByRole("button",{name:"Campaigns",exact:true}).click();
    await expect(page.getByRole("table",{name:"Campaigns performance"})).toContainText("UltraFlex Search");
    await page.getByRole("button",{name:"Ad IDs",exact:true}).click();
    await page.getByRole("searchbox").fill("9007199254740993");
    await expect(page.getByText("No matching groups.")).toBeVisible();
    await page.getByRole("searchbox").fill(" 6004 ");
    await expect(page.getByRole("table",{name:"Ad IDs performance"}).locator("tbody tr")).toHaveCount(2);
    await page.getByRole("searchbox").fill("UltraFlex Search");
    await expect(page.getByRole("table",{name:"Ad IDs performance"}).locator("tbody tr")).toHaveCount(1);
    await page.getByRole("searchbox").fill("90071992547409930");
    await page.getByRole("button",{name:/Ad 90071992547409930/}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toContainText("Ad group ID");
    await expect(dialog).toContainText("90071992547409930");
    await page.screenshot({path:info.outputPath("drill.png")});
    await dialog.getByRole("button",{name:"Filter report to Google Search"}).click();
    await expect(page.getByRole("combobox",{name:"Acquisition source"})).toHaveValue("google_search");
    await expect(cards(page)).toBeVisible();
    await expect(page.getByRole("table",{name:"Sources performance"}).locator("tbody tr")).toHaveCount(1);
    expect(f.reads.at(-1)?.params).toMatchObject({source:"google_search",product:"ultraflex",compare:"true",date_from:"2026-12-01"});
    expect(f.reads.every(r=>r.path.endsWith("/acquisition")&&!r.params.partner_user_id&&!r.params.q)).toBe(true);
    expect(f.errors).toEqual([]);
  });
  test("Date comparison, weekly bins, export boundaries and product handoff",async({page},info)=>{
    const f=await fixture(page,{ads:true,cockpit:"normal"});
    await page.getByLabel("Trend interval").selectOption("week");
    await expect(page.getByRole("heading",{name:"7-day trend"})).toBeVisible();
    await page.getByLabel("Compare prior period").uncheck();
    await expect(cards(page)).toBeVisible();
    await expect(cards(page)).not.toContainText("vs prior");
    await page.getByRole("button",{name:"Export trend"}).click();
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Download CSV"}).click();
    const csv=await readFile(await (await download).path(),"utf8");
    expect(csv.trim().split("\n")).toHaveLength(5);
    expect(csv).not.toMatch(/prior|900719|email|id,|example.test/);
    await page.getByLabel("Overview reporting period").selectOption("last_60");
    await expect(cards(page)).toBeVisible();
    await page.getByRole("button",{name:"Offer visits",exact:true}).click();
    await page.getByRole("button",{name:"Costs",exact:true}).click();
    await expect(cards(page)).toContainText("$14.00");
    await checkWidth(page);
    await page.locator("summary").filter({hasText:"Data coverage"}).click();
    await page.getByRole("button",{name:/CPLUnavailable|CPL Unavailable/}).click();
    await expect(page.getByText(/Requires a defined lead/)).toBeVisible();
    await page.screenshot({path:info.outputPath("spend.png"),fullPage:true});
    await page.getByRole("button",{name:"EZ Term",exact:true}).click();
    await expect(cards(page)).toContainText("Verified saves");
    await expect(page.getByLabel("Acquisition source")).toHaveCount(0);
    await page.getByRole("button",{name:"Playbook",exact:true}).click();
    await expect(cards(page)).toContainText("Signups");
    await page.getByLabel("Overview reporting period").selectOption("custom");
    await page.getByLabel("Overview from date").fill("2026-11-01");
    await page.getByLabel("Overview through date").fill("2026-11-02");
    await page.getByRole("button",{name:"Apply",exact:true}).click();
    await expect(cards(page)).toBeVisible();
    expect(f.reads.at(-1)?.params).toMatchObject({date_from:"2026-11-01",date_to:"2026-11-02",compare:"false",product:"playbook"});
    await page.evaluate(()=>(window as unknown as {changeActor:(v:object)=>void}).changeActor({role:"broker"}));
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole("alert")).toContainText("Only authorized staff");
    expect(f.errors).toEqual([]);
  });
  for (const mode of ["empty","small","missing","malformed","private","denied"] as const) test(mode+" never reveals suppressed numbers or private labels",async({page})=>{
    const f=await fixture(page,{ads:true,cockpit:mode});
    if(mode==="empty") await expect(page.getByRole("status")).toContainText("No recorded activity");
    else if(mode==="small") {
      await expect(cards(page)).toContainText("Hidden");
      await expect(page.getByRole("button",{name:"Export trend"})).toBeDisabled();
    } else if(mode==="missing"){
      await page.getByRole("button",{name:"Offer visits",exact:true}).click();
      await expect(cards(page)).toContainText("Unavailable");
    } else {
      await expect(page.getByRole("alert")).toContainText("Could not verify");
      await expect(page.getByRole("region",{name:"Campaigns"})).toHaveCount(0);
      await expect(cards(page)).toHaveCount(0);
    }
    await expect(page.locator("body")).not.toContainText("@example.test");
    expect(f.reads.every(r=>r.path.endsWith("/acquisition"))).toBe(true);
    expect(f.errors).toEqual([]);
  });
});

test.describe("Ads campaign cohorts", () => {
  const campaigns = (page: Page) => page.getByRole("region", { name: "Campaigns", exact: true });
  const google = (page: Page) => campaigns(page).getByRole("region", { name: "Google Performance Max", exact: true });
  const search = (page: Page) => campaigns(page).getByRole("region", { name: "Google Search", exact: true });
  const meta = (page: Page) => campaigns(page).getByRole("region", { name: "Meta · Paid social", exact: true });

  test("separates Google milestones from Meta and follows New York file creation dates", async ({ page }, info) => {
    const f = await fixture(page, { ads: true, campaigns: "mixed" });
    await expect(page.getByRole("table", { name: "AI intake files" })).toHaveCount(0);
    const report = google(page);
    await expect(report).toContainText("UltraFlex");
    await expect(report).toContainText("ultraflex_pmax / asset_en");
    await expect(campaigns(page)).toContainText("Files created Dec 1, 2026 – Dec 5, 2026 · New York dates");
    await expect(campaigns(page)).toContainText("cannot verify ad clicks or identify unique people.");
    await expect(report.locator("dt")).toHaveText(["Tagged files", "Staged starts", "Applications received", "Funding confirmations"]);
    await expect(report.locator("dd")).toHaveText(["8", "7", "4", "1"]);
    await expect(report).not.toContainText("video_a");
    await expect(meta(page)).not.toContainText("asset_en");
    await expect(meta(page)).toContainText("underwriting_secrets / earnings_gap");
    await expect(meta(page).getByRole("article").first().locator("dd")).toHaveText(["4", "2", "0", "1", "1"]);
    await expect(meta(page)).toContainText("ultraflex_retarget / video_a");
    await expect(meta(page).getByRole("article").last().locator("dd")).toHaveText(["0", "0", "5", "3", "1"]);
    await report.scrollIntoViewIfNeeded();
    expect(await report.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await report.screenshot({ path: info.outputPath("google-cohort.png") });
    await page.getByRole("combobox", { name: "Overview reporting period" }).selectOption("last_30");
    await expect(report.locator("dd")).toHaveText(["16", "14", "8", "2"]);
    await expect(campaigns(page)).toContainText("Files created Nov 6, 2026 – Dec 5, 2026");
    expect(reportReads(f).at(-1)?.params).toMatchObject({ date_from: "2026-11-06", date_to: "2026-12-05", timezone: "America/New_York" });
    await page.evaluate(() => (window as unknown as { changeActor: (change: object) => void }).changeActor({ role: "broker" }));
    await expect(campaigns(page)).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test("Google Search reports distinct counts and respects the selected period", async ({ page }, info) => {
    const f = await fixture(page, { ads: true, campaigns: "mixed" });
    const report = search(page);
    await expect(report).toContainText("ultraflex_search / core_en");
    await expect(campaigns(page)).toContainText("Files created Dec 1, 2026 – Dec 5, 2026 · New York dates");
    await expect(report.locator("dt")).toHaveText(["Tagged files", "Staged starts", "Applications received", "Funding confirmations"]);
    await expect(report.locator("dd")).toHaveText(["3", "2", "1", "0"]);
    await expect(report).not.toContainText("asset_en");
    await expect(report).not.toContainText("video_a");
    await expect(google(page)).not.toContainText("core_en");
    await expect(meta(page)).not.toContainText("core_en");
    await report.scrollIntoViewIfNeeded();
    expect(await report.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await report.screenshot({ path: info.outputPath("google-search.png") });
    await page.getByRole("combobox", { name: "Overview reporting period" }).selectOption("last_30");
    await expect(report.locator("dd")).toHaveText(["6", "4", "2", "0"]);
    await expect(campaigns(page)).toContainText("Files created Nov 6, 2026 – Dec 5, 2026");
    expect(reportReads(f).at(-1)?.params).toMatchObject({ date_from: "2026-11-06", date_to: "2026-12-05", timezone: "America/New_York" });
    expect(f.errors).toEqual([]);
  });

  test("a Performance Max-only response omits Google Search until supported", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "pmax" });
    await expect(google(page)).toContainText("ultraflex_pmax / asset_en");
    await expect(search(page)).toHaveCount(0);
  });

  test("Google Search results can coexist with empty Performance Max results", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "search" });
    await expect(google(page)).toContainText("No tagged files for this period.");
    await expect(search(page).locator("dd")).toHaveText(["3", "2", "1", "0"]);
  });

  test("a Performance Max row in Google Search is rejected before display", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "mislabelled" });
    await expect(campaigns(page).getByRole("alert")).toContainText("Campaigns could not refresh.");
    await expect(search(page)).toHaveCount(0);
    await expect(google(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry campaigns" })).toBeVisible();
  });

  test("a Meta-only backend does not imply zero Google activity", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "meta" });
    await expect(meta(page)).toContainText("ultraflex_retarget / video_a");
    await expect(google(page)).toHaveCount(0);
    await expect(campaigns(page)).not.toContainText("Google");
  });

  test("an explicit empty cohort leaves all untagged files unattributed", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "empty" });
    await expect(page.getByRole("table", { name: "AI intake files" })).toHaveCount(0);
    await expect(meta(page)).toContainText("No tagged files for this period.");
    await expect(google(page)).toContainText("No tagged files for this period.");
    await expect(search(page)).toContainText("No tagged files for this period.");
    await expect(search(page).locator("dd")).toHaveCount(0);
    await expect(google(page).locator("dd")).toHaveCount(0);
  });

  test("an invalid Google tuple never reaches the Ads view", async ({ page }) => {
    await fixture(page, { ads: true, campaigns: "invalid" });
    await expect(campaigns(page).getByRole("alert")).toContainText("Campaigns could not refresh.");
    await expect(google(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("unknown@example.test");
    await expect(page.getByRole("button", { name: "Retry campaigns" })).toBeVisible();
  });
});
