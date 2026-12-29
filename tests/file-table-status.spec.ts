import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Real Files page and delayed-status UI. All network traffic is intercepted;
// these tests never update a real file or send a client message.
const ORIGIN = "https://file-table-status.test";
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-file-table-status-"));
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const special: Record<string, string> = {
    useAuthedApi: "export const useAuthedApi=()=>call;",
    useCurrentUser: "const subscribe=fn=>{window.addEventListener('actor',fn);return()=>window.removeEventListener('actor',fn)};export const useCurrentUser=()=>{const data=useSyncExternalStore(subscribe,()=>window.actor);return{data,isLoading:false,authReady:data.ready,authScope:data.scope}};",
    useUnifiedOperatorFiles: "export const useUnifiedOperatorFiles=()=>useQuery({queryKey:['operator-files',window.actor.id],queryFn:()=>call('/operator-files?limit=500'),retry:false});",
    useIntakeCommunicationUnreadBatch: "export const useIntakeCommunicationUnreadBatch=()=>({data:{items:[]},isPending:false});",
    useMoveOperatorPipelineFile: "export const useMoveOperatorPipelineFile=()=>{const qc=useQueryClient();const refresh=()=>Promise.all([qc.invalidateQueries({queryKey:['ai-underwriter-leads']}),qc.invalidateQueries({queryKey:['operator-files']})]);return useMutation({mutationFn:vars=>moveOperatorPipelineFile(call,vars),onSuccess:refresh,onError:error=>error?.status===409?refresh():undefined});};",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useQuery,useQueryClient,useMutation}from'@tanstack/react-query';import{useSyncExternalStore}from'react';import{moveOperatorPipelineFile}from'@/lib/pipelineMove';const call=async(p,o={})=>{const authToken=await window.fixtureGetToken();return window.fixtureApi(p,{...o,authToken})};${names.map(name => special[name] || `export const ${name}=()=>({data:undefined,isLoading:false,isPending:false,refetch:async()=>({}),mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "const getToken=()=>window.fixtureGetToken();export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,getToken});export const isVisualQa=false;export const visualQaUser=()=>null;",
    "next/navigation": "import{useSyncExternalStore}from'react';const navigate=value=>{window.routeCalls.push(value);history.pushState({},'',value);window.dispatchEvent(new Event('route'))};const router={push:navigate,replace:navigate};const subscribe=fn=>{window.addEventListener('route',fn);return()=>window.removeEventListener('route',fn)};export const useRouter=()=>router;export const usePathname=()=>useSyncExternalStore(subscribe,()=>location.pathname);export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(subscribe,()=>location.search));",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "@/components/file/LeadDetailPanel": "export const ConfirmDeleteLeadModal=()=>null;",
    "@/components/file/CreateLeadModal": "export const CreateLeadModal=()=>null;",
    "@/components/admin/WhatsNewRail": "export const WhatsNewRail=()=>null;",
    "@/components/operator/FileEconomicsDrawer": "export const FileEconomicsDrawer=()=>null;",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Files from'@/app/admin/ai-underwriter-leads/page';import{api}from'@/lib/api';const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:o.authToken??window.actor.id});window.tokenHold=false;window.tokenPending=0;window.tokenResolvers=[];window.fixtureGetToken=()=>window.tokenHold?new Promise(resolve=>{window.tokenPending++;window.tokenResolvers.push(()=>resolve(window.actor.id))}):Promise.resolve(window.actor.id);window.releaseTokens=()=>{window.tokenHold=false;const waiting=window.tokenResolvers.splice(0);waiting.forEach(resolve=>resolve())};function App(){const[revision,setRevision]=useState(0),[mounted,setMounted]=useState(true);window.unmountFiles=()=>setMounted(false);window.changeActor=change=>{window.actor={...window.actor,...change};window.dispatchEvent(new Event('actor'));setRevision(x=>x+1)};return <main className='content content--wide' data-revision={revision}>{mounted?<Files/>:<div>Files unmounted</div>}</main>}createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={client}><App/></QueryClientProvider></React.StrictMode>);` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "synthetic-services", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")), readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css"))]);
});

type Write = { path: string; actor: string; body: Record<string, unknown> };
type FixtureOptions = { fieldAssist?: boolean; role?: string; legacy?: boolean; dark?: boolean; error?: "conflict" | "unavailable"; hold?: boolean };

async function fixture(page: Page, options: FixtureOptions = {}) {
  await page.clock.install({ time: new Date("2026-12-07T16:00:00Z") });
  await page.addInitScript(role => { (window as unknown as { actor: object; routeCalls: string[] }).actor = { id: "staff-a", role, scope: "session-a", ready: true }; (window as unknown as { routeCalls: string[] }).routeCalls = []; }, options.role ?? "super_admin");
  const writes: Write[] = [], errors: string[] = [], reads: string[] = [];
  const state = { collecting: "collecting_docs", underwriting: "in_underwriting", resolveStatus: "collecting_docs", hideCollecting: false, failure: options.error ?? null as FixtureOptions["error"] | null, hold: options.hold ?? false, release: () => {}, holdResolve: false, releaseResolve: () => {} };
  page.on("pageerror", error => errors.push(error.message));
  const row = (id: string, name: string, status: string, workspace = "active") => ({ id, profile_id: options.legacy && id === "collecting" ? null : `profile-${id}`, variant: "main_street_v1", bucket_id: `bucket-${id}`, bucket_name: "Synthetic room", full_name: "Fictional Owner", email: "owner@example.test", business_name: name, field_assist: options.fieldAssist && id === "collecting" ? {rep_name:"Taylor Reed",program_key:"small_business_fast_working_capital",referral:"private-ref"} : null, status: options.legacy && id === "collecting" ? "collecting_docs" : "reviewed", outcome_status: "submitted", underwriting_status: options.legacy && id === "collecting" ? null : status, workspace_state: workspace, archived_at: workspace === "archived" ? "2026-12-06T12:00:00Z" : null, preferred_language: "en", file_count: 4, missing_required_count: 2, requested_loan_amount: 100000, call_booked: false, created_at: "2026-12-03T12:00:00Z" });
  const rows = () => [
    row("collecting", "Collecting Company", state.collecting, state.collecting === "closed_lost" ? "closed" : "active"),
    row("underwriting", "Underwriting Company", state.underwriting, state.underwriting === "closed_lost" ? "closed" : "active"),
    row("approved", "Approved Company", "approved"), row("lost", "Lost Company", "closed_lost", "closed"),
    row("archived", "Archived Company", "collecting_docs", "archived"), row("funded", "Funded Company", "closed_won", "funded"), row("denied", "Denied Company", "denied", "closed"),
  ];
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : url.pathname === "/globals.css" ? { contentType: "text/css", body: globals } : url.pathname === "/extras.css" ? { contentType: "text/css", body: extras } : { contentType: "text/html", body: `<!doctype html><html data-theme="${options.dark ? "dark" : "light"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    const actor = request.headers().authorization?.replace("Bearer ", "") ?? "";
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body }).catch(() => {});
    if (request.method() === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      writes.push({ path: url.pathname, actor, body });
      if (url.pathname === "/api/v1/application-profiles/resolve") {
        if (state.holdResolve) { state.holdResolve = false; await new Promise<void>(resolve => { state.releaseResolve = resolve; }); }
        return json({ id: "profile-collecting", underwriting_status: state.resolveStatus });
      }
      expect(url.pathname).toMatch(/^\/api\/v1\/operator-files\/intake\/(collecting|underwriting)\/pipeline-move$/);
      if (state.hold) { state.hold = false; await new Promise<void>(resolve => { state.release = resolve; }); }
      if (state.failure === "conflict") { state.collecting = "approved"; return json({ detail: { code: "pipeline_status_conflict", message: "File changed to approved. Refresh and try again.", current_status: "approved" } }, 409); }
      if (state.failure === "unavailable") return json({ detail: "Synthetic status service unavailable." }, 503);
      const id = url.pathname.split("/").at(-2)!;
      if (id === "collecting") state.collecting = String(body.target_status); else state.underwriting = String(body.target_status);
      return json({ source_kind: "intake", source_id: id, profile_id: `profile-${id}`, underwriting_status: body.target_status, loan_id: null, loan_stage: null, created_loan: false });
    }
    expect(request.method()).toBe("GET"); reads.push(url.pathname);
    if (/^\/api\/v1\/application-profiles\/profile-[a-z]+\/business-ein$/.test(url.pathname)) return json({ ein: null });
    if (url.pathname === "/api/v1/operator-files") return json({ items: [], rollup: {} });
    if (url.pathname.endsWith("/overview")) {
      const active = [state.collecting, state.underwriting].filter(status => ["collecting_docs", "in_underwriting"].includes(status)).length;
      const closed = 3 - active;
      const earnings = { total_amount: (active + 1) * 4000, known_subtotal: (active + 1) * 4000, known_count: active + 1, unknown_count: 0, excluded_currency_count: 0, open_file_count: active + 1, currency: "USD" };
      return json({ period: { date_from: url.searchParams.get("date_from"), date_to: url.searchParams.get("date_to"), timezone: "America/New_York", starts_at: "2026-12-01T05:00:00Z", ends_before: "2026-12-08T05:00:00Z" }, files: { total: 7, active, approved: 1, denied: 1, archived: 1, funded: 1, closed }, requested_loan: { average_amount: 100000, total_amount: 700000, known_count: 7, unknown_count: 0, excluded_currency_count: 0, currency: "USD" }, potential_earnings: earnings, pipeline_earnings: earnings, missing_items: { total: (active + 1) * 2, files_with_missing: active + 1, open_file_count: active + 1 } });
    }
    if (url.pathname === "/api/v1/admin/ai-underwriter-leads") {
      const all = rows().filter(item => !state.hideCollecting || item.id !== "collecting");
      const visible = url.searchParams.get("archived_filter") === "archived" ? all.filter(item => item.workspace_state === "archived") : all.filter(item => item.workspace_state !== "archived" && !["collecting", "underwriting"].includes(item.id) || item.workspace_state === "active");
      return json({ items: visible, total: visible.length, limit: 50, offset: 0 });
    }
    throw new Error(`Unexpected table status fixture request ${url.pathname}`);
  });
  await page.goto(`${ORIGIN}/admin/ai-underwriter-leads`);
  if ((options.role ?? "super_admin") !== "broker") await expect(page.getByRole("button", { name: "Collecting Company", exact: true })).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  return { writes, errors, reads, state };
}

const control = (page: Page, fileName = "Collecting Company") => page.getByRole("group", { name: `Status for ${fileName}`, exact: true });
const bar = (page: Page) => page.getByRole("region", { name: "File status change", exact: true });
const moves = (f: Awaited<ReturnType<typeof fixture>>) => f.writes.filter(write => write.path.endsWith("/pipeline-move"));
async function choose(page: Page, choice = "Close: client unresponsive", fileName = "Collecting Company") {
  await control(page, fileName).getByRole("button").click();
  await page.getByRole("menuitem", { name: choice, exact: true }).click();
  await expect(bar(page)).toBeVisible();
}
async function finish(page: Page) { await page.clock.runFor(5000); await page.clock.runFor(10); }

test("Funding Files shows the Field Desk assist only on its exact intake row", async ({page}) => {
  const f = await fixture(page,{fieldAssist:true});
  const row=page.getByRole("row").filter({hasText:"Collecting Company"});
  await expect(row).toContainText("Taylor Reed · UltraFlex");
  await expect(row).not.toContainText("private-ref");
  await expect(page.getByRole("row").filter({hasText:"Underwriting Company"})).not.toContainText("Taylor Reed");
  expect(f.writes).toEqual([]);
});

test("unresponsive waits the entire five seconds and saves exactly once with its captured status and reason", async ({ page }, info) => {
  const f = await fixture(page); const before = f.reads.filter(path => path.endsWith("/overview")).length;
  await choose(page); await expect(bar(page)).toContainText("Collecting Company"); await expect(bar(page)).toContainText("Client unresponsive"); await expect(bar(page)).toContainText("Saving in 5s");
  expect(f.writes).toEqual([]); await page.clock.runFor(4999); expect(f.writes).toEqual([]);
  await expect(page.getByRole("button", { name: "Collecting Company", exact: true })).toBeVisible();
  await page.clock.runFor(1); await expect.poll(() => moves(f).length).toBe(1); await page.clock.runFor(10);
  expect(moves(f)[0].body).toMatchObject({ target_status: "closed_lost", expected_status: "collecting_docs", note: "Client unresponsive" });
  await expect.poll(() => f.reads.filter(path => path.endsWith("/overview")).length).toBeGreaterThan(before);
  await expect(page.getByRole("button", { name: "Collecting Company", exact: true })).toHaveCount(0);
  await expect(bar(page)).toContainText("Status updated"); await expect(bar(page)).toContainText("Client unresponsive"); await page.screenshot({ path: info.outputPath("file-status-success.png"), fullPage: false });
  await page.clock.runFor(10000); expect(moves(f)).toHaveLength(1);
  expect(new URL(page.url()).pathname).toBe("/admin/ai-underwriter-leads"); expect(f.errors).toEqual([]);
});

test("Undo and Escape cancel waiting changes without any profile creation or status write", async ({ page }) => {
  const f = await fixture(page);
  await choose(page); await page.clock.runFor(3000); await bar(page).getByRole("button", { name: "Undo", exact: true }).click(); await expect(bar(page)).toHaveCount(0);
  await page.clock.runFor(6000); expect(f.writes).toEqual([]);
  await choose(page, "Mark as lost"); await bar(page).getByRole("button", { name: "Undo", exact: true }).focus(); await page.keyboard.press("Escape"); await expect(bar(page)).toHaveCount(0);
  await page.clock.runFor(20); await expect(control(page).getByRole("button")).toBeFocused();
  await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("Undo receives initial focus without stealing it again on countdown ticks", async ({ page }) => {
  const f = await fixture(page); await choose(page); await page.clock.runFor(20);
  await expect(bar(page).getByRole("button", { name: "Undo", exact: true })).toBeFocused();
  const search = page.getByRole("textbox", { name: "Search leads", exact: true }); await search.focus(); await page.clock.runFor(1000);
  await expect(search).toBeFocused(); await bar(page).getByRole("button", { name: "Undo", exact: true }).click(); await page.clock.runFor(20);
  await expect(control(page).getByRole("button")).toBeFocused(); await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("the table supports both working stage directions and a general loss", async ({ page }) => {
  const f = await fixture(page);
  await choose(page, "Move to In underwriting"); await finish(page); await expect(control(page).getByRole("button")).toContainText("In underwriting");
  expect(moves(f)[0].body).toMatchObject({ target_status: "in_underwriting", expected_status: "collecting_docs" });
  await choose(page, "Move to Collecting docs", "Underwriting Company"); await finish(page); await expect(control(page, "Underwriting Company").getByRole("button")).toContainText("Collecting docs");
  expect(moves(f)[1].body).toMatchObject({ target_status: "collecting_docs", expected_status: "in_underwriting" });
  await choose(page, "Mark as lost", "Underwriting Company"); await finish(page); await expect.poll(() => moves(f).length).toBe(3);
  expect(moves(f)[2].body).toMatchObject({ target_status: "closed_lost", expected_status: "collecting_docs" }); expect(String(moves(f)[2].body.note)).not.toBe("Client unresponsive"); expect(f.errors).toEqual([]);
});

test("queued and saving changes block a second selection without duplicate requests", async ({ page }, info) => {
  const f = await fixture(page, { hold: true }); await choose(page);
  await expect(control(page).getByRole("button")).toBeDisabled(); await expect(control(page, "Underwriting Company").getByRole("button")).toBeDisabled();
  await page.clock.runFor(5000); await expect.poll(() => moves(f).length).toBe(1); await expect(bar(page)).toContainText("Saving status");
  await expect(bar(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("file-status-saving.png"), fullPage: false });
  await page.clock.runFor(1000); expect(moves(f)).toHaveLength(1); f.state.release(); await page.clock.runFor(10); expect(f.errors).toEqual([]);
});

for (const change of ["actor", "filter", "route", "unmount"] as const) test(`changing ${change} cancels the pending action before it can be written`, async ({ page }) => {
  const f = await fixture(page); await choose(page); await page.clock.runFor(2000);
  if (change === "actor") await page.evaluate(() => (window as unknown as { changeActor: (value: object) => void }).changeActor({ id: "staff-b" }));
  if (change === "filter") await page.getByRole("tab", { name: "Dealer", exact: true }).click();
  if (change === "route") await page.evaluate(() => { history.pushState({}, "", "/files/another-file"); window.dispatchEvent(new Event("route")); });
  if (change === "unmount") await page.evaluate(() => (window as unknown as { unmountFiles: () => void }).unmountFiles());
  await expect(bar(page)).toHaveCount(0); await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("a background refresh removing the queued row blocks the deferred write in the same view", async ({ page }) => {
  const f = await fixture(page); await choose(page); await page.clock.runFor(1000); f.state.hideCollecting = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await page.clock.runFor(150);
  await expect(page.getByRole("button", { name: "Collecting Company", exact: true })).toHaveCount(0);
  await page.clock.runFor(4000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("opening another file dialog cancels a countdown before Undo could become unreachable", async ({ page }) => {
  const f = await fixture(page); await choose(page); await page.clock.runFor(1000);
  await page.getByRole("button", { name: "New file", exact: true }).click(); await expect(bar(page)).toHaveCount(0);
  await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("an authentication token resolving after the account changes cannot send the deferred mutation", async ({ page }) => {
  const f = await fixture(page); await page.evaluate(() => { (window as unknown as { tokenHold: boolean }).tokenHold = true; }); await choose(page); await page.clock.runFor(5000);
  await expect.poll(() => page.evaluate(() => (window as unknown as { tokenPending: number }).tokenPending)).toBeGreaterThan(0); expect(f.writes).toEqual([]);
  await page.evaluate(() => (window as unknown as { changeActor: (value: object) => void }).changeActor({ id: "staff-b" })); await expect(bar(page)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { releaseTokens: () => void }).releaseTokens()); await page.clock.runFor(1000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("an external status conflict is reconciled without overwriting or automatically retrying", async ({ page }) => {
  const f = await fixture(page, { error: "conflict" }); await choose(page); await finish(page); await expect.poll(() => moves(f).length).toBe(1);
  await expect(bar(page)).toContainText("Status was not saved"); await page.clock.runFor(10000); expect(moves(f)).toHaveLength(1);
  await expect(control(page).getByRole("button")).toHaveCount(0); expect(f.errors).toEqual([]);
});

test("an unavailable status service leaves the row unchanged and retry starts a fresh five-second window", async ({ page }, info) => {
  const f = await fixture(page, { error: "unavailable" }); await choose(page); await finish(page); await expect(bar(page)).toContainText("Status was not saved");
  expect(moves(f)).toHaveLength(1); await expect(page.getByRole("button", { name: "Collecting Company", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("file-status-error.png"), fullPage: false });
  f.state.failure = null; await bar(page).getByRole("button", { name: "Try again", exact: true }).click(); await expect(bar(page)).toContainText("Saving in 5s");
  await page.clock.runFor(4999); expect(moves(f)).toHaveLength(1); await page.clock.runFor(1); await expect.poll(() => moves(f).length).toBe(2); expect(f.errors).toEqual([]);
});

test("legacy files resolve only after the undo window and retain an explicit canonical precondition", async ({ page }) => {
  const f = await fixture(page, { legacy: true }); await choose(page); await page.clock.runFor(4999); expect(f.writes).toEqual([]);
  await page.clock.runFor(1); await expect.poll(() => moves(f).length).toBe(1);
  expect(f.writes.map(write => write.path)).toEqual(["/api/v1/application-profiles/resolve", "/api/v1/operator-files/intake/collecting/pipeline-move"]);
  expect(moves(f)[0].body).toMatchObject({ expected_status: "collecting_docs", target_status: "closed_lost", note: "Client unresponsive" }); expect(f.errors).toEqual([]);
});

test("resolving a legacy file in a different stage never adopts the newer status and overwrites it", async ({ page }) => {
  const f = await fixture(page, { legacy: true }); f.state.resolveStatus = "approved"; await choose(page); await finish(page);
  await expect(bar(page)).toContainText("Status was not saved"); await expect(bar(page)).toContainText("status changed"); expect(moves(f)).toHaveLength(0);
  await page.clock.runFor(10000); expect(f.writes).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("a delayed profile resolve cannot continue the status write after an account change", async ({ page }) => {
  const f = await fixture(page, { legacy: true }); f.state.holdResolve = true; await choose(page); await page.clock.runFor(5000);
  await expect.poll(() => f.writes.length).toBe(1); await page.evaluate(() => (window as unknown as { changeActor: (value: object) => void }).changeActor({ id: "staff-b" }));
  await expect(bar(page)).toHaveCount(0); f.state.releaseResolve(); await page.clock.runFor(1000); expect(moves(f)).toHaveLength(0); expect(f.errors).toEqual([]);
});

test("approved, funded, closed and manually archived files have no quick transition controls", async ({ page }) => {
  const f = await fixture(page);
  for (const name of ["Approved Company", "Funded Company", "Lost Company", "Denied Company"]) await expect(control(page, name).getByRole("button")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Record visibility", exact: true }).selectOption("archived"); await expect(page.getByRole("button", { name: "Archived Company", exact: true })).toBeVisible();
  await expect(control(page, "Archived Company").getByRole("button")).toHaveCount(0); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("brokers cannot queue a staff status change", async ({ page }) => {
  const f = await fixture(page, { role: "broker" }); await expect(page.getByRole("group", { name: /^Status for / })).toHaveCount(0);
  await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
});

test("keyboard actions and the bottom countdown bar fit the viewport and remain reachable in focused table mode", async ({ page }, info) => {
  const f = await fixture(page, { dark: true }); await page.getByRole("button", { name: "Focus table", exact: true }).click();
  const triggerBounds = await control(page).getByRole("button").boundingBox(), cellBounds = await control(page).locator("xpath=ancestor::td[1]").boundingBox();
  expect(triggerBounds!.x).toBeGreaterThanOrEqual(cellBounds!.x); expect(triggerBounds!.x + triggerBounds!.width).toBeLessThanOrEqual(cellBounds!.x + cellBounds!.width + 1);
  await control(page).getByRole("button").focus(); await page.keyboard.press("Enter"); await page.getByRole("menuitem", { name: "Close: client unresponsive", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(bar(page)).toContainText("Saving in 5s"); const bounds = await bar(page).boundingBox(); const viewport = page.viewportSize()!;
  expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width); expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
  expect(bounds!.y).toBeGreaterThan(viewport.height / 2); await expect(page.locator('.table-workspace[data-focused="true"]').getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await bar(page).getByRole("button", { name: "Undo", exact: true }).focus(); await expect(bar(page).getByRole("button", { name: "Undo", exact: true })).toBeFocused();
  await page.screenshot({ path: info.outputPath("file-status-countdown.png"), fullPage: false }); await page.keyboard.press("Enter");
  await page.clock.runFor(6000); expect(f.writes).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1); expect(f.errors).toEqual([]);
});
