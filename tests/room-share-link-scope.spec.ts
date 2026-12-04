import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://room-share-link-scope.test";
const PROFILE = "99000000-0000-4000-8000-000000000001";
const OTHER = "99000000-0000-4000-8000-000000000002";
let script: Buffer, css: Buffer;
type Surface = "plaid" | "banking";

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-room-share-scope-"));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  const names = [...(await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8")).matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(match => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": `import{useSyncExternalStore}from'react';const call=(...args)=>window.fixtureApi(...args);const subscribe=fn=>{window.addEventListener('fixture-actor',fn);return()=>window.removeEventListener('fixture-actor',fn)};${names.map(name => name === "useAuthedApi" ? "export const useAuthedApi=()=>call;" : name === "useCurrentUser" ? "export const useCurrentUser=()=>{const data=useSyncExternalStore(subscribe,()=>window.fixtureActor);return{data,isLoading:false,authReady:data.ready,authScope:data.scope}};" : name === "useDevUser" ? "export const useDevUser=()=>null;" : `export const ${name}=()=>({data:null,isLoading:false,isPending:false,refetch:async()=>({}),mutateAsync:async()=>({})});`).join("\n")}`,
    "@/lib/consoleAuth": "export const isVisualQa=false;export const visualQaUser=()=>null;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,userId:window.fixtureActor.id,sessionId:'session',getToken:window.fixtureToken});",
    "@/components/buckets/BucketFileReviewPanel": "export const BucketFileReviewPanel=()=>null;",
    "@/components/application/CreditPullLinkDrawer": "export const CreditPullLinkDrawer=()=>null;",
    "@/components/application/OwnerCreditReportDrawer": "export const OwnerCreditReportDrawer=()=>null;",
    "@/components/application/OwnerImportReview": "export const OwnerImportReview=()=>null;export const canReviewOwnerCredit=()=>false;",
    "@/components/application/RequirementCreditEvidence": "export const RequirementCreditEvidence=()=>null;",
    "@/components/application/OwnerStatementsPanel": "export const OwnerStatementsPanel=()=>null;",
    "next/link": "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}",
    "next/navigation": "export const useRouter=()=>({push:()=>{}});export const useParams=()=>({});export const usePathname=()=>'/synthetic';export const useSearchParams=()=>new URLSearchParams();",
  };
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{flushSync}from'react-dom';
import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{ConfirmationProvider}from'@/components/design-system/ConfirmationProvider';
import{PlaidRequestBar}from'@/components/application/PlaidRequestBar';import{BankingPanel}from'@/components/application/ApplicationVerificationWorkspace';
import{api}from'@/lib/api';import'@/app/globals.css';import'@/app/app-extras.css';
const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});window.fixtureApi=(p,o={})=>api(p,{...o,authToken:'synthetic-staff-token'});
const state={business_banking_complete:false,bank_connection_count:0,bank_statement_months:0};const banks={items:[],selected_products:[],available_products:[],asset_reports:[],manual_statement_files:[]};
function App(){const[profile,setProfile]=useState('${PROFILE}'),[revision,setRevision]=useState(0),[sent,setSent]=useState(0),[shown,setShown]=useState(true);
window.fixtureSwitchProfile=()=>flushSync(()=>setProfile(x=>x==='${PROFILE}'?'${OTHER}':'${PROFILE}'));
window.fixtureActorChange=change=>{window.fixtureActor={...window.fixtureActor,...change};flushSync(()=>{window.dispatchEvent(new Event('fixture-actor'));setRevision(x=>x+1)})};
window.fixtureHoldToken=()=>{let release;const gate=new Promise(resolve=>release=resolve);window.fixtureToken=()=>gate;window.fixtureReleaseToken=()=>release('synthetic-staff-token');setRevision(x=>x+1)};
window.fixtureClose=()=>setShown(false);window.fixtureReopen=()=>setShown(true);
return <main className='app' style={{display:'block',padding:16,maxWidth:1200,margin:'auto'}}><output aria-label='Active profile'>{profile}</output><output aria-label='Refresh callbacks'>{sent}</output><span hidden>{revision}</span>{shown?(location.search.includes('banking')?<BankingPanel profileId={profile} sourceKind='intake' sourceId='synthetic-intake' state={state} banks={banks} loading={false} showStatementUploader={false} onRefresh={async()=>{setSent(x=>x+1)}}/>:<PlaidRequestBar profileId={profile} state={state} banks={banks} onSent={()=>setSent(x=>x+1)}/>):<p>Closed synthetic surface</p>}</main>}
createRoot(document.getElementById('root')).render(<React.StrictMode><QueryClientProvider client={client}><ConfirmationProvider><App/></ConfirmationProvider></QueryClientProvider></React.StrictMode>);
` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@/app/globals.css": path.join(directory, "globals.css"), "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) }, external: ["node:module", "node:fs", "node:fs/promises", "node:path", "node:url", "@napi-rs/canvas"], loader: { ".module.css": "local-css" }, logLevel: "silent", plugins: [{ name: "unrelated-workspaces", setup(build: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => unknown) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: (a: { path: string }) => unknown) => void }) { build.onResolve({ filter: /.*/ }, a => a.path in mocks ? { path: a.path, namespace: "synthetic" } : undefined); build.onLoad({ filter: /.*/, namespace: "synthetic" }, a => ({ contents: mocks[a.path], loader: "tsx", resolveDir: root })); } }] });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
});

type Post = { path: string; body: Record<string, unknown> };
async function fixture(page: Page, surface: Surface, holdPost = false) {
  let release: (() => void) | undefined;
  const gate = holdPost ? new Promise<void>(resolve => { release = resolve; }) : null;
  const posts: Post[] = [], errors: string[] = [];
  let finished = 0;
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()); expect(url.origin).toBe(ORIGIN);
    if (!url.pathname.startsWith("/api/v1/")) return route.fulfill(url.pathname === "/app.js" ? { contentType: "text/javascript", body: script } : url.pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script>window.fixtureActor={id:'staff-one',role:'super_admin',ready:true,scope:'clerk:staff-one:session'};window.fixtureToken=async()=> 'synthetic-staff-token';window.fixtureCopied=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.fixtureCopied.push(text)},configurable:true});</script><script src="/app.js"></script></body></html>` });
    const p = url.pathname.slice(7); expect(request.headers().authorization).toBe("Bearer synthetic-staff-token");
    if (request.method() === "GET" && p.endsWith("/room/deliveries")) return route.fulfill({ json: [] });
    expect(request.method()).toBe("POST"); expect(p).toMatch(/\/room\/reminders$/);
    posts.push({ path: p, body: request.postDataJSON() });
    const id = p.includes(OTHER) ? OTHER : PROFILE, serial = posts.length;
    if (gate && serial === 1) await gate;
    await route.fulfill({ json: { room_url: `${ORIGIN}/room/${id}/${serial}`, overall_status: posts[serial - 1].body.email_room_link ? "success" : "created", deliveries: [{ channel: "email", status: "accepted", detail: "Synthetic email accepted for this profile." }] } }).catch(() => { /* Scope transitions deliberately abort the held request. */ });
    finished++;
  });
  await page.goto(`${ORIGIN}/?${surface}`);
  const createName = surface === "plaid" ? "Create banking link" : "Create room link";
  const copyName = surface === "plaid" ? "Copy banking link" : "Copy room link";
  const sendName = surface === "plaid" ? "Request Plaid connection" : "Send bank request";
  await expect(page.getByRole("button", { name: createName, exact: true })).toBeEnabled();
  return { posts, errors, createName, copyName, sendName, release: () => release?.(), finished: () => finished };
}
async function switchProfile(page: Page) { await page.evaluate(() => (window as unknown as { fixtureSwitchProfile: () => void }).fixtureSwitchProfile()); }
async function actor(page: Page, change: Record<string, unknown>) { await page.evaluate(value => (window as unknown as { fixtureActorChange: (v: object) => void }).fixtureActorChange(value), change); }
async function copied(page: Page) { return page.evaluate(() => (window as unknown as { fixtureCopied: string[] }).fixtureCopied); }

for (const surface of ["plaid", "banking"] as const) {
  test(`${surface}: explicit create and copy are current-profile only, and sending remains explicit`, async ({ page }) => {
    const f = await fixture(page, surface); expect(f.posts).toEqual([]);
    await page.getByRole("button", { name: f.createName, exact: true }).click(); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toBeEnabled();
    expect(f.posts).toEqual([{ path: `/application-profiles/${PROFILE}/room/reminders`, body: { purpose: surface === "plaid" ? "bank_connect" : "business_banking", email_room_link: false, sms_reminder: false } }]);
    await page.getByRole("button", { name: f.copyName, exact: true }).click(); expect(await copied(page)).toEqual([`${ORIGIN}/room/${PROFILE}/1`]);
    await page.getByRole("button", { name: f.sendName, exact: true }).click(); await expect.poll(f.finished).toBe(2);
    expect(f.posts[1]).toMatchObject({ path: `/application-profiles/${PROFILE}/room/reminders`, body: { email_room_link: true, sms_reminder: false } }); expect(f.errors).toEqual([]);
  });

  test(`${surface}: file, account, role and missing auth scope immediately remove the previous copy action`, async ({ page }) => {
    const f = await fixture(page, surface);
    for (const transition of [() => switchProfile(page), () => actor(page, { id: "staff-two", scope: "clerk:staff-two:session" }), () => actor(page, { role: "loan_exec" })]) {
      await page.getByRole("button", { name: f.createName, exact: true }).click(); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toBeEnabled();
      await transition(); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: f.createName, exact: true })).toBeEnabled();
    }
    await actor(page, { ready: false, scope: null }); await expect(page.getByRole("button", { name: f.createName, exact: true })).toBeDisabled(); await expect(page.getByRole("button", { name: surface === "plaid" ? /^Sending/ : f.sendName })).toBeDisabled();
    expect(await copied(page)).toEqual([]); expect(f.posts).toHaveLength(3); expect(f.errors).toEqual([]);
  });

  test(`${surface}: pending token from a departed scope cannot POST even after returning to that profile`, async ({ page }) => {
    const f = await fixture(page, surface);
    await page.evaluate(() => (window as unknown as { fixtureHoldToken: () => void }).fixtureHoldToken()); await page.getByRole("button", { name: f.createName, exact: true }).click();
    await expect(page.getByRole("button", { name: f.createName, exact: true })).toBeDisabled(); await switchProfile(page); await switchProfile(page);
    await page.evaluate(() => (window as unknown as { fixtureReleaseToken: () => void }).fixtureReleaseToken());
    await expect(page.getByRole("button", { name: f.createName, exact: true })).toBeEnabled(); expect(f.posts).toEqual([]);
    await page.getByRole("button", { name: f.createName, exact: true }).click(); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toBeEnabled(); expect(f.posts).toHaveLength(1); expect(f.errors).toEqual([]);
  });

  test(`${surface}: late response and unmount never restore an obsolete link or receipt`, async ({ page }) => {
    const f = await fixture(page, surface, true); await page.getByRole("button", { name: f.createName, exact: true }).click(); await expect.poll(() => f.posts.length).toBe(1);
    await switchProfile(page); f.release(); await expect.poll(f.finished).toBe(1);
    await expect(page.getByRole("button", { name: f.copyName, exact: true })).toHaveCount(0); await expect(page.getByText(/Banking link created|Room link created/)).toHaveCount(0);
    await switchProfile(page); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: f.createName, exact: true }).click(); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toBeEnabled();
    await page.evaluate(() => (window as unknown as { fixtureClose: () => void }).fixtureClose()); await expect(page.getByText("Closed synthetic surface")).toBeVisible();
    await page.evaluate(() => (window as unknown as { fixtureReopen: () => void }).fixtureReopen()); await expect(page.getByRole("button", { name: f.copyName, exact: true })).toHaveCount(0); expect(f.posts).toHaveLength(2); expect(f.errors).toEqual([]);
  });
}
