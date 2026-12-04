import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { packagePreviewPdf } from "./fixtures/packagePreviewSync";

// Actual CoverageCard, Actions menu, scoped package queries, PDF reader and
// share composer. Only authentication, saved records and unrelated APIs are
// synthetic. No live customer files or messages are used.
const BASE = "http://localhost:9137";
let script: Buffer, css: Buffer, pdfjsRoot: string;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  pdfjsRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-coverage-plan-packages-"));
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const special: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "export function useCurrentUser(){const scope=window.fixtureScope;const q=useQuery({queryKey:['auth-me',scope],queryFn:()=>call('/auth/me'),retry:false});return{...q,authReady:Boolean(q.data),authScope:scope};}",
    useSaveFinancialPlan: "export function useSaveFinancialPlan(profile){const[pending,setPending]=useState(false);return{isPending:pending,mutateAsync:async value=>{setPending(true);try{const r=await call('/application-profiles/'+profile+'/financial-plan',{method:'PUT',body:JSON.stringify(value)});window.fixtureSaved(r.record);return r}finally{setPending(false)}}};}",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useState}from'react';import{useQuery}from'@tanstack/react-query';import{api}from'@/lib/api';const call=(url,opts)=>api(url,{...opts,authToken:window.fixtureScope});${names.map(name => special[name] || `export const ${name}=()=>({data:null,isLoading:false,isPending:false,refetch:async()=>({}),mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken:async()=>window.fixtureScope});export const visualQaUser=()=>null;export const isVisualQa=false;",
    "next/link": "export default({href,children,...props})=><a href={href} {...props}>{children}</a>;",
    "next/navigation": "const router={push:()=>{},replace:()=>{},refresh:()=>{}};export const useRouter=()=>router;export const useParams=()=>({token:window.fixtureToken||location.pathname.split('/').pop()});export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>location.pathname;",
    "@/lib/safeOpen": "export const openSignedUrl=url=>{window.fixtureOpenedUrls.push(url);return true};",
    "next/dynamic": "import React,{lazy,Suspense}from'react';export default(loader)=>{const C=lazy(async()=>{const v=await loader();return typeof v==='function'?{default:v}:v});return p=><Suspense fallback={<p>Loading PDF reader…</p>}><C {...p}/></Suspense>};",
    "@/components/application/FinancialWorkspace": "export const FinancialWorkspace=()=>null;",
    "./EbitdaRefinanceComparison": "export const EbitdaRefinanceComparison=()=>null;",
    "./RevenueTrendPanel": "export const RevenueTrendPanel=()=>null;",
    "./FinancialReviewDrawer": "export const FinancialReviewDrawer=()=>null;",
    "./CockpitCharts": "export const SERIES={};export const ChartCard=()=>null;export const ColumnChart=()=>null;export const LineChart=()=>null;export const Meter=()=>null;",
  };
  mocks["./useApi"] = mocks["@/hooks/useApi"];
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{CoverageCard}from'@/components/file/cockpit/CoverageCard';import{BackgroundSaveProvider}from'@/components/shell/BackgroundSaveProvider';import BucketSharePage from'@/app/buckets/share/[token]/page';import{marketplaceCockpit,marketplacePlan}from'./tests/fixtures/marketplacePanel';import'@/app/globals.css';import'@/app/app-extras.css';
    window.fixtureScope='staff-a';window.fixtureOpenedUrls=[];
    function PublicApp(){const[revision,setRevision]=useState(0);window.fixtureChangeToken=token=>{window.fixtureToken=token;setRevision(v=>v+1)};return <div data-revision={revision}><BucketSharePage/></div>}
    function App(){const[record,setRecord]=useState(marketplacePlan()),[profile,setProfile]=useState('file-a'),[workspace,setWorkspace]=useState(false),[revision,setRevision]=useState(0);window.fixtureSaved=setRecord;window.fixtureChangeAccount=()=>{window.fixtureScope='staff-b';setRevision(v=>v+1)};const c=marketplaceCockpit(record);c.profile_id=profile;c.debt.obligations=[{id:'row:advance',kind:'row',lender:'Example Advance',category:'merchant_cash_advance',is_mca:true,monthly:8000,balance:60000,payoff:60000,original_amount:80000,in_debt_service:true,count_in_dscr:true,cadence:'monthly',source:'debt_schedule_row',origin:'admin'},{id:'row:term',kind:'row',lender:'Example Bank',category:'term_loan',is_mca:false,monthly:2000,balance:100000,payoff:100000,original_amount:120000,in_debt_service:true,count_in_dscr:true,cadence:'monthly',source:'debt_schedule_row',origin:'admin'}];c.debt.rows=[];c.debt.service={schedule_authoritative:true,monthly:10000,annual:120000,source:'debt_schedule_rows'};
    return <main style={{maxWidth:1250,margin:'auto',padding:16}} data-revision={revision}><div className='row'><button onClick={()=>setProfile('file-b')}>Change file</button><button onClick={()=>setWorkspace(v=>!v)}>Toggle full plan</button></div><CoverageCard workspaceTool={workspace?'coverage':undefined} cockpit={c} months={[]} summary={c.bank.summary} accountLabel='All accounts' businessName={'Example Fabrication LLC · '+profile} canEdit canReviewDebt profileId={profile} canRecordTerms={false} onRecordTerms={()=>{}} onRefresh={async()=>{}} showSummary={false} entry={!workspace}/></main>}
    createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><BackgroundSaveProvider>{location.pathname.startsWith('/buckets/share/')?<PublicApp/>:<App/>}</BackgroundSaveProvider></QueryClientProvider>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: BASE }) }, loader: { ".module.css": "local-css" }, external: ["node:module", "node:fs", "node:fs/promises", "node:path", "node:url", "@napi-rs/canvas"], logLevel: "silent", plugins: [{ name: "unrelated-services", setup(build: { onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, args => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root })); } }] });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  css = Buffer.from((await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(directory, "app.css"), "utf8"), { from: path.join(directory, "app.css") })).css);
});
const stamp = "2026-12-03T12:00:00Z", digest = "a".repeat(64), hash = createHash("sha256").update(packagePreviewPdf).digest("hex");
const side = (dscr: number) => ({ income_annual: 180000, debt_service_annual: 120000, dscr, cash_surplus_annual: 60000, cash_shortfall_annual: 0 });
function snapshot(version: number) { return { schema_version: 1, signature: digest, status: "complete", monthly: { before: 10000, removed: 8000, retained: 2000, new_loan: version === 1 ? 3000 : 1900, other: 100, after: version === 1 ? 5100 : 4000, relief: version === 1 ? 4900 : 6000, relief_pct: version === 1 ? 49 : 60, annualized_run_rate_relief: version === 1 ? 58800 : 72000, currency: "USD", complete: true, basis: "Accepted saved debt schedule" }, balances: { before: 160000, retired: 60000, payoffs: 60000, retained: 100000, new_principal: 175000, after: 275000, currency: "USD", complete: true }, coverage: { before: side(1.5), after: { ...side(version === 1 ? 2.94 : 3.75), debt_service_annual: version === 1 ? 61200 : 48000, cash_surplus_annual: version === 1 ? 118800 : 132000 }, comparison: { has_nonpositive_earnings: false, shortfall_reduction_annual: 0, note: "Coverage compares the saved earnings and regular debt service." }, ebitda_annual: 180000, source_earnings_annual: 180000, projected_earnings_annual: 180000, earnings_kind: "profit_and_loss", earnings_label: "Reviewed annual EBITDA", currency: "USD", period: "2025", basis: "accrual" }, obligations: { retired: [], retained: [], unresolved: [] }, loan: { phases: [] }, sources: [{ file_name: "Fictional reviewed P&L.pdf", period_start: "2025-01-01", period_end: "2025-12-31" }], warnings: [] }; }
function row(version: number, profile = "file-a") { return { id: `package-${version}`, profile_id: profile, bucket_id: `bucket-${profile}`, bucket_file_id: `pdf-${version}`, version, title: "Coverage plan", file_name: `Coverage-plan-${profile}-v${version}.pdf`, created_at: `2026-12-03T13:0${version}:00Z`, created_by_name: "Example Loan Executive", pdf_sha256: hash, size_bytes: packagePreviewPdf.length, source_digest: digest, saved_plan_updated_at: stamp, is_latest: version === 2, source_status: version === 1 ? "stale" : "current", download_available: true, share_available: true }; }
type Write = { path: string; body: Record<string, unknown> };
type State = { role: string; version: number; digest: string; stamp: string; reads: string[]; writes: Write[]; failHistory: boolean; generateFailure: number; denied: boolean; canGenerate: boolean; shareDelay: Promise<void> | null; detailDelay: Promise<void> | null; corruptPdf: boolean; deliveryOnly: boolean; publicDownload: boolean; publicDelay: Promise<void> | null; publicCalls: Array<{ path: string; auth: string; body: Record<string, unknown> | null }> };
async function open(page: Page, role = "super_admin") {
  const errors: string[] = [], state: State = { role, version: 2, digest, stamp, reads: [], writes: [], failHistory: false, generateFailure: 0, denied: false, canGenerate: true, shareDelay: null, detailDelay: null, corruptPdf: false, deliveryOnly: true, publicDownload: true, publicDelay: null, publicCalls: [] };
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${BASE}/**`, async route => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname.startsWith("/pdfjs/")) {
      const relative = decodeURIComponent(pathname.slice(7));
      const file = path.resolve(pdfjsRoot, relative === "pdf.worker.min.mjs" ? "build/pdf.worker.min.mjs" : relative);
      if (!file.startsWith(pdfjsRoot + path.sep)) return route.fulfill({ status: 404 });
      return route.fulfill({ contentType: file.endsWith(".mjs") ? "text/javascript" : "application/octet-stream", body: await readFile(file) });
    }
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/immutable/coverage-v2.pdf") return route.fulfill({ contentType: "application/pdf", body: packagePreviewPdf });
    if (pathname.startsWith("/api/v1/buckets/share/")) {
      const body = request.method() === "POST" ? request.postDataJSON() : null;
      state.publicCalls.push({ path: pathname, auth: request.headers().authorization || "", body });
      const file = { id: "pdf-2", file_name: "Example-coverage-plan-v2.pdf", content_type: "application/pdf", size_bytes: packagePreviewPdf.length, created_at: stamp, preview_url: state.deliveryOnly ? null : `${BASE}/immutable/coverage-v2.pdf` };
      if (pathname.endsWith("/access")) {
        if (body.passcode !== "123456" || state.denied) return json({ detail: "Invalid passcode" }, 403);
        const result = { bucket: { name: "Coverage Plan package", client_name: null, purpose: "Saved Coverage Plan illustration" }, share: { recipient_name: "Example client", can_download: state.publicDownload, can_add_notes: true, file_delivery_only: state.deliveryOnly }, files: [file], notes: [{ id: "note-1", author_name: "Example desk", content: "A shared note intended only for ordinary room shares", created_at: stamp }] };
        if (state.publicDelay) await state.publicDelay;
        return route.fulfill({ json: result }).catch(() => {});
      }
      if (pathname.endsWith("/review")) return json({ file, preview_url: `${BASE}/immutable/coverage-v2.pdf`, annotations: [{ id: "annotation-1", file_id: "pdf-2", page_number: 1, x: .1, y: .1, width: .1, height: .1, comment: "Room review comment", author_name: "Example staff", created_at: stamp }] });
      if (pathname.endsWith("/download")) return json({ url: "https://files.example.test/exact-coverage-v2.pdf" });
      return json({ bucket: { name: "Coverage Plan package" }, recipient_name: "Example client", can_download: state.publicDownload, can_add_notes: true, file_delivery_only: state.deliveryOnly });
    }
    if (pathname === "/api/v1/auth/me") return json({ id: "example-staff", role: request.headers().authorization === "Bearer staff-b" ? "client" : state.role });
    const match = pathname.match(/^\/api\/v1\/application-profiles\/([^/]+)\/coverage-plan\/packages(?:\/([^/]+))?(?:\/(pdf|share))?$/);
    if (match) {
      const [, profile, id, action] = match;
      if (request.method() === "GET") state.reads.push(pathname + url.search); else state.writes.push({ path: pathname, body: request.postDataJSON() });
      if (state.denied) return json({ detail: "Access revoked" }, 403);
      if (!id && request.method() === "GET") {
        if (state.failHistory) return json({ detail: "History temporarily unavailable" }, 503);
        return json({ profile_id: profile, bucket_id: `bucket-${profile}`, current_source_digest: state.digest, saved_plan_updated_at: state.stamp, can_generate: state.canGenerate, unavailable_reason: state.canGenerate ? null : "Save an active plan and attach a live bucket before generating.", items: profile === "file-b" ? [] : Array.from({ length: state.version }, (_, index) => ({ ...row(index + 1, profile), is_latest: index + 1 === state.version })) });
      }
      if (!id && request.method() === "POST") {
        if (state.generateFailure) { const status = state.generateFailure; state.generateFailure = 0; if (status === 409) state.digest = "b".repeat(64); return json({ detail: "Saved source changed or PDF generation unavailable" }, status); }
        state.version++; return json({ ...row(state.version, profile), is_latest: true }, 201);
      }
      const version = Number(id.split("-")[1]);
      if (action === "pdf") return route.fulfill({ contentType: "application/pdf", body: state.corruptPdf ? Buffer.from("%PDF-wrong") : packagePreviewPdf });
      if (action === "share") {
        const result = { id: `share-${version}`, url: `${BASE}/buckets/share/exact-${version}`, passcode: "123456", expires_at: "2026-12-10T12:00:00Z", package_id: id, version, bucket_file_id: `pdf-${version}`, can_download: true };
        if (state.shareDelay) await state.shareDelay;
        return route.fulfill({ json: result }).catch(() => {});
      }
      const result = { ...row(version, profile), snapshot: snapshot(version) };
      if (state.detailDelay) await state.detailDelay;
      return route.fulfill({ json: result }).catch(() => {});
    }
    if (pathname.endsWith("/financial-plan") && request.method() === "PUT") {
      const body = request.postDataJSON(); state.writes.push({ path: pathname, body }); state.stamp = "2026-12-03T14:00:00Z"; return json({ profile_id: "file-a", record: { ...body, updated_at: state.stamp }, evaluation: { active: true }, levers: [], obligations: [] });
    }
    if (pathname.includes("/deal-budget")) return json({ profile_id: "file-a", revision: 1, can_edit: true, funding_mode: "single_investor", costs_confirmed: true, currency: "USD", rows: [], calculation: { status: "ready", gross_loan_amount: 175000, investor_funding_amount: 175000, net_client_cash: 175000, rows: [], warnings: [] }, financial_plan_evaluation: null });
    if (pathname.endsWith("/collateral")) return json({ profile_id: "file-a", enabled: false, properties: [], assets: [], revision: 1, can_edit: true, property_options: [], source_file_options: [] });
    if (pathname.startsWith("/api/")) throw new Error(`Unexpected fixture API ${pathname}`);
    return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(BASE);
  await expect(page.getByRole("region", { name: "Coverage plan", exact: true })).toBeVisible();
  return { state, errors };
}
const drawer = (page: Page) => page.getByRole("dialog", { name: "Coverage plan PDF packages", exact: true });
async function packages(page: Page) { await page.getByRole("button", { name: "Actions", exact: true }).click(); await page.getByRole("menuitem", { name: "Coverage plan PDF", exact: true }).click(); await expect(drawer(page)).toBeVisible(); }
const selected = (page: Page) => drawer(page).getByRole("region", { name: "Selected saved PDF" });
async function capture(page: Page, name: string, info: TestInfo) { if (!process.env.QC_COVERAGE_PACKAGE_SHOT_DIR) return; await mkdir(process.env.QC_COVERAGE_PACKAGE_SHOT_DIR, { recursive: true }); await page.screenshot({ path: path.join(process.env.QC_COVERAGE_PACKAGE_SHOT_DIR, `${name}-${info.project.name}.png`), fullPage: true }); }

test("Actions opens a lazy immutable history and saved relief comparison", async ({ page }, info) => {
  const f = await open(page); expect(f.state.reads).toEqual([]);
  await page.getByRole("button", { name: "Actions", exact: true }).focus(); await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions" }); await expect(menu.getByRole("menuitem", { name: "Edit debt schedule" })).toBeVisible(); await page.keyboard.press("End"); await page.keyboard.press("Enter");
  await expect(selected(page)).toContainText("Version 2"); await expect(drawer(page).getByRole("region", { name: "Saved plan financial comparison" })).toContainText("$6,000");
  await expect(drawer(page)).toContainText("60% lower monthly payments"); await expect(drawer(page)).toContainText("annualized run-rate relief");
  await expect(selected(page).getByRole("link", { name: "Open bucket" })).toHaveAttribute("href", "/admin/buckets?bucket=bucket-file-a");
  await capture(page, "coverage-plan-package", info);
  expect(await drawer(page).evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape"); await expect(drawer(page)).toBeHidden(); expect(f.errors).toEqual([]);
});

test("unsaved selections require an explicit save before a new bucket version", async ({ page }) => {
  const f = await open(page); await page.getByLabel("Pay off Example Advance", { exact: true }).check(); await packages(page);
  await expect(drawer(page).getByRole("button", { name: "Generate new version" })).toBeDisabled(); expect(f.state.writes).toEqual([]);
  await drawer(page).getByRole("button", { name: "Save plan before generating" }).click(); await expect(drawer(page).getByRole("button", { name: "Generate new version" })).toBeEnabled();
  expect(f.state.writes.filter(row => row.path.endsWith("/financial-plan"))).toHaveLength(1);
  await drawer(page).getByRole("button", { name: "Generate new version" }).click(); await expect(selected(page)).toContainText("Version 3");
  const write = f.state.writes.find(row => row.path.endsWith("/packages"))!; expect(write.body.expected_source_digest).toBe(digest); expect(write.body.expected_saved_plan_updated_at).toBe(f.state.stamp); expect(write.body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
  await expect(drawer(page).getByRole("button", { name: /Version 1/ })).toBeVisible(); await expect(drawer(page)).toContainText("Earlier PDFs stay unchanged"); expect(f.errors).toEqual([]);
});

test("document actions use named icon controls with touch targets and exact-version copy", async ({ page }, info) => {
  const f = await open(page); await packages(page);
  const toolbar=selected(page).getByRole('group',{name:'Saved PDF actions',exact:true});
  expect(await toolbar.evaluate(element=>getComputedStyle(element).justifyContent)).toMatch(/^(flex|flow)-end$/);
  const alignment=await toolbar.evaluate(element=>{const action=element.lastElementChild!.getBoundingClientRect(),box=element.getBoundingClientRect();return{gap:box.right-action.right,overflow:element.scrollWidth-element.clientWidth};});
  expect(alignment.gap).toBeLessThanOrEqual(2);expect(alignment.overflow).toBeLessThanOrEqual(1);
  expect(await drawer(page).getByRole('group',{name:'Coverage PDF actions',exact:true}).evaluate(element=>getComputedStyle(element).justifyContent)).toMatch(/^(flex|flow)-end$/);
  for (const name of ["Preview version 2", "Download version 2", "Share version 2"]) {
    const action = selected(page).getByRole("button", { name, exact: true }); await action.hover();await expect(page.getByRole('tooltip')).toHaveText(name); expect(await action.innerText()).toBe("");
    const box = await action.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(info.project.name === "mobile-390" ? 44 : 32); expect(box!.height).toBeGreaterThanOrEqual(info.project.name === "mobile-390" ? 44 : 32);
  }
  await selected(page).getByRole("link", { name: "Open bucket", exact: true }).hover();await expect(page.getByRole('tooltip')).toHaveText('Open bucket');
  await expect(drawer(page).getByRole("button", { name: "Generate new version", exact: true })).toHaveText("Generate new version");
  await page.evaluate(() => { const fixture = window as unknown as { copied: string[] }; fixture.copied = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value: string) => { fixture.copied.push(value); } } }); });
  await selected(page).getByRole("button", { name: "Share version 2", exact: true }).click(); await drawer(page).getByLabel("Recipient name", { exact: true }).fill("Example client"); await drawer(page).getByRole("button", { name: "Create secure link", exact: true }).click();
  const share = drawer(page).getByRole("group", { name: "Secure link for version 2", exact: true });
  for (const name of ["Copy link", "Copy access code"]) { const button = share.getByRole("button", { name, exact: true }); await button.hover();await expect(page.getByRole('tooltip')).toHaveText(name); expect(await button.innerText()).toBe(""); await button.click(); }
  expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([`${BASE}/buckets/share/exact-2`, "123456"]);
  await capture(page, "coverage-document-icons", info); expect(f.errors).toEqual([]);
});

test("an earlier version previews, downloads and shares only that immutable PDF", async ({ page }, info) => {
  const f = await open(page); await packages(page); await drawer(page).getByRole("button", { name: /Version 1/ }).click();
  await expect(selected(page)).toContainText("Source changed"); await expect(drawer(page)).toContainText("$4,900");
  await selected(page).getByRole("button", { name: "Preview version 1" }).click();
  const reader = page.getByRole("dialog", { name: "Coverage plan · version 1", exact: true }); await expect(reader).toBeVisible(); await expect(reader.locator("canvas").first()).toBeVisible();
  expect(f.state.reads.some(url => url.endsWith("package-1/pdf?download=false"))).toBe(true);
  await reader.getByRole("button", { name: "Close review", exact: true }).click();
  const downloaded = page.waitForEvent("download"); await selected(page).getByRole("button", { name: "Download version 1" }).click(); const download = await downloaded;
  expect(download.suggestedFilename()).toBe("Coverage-plan-file-a-v1.pdf"); expect(await readFile((await download.path())!)).toEqual(packagePreviewPdf);
  await selected(page).getByRole("button", { name: "Share version 1" }).click(); await drawer(page).getByLabel("Recipient name", { exact: true }).fill("Example client");
  await drawer(page).getByLabel("Recipient email (optional)").fill("client@example.test"); await drawer(page).getByRole("button", { name: "Create secure link" }).click();
  await expect(drawer(page).getByRole("group", { name: "Secure link for version 1" })).toContainText("123456"); await expect(drawer(page)).toContainText("No message has been sent");
  expect(f.state.writes).toEqual([{ path: "/api/v1/application-profiles/file-a/coverage-plan/packages/package-1/share", body: { recipient_name: "Example client", recipient_email: "client@example.test", ttl_days: 7, can_download: true } }]);
  await capture(page, "coverage-plan-package-share", info); expect(f.errors).toEqual([]);
});

test("generation retry preserves its idempotency key and prior saved history", async ({ page }) => {
  const f = await open(page); await packages(page); f.state.generateFailure = 503;
  await drawer(page).getByRole("button", { name: "Generate new version" }).click(); await expect(drawer(page).getByRole("alert")).toBeVisible(); await expect(selected(page)).toContainText("Version 2");
  await drawer(page).getByRole("button", { name: "Generate new version" }).click(); await expect(selected(page)).toContainText("Version 3");
  const writes = f.state.writes.filter(row => row.path.endsWith("/packages")); expect(writes).toHaveLength(2); expect(writes[0].body.idempotency_key).toBe(writes[1].body.idempotency_key); expect(f.errors).toEqual([]);
});

test("source conflict refreshes the saved state and requires another deliberate generation", async ({ page }) => {
  const f = await open(page); await packages(page); f.state.generateFailure = 409;
  await drawer(page).getByRole("button", { name: "Generate new version" }).click(); await expect(drawer(page).getByRole("alert")).toContainText("source figures changed");
  expect(f.state.writes.filter(row => row.path.endsWith("/packages"))).toHaveLength(1);
  await drawer(page).getByRole("button", { name: "Generate new version" }).click(); await expect(selected(page)).toContainText("Version 3"); expect(f.state.writes.at(-1)?.body.expected_source_digest).toBe("b".repeat(64));
});

test("late sharing responses cannot attach a link to a different selected version", async ({ page }) => {
  const f = await open(page); await packages(page); await selected(page).getByRole("button", { name: "Share version 2" }).click(); await drawer(page).getByLabel("Recipient name", { exact: true }).fill("Example client");
  let finish!: () => void; f.state.shareDelay = new Promise(resolve => { finish = resolve; });
  await drawer(page).getByRole("button", { name: "Create secure link" }).click(); await expect.poll(() => f.state.writes.length).toBe(1);
  await drawer(page).getByRole("button", { name: /Version 1/ }).click(); finish(); await expect(selected(page)).toContainText("Version 1"); await expect(drawer(page).getByRole("group", { name: /Secure link/ })).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("access revocation clears retained financial content and share codes", async ({ page }) => {
  const f = await open(page); await packages(page); await expect(drawer(page)).toContainText("$6,000"); f.state.denied = true;
  await selected(page).getByRole("button", { name: "Download version 2" }).click(); await expect(drawer(page)).toContainText("Access to this file’s PDF packages is no longer available");
  await expect(drawer(page)).not.toContainText("$6,000"); await expect(drawer(page).getByRole("region", { name: "Saved PDF history" })).toHaveCount(0); await expect(drawer(page).getByRole("button", { name: "Generate new version" })).toBeDisabled();
});

test("file and account changes discard late snapshot reads", async ({ page }) => {
  const f = await open(page); let finish!: () => void; f.state.detailDelay = new Promise(resolve => { finish = resolve; }); await packages(page);
  await expect(drawer(page)).toContainText("Loading version 2 snapshot"); await page.keyboard.press("Escape"); await page.getByRole("button", { name: "Change file" }).click();
  f.state.detailDelay = null; finish(); await packages(page); await expect(drawer(page)).toContainText("No saved coverage plan PDF yet"); await expect(drawer(page)).not.toContainText("$6,000");
  await page.evaluate(() => (window as unknown as { fixtureChangeAccount: () => void }).fixtureChangeAccount()); await expect(drawer(page)).toBeHidden(); expect(f.errors).toEqual([]);
});

test("history retries cleanly and server generation blockers are visible", async ({ page }) => {
  const f = await open(page); f.state.failHistory = true; await packages(page); await expect(drawer(page).getByRole("button", { name: "Retry history" })).toBeVisible();
  f.state.failHistory = false; f.state.canGenerate = false; await drawer(page).getByRole("button", { name: "Retry history" }).click(); await expect(selected(page)).toContainText("Version 2");
  await expect(drawer(page)).toContainText("Save an active plan and attach a live bucket"); await expect(drawer(page).getByRole("button", { name: "Generate new version" })).toBeDisabled();
});

test("full-plan Actions works for loan executives", async ({ page }) => {
  const f = await open(page, "loan_exec"); await page.getByRole("button", { name: "Toggle full plan" }).click(); await packages(page); await expect(selected(page)).toContainText("Version 2"); expect(f.errors).toEqual([]);
});
test("other roles have no package action or package requests", async ({ page }) => {
  const other = await open(page, "client"); await page.getByRole("button", { name: "Actions", exact: true }).click(); await expect(page.getByRole("menuitem", { name: "Coverage plan PDF" })).toHaveCount(0); expect(other.state.reads).toEqual([]);
});

test("mismatched PDF bytes are rejected before downloading", async ({ page }) => {
  const f = await open(page); await packages(page); f.state.corruptPdf = true; await selected(page).getByRole("button", { name: "Download version 2" }).click();
  await expect(drawer(page).getByRole("alert")).toContainText("does not match this saved version"); expect(f.errors).toEqual([]);
});

test("client delivery unlocks only the saved PDF with no room notes or comments", async ({ page }, info) => {
  const f = await open(page); await page.goto(`${BASE}/buckets/share/delivery-a`);
  await expect(page.getByRole("heading", { name: "Your saved coverage plan", exact: true })).toBeVisible(); await page.getByLabel("Access code", { exact: true }).fill("123456"); await page.getByLabel("Access code", { exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Your coverage plan PDF", exact: true })).toBeVisible(); await expect(page.getByRole("heading", { name: "Shared notes" })).toHaveCount(0); await expect(page.getByText("A shared note intended only for ordinary room shares")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add note", exact: true })).toHaveCount(0); await page.getByRole("button", { name: "Preview Example-coverage-plan-v2.pdf", exact: true }).click();
  const reader = page.getByRole("dialog", { name: "Shared file review", exact: true }); await expect(reader.locator("canvas").first()).toBeVisible(); await expect(reader.getByText("Review comments", { exact: true })).toHaveCount(0); await expect(reader.getByText("Room review comment", { exact: true })).toHaveCount(0);
  await reader.getByRole("button", { name: "Close review", exact: true }).click(); await page.getByRole("button", { name: "Download Example-coverage-plan-v2.pdf", exact: true }).click();
  await expect.poll(() => f.state.publicCalls.some(row => row.path.endsWith("/files/pdf-2/download"))).toBe(true); expect(f.state.publicCalls.every(row => !row.auth)).toBe(true); expect(f.state.publicCalls.some(row => /notes|annotations|ai|upload/.test(row.path))).toBe(false);
  await capture(page, "coverage-plan-client-delivery", info); expect(f.errors).toEqual([]);
});

test("ordinary shares retain their existing shared notes workspace", async ({ page }) => {
  const f = await open(page); f.state.deliveryOnly = false; await page.goto(`${BASE}/buckets/share/ordinary`); await page.getByLabel("Access code", { exact: true }).fill("123456"); await page.getByRole("button", { name: "Open file room", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Shared notes", exact: true })).toBeVisible(); await expect(page.getByText("A shared note intended only for ordinary room shares")).toBeVisible(); await expect(page.getByRole("button", { name: "Add note", exact: true })).toBeVisible(); expect(f.errors).toEqual([]);
});

test("client delivery respects disabled download and rejects an incorrect passcode", async ({ page }) => {
  const f = await open(page); f.state.publicDownload = false; await page.goto(`${BASE}/buckets/share/delivery-a`); await page.getByLabel("Access code", { exact: true }).fill("wrong"); await page.getByRole("button", { name: "Open coverage plan", exact: true }).click();
  await expect(page.getByText("Invalid or inactive share link.")).toBeVisible(); await expect(page.getByText("Example-coverage-plan-v2.pdf", { exact: true })).toHaveCount(0);
  await page.getByLabel("Access code", { exact: true }).fill("123456"); await page.getByRole("button", { name: "Open coverage plan", exact: true }).click(); await expect(page.getByText("Download disabled", { exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "Download Example-coverage-plan-v2.pdf", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "Preview Example-coverage-plan-v2.pdf", exact: true })).toBeVisible();
});

test("a late client access response cannot unlock a different share token", async ({ page }) => {
  const f = await open(page); await page.goto(`${BASE}/buckets/share/delivery-a`); await expect(page.getByRole("heading", { name: "Your saved coverage plan", exact: true })).toBeVisible();
  let finish!: () => void; f.state.publicDelay = new Promise(resolve => { finish = resolve; }); await page.getByLabel("Access code", { exact: true }).fill("123456"); await page.getByRole("button", { name: "Open coverage plan", exact: true }).click();
  await expect.poll(() => f.state.publicCalls.some(row => row.path.endsWith("delivery-a/access"))).toBe(true); await page.evaluate(() => (window as unknown as { fixtureChangeToken: (token: string) => void }).fixtureChangeToken("delivery-b")); f.state.publicDelay = null; finish();
  await expect(page.getByRole("heading", { name: "Your saved coverage plan", exact: true })).toBeVisible(); await expect(page.getByLabel("Access code", { exact: true })).toHaveValue(""); await expect(page.getByText("Example-coverage-plan-v2.pdf", { exact: true })).toHaveCount(0); expect(f.errors).toEqual([]);
});
