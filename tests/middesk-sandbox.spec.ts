import { syntheticLinks } from "./fixtures/uccTracking";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { MiddeskBlockReason, MiddeskMonitoring, MiddeskMonitoringCheck, MiddeskReviewOptions, MiddeskRun } from "../src/lib/middeskSandbox";
import type { MiddeskProduct, MiddeskProductKey, MiddeskProductionRead, MiddeskProductionRun } from "../src/lib/middeskProduction";
import { isMiddeskProductionUcc } from "../src/lib/middeskProduction";
import { pdfFontCompatibility } from "./fixtures/pdfFontCompatibility";

// Real panel/styles/fetcher, isolated identities and fully intercepted requests.
// No Middesk endpoint, real application profile or credential is used.
const ORIGIN = "https://middesk-sandbox.test";
const PROFILE = "synthetic-profile-a", OTHER_PROFILE = "synthetic-profile-b";
const SECRET = "mk_test_synthetic_secret_must_never_render";
const OLD_ADDRESS = { address_line1: "223 Grand St.", city: "New York", state: "NY", postal_code: "10013" };
const NEW_ADDRESS = { address_line1: "423 Grand St.", city: "New York", state: "NY", postal_code: "10013" };
const PRODUCTION_BUSINESS = { legal_name: "Synthetic Live Pilot Company", address: NEW_ADDRESS };
const PRODUCTION_RUN = {
  id: "ee7ae824-940a-4243-a873-7063d1af1752",
  status: "pending",
  findings: [],
  report_available: false,
  created_at: "2026-12-09T18:00:00Z",
  updated_at: "2026-12-09T18:00:00Z",
} satisfies MiddeskProductionRun;
const COMPLETED_VERIFY = {
  ...PRODUCTION_RUN,
  status: "complete",
  report_available: true,
  provider_business_id: "2c40d432-8143-41cc-a625-020185effdad",
  findings: [{ category: "registration", status: "match", label: "Business registration" }],
  details: {
    name: "Synthetic Cabinetry LLC",
    website: "https://synthetic-cabinetry.example.test",
    addresses: [{ line1: NEW_ADDRESS.address_line1, city: NEW_ADDRESS.city, state: NEW_ADDRESS.state,
      postal_code: NEW_ADDRESS.postal_code, deliverable: true, source_types: ["registration", "lien"],
      lien_source_count: 1, lien_source_states: ["NY"], risk_rating: "Low", location_count: 1 }],
    formation: { entity_type: "llc", date: "2019-07-01", state: "NY", status: "active" },
    registrations: [{ name: "Synthetic Cabinetry LLC", state: "NY", jurisdiction: "New York", status: "active",
      sub_status: "Good standing", file_number: "SYNTH-REG-294" }],
    names: [{ name: "Synthetic Cabinetry Studio", type: "dba", source_types: ["registration"] }],
    people: [{ name: "Sam Sample", titles: ["Manager"], source_types: ["registration"] }],
    connections: [{ name: "Synthetic Cabinets Supply", confidence: 0.82, people: ["Sam Sample"], addresses: [], businesses: [] }],
    connections_count: 1,
    watchlist_hit_count: 0,
    checks: [{ category: "address", label: "Office address verified", sub_label: "Postal records match", status: "match" }],
  },
} satisfies MiddeskProductionRun;
const NOT_ORDERED_UCC = { status: "not_ordered", can_request: true, filing_count: null, filings: [] } satisfies NonNullable<MiddeskProductionRun["ucc"]>;
const PENDING_UCC = { status: "pending", can_request: false, filing_count: null, filings: [] } satisfies NonNullable<MiddeskProductionRun["ucc"]>;
const COMPLETE_UCC = {
  status: "complete", can_request: false, filing_count: 1,
  filings: [{
    filing_number: "SYNTH-UCC-569", status: "active", state: "NY", filing_date: "2023-02-01", lapse_date: "2028-02-01",
    secured_parties: ["Synthetic Equipment Finance"], collateral_type: "Equipment", document_count: 1,
  }],
} satisfies NonNullable<MiddeskProductionRun["ucc"]>;
const PRODUCT_LABELS = {
  web_analysis: "Web Analysis",
  industry_classification: "Industry Classification",
  tax_liens: "Business Federal & State Tax Lien Search",
  ucc_liens: "Business UCC Lien Search",
  litigations: "Business Litigation Search",
  bankruptcies: "Business Bankruptcy Search",
} satisfies Record<MiddeskProductKey, string>;
const productKeys = Object.keys(PRODUCT_LABELS) as MiddeskProductKey[];
const productStates = (overrides: Partial<Record<MiddeskProductKey, Partial<MiddeskProduct>>> = {}): MiddeskProduct[] =>
  productKeys.map(product => ({
    product, status: "not_ordered", can_request: true, count: null, records: [], ...overrides[product],
  }));
const newBusiness = {
  enabled: true, products_enabled: true, block_reason: null, business: PRODUCTION_BUSINESS, run: null,
} satisfies MiddeskProductionRead;
const linkedBusiness = {
  ...newBusiness, business: null, run: { ...COMPLETED_VERIFY, ucc: NOT_ORDERED_UCC, products: productStates() },
} satisfies MiddeskProductionRead;
const REVIEW_OPTIONS: MiddeskReviewOptions = {
  business_names: ["Synthetic Corporation", "Synthetic Repair LLC"],
  addresses: [OLD_ADDRESS, NEW_ADDRESS],
  eins: [{ value: "111111111", label: "Synthetic standard EIN" }, { value: "110000099", label: "Synthetic mismatch EIN" }],
  defaults: {
    corporation: { business_name: "Synthetic Corporation", address: OLD_ADDRESS, ein: "111111111" },
    ein_mismatch: { business_name: "Synthetic Corporation", address: OLD_ADDRESS, ein: "110000099" },
  },
};
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer, pdfjsRoot: string;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  pdfjsRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-middesk-panel-"));
  const hooks = `import{useSyncExternalStore}from'react';import{api}from'@/lib/api';
    const subscribe=fn=>{window.addEventListener('fixture-scope',fn);return()=>window.removeEventListener('fixture-scope',fn)};
    export const useCurrentUser=()=>{const scope=useSyncExternalStore(subscribe,()=>window.fixtureScope);return{authScope:scope,authReady:!!scope,data:{role:window.fixtureRole}}};
    export const useAuthedApi=()=>((path,opts={})=>api(path,{...opts,authToken:window.fixtureScope,retryDelaysMs:[]}));`;
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{MiddeskSandboxResearch}from'@/components/file/MiddeskSandboxResearch';import{MiddeskResearch}from'@/components/file/MiddeskProductionResearch';
      const params=new URLSearchParams(location.search);window.fixtureScope='synthetic-staff-a';window.fixtureRole=params.get('role')||'super_admin';
      window.fixtureChangeAccount=scope=>{window.fixtureScope=scope;window.dispatchEvent(new Event('fixture-scope'))};
      const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
      window.fixtureQueryIdle=()=>client.getQueryCache().getAll().every(query=>query.state.fetchStatus==='idle');
      function App(){const[profile,setProfile]=useState(params.has('unlinked')?null:'${PROFILE}');const[addressRefreshes,setAddressRefreshes]=useState(0);window.fixtureChangeProfile=setProfile;const Research=params.has('production')?MiddeskResearch:MiddeskSandboxResearch;
        const research=<Research profileId={profile} intakeId={params.get('intakeId')??undefined}
          onSaveBusiness={params.has('editBusiness')?window.fixtureSaveBusiness:undefined}
          onBusinessDetailsSaved={()=>setAddressRefreshes(count=>count+1)} fallback={params.has('fallback')?(notice)=><aside>{notice}<button>Open Financials</button></aside>:undefined}/>;
        // The real shell owns the scrollport. A height on .intake-file-body would hide the sticky-nav regression.
        if(params.has("filePage")) return <div className="app" style={{display:"block",paddingTop:56}}>
          <main className="content content--wide" style={{height:"calc(100dvh - 56px)",overflowY:"auto",overflowX:"hidden"}}>
            <div className="file-page"><div className="intake-file">
              <div className="intake-file-body context-collapsed">
                <main className="grid intake-file-primary"><div className="grid g12">{research}</div></main>
              </div>
            </div></div>
          </main>
        </div>;
        return <div className='app' data-dark={params.has('dark')?'1':undefined} style={{display:'block',minHeight:'100vh',padding:16}}>
          {research}<div data-testid='fixture-host' hidden>Synthetic underwriting host ready</div><output data-testid='fixture-contact-refreshes' hidden>{addressRefreshes}</output></div>}
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    external: ["node:module", "node:fs", "node:fs/promises", "node:url", "node:path", "@napi-rs/canvas"],
    plugins: [{ name: "synthetic-staff", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: () => unknown) => void }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "hooks", namespace: "synthetic" }));
      build.onLoad({ filter: /.*/, namespace: "synthetic" }, () => ({ contents: hooks, loader: "tsx", resolveDir: root }));
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "routing" }));
      build.onLoad({ filter: /.*/, namespace: "routing" }, () => ({
        contents: "export default function Link(props){return <a {...props}/>}", loader: "tsx", resolveDir: root,
      }));
    } }],
  });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([
    readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")).catch(() => Buffer.from("")),
    readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css")),
  ]);
});

const run = (id = "synthetic-run-a", status: MiddeskRun["status"] = "completed"): MiddeskRun => ({
  id, fixture: "corporation", include_ein: true, status, created_at: "2026-12-09T18:00:00Z", updated_at: "2026-12-09T18:01:00Z",
  findings: status === "completed" ? [{ key: "business", label: "Synthetic registration", status: "success", detail: "Synthetic company registration found." }] : [],
});
const monitoringCheck: MiddeskMonitoringCheck = {
  id: "synthetic-check-a", checked_at: "2027-01-09T18:00:00Z", trigger: "manual", status: "changed", error: null,
  changes: [
    { key: "registration", label: "Registration status", before: { status: "passed", detail: "Active" }, after: { status: "failed", detail: "Inactive" } },
    { key: "address", label: "Office address", before: null, after: { status: "observed", detail: "One new synthetic office" } },
    { key: "lien", label: "Lien reference", before: { status: "needs_review", detail: "Synthetic lien on file" }, after: null },
  ],
};
const monitoringState = (overrides: Partial<MiddeskMonitoring> = {}): MiddeskMonitoring => ({
  enabled: false, configured: false, can_check: true, run_id: "synthetic-run-a", last_run_at: "2026-12-09T18:00:00Z",
  last_checked_at: null, last_successful_check_at: null, next_check_at: null, check_in_progress: false, checks: [], ...overrides,
});

type Call = { method: string; path: string; actor: string; body: unknown };
type Options = { filePage?: boolean; role?: string; unlinked?: boolean; visible?: boolean | null | string; omitVisible?: boolean; otherProfileVisible?: boolean;
  enabled?: boolean; runs?: MiddeskRun[]; failRead?: boolean; readStatus?: number; failRun?: boolean; holdRun?: boolean; holdRead?: boolean; dark?: boolean; malformedRun?: boolean;
  conflictRun?: MiddeskRun; invalidPdf?: boolean; fallback?: boolean; blockReason?: MiddeskBlockReason; omitReviewOptions?: boolean; monitoring?: MiddeskMonitoring | null; conflictCheck?: boolean;
  production?: {
    tracking?: (method: string, path: string, body: unknown) => { body: unknown; status?: number };
    read?: MiddeskProductionRead; readStatus?: number; ambiguous?: boolean; rejectOnce?: boolean; savesAddress?: boolean;
    savesName?: boolean; orderResult?: MiddeskProductionRun; refreshResult?: MiddeskProductionRun;
    intakeId?: string; savedBusiness?: MiddeskProductionRead["business"]; accessError?: number;
  } };
const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;

async function fixture(page: Page, options: Options = {}) {
  const calls: Call[] = [], errors: string[] = [], unexpected: string[] = [];
  const state = { visible: options.visible === undefined ? true : options.visible, enabled: options.enabled ?? true, failRead: options.failRead ?? false, failRun: options.failRun ?? false,
    holdRun: options.holdRun ?? false, holdRead: options.holdRead ?? false, releaseRun: () => {}, releaseRead: () => {},
    settledReads: 0, settledRuns: 0, runs: options.runs ?? [], conflictRun: options.conflictRun, invalidPdf: options.invalidPdf ?? false,
    reviewOptions: options.omitReviewOptions ? undefined : REVIEW_OPTIONS, monitoring: options.monitoring, conflictCheck: options.conflictCheck ?? false,
    productionRun: options.production?.read?.run ?? null, rejectProductionOnce: options.production?.rejectOnce ?? false,
    accessGranted: false, businessSaves: [] as Record<string, string>[] };
  if (options.production?.savedBusiness) {
    await page.exposeFunction("fixtureSaveBusiness", (changes: Record<string, string>) => {
      state.businessSaves.push(changes);
    });
  }
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin !== ORIGIN) { unexpected.push(url.hostname); return route.abort("blockedbyclient"); }
    for (const [pathname, contentType, body] of [["/app.js", "text/javascript", script], ["/app.css", "text/css", css], ["/globals.css", "text/css", globals], ["/extras.css", "text/css", extras]] as const) {
      if (url.pathname === pathname) return route.fulfill({ contentType, body });
    }
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    if (url.pathname.startsWith("/pdfjs/")) {
      const relative = url.pathname.slice("/pdfjs/".length);
      const asset = relative === "pdf.worker.min.mjs" ? path.join(pdfjsRoot, "legacy/build/pdf.worker.min.mjs")
        : /^(wasm|standard_fonts|cmaps|iccs)\/[a-zA-Z0-9_.-]+$/.test(relative) ? path.join(pdfjsRoot, relative) : null;
      if (!asset) return json({ detail: "Unknown synthetic PDF.js asset" }, 404);
      const mime = relative.endsWith(".mjs") ? "text/javascript" : relative.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
      return route.fulfill({ contentType: mime, body: await readFile(asset) });
    }
    if (url.pathname.startsWith("/api/v1/application-profiles/synthetic-profile-a/middesk/production/ucc-tracking")) {
      const result = options.production?.tracking?.(request.method(), url.pathname, request.postDataJSON());
      if (result) return json(result.body, result.status);
      if (request.method() === "GET") return json({ run_id: null, debts: [], filings: [], planned_loans: [] });
    }
    const live = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/middesk\/production(?:\/runs(?:\/([^/]+)\/(refresh|report\.pdf|ucc|orders))?|\/(access))?$/);
    if (live && options.production) {
      const method = request.method();
      const body = method === "POST" && live[3] !== "refresh" ? request.postDataJSON() : null;
      calls.push({ method, path: url.pathname, actor: request.headers().authorization ?? "", body });
      const currentRead = () => ({
        enabled: true, block_reason: null,
        business: { ...PRODUCTION_BUSINESS, ein: SECRET, address: { ...NEW_ADDRESS, contact: SECRET } },
        ...options.production?.read,
        ...(state.accessGranted ? { enabled: true, block_reason: null, activation: undefined, intake_id: options.production?.intakeId } : {}),
        ...(state.businessSaves.length ? { business: options.production?.savedBusiness } : {}),
        run: state.productionRun,
      });
      if (method === "POST" && live[4] === "access") {
        if (options.production.accessError) return json({ detail: SECRET }, options.production.accessError);
        state.accessGranted = true;
        return json(currentRead());
      }
      if (method === "GET" && !live[3] && !live[4]) {
        if (options.production.readStatus) return json({ detail: SECRET }, options.production.readStatus);
        if (live[1] === OTHER_PROFILE) return json({ enabled: false, block_reason: "pilot_file_required", business: null, run: null });
        return json(currentRead());
      }
      if (method === "GET" && live[3] === "report.pdf" && live[2] === state.productionRun?.id && state.productionRun?.report_available) {
        return route.fulfill({ contentType: "application/pdf", body: pdfFontCompatibility });
      }
      const currentRun = state.productionRun;
      if (method === "POST" && live[3] === "orders" && currentRun && live[2] === currentRun.id) {
        if (!options.production.orderResult) return json({ detail: SECRET }, 503);
        state.productionRun = options.production.orderResult;
        return json(state.productionRun);
      }
      if (method === "POST" && live[3] === "ucc" && currentRun && live[2] === currentRun.id) {
        if (currentRun.ucc?.status !== "not_ordered" || !currentRun.ucc.can_request || body?.confirmed !== true) {
          return json({ detail: "The synthetic UCC request requires confirmation and one saved run." }, 409);
        }
        state.productionRun = { ...currentRun, ucc: PENDING_UCC };
        return json(state.productionRun);
      }
      if (method === "POST" && live[3] === "refresh" && currentRun && live[2] === currentRun.id) {
        state.productionRun = options.production.refreshResult ?? { ...currentRun, status: "complete", report_available: true,
          findings: currentRun.findings.length ? currentRun.findings : [{ category: "registration", status: "match", label: "State registration" }],
          ...(currentRun.ucc?.status === "pending" ? { ucc: COMPLETE_UCC } : {}),
        };
        return json(state.productionRun);
      }
      if (method === "POST" && !live[3]) {
        if (state.rejectProductionOnce) {
          state.rejectProductionOnce = false;
          return json({ detail: SECRET }, 503);
        }
        state.productionRun = options.production.ambiguous ? { ...PRODUCTION_RUN, status: "submission_unconfirmed" }
          : { ...PRODUCTION_RUN, suggested_products: body?.products ?? [] };
        return json({
          ...state.productionRun,
          ...(options.production.savesAddress ? { business_address_saved: true } : {}),
          ...(options.production.savesName ? { business_name_saved: true } : {}),
        });
      }
      unexpected.push(method + " " + url.pathname); return json({}, 405);
    }
    const match = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/middesk(?:\/runs(?:\/([^/]+)\/(refresh|report\.pdf))?|\/(monitoring(?:\/check)?))?$/);
    if (!match) { unexpected.push(`${request.method()} ${url.pathname}`); return json({ detail: "Unexpected synthetic request" }, 404); }
    const method = request.method(), profile = match[1], actor = request.headers().authorization ?? "";
    const body = (method === "PATCH" || (method === "POST" && !match[2])) ? request.postDataJSON() : null;
    calls.push({ method, path: url.pathname, actor, body });
    if (match[4]) {
      const monitor = state.monitoring;
      if (!monitor) return json({ detail: SECRET }, 404);
      if (method === "PATCH" && match[4] === "monitoring") {
        const payload = body as { enabled: boolean; run_id: string };
        state.monitoring = monitoringState({
          ...(payload.run_id === monitor.run_id ? monitor : {}),
          enabled: payload.enabled, configured: true, run_id: payload.run_id,
          next_check_at: payload.enabled ? "2027-01-09T18:00:00Z" : null,
        });
        return json(state.monitoring);
      }
      if (method === "POST" && match[4] === "monitoring/check") {
        if (state.conflictCheck) {
          state.conflictCheck = false;
          return json({ detail: SECRET }, 409);
        }
        state.monitoring = { ...monitor, last_checked_at: monitoringCheck.checked_at, last_successful_check_at: monitoringCheck.checked_at, checks: [monitoringCheck] };
        return json(state.monitoring);
      }
      unexpected.push(method + " " + url.pathname);
      return json({}, 405);
    }

    if (method === "GET" && match[3] === "report.pdf") {
      const report = state.runs.find(run => run.id === match[2] && run.report_available);
      if (!report || request.headers().accept !== "application/pdf") return json({ detail: SECRET }, 404);
      return route.fulfill({ contentType: "application/pdf", body: state.invalidPdf ? SECRET : pdfFontCompatibility });
    }
    if (method === "GET") {
      const records = profile === OTHER_PROFILE || actor === "Bearer synthetic-staff-b" ? [run("synthetic-other-run", "needs_review")] : [...state.runs];
      if (state.holdRead) { state.holdRead = false; await new Promise<void>(resolve => { state.releaseRead = resolve; }); }
      const visibility = profile === OTHER_PROFILE && options.otherProfileVisible !== undefined ? options.otherProfileVisible : state.visible;
      return json(state.failRead ? { detail: SECRET } : {
        ...(options.omitVisible ? {} : { visible: visibility }), enabled: state.enabled, disabled_reason: state.enabled ? null : SECRET,
        block_reason: options.blockReason, review_options: state.enabled && visibility === true ? state.reviewOptions : null, runs: records, monitoring: state.monitoring,
      }, state.failRead ? options.readStatus ?? 503 : 200)
        .catch(() => {}).finally(() => { state.settledReads++; });
    }
    if (method === "POST" && match[2]) {
      const result = run(match[2]); state.runs = [result, ...state.runs.filter(item => item.id !== result.id)]; return json(result);
    }
    if (method === "POST") {
      if (state.conflictRun) {
        state.runs = [state.conflictRun, ...state.runs];
        state.conflictRun = undefined;
        return json({ detail: SECRET }, 409);
      }
      if (state.holdRun) { state.holdRun = false; await new Promise<void>(resolve => { state.releaseRun = resolve; }); }
      const payload = body as { fixture: MiddeskRun["fixture"]; include_ein: boolean };
      const result = { ...run("synthetic-new-run", "pending"), fixture: payload.fixture, include_ein: payload.include_ein };
      if (!state.failRun) state.runs = [result, ...state.runs];
      return json(state.failRun ? { detail: SECRET } : options.malformedRun ? { error: SECRET } : result, state.failRun ? 503 : 200)
        .catch(() => {}).finally(() => { state.settledRuns++; });
    }
    unexpected.push(`${method} ${url.pathname}`); return json({}, 405);
  });
  const query = new URLSearchParams(); if (options.role) query.set("role", options.role); if (options.unlinked) query.set("unlinked", ""); if (options.dark) query.set("dark", ""); if (options.fallback) query.set("fallback", ""); if (options.production) query.set("production", "");
  if (options.filePage) query.set("filePage", "");
  if (options.production?.intakeId) query.set("intakeId", options.production.intakeId);
  if (options.production?.savedBusiness) query.set("editBusiness", "");
  await page.goto(`${ORIGIN}/?${query}`);
  return { calls, errors, unexpected, state };
}

const panel = (page: Page) => page.getByRole("region", { name: "Middesk sandbox research", exact: true });
const result = (page: Page) => page.getByRole("region", { name: "Synthetic research result", exact: true });
const start = (page: Page) => panel(page).getByRole("button", { name: "Review search", exact: true });
const review = (page: Page) => page.getByRole("dialog", { name: "Review Middesk sandbox search", exact: true });
const confirmRun = (page: Page) => review(page).getByRole("button", { name: "Confirm and run", exact: true });
const researchHeader = (page: Page) => page.locator(".panel-h").filter({ hasText: "Extended Research" });
const refreshReport = (page: Page) => researchHeader(page).getByRole("button", { name: "Refresh report status", exact: true });
const sandboxRefresh = (page: Page) => researchHeader(page).getByRole("button", { name: "Refresh sandbox result", exact: true });
const reportActions = (page: Page) => researchHeader(page).getByRole("button", { name: "Middesk report actions", exact: true });
const reportMenu = (page: Page) => page.getByRole("menu", { name: "Middesk report actions", exact: true });
const viewPdf = (page: Page) => reportMenu(page).getByRole("menuitem", { name: "View Middesk PDF", exact: true });
const pdfDialog = (page: Page) => page.getByRole("dialog", { name: "Middesk report", exact: true });
async function openPdf(page: Page) {
  await reportActions(page).click();
  await viewPdf(page).click();
  await expect(pdfDialog(page)).toBeVisible();
}
async function checkReportHeader(page: Page, refresh: Locator) {
  const actions = reportActions(page);
  for (const button of [refresh, actions]) {
    await expect(button).toHaveText("");
    await expect(button.locator("svg")).toBeVisible();
  }
  const left = (await refresh.boundingBox())!;
  const right = (await actions.boundingBox())!;
  const header = (await researchHeader(page).boundingBox())!;
  const title = (await researchHeader(page).getByRole("heading", { name: "Extended Research" }).boundingBox())!;
  expect(Math.abs(title.y + title.height / 2 - right.y - right.height / 2)).toBeLessThan(2);
  const gap = right.x - left.x - left.width;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(16);
  expect(Math.abs(left.y - right.y)).toBeLessThan(2);
  expect(Math.abs(header.x + header.width - right.x - right.width)).toBeLessThan(30);
}
const reportNavigation = (report: Locator) => report.getByRole("navigation", { name: "Report sections", exact: true });
const reportSection = (report: Locator, key: string) => report.locator(`[data-cockpit-section="${key}"]`);
async function jumpToSection(report: Locator, label: string, key: string) {
  const nav = reportNavigation(report);
  const action = nav.getByRole("button", { name: label, exact: true });
  if (key === "findings") await action.press("Enter");
  else await action.click();
  await expect(action).toHaveAttribute("aria-current", "location");
  await expect(nav.locator('[aria-current="location"]')).toHaveCount(1);
  await expect(reportSection(report, key)).toBeFocused();
  await expect(reportSection(report, key)).toBeInViewport();
  await expect(action).toBeInViewport();
}
const posts = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.method === "POST");
const clean = (f: Awaited<ReturnType<typeof fixture>>) => { expect(f.errors).toEqual([]); expect(f.unexpected).toEqual([]); };
async function ready(page: Page) { await expect(start(page)).toBeEnabled(); }
async function submitReviewedRun(page: Page) {
  await start(page).click();
  await expect(review(page)).toBeVisible();
  await confirmRun(page).click();
}
async function queryIdle(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { fixtureQueryIdle: () => boolean }).fixtureQueryIdle())).toBe(true);
}

test("availability reads do not start research and synthetic labels are explicit", async ({ page }) => {
  const f = await fixture(page); await ready(page);
  await expect(panel(page)).toContainText("predefined synthetic company fixtures");
  await expect(panel(page)).toContainText("No sandbox research has been run");
  expect(f.calls).toHaveLength(1); expect(posts(f)).toEqual([]); clean(f);
});

test("confirm sends only the fixture, EIN choice, reviewed search and idempotency UUID", async ({ page }) => {
  const f = await fixture(page); await ready(page); await submitReviewedRun(page);
  await expect(result(page)).toContainText("Pending");
  expect(posts(f)).toHaveLength(1);
  const body = posts(f)[0].body as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(["fixture", "include_ein", "request_id", "reviewed_search"]);
  expect(body.fixture).toBe("corporation"); expect(body.include_ein).toBe(true);
  expect(body.reviewed_search).toEqual(REVIEW_OPTIONS.defaults.corporation);
  expect(body.request_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  clean(f);
});

test("fixture and EIN controls are local until the explicit run action", async ({ page }) => {
  const f = await fixture(page); await ready(page);
  await panel(page).getByRole("combobox", { name: "Synthetic fixture" }).selectOption("ein_mismatch");
  await panel(page).getByRole("checkbox", { name: "Include synthetic EIN check" }).uncheck();
  expect(posts(f)).toEqual([]); await submitReviewedRun(page); await expect(result(page)).toContainText("EIN mismatch");
  expect(posts(f)[0].body).toMatchObject({ fixture: "ein_mismatch", include_ein: false, reviewed_search: { ein: null } }); clean(f);
});

test("opening the review, editing a choice, and closing with Escape or Cancel makes no POST", async ({ page }) => {
  const f = await fixture(page); await ready(page);
  await start(page).press("Enter");
  await expect(review(page)).toBeVisible();
  await review(page).getByRole("combobox", { name: "Business name", exact: true }).selectOption("Synthetic Repair LLC");
  await review(page).getByRole("textbox", { name: "Street address", exact: true }).press("Enter");
  await expect(review(page)).toBeVisible();
  expect(posts(f)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await expect(start(page)).toBeFocused();
  await start(page).click();
  await expect(review(page).getByRole("combobox", { name: "Business name", exact: true })).toHaveValue("Synthetic Corporation");
  await review(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(review(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]); clean(f);
});

test("the confirmed edited business name, whole address and EIN reach the approved payload", async ({ page }) => {
  const f = await fixture(page); await ready(page); await start(page).click();
  await review(page).getByRole("combobox", { name: "Business name", exact: true }).selectOption("Synthetic Repair LLC");
  const addresses = review(page).getByRole("combobox", { name: "Office address", exact: true });
  const edits = await addresses.getByRole("option", { name: /423 Grand St/ }).getAttribute("value");
  await addresses.selectOption(edits!);
  const eins = review(page).getByRole("combobox", { name: "EIN", exact: true });
  const selectedEin = await eins.getByRole("option", { name: /Synthetic mismatch EIN/ }).getAttribute("value");
  await eins.selectOption(selectedEin!);
  expect(posts(f)).toEqual([]);
  await confirmRun(page).click();
  await expect(result(page)).toContainText("Pending");
  await expect(result(page)).toContainText("Synthetic verification report");
  await expect(result(page)).toContainText("Starting scenario Corporation");
  expect(posts(f)).toHaveLength(1);
  expect(posts(f)[0].body).toMatchObject({ reviewed_search: { business_name: "Synthetic Repair LLC", address: NEW_ADDRESS, ein: "110000099" } });
  clean(f);
});

test("an invalid selection and Enter in the review cannot start research", async ({ page }) => {
  const f = await fixture(page); await ready(page); await start(page).click();
  const name = review(page).getByRole("combobox", { name: "Business name", exact: true });
  await name.evaluate(select => { (select as HTMLSelectElement).add(new Option("Unknown synthetic name", "not-in-catalogue")); });
  await name.selectOption("not-in-catalogue");
  await expect(confirmRun(page)).toBeDisabled();
  await review(page).getByRole("textbox", { name: "Street address", exact: true }).press("Enter");
  await expect(review(page)).toBeVisible();
  expect(posts(f)).toEqual([]); clean(f);
});

test("manual refresh updates a pending synthetic report without starting another run", async ({ page }) => {
  const f = await fixture(page, { runs: [run("synthetic-existing", "pending")] });
  await expect(start(page)).toBeDisabled();
  await sandboxRefresh(page).click();
  await expect(result(page)).toContainText("Synthetic registration"); await expect(result(page)).toContainText("Passed");
  expect(posts(f)).toHaveLength(1); expect(posts(f)[0].path.endsWith("/runs/synthetic-existing/refresh")).toBe(true); clean(f);
});

test("only a read polls a pending run and completion unlocks the next manual request", async ({ page }) => {
  const f = await fixture(page, { runs: [run("synthetic-existing", "pending")] });
  await expect(start(page)).toBeDisabled();
  f.state.runs = [run("synthetic-existing")];
  await expect(result(page)).toContainText("Synthetic registration");
  await expect(start(page)).toBeEnabled();
  expect(posts(f)).toEqual([]); clean(f);
});

test("conflict shows the active run from another session and permits in-place refresh", async ({ page }) => {
  const active = { ...run("synthetic-other-session", "needs_review"), blocks_new_run: true };
  const f = await fixture(page, { runs: [run("synthetic-older")], conflictRun: active });
  await ready(page); await submitReviewedRun(page);
  await expect(panel(page)).toContainText("Another sandbox run is still active");
  await expect(panel(page)).not.toContainText(SECRET);
  await expect(start(page)).toBeDisabled();
  await expect(panel(page).getByRole("combobox", { name: "Sandbox run history" })).toHaveValue(active.id);
  expect(posts(f)).toHaveLength(1);
  await sandboxRefresh(page).click();
  await expect(start(page)).toBeEnabled();
  expect(posts(f).map(call => call.path.split("/middesk")[1])).toEqual(["/runs", "/runs/synthetic-other-session/refresh"]);
  clean(f);
});

test("the selected available report downloads by authenticated GET only after a click", async ({ page }) => {
  const available = { ...run("synthetic-old-report", "needs_review"), report_available: true };
  const f = await fixture(page, { runs: [run("synthetic-latest"), available] });
  await ready(page);
  await expect(reportActions(page)).toHaveCount(0);
  await panel(page).getByRole("combobox", { name: "Sandbox run history" }).selectOption(available.id);
  await reportActions(page).click();
  const downloadButton = reportMenu(page).getByRole("menuitem", { name: "Download Middesk report" });
  await expect(downloadButton).toBeEnabled();
  await expect(reportMenu(page).getByRole("menuitem", { name: "Open in Middesk" })).toHaveCount(0);
  expect(f.calls.filter(call => call.path.endsWith(".pdf"))).toEqual([]);
  const [download] = await Promise.all([page.waitForEvent("download"), downloadButton.click()]);
  expect(download.suggestedFilename()).toBe("middesk-sandbox-report-synthetic-old-report.pdf");
  expect(f.calls.filter(call => call.path.endsWith(".pdf"))).toEqual([
    { method: "GET", path: `/api/v1/application-profiles/${PROFILE}/middesk/runs/${available.id}/report.pdf`, actor: "Bearer synthetic-staff-a", body: null },
  ]);
  expect(posts(f)).toEqual([]); clean(f);
});

test("a non-PDF download is rejected with a safe error", async ({ page }) => {
  const available = { ...run(), report_available: true };
  const f = await fixture(page, { runs: [available], invalidPdf: true });
  await reportActions(page).click();
  await reportMenu(page).getByRole("menuitem", { name: "Download Middesk report" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("The Middesk report could not be downloaded");
  await expect(panel(page)).not.toContainText(SECRET);
  expect(posts(f)).toEqual([]); clean(f);
});

test("the header PDF reader opens by keyboard, reads multiple pages, and resets with the selected run", async ({ page }) => {
  const first = { ...run("synthetic-report-one"), report_available: true };
  const older = { ...run("synthetic-report-two"), report_available: true };
  const f = await fixture(page, { runs: [first, older] }); await ready(page);
  const reportFetches = () => f.calls.filter(call => call.path.endsWith(".pdf"));
  const history = panel(page).getByRole("combobox", { name: "Sandbox run history" });
  await checkReportHeader(page, sandboxRefresh(page));
  const reader = pdfDialog(page);
  const pages = reader.getByRole("navigation", { name: "Middesk report pages" });
  let downloads = 0;
  page.on("download", () => { downloads++; });
  expect(reportFetches()).toEqual([]);
  await expect(pages).toHaveCount(0);
  await reportActions(page).press("Enter");
  await expect(viewPdf(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(reader.getByRole("img", { name: "Middesk report page 1" })).toBeVisible();
  await expect(pages).toContainText("Page 1 of 3");
  await expect(reader).toContainText("Operating guidance evidence");
  const previousPage = pages.getByRole("button", { name: "Previous page" });
  const nextPage = pages.getByRole("button", { name: "Next page" });
  const rightGap = await pages.evaluate(nav => {
    const next = nav.querySelector("button:last-child");
    return next ? Math.abs(nav.getBoundingClientRect().right - next.getBoundingClientRect().right) : Infinity;
  });
  expect(rightGap).toBeLessThan(2);
  for (const arrow of [previousPage, nextPage]) {
    await expect(arrow).toHaveText("");
    await expect(arrow.locator("svg")).toBeVisible();
  }
  await expect(previousPage).toBeDisabled();
  await nextPage.click();
  await expect(reader.getByRole("img", { name: "Middesk report page 2" })).toBeVisible();
  await expect(pages).toContainText("Page 2 of 3");
  await expect(reader).toContainText("Reviewed source remains unchanged");
  await nextPage.click();
  await expect(pages).toContainText("Page 3 of 3");
  await expect(nextPage).toBeDisabled();
  await previousPage.click();
  await expect(reader.getByRole("img", { name: "Middesk report page 2" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reader).toHaveCount(0);
  await expect(reportActions(page)).toBeFocused();
  await history.selectOption(older.id);
  await expect(pages).toHaveCount(0);
  expect(reportFetches()).toHaveLength(1);
  await openPdf(page);
  await expect(reader.getByRole("img", { name: "Middesk report page 1" })).toBeVisible();
  expect(reportFetches().map(call => ({ path: call.path, method: call.method, actor: call.actor }))).toEqual(
    [first, older].map(item => ({
      path: "/api/v1/application-profiles/" + PROFILE + "/middesk/runs/" + item.id + "/report.pdf",
      method: "GET", actor: "Bearer synthetic-staff-a",
    })),
  );
  await reader.getByRole("button", { name: "Close", exact: true }).click();
  await expect(pages).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(downloads).toBe(0);
  expect(posts(f)).toEqual([]); clean(f);
});

test("PDF drawer errors are redacted and a retry reopens the existing report", async ({ page }) => {
  const f = await fixture(page, { runs: [{ ...run(), report_available: true }], invalidPdf: true }); await ready(page);
  await openPdf(page);
  const reader = pdfDialog(page);
  await expect(reader.getByRole("alert")).toContainText("The Middesk report could not be opened");
  await expect(reader).not.toContainText(SECRET);
  f.state.invalidPdf = false;
  await reader.getByRole("button", { name: "Retry report" }).click();
  await expect(reader.getByRole("img", { name: "Middesk report page 1" })).toBeVisible();
  expect(f.calls.filter(call => call.path.endsWith(".pdf"))).toHaveLength(2);
  expect(posts(f)).toEqual([]); clean(f);
});

test("findings surface flagged checks first and keep separate evidence and neutral unknowns", async ({ page }, info) => {
  const findings: MiddeskRun["findings"] = [
    { key: "name", label: "Business name", status: "passed", detail: "Exact legal-name match." },
    { key: "tin_error", label: "TIN Match", status: "needs_review", detail: "Provider service unavailable." },
    { key: "watchlist", label: "Watchlist check", status: "unmapped", detail: "No final result supplied." },
    { key: "tin_match", label: "TIN Match", status: "failed", detail: "Provider returned a name mismatch." },
    { key: "sos", label: "State registration", status: "passed", detail: "Active state filing." },
  ];
  const f = await fixture(page, { runs: [{ ...run(), status: "needs_review", findings }] }); await ready(page);
  const research = panel(page).getByRole("region", { name: "Research findings" });
  const counts = reportSection(result(page), "overview").locator('dl[aria-label="Finding result counts"] dd');
  const nav = reportNavigation(result(page));
  await expect(nav.getByRole("button", { name: /^(Search results|UCC filings|Business details|Additional searches|Full report)/i })).toHaveCount(0);
  await jumpToSection(result(page), "Findings", "findings");
  await jumpToSection(result(page), "Overview", "overview");
  await expect(result(page)).toContainText("2 checks need attention.");
  const alerts = reportSection(result(page), "overview").getByRole("button", { name: /TIN Match/ });
  await expect(alerts).toHaveText(["TIN Match · Flagged", "TIN Match · Needs review"]);
  await expect.poll(() => counts.allTextContents()).toEqual(["1", "1", "2", "1"]);
  await expect(research.locator("details[open]")).toHaveCount(4);
  const summaries = research.locator("details > summary");
  await expect(summaries.first()).toContainText("Flagged");
  const flagged = research.locator('li[data-report-result="flagged"]');
  await expect(flagged).toContainText("Provider returned a name mismatch.");
  await expect(research.locator('li[data-report-result="review"]')).toContainText("Provider service unavailable.");
  await expect(research.locator('details[data-report-section="checks-unassessed"] summary')).toContainText("Not assessed");
  await expect(research.locator('li[data-report-result="unassessed"]')).toContainText("No final result supplied.");
  const passedGroup = research.locator('details[data-report-section="checks-passed"]');
  const passed = passedGroup.locator('li[data-finding-index="0"]');
  await expect(passed).toContainText("Exact legal-name match.");
  await expect(passed).toBeVisible();
  await passedGroup.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(passed).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(passed).toBeVisible();
  await expect(flagged).toHaveAttribute("data-finding-index", "3");
  await expect(research.locator('li[data-report-result="passed"]')).toHaveCount(2);
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await research.screenshot({ path: info.outputPath("middesk-research-findings.png"), animations: "disabled" });
  clean(f);
});

test("rapid repeat clicks create one operation and lock its controls", async ({ page }) => {
  const f = await fixture(page, { holdRun: true }); await ready(page);
  await start(page).click();
  await confirmRun(page).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect.poll(() => posts(f).length).toBe(1);
  await expect(review(page)).toBeVisible();
  expect(await review(page).getByRole("button", { name: "Cancel", exact: true }).isDisabled()).toBe(true);
  await page.keyboard.press("Escape");
  await expect(review(page)).toBeVisible();
  f.state.releaseRun(); await expect(result(page)).toContainText("Pending"); expect(posts(f)).toHaveLength(1); clean(f);
});

test("an uncertain run failure is redacted and an explicit retry reuses its request ID", async ({ page }) => {
  const f = await fixture(page, { failRun: true }); await ready(page); await submitReviewedRun(page);
  await expect(panel(page).getByRole("alert")).toContainText("Sandbox research could not be completed");
  await expect(panel(page)).not.toContainText(SECRET); const id = (posts(f)[0].body as { request_id: string }).request_id;
  f.state.failRun = false; await submitReviewedRun(page); await expect(result(page)).toContainText("Pending");
  expect(posts(f)).toHaveLength(2); expect((posts(f)[1].body as { request_id: string }).request_id).toBe(id); clean(f);
});

test("a changed confirmation gets a new UUID and the first unresolved payload retains its UUID", async ({ page }) => {
  const f = await fixture(page, { failRun: true }); await ready(page); await submitReviewedRun(page);
  const alert = panel(page).getByRole("alert");
  await expect(alert).toContainText("Sandbox research could not be completed");
  await start(page).click();
  await review(page).getByRole("combobox", { name: "Business name", exact: true }).selectOption("Synthetic Repair LLC");
  expect(posts(f)).toHaveLength(1);
  await confirmRun(page).click();
  await expect(alert).toContainText("Sandbox research could not be completed");
  await start(page).click();
  const name = review(page).getByRole("combobox", { name: "Business name", exact: true });
  await expect(name).toHaveValue("Synthetic Repair LLC");
  await name.selectOption("Synthetic Corporation");
  f.state.failRun = false;
  await confirmRun(page).click();
  await expect(result(page)).toContainText("Pending");
  const ids = posts(f).map(post => (post.body as { request_id: string }).request_id);
  expect(ids).toHaveLength(3);
  expect(ids[1]).not.toBe(ids[0]);
  expect(ids[2]).toBe(ids[0]); clean(f);
});

test("disabled sandbox stays off and configuration details are not rendered", async ({ page }) => {
  const f = await fixture(page, { enabled: false }); await expect(panel(page)).toContainText("sandbox research is unavailable");
  await expect(start(page)).toBeDisabled(); await expect(panel(page)).not.toContainText(SECRET); expect(posts(f)).toEqual([]); clean(f);
});

test("when setup blocks new searches, existing findings and report controls stay available", async ({ page }) => {
  const f = await fixture(page, { enabled: false, blockReason: "sandbox_disabled", runs: [{ ...run(), report_available: true }] });
  await expect(start(page)).toBeDisabled();
  await expect(result(page)).toContainText("Synthetic registration");
  await reportActions(page).click();
  await expect(viewPdf(page)).toBeEnabled();
  await expect(reportMenu(page).getByRole("menuitem", { name: "Download Middesk report", exact: true })).toBeEnabled();
  expect(posts(f)).toEqual([]); clean(f);
});

for (const [blockReason, message] of [
  ["sandbox_disabled", "sandbox research is turned off"],
  ["test_key_required", "sandbox test API key is missing or invalid"],
  ["webhook_signing_required", "sandbox webhook signing secret is missing"],
] as const) test(`configuration reason ${blockReason} blocks review with safe guidance`, async ({ page }) => {
  const f = await fixture(page, { enabled: false, blockReason });
  await expect(panel(page).getByRole("status")).toContainText(message);
  await expect(start(page)).toBeDisabled();
  await expect(panel(page)).not.toContainText(SECRET);
  expect(posts(f)).toEqual([]); clean(f);
});

test("an enabled release without review choices fails closed and can reload availability", async ({ page }) => {
  const f = await fixture(page, { omitReviewOptions: true });
  await expect(panel(page)).toContainText("Middesk search options are unavailable");
  await expect(start(page)).toBeDisabled();
  f.state.reviewOptions = REVIEW_OPTIONS;
  await panel(page).getByRole("button", { name: "Check sandbox status", exact: true }).click();
  await ready(page);
  expect(posts(f)).toEqual([]); clean(f);
});

for (const readStatus of [403, 404, 503]) test(`${readStatus} availability keeps the sandbox hidden`, async ({ page }) => {
  const f = await fixture(page, { failRead: true, readStatus }); await expect.poll(() => f.state.settledReads).toBe(1);
  await queryIdle(page);
  await expect(panel(page)).toHaveCount(0); await expect(page.getByText("Extended Research", { exact: true })).toHaveCount(0);
  const message = readStatus === 403 ? "You do not have permission" : readStatus === 404 ? "sandbox endpoint is unavailable" : "sandbox status could not be loaded";
  await expect(page.getByRole("status")).toContainText(message);
  await expect(page.locator("body")).not.toContainText(SECRET); expect(posts(f)).toEqual([]); clean(f);
});

for (const visibility of [false, null, "true", "missing"] as const) test(`visibility ${String(visibility)} keeps ordinary files hidden`, async ({ page }) => {
  const f = await fixture(page, { visible: visibility, omitVisible: visibility === "missing", runs: [run()] });
  await expect.poll(() => f.state.settledReads).toBe(1);
  await queryIdle(page);
  await expect(panel(page)).toHaveCount(0); await expect(result(page)).toHaveCount(0);
  await expect(page.getByText("Extended Research", { exact: true })).toHaveCount(0); expect(posts(f)).toEqual([]); clean(f);
});

test("the panel remains hidden until explicit pilot visibility has loaded", async ({ page }) => {
  const f = await fixture(page, { holdRead: true }); await expect.poll(() => f.calls.length).toBe(1);
  await expect(panel(page)).toHaveCount(0); expect(posts(f)).toEqual([]);
  f.state.releaseRead(); await ready(page); await expect(panel(page)).toBeVisible(); clean(f);
});

test("the ordinary-file fallback and Financials link appear only after availability is resolved", async ({ page }) => {
  const f = await fixture(page, { holdRead: true, visible: false, fallback: true, blockReason: "pilot_file_required" });
  await expect.poll(() => f.calls.length).toBe(1);
  const fallback = page.getByText(/Middesk research requires a designated synthetic test file/);
  await expect(fallback).toHaveCount(0);
  f.state.releaseRead();
  await expect(fallback).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Financials" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]); clean(f);
});

for (const role of ["borrower", "broker"]) test(`${role} has no research controls or API calls`, async ({ page }) => {
  const f = await fixture(page, { role }); await expect(page.getByTestId("fixture-host")).toHaveCount(1);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("You do not have permission");
  expect(f.calls).toEqual([]); clean(f);
});

test("loan executive can run the same synthetic-only staff workflow", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec" }); await ready(page); await submitReviewedRun(page);
  await expect(result(page)).toContainText("Pending"); expect(posts(f)).toHaveLength(1); clean(f);
});

test("unlinked file stays hidden and does not resolve or create a profile", async ({ page }) => {
  const f = await fixture(page, { unlinked: true }); await expect(page.getByTestId("fixture-host")).toHaveCount(1);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("This file does not have an application profile");
  expect(f.calls).toEqual([]); clean(f);
});

test("switching files while reviewing drops the draft without starting research", async ({ page }) => {
  const f = await fixture(page); await ready(page); await start(page).click();
  await review(page).getByRole("combobox", { name: "Business name", exact: true }).selectOption("Synthetic Repair LLC");
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (profile: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await ready(page);
  await expect(review(page)).toHaveCount(0);
  await start(page).click();
  await expect(review(page).getByRole("combobox", { name: "Business name", exact: true })).toHaveValue("Synthetic Corporation");
  expect(posts(f)).toEqual([]); clean(f);
});

test("a file switch discards an in-flight result and resets the sandbox controls", async ({ page }) => {
  const f = await fixture(page, { holdRun: true }); await ready(page); await submitReviewedRun(page);
  await expect.poll(() => posts(f).length).toBe(1);
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (profile: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await ready(page); await expect(result(page)).toContainText("Needs review");
  f.state.releaseRun(); await expect.poll(() => f.state.settledRuns).toBe(1);
  await expect(result(page)).toContainText("Needs review"); await expect(result(page)).not.toContainText("Pending"); expect(posts(f)).toHaveLength(1); clean(f);
});

test("switching from a pilot to an ordinary file hides the panel and discards late research", async ({ page }) => {
  const f = await fixture(page, { holdRun: true, otherProfileVisible: false }); await ready(page); await submitReviewedRun(page);
  await expect.poll(() => posts(f).length).toBe(1);
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (profile: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await expect.poll(() => f.state.settledReads).toBe(2); await expect(panel(page)).toHaveCount(0);
  await queryIdle(page);
  f.state.releaseRun(); await expect.poll(() => f.state.settledRuns).toBe(1);
  await expect(panel(page)).toHaveCount(0); await expect(result(page)).toHaveCount(0); expect(posts(f)).toHaveLength(1); clean(f);
});

test("an account switch aborts old availability and cannot show the prior account report", async ({ page }) => {
  const f = await fixture(page, { runs: [run("synthetic-old-account")], holdRead: true }); await expect.poll(() => f.calls.length).toBe(1);
  await page.evaluate(() => (window as unknown as { fixtureChangeAccount: (scope: string) => void }).fixtureChangeAccount("synthetic-staff-b"));
  await ready(page); await expect(result(page)).toContainText("Needs review"); f.state.releaseRead();
  await expect.poll(() => f.state.settledReads).toBe(2); await expect(result(page)).not.toContainText("Synthetic registration"); expect(posts(f)).toEqual([]); clean(f);
});

test("run history reads and failed run details stay synthetic and redacted", async ({ page }) => {
  const f = await fixture(page, { runs: [{ ...run("synthetic-failed", "failed"), error: SECRET }, run("synthetic-completed")] }); await ready(page);
  await expect(result(page)).toContainText("synthetic research run failed"); await expect(result(page)).not.toContainText(SECRET);
  await panel(page).getByRole("combobox", { name: "Sandbox run history" }).selectOption("synthetic-completed");
  await expect(result(page)).toContainText("Synthetic registration"); expect(posts(f)).toEqual([]); clean(f);
});

test("malformed server data is rejected without exposing its contents", async ({ page }) => {
  const f = await fixture(page, { malformedRun: true }); await ready(page); await submitReviewedRun(page);
  await expect(panel(page).getByRole("alert")).toContainText("Sandbox research could not be completed");
  await expect(panel(page)).not.toContainText(SECRET); await expect(result(page)).toHaveCount(0); clean(f);
});

test("synthetic research controls and findings fit the viewport in dark mode", async ({ page }, info) => {
  const f = await fixture(page, { dark: true, runs: [run()] }); await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(result(page)).toContainText("Synthetic registration");
  await page.screenshot({ path: info.outputPath("middesk-sandbox.png"), fullPage: true }); clean(f);
});

const monitoringPanel = (page: Page) => page.getByRole("region", { name: "Monthly monitoring", exact: true });
const monitoringCalls = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.path.includes("/middesk/monitoring"));

test("monitoring opt-in, pause and resume use the original report without creating a new order", async ({ page }) => {
  const f = await fixture(page, { monitoring: monitoringState(), runs: [run()] });
  const monitor = monitoringPanel(page);
  await expect(monitor).toContainText("Last research run");
  await expect(monitor).toContainText(/Dec 9, 2026/);
  await expect(monitor).toContainText("No checks yet");
  await expect(monitor).toContainText("Unscheduled");
  expect(monitoringCalls(f)).toHaveLength(0);
  await monitor.getByRole("button", { name: "Enable monthly monitoring" }).click();
  await expect(monitor).toContainText(/Jan 9, 2027/);
  await monitor.getByRole("button", { name: "Pause monthly monitoring" }).click();
  await expect(monitor.getByText("Paused", { exact: true }).first()).toBeVisible();
  await monitor.getByRole("button", { name: "Resume monthly monitoring" }).click();
  await expect(monitor.getByRole("button", { name: "Pause monthly monitoring" })).toBeVisible();
  expect(monitoringCalls(f).map(call => [call.method, call.body])).toEqual([
    ["PATCH", { enabled: true, run_id: "synthetic-run-a" }],
    ["PATCH", { enabled: false, run_id: "synthetic-run-a" }],
    ["PATCH", { enabled: true, run_id: "synthetic-run-a" }],
  ]);
  expect(posts(f)).toHaveLength(0);
  clean(f);
});

test("manual monitoring keeps the schedule off and visualizes before and after finding changes", async ({ page }) => {
  const f = await fixture(page, { monitoring: monitoringState(), runs: [run()] });
  const monitor = monitoringPanel(page);
  await monitor.getByRole("button", { name: "Check now", exact: true }).click();
  await expect(monitor.getByRole("heading", { name: "Monitoring history" })).toBeVisible();
  await expect(monitor).toContainText("Changes found");
  await expect(monitor).toContainText("Update");
  await expect(monitor).toContainText("Added");
  await expect(monitor).toContainText("Removed");
  await expect(monitor).toContainText("Before");
  await expect(monitor).toContainText("After");
  await expect(monitor).toContainText("Inactive");
  await expect(monitor).toContainText("Flagged");
  await expect(monitor.getByRole("button", { name: "Enable monthly monitoring" })).toBeVisible();
  expect(monitoringCalls(f).map(call => [call.method, call.body])).toEqual([["POST", { run_id: "synthetic-run-a" }]]);
  expect(posts(f).map(call => call.path.split("/middesk")[1])).toEqual(["/monitoring/check"]);
  clean(f);
});

test("switching the monitored target requires an explicit action on a finished report", async ({ page }) => {
  const first = { ...run(), report_available: true }, second = { ...run("synthetic-run-b"), report_available: true };
  const f = await fixture(page, { monitoring: monitoringState({ enabled: true, configured: true }), runs: [first, second] });
  const monitor = monitoringPanel(page);
  await result(page).getByRole("combobox", { name: "Sandbox run history" }).selectOption(second.id);
  expect(monitoringCalls(f)).toHaveLength(0);
  await monitor.getByRole("button", { name: "Monitor selected report" }).click();
  await expect(monitor.getByRole("button", { name: "Monitor selected report" })).toHaveCount(0);
  expect(monitoringCalls(f).map(call => call.body)).toEqual([{ enabled: true, run_id: second.id }]);
  clean(f);
});

test("a monitoring conflict reloads current data and does not retry the write", async ({ page }) => {
  const f = await fixture(page, { monitoring: monitoringState(), runs: [run()], conflictCheck: true });
  await monitoringPanel(page).getByRole("button", { name: "Check now" }).click();
  await expect(panel(page)).toContainText("Monitoring changed or a check is already running");
  await expect.poll(() => f.state.settledReads).toBe(2);
  expect(posts(f)).toHaveLength(1);
  await expect(panel(page)).not.toContainText(SECRET);
  clean(f);
});

test("monitoring cannot start without a completed sandbox verification", async ({ page }) => {
  const f = await fixture(page, { monitoring: null, runs: [run("pending-run", "pending")] });
  const monitor = monitoringPanel(page);
  await expect(monitor).toContainText("Complete a sandbox verification to enable monthly monitoring");
  await expect(monitor).toContainText("Last research run");
  await expect(monitor.getByRole("button", { name: "Check now" })).toHaveCount(0);
  expect(monitoringCalls(f)).toHaveLength(0);
  clean(f);
});

test("a configured schedule can be paused when the sandbox connection is unavailable", async ({ page }) => {
  const f = await fixture(page, { enabled: false, monitoring: monitoringState({ enabled: true, configured: true }), runs: [run()] });
  const monitor = monitoringPanel(page);
  await expect(monitor).toContainText("Sandbox unavailable");
  await expect(monitor.getByRole("button", { name: "Check now" })).toBeDisabled();
  await monitor.getByRole("button", { name: "Pause monthly monitoring" }).click();
  await expect(monitor.getByRole("button", { name: "Resume monthly monitoring" })).toBeDisabled();
  expect(monitoringCalls(f).map(call => call.body)).toEqual([{ enabled: false, run_id: "synthetic-run-a" }]);
  expect(posts(f)).toHaveLength(0);
  clean(f);
});

const livePanel = (page: Page) => page.getByRole("region", { name: "Live Middesk verification", exact: true });
const reviewLive = (page: Page) => page.getByRole("button", { name: "Review business verification" });
const liveReview = (page: Page) => page.getByRole("dialog", { name: "Review business verification" });
const confirmLive = (page: Page) => liveReview(page).getByRole("button", { name: "Confirm and run" });
const reviewAdditional = (page: Page) => livePanel(page).getByRole("button", { name: "Review additional searches", exact: true });
const additionalReview = (page: Page) => page.getByRole("dialog", { name: "Review additional searches", exact: true });
const productChoice = (page: Page, key: MiddeskProductKey) => livePanel(page).getByRole("checkbox", { name: PRODUCT_LABELS[key], exact: true });
const confirmAdditional = (page: Page) => additionalReview(page).getByRole("button", { name: "Confirm and search", exact: true });
const verifyRunsPath = `/api/v1/application-profiles/${PROFILE}/middesk/production/runs`;

const readinessIntake = "acdbda30-3ec8-4513-ac94-829ee870de87";
const readinessPath = "/api/v1/application-profiles/" + PROFILE + "/middesk/production";
const pendingSearch = { status: "pending", can_request: false } as const;
const completedSearch = { status: "complete", can_request: false } as const;
const syncPending = {
  ...COMPLETED_VERIFY, ucc: PENDING_UCC,
  products: productStates({ ucc_liens: pendingSearch, litigations: pendingSearch }),
  sync: { state: "pending", last_synced_at: "2026-12-09T18:02:00Z", next_sync_at: "2026-12-09T18:03:00Z" },
} satisfies MiddeskProductionRun;
const syncDone = {
  ...COMPLETED_VERIFY, ucc: COMPLETE_UCC,
  products: productStates({ ucc_liens: { ...completedSearch, count: 1 }, litigations: { status: "complete", count: 0, can_request: false } }),
  sync: { state: "complete", last_synced_at: "2026-12-09T18:03:00Z", next_sync_at: null },
} satisfies MiddeskProductionRun;

async function setVisible(page: Page, visible: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, visible ? "visible" : "hidden");
}

test("automatic sync reads saved results only, preserves choices and stops at completion", async ({ page }, testInfo) => {
  await page.clock.install();
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: syncPending } } });
  const report = livePanel(page);
  const announcement = report.locator('[role="status"][aria-live="polite"]');
  await expect(announcement).toContainText("Automatic updates on · 2 pending");
  await expect(report).toContainText("Last synced Dec 9, 2026, 1:02 PM ET");
  await expect(report).toContainText("Next check Dec 9, 2026, 1:03 PM ET");
  await expect(reportSection(report, "ucc")).toContainText("automatically");
  await expect(reportSection(report, "searches")).toContainText("automatically");
  await productChoice(page, "web_analysis").check();
  await setVisible(page, false);
  await page.clock.fastForward(90_000);
  expect(f.calls).toHaveLength(1);
  f.state.productionRun = {
    ...syncPending, ucc: COMPLETE_UCC, products: productStates({ ucc_liens: { ...completedSearch, count: 1 }, litigations: pendingSearch }),
    sync: { ...syncPending.sync, state: "retrying", next_sync_at: "2026-12-09T18:05:00Z" },
  };
  await setVisible(page, true);
  await expect(announcement).toContainText("Retrying automatically · 1 pending");
  await expect(announcement).toContainText("Completed · UCC liens");
  await expect(report).toContainText("Next retry Dec 9, 2026, 1:05 PM ET");
  await expect(reportSection(report, "ucc")).toContainText("SYNTH-UCC-569");
  await expect(productChoice(page, "web_analysis")).toBeChecked();
  const strip = announcement.locator("..");
  expect(await strip.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await strip.screenshot({ path: testInfo.outputPath("sync-retry.png") });
  f.state.productionRun = syncDone;
  await page.clock.fastForward(21_000);
  await expect(announcement).toContainText("Sync complete");
  await expect(announcement).toContainText("Completed · UCC liens, Litigation");
  await expect(report).toContainText("Last synced Dec 9, 2026, 1:03 PM ET");
  await expect(reportSection(report, "searches")).toContainText("No records returned");
  await expect(productChoice(page, "web_analysis")).toBeChecked();
  await page.clock.fastForward(120_000);
  await setVisible(page, false);
  await setVisible(page, true);
  expect(f.calls).toEqual(Array(3).fill({ method: "GET", path: readinessPath, actor: "Bearer synthetic-staff-a", body: null }));
  clean(f);
});

test("automatic sync distinguishes missing product and legacy filing counts from confirmed zeroes", async ({ page }) => {
  await page.clock.install();
  const run = {
    ...syncPending,
    products: productStates({ tax_liens: completedSearch, litigations: { ...completedSearch, count: 0 } }),
    ucc: { ...PENDING_UCC, status: "complete" as const },
  };
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run } } });
  const announcement = livePanel(page).locator('[role="status"][aria-live="polite"]');
  await expect(announcement).toContainText("Awaiting results · Tax liens, UCC liens");
  await expect(announcement.getByText("Completed · Litigation", { exact: true })).toBeVisible();
  f.state.productionRun = { ...run, sync: { ...syncPending.sync, state: "attention", next_sync_at: null } };
  await page.clock.fastForward(21_000);
  await expect(announcement).toContainText("Results unavailable · Tax liens, UCC liens");
  await expect(announcement.getByText("Completed · Litigation", { exact: true })).toBeVisible();
  f.state.productionRun = { ...run, ucc: { ...run.ucc, filing_count: 0 }, sync: syncDone.sync,
    products: productStates({ tax_liens: { ...completedSearch, count: 0 }, litigations: { ...completedSearch, count: 0 } }) };
  await page.reload();
  await expect(announcement).toContainText("Completed · Tax liens, UCC liens, Litigation");
  await expect(announcement).not.toContainText(/Awaiting results|Results unavailable/);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("automatic sync starts after a confirmed order and never repeats it", async ({ page }) => {
  await page.clock.install();
  const f = await fixture(page, { production: { read: linkedBusiness, orderResult: syncPending } });
  await productChoice(page, "ucc_liens").check();
  await productChoice(page, "litigations").check();
  await reviewAdditional(page).click();
  expect(posts(f)).toHaveLength(0);
  await confirmAdditional(page).click();
  await expect(livePanel(page)).toContainText("Automatic updates on");
  await expect(productChoice(page, "ucc_liens")).toBeDisabled();
  f.state.productionRun = syncDone;
  await page.clock.fastForward(21_000);
  await expect(livePanel(page)).toContainText("Sync complete");
  await expect(livePanel(page)).toContainText("SYNTH-UCC-569");
  await expect(productChoice(page, "ucc_liens")).toBeDisabled();
  await expect(productChoice(page, "litigations")).toBeDisabled();
  expect(f.calls.map(call => [call.method, call.path])).toEqual([
    ["GET", readinessPath], ["POST", verifyRunsPath + "/" + syncPending.id + "/orders"], ["GET", readinessPath],
  ]);
  clean(f);
});

test("automatic sync keeps the order review open and blocks stale orders", async ({ page }) => {
  await page.clock.install();
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: syncPending } } });
  await productChoice(page, "tax_liens").check();
  await reviewAdditional(page).click();
  await expect(confirmAdditional(page)).toBeEnabled();
  f.state.productionRun = { ...syncPending, products: productStates({ ucc_liens: pendingSearch, litigations: pendingSearch, tax_liens: pendingSearch }) };
  await page.clock.fastForward(21_000);
  await expect(additionalReview(page)).toContainText("Order availability changed");
  await expect(confirmAdditional(page)).toBeDisabled();
  await additionalReview(page).getByRole("button", { name: "Cancel" }).click();
  await expect(productChoice(page, "tax_liens")).toBeDisabled();
  await expect(productChoice(page, "tax_liens")).not.toBeChecked();
  expect(f.calls.map(call => call.path)).toEqual([readinessPath, readinessPath]);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("automatic sync preserves the open PDF page without refetching it", async ({ page }) => {
  await page.clock.install();
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: syncPending } } });
  await openPdf(page);
  const reader = pdfDialog(page);
  await reader.getByRole("button", { name: "Next page" }).click();
  await expect(reader).toContainText("Page 2 of 3");
  f.state.productionRun = syncDone;
  await page.clock.fastForward(21_000);
  await expect(livePanel(page)).toContainText("Sync complete");
  await expect(reader).toContainText("Page 2 of 3");
  expect(f.calls.map(call => call.path)).toEqual([readinessPath, verifyRunsPath + "/" + syncPending.id + "/report.pdf", readinessPath]);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("automatic sync backs off after read errors, retains evidence and stops on attention", async ({ page }) => {
  await page.clock.install();
  const production: NonNullable<Options["production"]> = { read: { ...linkedBusiness, run: syncPending } };
  const f = await fixture(page, { production });
  const report = livePanel(page);
  await expect(report).toContainText("Automatic updates on");
  production.readStatus = 503;
  await page.clock.fastForward(21_000);
  await expect(report).toContainText("Reconnecting to the dashboard automatically");
  await expect(report).toContainText("SYNTH-REG-294");
  await expect(report).not.toContainText(SECRET);
  await page.clock.fastForward(40_000);
  expect(f.calls).toHaveLength(2);
  production.readStatus = undefined;
  f.state.productionRun = { ...syncPending, sync: { state: "attention", last_synced_at: null, next_sync_at: null } };
  await page.clock.fastForward(21_000);
  await expect(report).toContainText("Sync needs attention");
  await expect(report).toContainText("No sync recorded yet");
  await expect(report).toContainText("Do not reorder");
  await page.clock.fastForward(120_000);
  expect(f.calls).toHaveLength(3);
  expect(posts(f)).toEqual([]);
  clean(f);
});

for (const [reason, sync] of [
  ["legacy", undefined], ["invalid", { ...syncPending.sync, last_synced_at: SECRET }],
] as const) test(`automatic sync skips ${reason} metadata without hiding the manual fallback`, async ({ page }) => {
  await page.clock.install();
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: { ...syncPending, sync } } } });
  await expect(refreshReport(page)).toBeEnabled();
  await expect(reportSection(livePanel(page), "ucc")).toContainText("Refresh the report status");
  await expect(livePanel(page)).not.toContainText(SECRET);
  await page.clock.fastForward(90_000);
  await setVisible(page, false);
  await setVisible(page, true);
  expect(f.calls).toHaveLength(1);
  clean(f);
});

const readinessRead = {
  ...newBusiness, enabled: false, block_reason: "pilot_file_required", intake_id: readinessIntake,
  activation: { state: "can_enable", intake_id: readinessIntake },
  business: { legal_name: PRODUCTION_BUSINESS.legal_name, address: null },
} satisfies MiddeskProductionRead;
const enableFile = (page: Page) => page.getByRole("button", { name: "Enable for this file", exact: true });
const editBusiness = (page: Page) => page.getByRole("button", { name: "Edit business details", exact: true });
const editField = (page: Page, name: string) => page.getByRole("dialog").getByLabel(name, { exact: true });
const expectedActivation = {
  method: "POST", path: readinessPath + "/access", actor: "Bearer synthetic-staff-a",
  body: { confirmed: true, intake_id: readinessIntake },
};

test("readiness lets an admin complete the file and enable access without ordering research", async ({ page }, info) => {
  const f = await fixture(page, { fallback: true, production: {
    read: readinessRead, intakeId: readinessIntake, savedBusiness: PRODUCTION_BUSINESS,
  } });
  const check = page.getByRole("button", { name: "Check again", exact: true });
  await expect(editBusiness(page)).toBeEnabled();
  for (const text of ["1 of 3 ready", "File access", "Legal business name", "U.S. business address", "Add street, city, state, ZIP", "No EIN required"]) {
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  }
  await expect(check).toBeEnabled();
  await expect(panel(page)).toHaveCount(0);
  await expect(reviewLive(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await livePanel(page).locator("..").locator("..").screenshot({ path: info.outputPath("middesk-readiness.png"), animations: "disabled" });
  await check.click();
  await expect.poll(() => f.calls.length).toBeGreaterThan(1);
  await queryIdle(page);
  await editBusiness(page).click();
  await expect(editField(page, "Legal business name")).toHaveValue(PRODUCTION_BUSINESS.legal_name);
  await editField(page, "Street address").fill("Discarded example");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(f.state.businessSaves).toEqual([]);
  await editBusiness(page).click();
  await expect(editField(page, "Street address")).toHaveValue("");
  await editField(page, "Street address").fill(NEW_ADDRESS.address_line1);
  await editField(page, "City").fill(NEW_ADDRESS.city);
  await editField(page, "State").fill("ny");
  await expect(editField(page, "State")).toHaveValue(NEW_ADDRESS.state);
  await editField(page, "ZIP code").fill("100");
  await expect(page.getByRole("button", { name: "Save details", exact: true })).toBeDisabled();
  await editField(page, "ZIP code").fill(NEW_ADDRESS.postal_code);
  const beforeSave = f.calls.length;
  await page.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => f.calls.length).toBeGreaterThan(beforeSave);
  await queryIdle(page);
  expect(f.state.businessSaves).toEqual([{
    business_street: NEW_ADDRESS.address_line1, business_city: NEW_ADDRESS.city,
    business_state: NEW_ADDRESS.state, business_zip: NEW_ADDRESS.postal_code,
  }]);
  await expect(page.getByText("2 of 3 ready")).toBeVisible();
  await expect(page.getByText("Add street, city, state, ZIP")).toHaveCount(0);
  await expect(reviewLive(page)).toHaveCount(0);
  expect(f.calls.every(call => call.method === "GET" && call.path === readinessPath)).toBe(true);
  await enableFile(page).click();
  await expect(reviewLive(page)).toBeEnabled();
  await expect(page.getByText("3 of 3 ready")).toBeVisible();
  await expect(enableFile(page)).toHaveCount(0);
  await reviewLive(page).click();
  await expect(liveReview(page)).toContainText(NEW_ADDRESS.address_line1);
  await expect(liveReview(page)).toContainText(PRODUCTION_BUSINESS.legal_name);
  await liveReview(page).getByRole("button", { name: "Cancel", exact: true }).click();
  expect(posts(f)).toEqual([expectedActivation]);
  expect(f.calls.filter(call => call.path !== readinessPath)).toEqual([expectedActivation]);
  expect(f.state.productionRun).toBeNull();
  clean(f);
});

test("readiness on an enabled file preserves saved fields and refreshes edits before review", async ({ page }) => {
  const f = await fixture(page, { production: {
    intakeId: readinessIntake, savedBusiness: PRODUCTION_BUSINESS, read: {
      ...newBusiness, intake_id: readinessIntake,
      business: { legal_name: null, address: null, address_defaults: { city: NEW_ADDRESS.city, state: NEW_ADDRESS.state } },
    },
  } });
  await editBusiness(page).click();
  await expect(editField(page, "City")).toHaveValue(NEW_ADDRESS.city);
  await expect(editField(page, "State")).toHaveValue(NEW_ADDRESS.state);
  await editField(page, "Legal business name").fill(PRODUCTION_BUSINESS.legal_name);
  await editField(page, "Street address").fill(NEW_ADDRESS.address_line1);
  await editField(page, "ZIP code").fill(NEW_ADDRESS.postal_code);
  await page.getByRole("button", { name: "Save details", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => f.calls.length).toBeGreaterThan(1);
  await queryIdle(page);
  expect(f.state.businessSaves).toEqual([{
    business_name: PRODUCTION_BUSINESS.legal_name, business_street: NEW_ADDRESS.address_line1, business_zip: NEW_ADDRESS.postal_code,
  }]);
  await reviewLive(page).click();
  await expect(liveReview(page)).toContainText(PRODUCTION_BUSINESS.legal_name);
  await expect(liveReview(page)).toContainText(NEW_ADDRESS.address_line1);
  await expect(confirmLive(page)).toBeEnabled();
  expect(f.calls.every(call => call.method === "GET" && call.path === readinessPath)).toBe(true);
  clean(f);
});

for (const [state, role, intakeId, message] of [
  ["admin_required", "loan_exec", readinessIntake, "Ask a Super Admin"],
  ["can_enable", "super_admin", "a326a696-0e71-482b-a495-2ad684ff4205", "File link changed"],
  ["intake_required", "super_admin", undefined, "Link this profile to an active application"],
  ["restricted", "super_admin", undefined, "Research is restricted for this file"],
] as const) {
  test("readiness prevents edits and activation for " + (state === "can_enable" ? "a mismatched file" : state), async ({ page }) => {
    const link = intakeId ? readinessIntake : null;
    const f = await fixture(page, { role, production: {
      intakeId, savedBusiness: PRODUCTION_BUSINESS, read: {
        ...readinessRead, intake_id: link, activation: { state, intake_id: link },
      },
    } });
    await expect(page.getByText(message).first()).toBeVisible();
    await expect(enableFile(page)).toHaveCount(0);
    await expect(editBusiness(page)).toHaveCount(0);
    await expect(reviewLive(page)).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    expect(posts(f)).toEqual([]);
    expect(f.state.businessSaves).toEqual([]);
    clean(f);
  });
}

test("readiness distinguishes a missing name from an access restriction for a loan executive", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec", production: {
    intakeId: readinessIntake,
    read: {
      enabled: false, block_reason: "business_identity_required", intake_id: readinessIntake,
      business: { legal_name: null, address: NEW_ADDRESS }, run: null,
    },
  } });
  await expect(livePanel(page)).toContainText("Ask a Super Admin to save the legal business name");
  await expect(livePanel(page)).toContainText("2 of 3 ready");
  await expect(livePanel(page)).not.toContainText("Admin access required");
  await expect(enableFile(page)).toHaveCount(0);
  await expect(reviewLive(page)).toHaveCount(0);
  await expect(livePanel(page).getByRole("button", { name: "Check again" })).toBeEnabled();
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("readiness explains why a sandbox file cannot be activated for production", async ({ page }) => {
  const f = await fixture(page, { production: {
    read: {
      enabled: false, block_reason: "pilot_file_required", business: null, run: null,
      activation: { state: "restricted", intake_id: null, reason: "sandbox_history" },
    },
  } });
  await expect(livePanel(page)).toContainText("sandbox research history");
  await expect(enableFile(page)).toHaveCount(0);
  await expect(editBusiness(page)).toHaveCount(0);
  await expect(reviewLive(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("readiness keeps research blocked after an access error and hides response details", async ({ page }) => {
  const f = await fixture(page, { production: {
    read: { ...readinessRead, business: PRODUCTION_BUSINESS }, intakeId: readinessIntake, accessError: 409,
  } });
  await enableFile(page).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(SECRET);
  await expect(reviewLive(page)).toHaveCount(0);
  expect(posts(f)).toEqual([expectedActivation]);
  expect(f.state.productionRun).toBeNull();
  clean(f);
});

test("live Middesk disclosures and close actions do not order research", async ({ page }) => {
  const f = await fixture(page, { production: {} });
  await expect(reviewLive(page)).toBeEnabled();
  await expect(page.getByText("Live · Middesk Verify")).toBeVisible();
  expect(f.calls).toHaveLength(1);
  await reviewLive(page).click();
  await expect(liveReview(page)).toContainText(PRODUCTION_BUSINESS.legal_name);
  await expect(liveReview(page)).toContainText(NEW_ADDRESS.address_line1);
  await expect(liveReview(page)).toContainText("to Middesk");
  await expect(liveReview(page)).not.toContainText(SECRET);
  await liveReview(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(liveReview(page)).toHaveCount(0);
  await reviewLive(page).click();
  await liveReview(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(liveReview(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("live confirmation sends only the displayed name and address and reads the same run", async ({ page }) => {
  const f = await fixture(page, { production: { read: newBusiness } });
  for (const key of productKeys) {
    await expect(productChoice(page, key)).toBeEnabled();
    await expect(productChoice(page, key)).not.toBeChecked();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await reviewLive(page).click();
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Pending");
  await expect(reviewLive(page)).toHaveCount(0);
  const base = `/api/v1/application-profiles/${PROFILE}/middesk/production`;
  expect(posts(f)).toEqual([{
    method: "POST", path: base + "/runs", actor: "Bearer synthetic-staff-a",
    body: { request_id: expect.stringMatching(/^[0-9a-f-]{36}$/i), confirmed: true, business: PRODUCTION_BUSINESS },
  }]);
  await refreshReport(page).click();
  await expect(livePanel(page).getByRole("heading", { name: "Research findings" })).toBeVisible();
  expect(posts(f)[1]).toMatchObject({ path: base + "/runs/" + PRODUCTION_RUN.id + "/refresh", body: null });
  await openPdf(page);
  await expect(pdfDialog(page).getByRole("navigation", { name: "Middesk report pages" })).toBeVisible();
  expect(f.calls.some(call => call.path === base + "/runs/" + PRODUCTION_RUN.id + "/report.pdf")).toBe(true);
  clean(f);
});

test("new Verify saves only the requested suggestions and requires fresh confirmation after verification", async ({ page }) => {
  const suggested: MiddeskProductKey[] = ["tax_liens", "ucc_liens"];
  const f = await fixture(page, { production: {
    read: newBusiness, refreshResult: { ...linkedBusiness.run, suggested_products: suggested },
  } });
  await productChoice(page, "tax_liens").check();
  await productChoice(page, "ucc_liens").check();
  await reviewLive(page).click();
  await expect(liveReview(page)).toContainText("Only Verify is ordered now");
  for (const key of suggested) await expect(liveReview(page)).toContainText(PRODUCT_LABELS[key]);
  await expect(liveReview(page)).not.toContainText(PRODUCT_LABELS.litigations);
  expect(posts(f)).toEqual([]);
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Pending");
  await expect(page.getByRole("button", { name: "Review additional searches", disabled: false })).toHaveCount(0);
  expect(posts(f)).toEqual([{
    method: "POST", path: verifyRunsPath, actor: "Bearer synthetic-staff-a",
    body: { request_id: expect.stringMatching(/^[0-9a-f-]{36}$/i), confirmed: true, business: PRODUCTION_BUSINESS, products: suggested },
  }]);
  await refreshReport(page).click();
  await expect(livePanel(page)).toContainText("Office address verified");
  await page.reload();
  for (const key of suggested) await expect(productChoice(page, key)).toBeChecked();
  await expect(productChoice(page, "bankruptcies")).not.toBeChecked();
  await productChoice(page, "tax_liens").uncheck();
  await reviewAdditional(page).click();
  await expect(additionalReview(page)).toContainText(PRODUCT_LABELS.ucc_liens);
  await expect(additionalReview(page)).not.toContainText(PRODUCT_LABELS.tax_liens);
  await additionalReview(page).getByRole("button", { name: "Cancel" }).click();
  expect(posts(f).map(call => call.path)).toEqual([verifyRunsPath, verifyRunsPath + "/" + PRODUCTION_RUN.id + "/refresh"]);
  clean(f);
});

test("linked Middesk orders require fee confirmation and never repeat a pending or finished search", async ({ page }) => {
  const pending = { status: "pending", can_request: false } as const;
  const ordered = {
    ...linkedBusiness.run, ucc: PENDING_UCC,
    products: productStates({ web_analysis: pending, industry_classification: pending, ucc_liens: pending, litigations: pending }),
  };
  const completed = { status: "complete", can_request: false } as const;
  const f = await fixture(page, { production: {
    read: linkedBusiness, orderResult: ordered,
    refreshResult: { ...ordered, ucc: COMPLETE_UCC, products: productStates({
      web_analysis: { ...completed, count: null },
      industry_classification: { ...completed, count: 1, records: [{ title: "Cabinet making", fields: [{ label: "NAICS", value: "337110" }] }] },
      ucc_liens: { ...completed, count: 1, records: [{ title: "UCC filing", fields: [{ label: "Loan principal", value: "$72,500.00" }] }] },
      litigations: { ...completed, count: 0 },
    }) },
  } });
  const selected: MiddeskProductKey[] = ["web_analysis", "industry_classification", "ucc_liens", "litigations"];
  await expect(reviewAdditional(page)).toBeDisabled();
  for (const key of selected) await productChoice(page, key).check();
  await reviewAdditional(page).click();
  const review = additionalReview(page);
  await expect(review).toContainText("Synthetic Cabinetry LLC");
  await expect(review).toContainText(COMPLETED_VERIFY.details.website);
  await expect(review.getByRole("textbox", { name: "Business website" })).toHaveCount(0);
  await expect(review).toContainText(/may incur a fee/i);
  for (const key of selected) await expect(review).toContainText(PRODUCT_LABELS[key]);
  await expect(review).not.toContainText(PRODUCT_LABELS.bankruptcies);
  await expect(review).not.toContainText(PRODUCT_LABELS.tax_liens);
  expect(posts(f)).toHaveLength(0);
  await confirmAdditional(page).evaluate(button => { (button as HTMLElement).click(); (button as HTMLElement).click(); });
  await expect(review).toHaveCount(0);
  await expect(livePanel(page).getByRole("region", { name: "UCC filings" })).toContainText("Search pending");
  for (const key of selected) await expect(productChoice(page, key)).toBeDisabled();
  const base = verifyRunsPath + "/" + PRODUCTION_RUN.id;
  expect(posts(f)).toEqual([{ path: base + "/orders", method: "POST", actor: "Bearer synthetic-staff-a", body: { confirmed: true, products: selected } }]);
  await refreshReport(page).click();
  await expect(livePanel(page)).toContainText("SYNTH-UCC-569");
  await expect(livePanel(page).locator("details[open] > summary").filter({ hasText: "UCC order details" })).toBeVisible();
  await expect(livePanel(page).getByText("$72,500.00", { exact: true })).toBeVisible();
  await page.reload();
  for (const key of selected) await expect(productChoice(page, key)).toBeDisabled();
  await expect(productChoice(page, "bankruptcies")).toBeEnabled();
  const details = (key: MiddeskProductKey) => livePanel(page).locator("details").filter({ has: page.locator("summary", { hasText: PRODUCT_LABELS[key] }) });
  await expect(details("litigations")).toContainText("No records returned");
  await expect(details("web_analysis")).toContainText("has not provided a result");
  await expect(details("web_analysis")).not.toContainText("No records returned");
  for (const key of ["industry_classification", "web_analysis", "litigations"] as const) {
    await expect(details(key)).toHaveJSProperty("open", true);
  }
  await expect(details("industry_classification").getByText("337110", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(posts(f).map(call => call.path)).toEqual([base + "/orders", base + "/refresh"]);
  clean(f);
});

test("Web Analysis requires a valid business website if the linked business has none", async ({ page }) => {
  const run = { ...linkedBusiness.run, details: { ...COMPLETED_VERIFY.details, website: null } };
  const f = await fixture(page, { production: {
    read: { ...linkedBusiness, run },
    orderResult: { ...run, products: productStates({ web_analysis: { status: "pending", can_request: false } }) },
  } });
  await productChoice(page, "web_analysis").check();
  await reviewAdditional(page).click();
  const website = additionalReview(page).getByRole("textbox", { name: "Business website" });
  await expect(website).toBeEmpty();
  await expect(confirmAdditional(page)).toBeDisabled();
  for (const invalid of ["missing domain", "https://www.example.com/apply", "https://www.example.com?ref=1"]) {
    await website.fill(invalid);
    await expect(confirmAdditional(page)).toBeDisabled();
  }
  await website.fill("www.example.com");
  await expect(confirmAdditional(page)).toBeEnabled();
  expect(posts(f)).toHaveLength(0);
  await confirmAdditional(page).click();
  await expect(livePanel(page)).toHaveAttribute("aria-busy", "false");
  await expect(productChoice(page, "web_analysis")).toBeDisabled();
  expect(posts(f)).toEqual([{
    method: "POST", path: verifyRunsPath + "/" + PRODUCTION_RUN.id + "/orders", actor: "Bearer synthetic-staff-a",
    body: { confirmed: true, products: ["web_analysis"], website: "https://www.example.com" },
  }]);
  clean(f);
});

test("a saved Verify needs current order status before new searches and cannot reorder uncertain results", async ({ page }) => {
  const f = await fixture(page, { production: {
    read: { ...linkedBusiness, run: { ...linkedBusiness.run, products: [] } },
    refreshResult: { ...linkedBusiness.run, products: productStates({
      tax_liens: { status: "submission_unconfirmed", can_request: false },
      litigations: { status: "failed", can_request: false },
      industry_classification: { status: "unavailable", can_request: false },
    }) },
  } });
  const verification = livePanel(page);
  await expect(verification).toContainText("Office address verified");
  await expect(verification.getByRole("checkbox", { disabled: false })).toHaveCount(0);
  await expect(verification.getByRole("button", { name: "Review UCC search" })).toHaveCount(0);
  await refreshReport(page).click();
  await expect(productChoice(page, "bankruptcies")).toBeEnabled();
  await expect(productChoice(page, "tax_liens")).toBeDisabled();
  await expect(productChoice(page, "litigations")).toBeDisabled();
  await expect(productChoice(page, "industry_classification")).toBeDisabled();
  await expect(verification).toContainText("Submission unconfirmed");
  await expect(verification).toContainText("Search failed");
  await expect(verification).not.toContainText("No records returned");
  expect(posts(f).map(call => call.path)).toEqual([verifyRunsPath + "/" + PRODUCTION_RUN.id + "/refresh"]);
  clean(f);
});

test("an interrupted additional search is never retried automatically", async ({ page }) => {
  const f = await fixture(page, { production: { read: linkedBusiness } });
  await productChoice(page, "bankruptcies").check();
  await reviewAdditional(page).click();
  await confirmAdditional(page).click();
  await expect(livePanel(page).getByRole("alert")).toContainText(/could not be confirmed/i);
  await expect(livePanel(page)).not.toContainText(SECRET);
  await expect(reviewAdditional(page)).toBeDisabled();
  await expect(livePanel(page)).toContainText("Office address verified");
  expect(posts(f)).toEqual([{
    method: "POST", path: verifyRunsPath + "/" + PRODUCTION_RUN.id + "/orders",
    actor: "Bearer synthetic-staff-a", body: { confirmed: true, products: ["bankruptcies"] },
  }]);
  clean(f);
});

test("the report shows Middesk location frequency ranges without turning missing values into zero", async ({ page }) => {
  const addresses = [1, 2, 20, 21, 100, 101, 1000, 1001, 10000, 10001, null].map((location_count, i) => ({
    line1: `${i + 1} Example St`, location_count,
  }));
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: { ...linkedBusiness.run, details: { ...COMPLETED_VERIFY.details, addresses } },
  } } });
  const group = livePanel(page).locator('details[data-report-section="addresses"]');
  await expect(group.locator("dt").filter({ hasText: "Businesses at this location" }).locator("..").locator("dd"))
    .toHaveText(["1", "2–20", "2–20", "21–100", "21–100", "101–1,000", "101–1,000", "1,001–10,000", "1,001–10,000", "10,000+", "Not reported"]);
  await expect(group.getByText("11 Example St", { exact: true })).toBeVisible();
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("a summary-only verification explains how to sync without ordering anything", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: { ...COMPLETED_VERIFY, details: null },
  } } });
  await expect(livePanel(page)).toContainText("sync the existing Middesk record without ordering a new search");
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("file page keeps report navigation pinned while the outer workspace scrolls", async ({ page }) => {
  const f = await fixture(page, { filePage: true, production: { read: linkedBusiness } });
  const report = livePanel(page);
  const nav = reportNavigation(report);
  const outer = page.locator("main.content");
  const viewport = page.viewportSize()!;
  // A 1080px Chrome window at 110% zoom leaves about 982 CSS pixels.
  const widths = viewport.width > 1000 ? [982, viewport.width] : [viewport.width];
  for (const width of widths) {
    await page.setViewportSize({ ...viewport, width });
    const top = await outer.evaluate(element => element.getBoundingClientRect().top);
    await nav.getByRole("button", { name: "Findings", exact: true }).click();
    await expect(reportSection(report, "findings")).toBeFocused();
    expect(await outer.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await nav.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(top - 1);
    await expect(nav).toBeInViewport();

    // Scroll directly to another section without clicking its navigation button.
    await reportSection(report, "evidence").evaluate(element => element.scrollIntoView({ block: "start" }));
    await expect(nav.getByRole("button", { name: "Business details" })).toHaveAttribute("aria-current", "location");
    await expect(nav).toBeInViewport();
    await jumpToSection(report, "Overview", "overview");
  }
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("outcome groups explain separate office and filing checks and jump to saved evidence", async ({ page }, info) => {
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: {
      ...linkedBusiness.run, status: "needs_review",
      details: {
        ...COMPLETED_VERIFY.details,
        addresses: [{ ...COMPLETED_VERIFY.details.addresses[0], risk_rating: "Moderate", location_count: 21, property_type: "commercial" }],
        registrations: [{ ...COMPLETED_VERIFY.details.registrations[0], sub_status: null }],
        // Short provider labels repeat and arrive in mixed order. Only the individual status determines the group.
        checks: [
          { category: "address", label: "Office Address", sub_label: "Verified", status: "match" },
          { category: "address", label: "Address Risk", sub_label: "Moderate", status: "review" },
          { category: "address", label: "Office Address", sub_label: "Deliverable", status: "match" },
          { category: "address", label: "Office Address", sub_label: "Moderate frequency", status: "review" },
          { category: "address", label: "Office Address", sub_label: "Commercial", status: "match" },
          { category: "sos", label: "SOS Filings", sub_label: "Submitted Active", status: "match" },
          { category: "sos", label: "SOS Domestic Sub-status", sub_label: "Not Provided by State", status: "review" },
          { category: "sos", label: "SOS Filings", sub_label: "Active", status: "match" },
          { category: "sos", label: "SOS Filings", sub_label: "Domestic Active", status: "match" },
          { category: "business_connections", label: "Connections", sub_label: "Found", status: "review" },
          { category: "watchlist", label: "Watchlist", sub_label: "No Hits", status: "match" },
          { category: "name", label: "Business Name", sub_label: "Verified", status: "match" },
        ],
      },
    },
  } } });
  const report = livePanel(page);
  const overview = reportSection(report, "overview");
  const research = report.getByRole("region", { name: "Research findings", exact: true });
  const issues = research.locator('details[data-report-section="checks-review"]');
  const passed = research.locator('details[data-report-section="checks-passed"]');
  await expect(overview.locator('dl[aria-label="Finding result counts"] dd')).toHaveText(["0", "4", "8", "0"]);
  await expect(research.locator("details[open]")).toHaveCount(2);
  await expect(research.locator("details > summary")).toHaveText([/Needs review/i, /Passed/i]);
  await expect(issues.locator('li[data-report-result="review"]')).toHaveCount(4);
  await expect(passed.locator('li[data-report-result="passed"]')).toHaveCount(8);
  await expect(issues.locator('[data-finding-index="3"]')).toContainText("21–100");
  const titles = await research.locator("li[data-finding-index] h4").allTextContents();
  expect(new Set(titles.map(title => title.trim().toLowerCase())).size).toBe(12);
  await expect(issues.locator("[data-next-step]")).toHaveText([/\S/, /\S/, /\S/, /\S/]);
  await expect(passed.locator("[data-next-step]")).toHaveCount(0);
  await expect(passed.locator('[data-finding-index="0"] h4')).toHaveText("Office address match");
  await expect(passed.locator('[data-finding-index="2"] h4')).toHaveText("Mail delivery");
  await expect(passed.locator('[data-finding-index="4"] h4')).toHaveText("Property type");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await jumpToSection(report, "Overview", "overview");
  await page.screenshot({ path: info.outputPath("middesk-outcomes-overview.png"), animations: "disabled" });
  const viewport = page.viewportSize()!;
  if (viewport.width < 600) {
    await jumpToSection(report, "Findings", "findings");
    const menu = reportNavigation(report);
    await expect(issues.locator("summary")).toBeInViewport();
    expect((await issues.locator("summary").boundingBox())!.y).toBeGreaterThanOrEqual(
      await menu.evaluate(node => node.getBoundingClientRect().bottom - 1),
    );
    await page.screenshot({ path: info.outputPath("middesk-outcomes-phone.png"), animations: "disabled" });
    // Capture the whole stack without Playwright centering a tall element mid-scroll.
    const height = Math.ceil((await research.boundingBox())!.height) + 200;
    await page.setViewportSize({ ...viewport, height });
    await jumpToSection(report, "Findings", "findings");
    for (const group of [issues, passed]) {
      const offset = await group.evaluate(node => node.querySelector("summary")!.getBoundingClientRect().top - node.getBoundingClientRect().top);
      expect(Math.abs(offset)).toBeLessThan(3);
    }
  }
  await research.screenshot({ path: info.outputPath("middesk-outcomes-findings.png"), animations: "disabled" });
  if (viewport.width < 600) await page.setViewportSize(viewport);

  const original = research.getByRole("button", { name: "Middesk labels" });
  await expect(original).toHaveAttribute("aria-pressed", "false");
  await original.click();
  await expect(original).toHaveAttribute("aria-pressed", "true");
  await expect(research.locator("[data-original-label]")).toHaveCount(12);
  await expect(issues.locator('[data-finding-index="3"] [data-original-label]')).toHaveText("Office Address · Moderate frequency");
  await expect(passed.locator('[data-finding-index="2"] [data-original-label]')).toHaveText("Office Address · Deliverable");
  await expect(issues.locator('[data-finding-index="9"]')).toContainText("1 possible business connection.");
  await original.click();
  await expect(research.locator("[data-original-label]")).toHaveCount(0);
  await overview.getByRole("button", { name: "Business connections", exact: true }).click();
  const connection = issues.locator('[data-finding-index="9"]');
  await expect(connection).toBeFocused();
  await expect(issues.locator("summary")).toBeInViewport();
  expect((await connection.boundingBox())!.y).toBeGreaterThanOrEqual(
    await issues.locator("summary").evaluate(node => node.getBoundingClientRect().bottom - 1),
  );
  await issues.locator("summary").click();
  await report.getByRole("combobox", { name: "Jump to detail" }).selectOption("topic-addresses");
  await expect(issues.locator('[data-finding-index="1"]')).toBeFocused();
  await expect(issues).toHaveJSProperty("open", true);
  const addresses = reportSection(report, "evidence").locator('details[data-report-section="addresses"]');
  await addresses.locator("summary").click();
  await expect(addresses).toHaveJSProperty("open", false);
  await issues.locator('[data-finding-index="3"] button[data-evidence-target="addresses"]').click();
  await expect(addresses).toHaveJSProperty("open", true);
  await expect(addresses).toBeFocused();
  await expect(addresses).toBeInViewport();
  await passed.locator("summary").click();
  await expect(passed).toHaveJSProperty("open", false);
  await overview.getByRole("button", { name: "Jump to passed checks" }).click();
  await expect(passed).toHaveJSProperty("open", true);
  await expect(passed).toBeFocused();
  await expect(passed).toBeInViewport();
  await expect(reviewAdditional(page)).toBeDisabled();
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("unknown and incomplete checks keep their own wording, status and evidence", async ({ page }) => {
  const f = await fixture(page, { dark: true, production: { read: {
    ...linkedBusiness, run: {
      ...linkedBusiness.run, details: { checks: [
        { category: "address", label: "Office Address", sub_label: "Verified", status: "pending" },
        { category: "address", label: "Office Address", sub_label: "Unusual property", detail: "See application.", status: "review" },
        { category: "business_connections", label: "Connections", sub_label: "Found", status: "review" },
        { category: "tin", label: "TIN Match", sub_label: "Mismatch", status: "no_match" },
        { category: "sos", label: "SOS Filings", sub_label: "Domestic Active", status: "match" },
      ] },
    },
  } } });
  const findings = reportSection(livePanel(page), "findings");
  await expect(findings.locator("details[open]")).toHaveCount(4);
  await expect(findings.locator('[data-report-result="flagged"]')).toContainText("different business name");
  await expect(findings.locator('[data-report-result="passed"]')).toContainText("state of formation");
  await expect(findings.locator('[data-report-result="unassessed"]')).toContainText("no final result");
  await expect(findings.locator('[data-report-result="unassessed"]')).toContainText("Provider label · Verified");
  await expect(findings.locator('[data-finding-index="1"]')).toContainText("Unusual property");
  await expect(findings.locator('[data-finding-index="1"]')).toContainText("See application.");
  await expect(findings.locator('[data-finding-index="2"]')).toContainText("possible links");
  await expect(findings).not.toContainText("0 possible");
  await expect(findings).not.toContainText("The submitted address matched");
  await expect(findings.locator("[data-evidence-target]")).toHaveCount(0);
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("the saved report navigation moves between expanded sections without ordering or fetching the PDF", async ({ page }, info) => {
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: {
      ...linkedBusiness.run, status: "needs_review", ucc: COMPLETE_UCC,
      details: { ...COMPLETED_VERIFY.details, checks: [
        ...COMPLETED_VERIFY.details.checks,
        { category: "tin", label: "Tax ID match", status: "no_match", detail: "Synthetic mismatch" },
        { category: "registration", label: "Registration status", status: "review", detail: "Check filing date" },
        { category: "watchlist", label: "Watchlist screening", status: "pending" },
      ] },
      products: productStates({
        ucc_liens: { status: "complete", can_request: false, count: 1 },
        industry_classification: { status: "complete", can_request: false, count: 1,
          records: [{ title: "Cabinet making", fields: [{ label: "NAICS", value: "337110" }] }] },
        litigations: { status: "complete", can_request: false, count: 0 },
        tax_liens: { status: "pending", can_request: false },
      }),
    },
  } } });
  const report = livePanel(page);
  const nav = reportNavigation(report);
  const overview = reportSection(report, "overview");
  await expect(nav).toBeVisible();
  await expect(overview.locator('dl[aria-label="Finding result counts"] dd')).toHaveText(["1", "1", "1", "1"]);
  await expect(reportSection(report, "findings").locator("details[open]")).toHaveCount(4);
  await expect(reportSection(report, "searches").getByText("337110", { exact: true })).toBeVisible();
  await expect(reportSection(report, "ucc").getByText(/SYNTH-UCC-569/)).toBeVisible();
  await expect(reportSection(report, "evidence").getByText("SYNTH-REG-294", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await jumpToSection(report, "Overview", "overview");
  await page.screenshot({ path: info.outputPath("middesk-report-overview.png"), animations: "disabled" });
  await jumpToSection(report, "Findings", "findings");
  const finding = reportSection(report, "findings").getByRole("listitem").filter({ hasText: "Synthetic mismatch" });
  await reportSection(report, "findings").locator('details[data-report-section="checks-flagged"] summary').click();
  await expect(finding).toBeHidden();
  await overview.getByRole("button", { name: "Tax ID match" }).click();
  await expect(finding).toBeFocused();
  await expect(finding).toBeInViewport();
  await expect(overview.getByRole("button", { name: /UCC filings/ })).toHaveAttribute("data-state", "found");
  await expect(overview.getByRole("button", { name: /Litigation/ })).toHaveAttribute("data-state", "none");
  const pending = overview.getByRole("button", { name: /Tax liens/ });
  await expect(pending).toHaveAttribute("data-state", "unknown");
  await expect(pending).toContainText("Pending");
  const liens = reportSection(report, "searches").locator('details[data-report-section="tax_liens"]');
  await liens.locator("summary").click();
  await expect(liens).toHaveJSProperty("open", false);
  await pending.click();
  await expect(liens).toHaveJSProperty("open", true);
  await expect(liens).toBeFocused();
  await expect(liens).toBeInViewport();
  await jumpToSection(report, "Search results", "searches");
  await jumpToSection(report, "UCC filings", "ucc");
  await jumpToSection(report, "Business details", "evidence");
  const registrations = reportSection(report, "evidence").locator('[data-report-section="registrations"]');
  await report.getByRole("combobox", { name: "Jump to detail" }).selectOption("registrations");
  await expect(registrations).toBeFocused();
  await expect(registrations).toBeInViewport();
  await jumpToSection(report, "Additional searches", "orders");
  await expect(reviewAdditional(page)).toBeDisabled();
  await jumpToSection(report, "Overview", "overview");
  const base = `/api/v1/application-profiles/${PROFILE}/middesk/production`;
  expect(f.calls.map(call => call.path)).toEqual([base]);
  await expect(nav.getByRole("button", { name: "Full report" })).toHaveCount(0);
  await expect(reportSection(report, "report")).toHaveCount(0);
  await expect(report.getByText("Read full Middesk report")).toHaveCount(0);
  await openPdf(page);
  await expect(pdfDialog(page).getByRole("img", { name: "Middesk report page 1" })).toBeVisible();
  expect(f.calls.map(call => call.path)).toEqual([base, base + "/runs/" + COMPLETED_VERIFY.id + "/report.pdf"]);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("dark report distinguishes active liens from active businesses and charts only disclosed filings", async ({ page }, info) => {
  const f = await fixture(page, { dark: true, production: { read: {
    ...linkedBusiness, run: {
      ...linkedBusiness.run, report_available: false,
      details: { ...COMPLETED_VERIFY.details, addresses: [{ ...COMPLETED_VERIFY.details.addresses[0], risk_rating: "High" }] },
      products: productStates({ ucc_liens: { status: "complete", can_request: false, count: 4 } }),
      ucc: { ...COMPLETE_UCC, filing_count: 4, filings: [
        ...COMPLETE_UCC.filings, { ...COMPLETE_UCC.filings[0], filing_number: "SYNTH-UCC-570", status: "terminated" },
      ] },
    },
  } } });
  const report = livePanel(page);
  const ucc = reportSection(report, "ucc");
  const evidence = reportSection(report, "evidence");
  await expect(ucc).toContainText("4 UCC filings returned. 2 with available details.");
  await expect(ucc.locator("figcaption")).toContainText("2 shown");
  await expect(ucc).toContainText("No principal or liability");
  await expect(ucc.locator("figure li strong")).toHaveText(["1", "1"]);
  await expect(ucc.locator('dd [data-tone="warn"]')).toHaveText("active");
  await expect(evidence.locator('dd [data-tone="ok"]').getByText("active", { exact: true }).first()).toBeVisible();
  await expect(evidence.locator('dd [data-tone="danger"]')).toHaveText("High");
  await expect(reportNavigation(report).getByRole("button", { name: /^(Search results|Full report)/i })).toHaveCount(0);
  await jumpToSection(report, "UCC filings", "ucc");
  await page.screenshot({ path: info.outputPath("middesk-ucc-dark.png"), animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(f.calls.map(call => call.method)).toEqual(["GET"]);
  clean(f);
});

test("saved Verify evidence and its PDF are visible while UCC is not ordered", async ({ page }, info) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: null,
    run: { ...COMPLETED_VERIFY, ucc: NOT_ORDERED_UCC },
  } } });
  const verification = livePanel(page);
  await expect(verification.getByRole("heading", { name: "UCC filings" })).toBeVisible();
  const evidence = verification.getByRole("region", { name: "Provider evidence", exact: true });
  await expect(verification.getByRole("region", { name: "UCC filings", exact: true })).toContainText("Not requested");
  await expect(verification).toContainText("Office address verified");
  const checks = verification.getByRole("region", { name: "Research findings", exact: true });
  await expect(checks.locator("details:not([open])")).toHaveCount(0);
  await expect(checks.getByText("Postal records match", { exact: true })).toBeVisible();
  await expect(evidence.getByText("Watchlist hits reported", { exact: true }).locator("..").locator("dd")).toHaveText("0");
  await expect(evidence.locator("details[open]")).toHaveCount(5);
  await expect(evidence.getByText("Synthetic Cabinetry Studio", { exact: true })).toBeVisible();
  await expect(evidence.getByText("Manager", { exact: true })).toBeVisible();
  await expect(evidence.getByText("SYNTH-REG-294", { exact: true })).toBeVisible();
  await expect(evidence.getByText("Good standing", { exact: true })).toBeVisible();
  await expect(evidence.getByText("registration, lien", { exact: true })).toBeVisible();
  await expect(evidence.getByText("Linked lien sources", { exact: true }).locator("..").locator("dd")).toHaveText("1");
  await expect(evidence.getByText("Lien source states", { exact: true }).locator("..").locator("dd")).toHaveText("NY");
  await expect(evidence.getByText(NEW_ADDRESS.address_line1, { exact: false })).toBeVisible();
  await expect(evidence.getByText("Synthetic Cabinets Supply", { exact: true })).toBeVisible();
  await checkReportHeader(page, refreshReport(page));
  await expect(verification.getByText("Open in Middesk")).toHaveCount(0);
  await reportActions(page).click();
  await expect(reportMenu(page)).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("middesk-header-menu.png"), animations: "disabled" });
  const providerLink = reportMenu(page).getByRole("menuitem", { name: "Open in Middesk", exact: true });
  await expect(providerLink).toHaveAttribute("href", "https://app.middesk.com/businesses/" + COMPLETED_VERIFY.provider_business_id);
  await expect(providerLink).toHaveAttribute("target", "_blank");
  await expect(providerLink).toHaveAttribute("rel", "noopener noreferrer");
  expect(f.calls.filter(call => call.path.endsWith("/report.pdf"))).toHaveLength(0);
  await viewPdf(page).click();
  await expect(reportMenu(page)).toHaveCount(0);
  const reader = pdfDialog(page);
  await expect(reader.getByRole("navigation", { name: "Middesk report pages" })).toBeVisible();
  await expect(reader.getByRole("img", { name: "Middesk report page 1" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("middesk-pdf-viewer.png"), animations: "disabled" });
  const [download] = await Promise.all([
    page.waitForEvent("download"), reader.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  expect(await readFile(await download.path())).toEqual(pdfFontCompatibility);
  expect(f.calls.filter(call => call.path.endsWith("/report.pdf"))).toHaveLength(1);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("an existing Middesk business can open before the PDF is ready", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: { ...PRODUCTION_RUN, provider_business_id: COMPLETED_VERIFY.provider_business_id },
  } } });
  await reportActions(page).click();
  await expect(reportMenu(page).getByRole("menuitem", { name: "Open in Middesk" })).toBeVisible();
  await expect(viewPdf(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(reportMenu(page)).toHaveCount(0);
  expect(f.calls.map(call => call.path)).toEqual([readinessPath]);
  clean(f);
});

test("UCC amounts accept optional whole, nonnegative, safe cents only", () => {
  for (const key of ["loan_principal_amount_cents", "liability_cents"]) {
    const valid = (amount: unknown) => isMiddeskProductionUcc({
      ...COMPLETE_UCC, filings: [{ ...COMPLETE_UCC.filings[0], [key]: amount }],
    });
    for (const amount of [undefined, null, 0, 12345]) expect(valid(amount)).toBe(true);
    for (const amount of [-1, 1.25, "100", Number.MAX_SAFE_INTEGER + 1]) expect(valid(amount)).toBe(false);
  }
});

test("sparse lien and case rows keep their columns and distinguish UCC amounts from missing data", async ({ page }, info) => {
  const base = COMPLETE_UCC.filings[0];
  const longParty = "Synthetic National Equipment Finance Corporation as representative for " + "Capital".repeat(9);
  const record = (title: string, data: Record<string, string>) => ({
    title, fields: Object.entries(data).map(([label, value]) => ({ label, value })),
  });
  const lien = { "Filing number": "SYNTH-01", State: "FL", Status: "open", Filed: "2026-04-30", "Secured parties": "Example agency" };
  const order = (number: string, state: string, amount: string) =>
    record("UCC filing", { "Filing number": number, State: state, "Loan principal": amount });
  const f = await fixture(page, { production: { read: {
    ...linkedBusiness, run: {
      ...linkedBusiness.run, report_available: false,
      products: productStates({
        tax_liens: { ...completedSearch, count: 2, records: [
          record("Federal tax lien", lien),
          record("State tax lien", { Liability: "$16,264.95", ...lien, "Filing number": "SYNTH-02", "Secured parties": longParty }),
        ] },
        litigations: { ...completedSearch, count: 2, records: [
          record("Synthetic case A", { "Case number": "A", Status: "open", Filed: "2026-03-01" }),
          record("Synthetic case B", { Filed: "2026-05-05", "Case number": "B", Jurisdiction: longParty }),
        ] },
        ucc_liens: { ...completedSearch, count: 4, records: [
          order("B", "NY", "$22.00"), order("C", "NY", "$33.00"), order("A", "FL", "$44.00"),
          order("D", "NY", "$55.00"), order("D", "NY", "$66.00"),
        ] },
      }),
      ucc: { ...COMPLETE_UCC, filing_count: 4, filings: [
        { ...base, filing_number: "A", loan_principal_amount_cents: null, lapse_date: null },
        { ...base, filing_number: "B", loan_principal_amount_cents: 7250001, liability_cents: 0, secured_parties: [longParty] },
        { ...base, filing_number: "C", liability_cents: 709, collateral: longParty },
        { ...base, filing_number: "D", filing_date: null, secured_parties: [] },
      ] },
    },
  } } });
  const report = livePanel(page);
  const searches = reportSection(report, "searches");
  const liens = searches.locator('[data-report-section="tax_liens"] li');
  const cases = searches.locator('[data-report-section="litigations"] li');
  const ucc = reportSection(report, "ucc").getByRole("list", { name: "Returned UCC filings" });
  const filings = ucc.locator(":scope > li");
  await expect(liens.first()).toContainText("Not reported");
  await expect(liens.last()).toContainText("$16,264.95");
  await expect(filings.nth(0)).not.toContainText("$");
  await expect(filings.nth(1)).toContainText("$72,500.01");
  await expect(filings.nth(1)).toContainText("$0.00");
  await expect(filings.nth(1)).not.toContainText("$22.00");
  await expect(filings.nth(2)).toContainText("$33.00");
  await expect(filings.nth(2)).toContainText("$7.09");
  await expect(filings.nth(3)).not.toContainText("$");
  const viewport = page.viewportSize()!;
  for (const width of viewport.width > 1000 ? [980, 1440, 1920] : [320, viewport.width]) {
    await page.setViewportSize({ ...viewport, width });
    for (const rows of [liens, cases, filings]) {
      const geometry = await rows.evaluateAll(items => items.map(item =>
        Array.from(item.querySelectorAll("dl[data-aligned] dt"), label => {
          const box = label.getBoundingClientRect();
          return { name: label.textContent, x: Math.round(box.x), width: Math.round(box.width) };
        })));
      expect(geometry[0].length).toBeGreaterThan(2);
      for (const row of geometry.slice(1)) expect(row).toEqual(geometry[0]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await report.locator("dl[data-aligned] dd").evaluateAll(cells =>
      cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1))).toBe(true);
  }
  await searches.screenshot({ path: info.outputPath("aligned-searches.png"), animations: "disabled" });
  await ucc.screenshot({ path: info.outputPath("aligned-ucc.png"), animations: "disabled" });
  expect(f.calls.every(call => call.method === "GET")).toBe(true);
  clean(f);
});

test("UCC requires separate confirmation and refreshes the existing Middesk run", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: null,
    run: { ...COMPLETED_VERIFY, ucc: NOT_ORDERED_UCC },
  } } });
  const verification = livePanel(page);
  const startUcc = verification.getByRole("button", { name: "Review UCC search", exact: true });
  const reviewUcc = page.getByRole("dialog", { name: "Review UCC search", exact: true });
  const base = `/api/v1/application-profiles/${PROFILE}/middesk/production/runs/${PRODUCTION_RUN.id}`;
  await startUcc.click();
  await expect(reviewUcc).toContainText(/Middesk/i);
  await expect(reviewUcc).toContainText("Synthetic Cabinetry LLC");
  await expect(reviewUcc).toContainText(/may incur a fee/i);
  await reviewUcc.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(reviewUcc).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  await startUcc.click();
  await reviewUcc.getByRole("button", { name: "Confirm and search", exact: true }).click();
  await expect(reviewUcc).toHaveCount(0);
  await expect(startUcc).toHaveCount(0);
  await expect(verification.getByRole("region", { name: "UCC filings", exact: true })).toContainText("Search pending");
  expect(posts(f)).toEqual([{ path: base + "/ucc", method: "POST", actor: "Bearer synthetic-staff-a", body: { confirmed: true } }]);
  await refreshReport(page).click();
  await expect(verification).toContainText("SYNTH-UCC-569");
  await expect(verification).toContainText("Synthetic Equipment Finance");
  await expect(verification).toContainText("Equipment");
  await expect(verification).toContainText("SYNTH-REG-294");
  await expect(startUcc).toHaveCount(0);
  expect(posts(f).map(call => call.path)).toEqual([base + "/ucc", base + "/refresh"]);
  await page.reload();
  await expect(verification).toContainText("SYNTH-UCC-569");
  expect(posts(f)).toHaveLength(2);
  clean(f);
});

test("a completed UCC search can confirm zero returned filings", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: null,
    run: { ...COMPLETED_VERIFY, ucc: { status: "complete", can_request: false, filing_count: 0, filings: [] } },
  } } });
  const verification = livePanel(page);
  await expect(verification.getByRole("heading", { name: "UCC filings" })).toBeVisible();
  await expect(verification).toContainText(/no UCC filings|no filings (found|returned)|0 filings/i);
  await expect(verification).not.toContainText(/not ordered/i);
  await expect(verification.getByRole("button", { name: "Review UCC search", exact: true })).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("legacy saved reports do not convert missing UCC coverage to zero filings", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: null,
    run: { ...PRODUCTION_RUN, status: "complete", report_available: true, provider_business_id: "https://synthetic.invalid/business" },
  } } });
  const verification = livePanel(page);
  await expect(verification.getByRole("heading", { name: "UCC filings" })).toBeVisible();
  await reportActions(page).click();
  await expect(viewPdf(page)).toBeEnabled();
  await expect(reportMenu(page).getByRole("menuitem", { name: "Open in Middesk", exact: true })).toHaveCount(0);
  await expect(verification.getByRole("region", { name: "UCC filings", exact: true })).toContainText("Status unavailable");
  await expect(verification).not.toContainText(/0 filings|no filings (found|returned)/i);
  await expect(verification.getByRole("button", { name: "Review UCC search", exact: true })).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("an unconfirmed provider submission blocks a replacement order", async ({ page }) => {
  const f = await fixture(page, { production: { ambiguous: true } });
  await reviewLive(page).click();
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Submission unconfirmed");
  await expect(reviewLive(page)).toHaveCount(0);
  await expect(refreshReport(page)).toHaveCount(0);
  await expect(reportActions(page)).toHaveCount(0);
  expect(posts(f)).toHaveLength(1);
  clean(f);
});

test("a lost response requires another confirmation and reuses its request ID", async ({ page }) => {
  const f = await fixture(page, { production: { rejectOnce: true } });
  await reviewLive(page).click();
  await confirmLive(page).click();
  await expect(livePanel(page).getByRole("alert")).toContainText("submission could not be confirmed");
  expect(posts(f)).toHaveLength(1);
  await reviewLive(page).click();
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Pending");
  expect(posts(f)).toHaveLength(2);
  expect(posts(f)[1].body).toEqual(posts(f)[0].body);
  clean(f);
});

test("ordinary files and profiles without a complete identity cannot start a live order", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: false, block_reason: "business_identity_required", business: null, run: null,
  } }, otherProfileVisible: false, fallback: true });
  await expect(livePanel(page)).toContainText("Save the legal business name on the file");
  await expect(reviewLive(page)).toHaveCount(0);
  await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (profile: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  await expect(page.getByText("Extended Research is unavailable for this file.")).toBeVisible();
  await expect(livePanel(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("a backend without the live endpoint still shows the existing sandbox pilot", async ({ page }) => {
  const f = await fixture(page, { production: { readStatus: 404 } });
  await expect(panel(page)).toBeVisible();
  await expect(livePanel(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("a saved live report needs no business details to reopen", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: null,
    run: { ...PRODUCTION_RUN, status: "complete", findings: [{ category: "name", label: "Legal name", status: "match" }] },
  } } });
  await expect(livePanel(page).getByRole("heading", { name: "Research findings" })).toBeVisible();
  await expect(livePanel(page)).not.toContainText("Save the legal business name");
  await expect(reviewLive(page)).toHaveCount(0);
  expect(f.calls).toHaveLength(1);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("a legacy file accepts a reviewed business address only after manual confirmation", async ({ page }) => {
  const f = await fixture(page, { production: { read: {
    enabled: true, block_reason: null, business: { legal_name: PRODUCTION_BUSINESS.legal_name, address: null }, run: null,
  } } });
  await reviewLive(page).click();
  await expect(liveReview(page)).toContainText(PRODUCTION_BUSINESS.legal_name);
  await expect(liveReview(page).getByRole("textbox", { name: /legal business name/i })).toHaveCount(0);
  await expect(confirmLive(page)).toBeDisabled();
  await liveReview(page).getByRole("textbox", { name: "Business street address" }).fill(NEW_ADDRESS.address_line1);
  await liveReview(page).getByRole("textbox", { name: "City" }).fill(NEW_ADDRESS.city);
  await liveReview(page).getByRole("textbox", { name: "State" }).fill("ny");
  const zip = liveReview(page).getByRole("textbox", { name: "ZIP code" });
  await zip.fill("NYC");
  await expect(confirmLive(page)).toBeDisabled();
  await zip.fill(NEW_ADDRESS.postal_code);
  await expect(confirmLive(page)).toBeEnabled();
  expect(posts(f)).toEqual([]);
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Pending");
  expect(posts(f)).toHaveLength(1);
  expect(posts(f)[0].body).toMatchObject({ confirmed: true, business: PRODUCTION_BUSINESS });
  clean(f);
});


test("live confirmation fills only missing business address fields and refreshes the file after save", async ({ page }) => {
  const revision = "a".repeat(64);
  const f = await fixture(page, { production: { savesAddress: true, read: {
    enabled: true,
    block_reason: null,
    identity_revision: revision,
    business: { legal_name: PRODUCTION_BUSINESS.legal_name, address: null, address_defaults: { city: NEW_ADDRESS.city, state: NEW_ADDRESS.state } },
    run: null,
  } } });
  await reviewLive(page).click();
  const dialog = liveReview(page);
  await expect(dialog).toContainText("saves the completed business details on this file");
  const city = dialog.getByRole("textbox", { name: "City" });
  await expect(city).toHaveValue(NEW_ADDRESS.city);
  await expect(city).not.toBeEditable();
  const state = dialog.getByRole("textbox", { name: "State" });
  await expect(state).toHaveValue(NEW_ADDRESS.state);
  await expect(state).not.toBeEditable();
  await expect(confirmLive(page)).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Business street address" }).fill(NEW_ADDRESS.address_line1);
  await dialog.getByRole("textbox", { name: "ZIP code" }).fill(NEW_ADDRESS.postal_code);
  await expect(page.getByTestId("fixture-contact-refreshes")).toHaveText("0");
  expect(posts(f)).toEqual([]);
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Business details saved on this file.");
  await expect(page.getByTestId("fixture-contact-refreshes")).toHaveText("1");
  expect(posts(f)).toHaveLength(1);
  expect(posts(f)[0].body).toMatchObject({ confirmed: true, business: PRODUCTION_BUSINESS, identity_revision: revision });
  clean(f);
});


test("a Super Admin can save a missing legal name while retaining the existing address for live verification", async ({ page }) => {
  const f = await fixture(page, { production: { savesName: true, read: {
    enabled: true,
    block_reason: null,
    business: { legal_name: null, address: NEW_ADDRESS },
    run: null,
  } } });
  await reviewLive(page).click();
  const dialog = liveReview(page);
  await expect(dialog).toContainText(NEW_ADDRESS.address_line1);
  await expect(dialog.getByRole("textbox", { name: "Business street address" })).toHaveCount(0);
  const name = dialog.getByRole("textbox", { name: "Legal business name" });
  await expect(confirmLive(page)).toBeDisabled();
  await name.fill("   ");
  await expect(confirmLive(page)).toBeDisabled();
  await name.fill(PRODUCTION_BUSINESS.legal_name);
  await expect(page.getByTestId("fixture-contact-refreshes")).toHaveText("0");
  expect(posts(f)).toEqual([]);
  await confirmLive(page).click();
  await expect(livePanel(page)).toContainText("Business details saved on this file.");
  await expect(page.getByTestId("fixture-contact-refreshes")).toHaveText("1");
  expect(posts(f)).toHaveLength(1);
  expect(posts(f)[0].body).toMatchObject({ confirmed: true, business: PRODUCTION_BUSINESS });
  clean(f);
});

test("a loan executive cannot supply the missing legal name for live verification", async ({ page }) => {
  const f = await fixture(page, { role: "loan_exec", production: { read: {
    enabled: false, block_reason: "business_identity_required", business: null, run: null,
  } } });
  await expect(livePanel(page)).toContainText("Ask a Super Admin to save the legal business name");
  await expect(reviewLive(page)).toHaveCount(0);
  expect(posts(f)).toEqual([]);
  clean(f);
});

test("UCC tracking links debts, separates balances, records evidence and protects stale edits", async ({ page }, info) => {
  const links = syntheticLinks(syncDone.id, "row:101", "Northline Advance");
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: syncDone }, tracking: links.tracking } });
  const summary = page.getByRole("region", { name: "UCC release plan" });
  const manage = page.getByRole("button", { name: "Manage UCC NY SYNTH-UCC-569" });
  const drawer = page.getByRole("dialog", { name: "Review UCC filing" });
  const save = drawer.getByRole("button", { name: "Save UCC review" });
  await expect(summary).toContainText("Equipment loan · New UCC planned");
  await expect(page.getByText("Possible MCA", { exact: true })).toBeVisible();
  await manage.click();
  await drawer.getByRole("checkbox", { name: /Northline Advance/ }).check();
  await drawer.getByLabel("Merchant cash advance").selectOption("yes");
  await drawer.getByLabel("Release tracking").selectOption("planned");
  await save.click();
  await expect(drawer).toHaveCount(0);
  expect(links.writes).toEqual([{ run_id: syncDone.id, revision: 0, debt_ids: ["row:101"],
    release_status: "planned", release_evidence: null, mca_override: "yes" }]);
  await page.reload();
  await expect(page.getByText("Confirmed MCA", { exact: true })).toBeVisible();
  await expect(page.getByText("Schedule balance $8,250.00")).toBeVisible();
  await expect(page.getByText("Payoff $8,000.00")).toBeVisible();
  await expect(summary).toContainText("1Release planned");
  await expect(summary).toContainText("1Linked to debt");
  await expect(summary).toContainText("0Payoffs to review");
  await expect(summary).toContainText("1New UCCs planned");
  await summary.scrollIntoViewIfNeeded();
  await summary.locator("..").screenshot({ path: info.outputPath("ucc-review.png") });
  await manage.click();
  await drawer.getByLabel("Release tracking").selectOption("confirmed");
  await expect(save).toBeDisabled();
  await drawer.getByLabel(/Release evidence/).fill("Test termination #1002");
  await save.click();
  await expect(page.getByText("Release evidence · Test termination #1002")).toBeVisible();
  await expect(summary).toContainText("1Confirmed");
  await expect(page.getByText(/Middesk still shows this filing as active/)).toBeVisible();
  await manage.click();
  links.record.filings[0].revision++;
  await drawer.getByRole("checkbox").uncheck();
  await save.click();
  await expect(drawer.getByRole("alert")).toContainText("changed");
  await drawer.getByRole("button", { name: "Reload links" }).click();
  await expect(drawer).toHaveCount(0);
  await manage.click();
  await expect(drawer.getByRole("checkbox")).toBeChecked();
  await drawer.getByRole("checkbox").uncheck();
  await save.click();
  await expect(summary).toContainText("0Linked to debt");
  expect(links.writes).toHaveLength(3);
  expect(links.writes[2].debt_ids).toEqual([]);
  expect(f.calls.filter(c => c.method !== "GET")).toEqual([]);
  clean(f);
});

test("UCC tracking leaves ambiguous filings read-only and keeps former links out of totals", async ({ page }) => {
  const links = syntheticLinks(syncDone.id, "row:101", "Northline Advance");
  const filing = links.record.filings[0];
  links.record.filings = [{ ...filing, filing_key: null },
    { ...filing, current: false, debt_ids: ["row:101"], release_status: "planned" }];
  const f = await fixture(page, { production: { read: { ...linkedBusiness, run: syncDone }, tracking: links.tracking } });
  const summary = page.getByRole("region", { name: "UCC release plan" });
  await expect(summary).toContainText("Missing from the current report");
  await expect(summary).toContainText("Northline Advance");
  await expect(summary).toContainText("0Release planned");
  await expect(page.getByText("A unique filing number and state are required to link debt.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Manage UCC/ })).toHaveCount(0);
  expect(links.writes).toHaveLength(0);
  clean(f);
});
