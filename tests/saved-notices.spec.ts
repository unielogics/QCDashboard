import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

declare global { interface Window {
  fixtureSaveMode: string; fixtureHoldFlush: boolean; fixtureFailFlush: boolean;
  finishSave: () => void; releaseFlush: () => void; deliver: (event: unknown) => void;
  remoteWrites: number; destinations: string[]; flushes: string[]; toolNavigations: Array<{tool:string}>;
} }
const origin = "https://saved-notices.test";
let script: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const mocks = {
    "@/hooks/useApi": "export const useCurrentUser=()=>({data:{id:window.fixtureScope,role:'super_admin'},authReady:true,authScope:window.fixtureScope});export const useNotifications=()=>({data:{unread_counts:{general:0,email:0,sms:0}},isError:false});export const useNotificationFeed=()=>({data:{pages:[{items:[]}]},isPending:false,isError:false,isFetching:false});export const useMarkNotificationRead=()=>({mutate:()=>window.remoteWrites++});export const useMarkAllNotificationsRead=()=>({mutate:()=>window.remoteWrites++,reset:()=>{},isPending:false,isError:false});",
    "next/navigation": "export const useRouter=()=>({push:path=>window.destinations.push(path)});export const usePathname=()=>'/files/intake-a/workspace';",
    "next/link": "export default function Link({children,...props}){return <a {...props}>{children}</a>}",
  };
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: "import React,{useEffect,useState}from'react';import{createRoot}from'react-dom/client';\nimport{SessionActivityProvider}from'@/components/shell/SessionActivityProvider';import{BackgroundSaveProvider,useBackgroundSaves}from'@/components/shell/BackgroundSaveProvider';import{NotificationCenter}from'@/components/shell/NotificationCenter';import{FileWorkspaceProvider,FileWorkspaceLink,useFileWorkspace}from'@/components/file/FileWorkspaceContext';import'@/app/globals.css';import'@/app/app-extras.css';\nwindow.destinations=[];window.remoteWrites=0;window.flushes=[];window.toolNavigations=[];window.fixtureSaveMode='success';const channels=new Set();window.BroadcastChannel=class{constructor(){channels.add(this)}onmessage=null;postMessage(){}close(){channels.delete(this)}};window.deliver=body=>channels.forEach(channel=>channel.onmessage?.({data:body}));\nfunction Tool(){const context=useFileWorkspace(),saves=useBackgroundSaves();useEffect(()=>context.registerExit(async()=>{window.flushes.push('forms');if(window.fixtureFailFlush)throw Error('Source changed');if(window.fixtureHoldFlush)await new Promise(resolve=>window.releaseFlush=resolve)}),[context.registerExit]);useEffect(()=>context.registerExit(async()=>{window.flushes.push('earnings')}),[context.registerExit]);return <><output data-testid='navigating'>{String(context.navigating)}</output><output data-testid='pending'>{String(saves.isPendingProfile('profile-a'))}</output><FileWorkspaceLink tool='coverage'>Go to coverage</FileWorkspaceLink><button onClick={()=>saves.start({id:'original-save-uuid',entityKey:'balance:profile-a:row-a',profileId:'profile-a',label:'Example balance',context:{amount:58000},reviewHref:'/files/intake-a/workspace?tool=coverage',save:async()=>{if(window.fixtureSaveMode==='pending')await new Promise(resolve=>window.finishSave=resolve);if(window.fixtureSaveMode==='error')throw Object.assign(new Error('Not confirmed'),{status:503});return{version:2}},refresh:async()=>{}})}>Save balance</button></>}\nfunction App(){const[session,setSession]=useState('staff-a'),[profile,setProfile]=useState('profile-a'),[tool,setTool]=useState('forms');window.fixtureScope=session;return <><button onClick={()=>setSession('staff-b')}>Switch account</button><button onClick={()=>setProfile('profile-b')}>Switch file</button><SessionActivityProvider key={session}><BackgroundSaveProvider><div style={{display:'flex',justifyContent:'flex-end'}}><NotificationCenter/></div><FileWorkspaceProvider value={{intakeId:'intake-a',profileId:profile,pageMode:!location.search.includes('entry'),tool}} {...location.search.includes('no-handler')?{}:{onNavigate:request=>{window.toolNavigations.push(request);setTool(request.tool)}}}><Tool/><output data-testid='tool'>{tool}</output><output data-testid='profile'>{profile}</output></FileWorkspaceProvider></BackgroundSaveProvider></SessionActivityProvider></>};createRoot(document.getElementById('app')).render(<App/>);" },
    write: false, outdir: "fixture", bundle: true, platform: "browser", format: "iife", jsx: "automatic", alias: { "@": path.join(root, "src") },
    define: { "process.env.NODE_ENV": '"production"' }, loader: { ".module.css": "local-css" },
    plugins: [{ name: "isolated-shell-services", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /.*/ }, (args: { path: string }) => args.path in mocks ? { path: args.path, namespace: "mock" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "mock" }, (args: { path: keyof typeof mocks }) => ({ resolveDir: root, contents: mocks[args.path], loader: "tsx" }));
    } }], logLevel: "silent" });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.text;
});
async function setup(page: Page, query = "") {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await page.route(origin + "/**", route => route.fulfill({ contentType: "text/html", body: "<html><head><style>" + css + "</style></head><body><main class='app' style='display:block'><div id='app'></div></main><script>" + script + "</script></body></html>" }));
  await page.goto(origin + "/files/intake-a/workspace" + query);
  await expect(page.getByRole("button", { name: "Save balance", exact: true })).toBeVisible();
  return errors;
}
const cross = { version: 1, type: "saved", eventId: "cross-event", intakeId: "intake-a", profileId: "profile-a", authScope: "staff-a", tool: "forms" };

test("successful notice closes after three seconds but Alerts retains read/unread/dismiss history", async ({ page }) => {
  const errors = await setup(page); await page.clock.install();
  await page.getByRole("button", { name: "Save balance", exact: true }).click();
  await expect(page.getByText("Saved and updated.", { exact: true })).toBeVisible();
  await page.clock.runFor(2900); await expect(page.getByLabel("Background saves", { exact: true })).toBeVisible();
  await page.clock.runFor(200); await expect(page.getByLabel("Background saves", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^(\d+ unread )?(general )?notifications$/i }).click();
  const alert = page.getByRole("article", { name: "Example balance saved" }); await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Mark read", exact: true }).click(); await expect(alert).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click(); await expect(alert).toContainText("Read");
  await alert.getByRole("button", { name: "Mark unread", exact: true }).click(); await expect(alert).toContainText("Unread");
  await alert.getByRole("button", { name: "Dismiss Example balance saved" }).click(); await expect(alert).toHaveCount(0);
  expect(await page.evaluate(() => window.remoteWrites)).toBe(0); expect(errors).toEqual([]);
});
test("saving and uncertain errors never auto-dismiss or become success alerts", async ({ page }) => {
  const errors = await setup(page); await page.clock.install();
  await page.evaluate(() => { window.fixtureSaveMode = "pending"; });
  await page.getByRole("button", { name: "Save balance", exact: true }).click(); await page.clock.runFor(10_000);
  await expect(page.getByText("Saving… You can continue working.", { exact: true })).toBeVisible();
  await page.evaluate(() => { window.fixtureSaveMode = "error"; window.finishSave(); });
  await expect(page.getByText("Not confirmed saved. Review your retained draft.", { exact: true })).toBeVisible();
  await page.clock.runFor(10_000); await expect(page.getByRole("button", { name: "Confirm save", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^(general )?notifications$/i }).click(); await expect(page.getByRole("article")).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("cross-tab notices use exact scope, dedupe event IDs, expire, and remain linked in Alerts", async ({ page }) => {
  const errors = await setup(page); await page.clock.install();
  await page.evaluate(event => {
    window.deliver({ ...event, eventId: "wrong-account", authScope: "staff-b" });
    window.deliver({ ...event, eventId: "wrong-file", intakeId: "intake-b" });
    window.deliver({ ...event, eventId: "wrong-profile", profileId: "profile-b" });
    window.deliver(event); window.deliver(event);
  }, cross);
  await expect(page.getByText("Changes were saved in another tab.", { exact: true })).toHaveCount(1);
  await page.clock.runFor(3100); await expect(page.getByText("Changes were saved in another tab.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^(\d+ unread )?(general )?notifications$/i }).click();
  const alert = page.getByRole("article", { name: "Changes saved in another tab" }); await expect(alert).toHaveCount(1);
  await alert.getByRole("button", { name: /View file/ }).click();
  expect(await page.evaluate(() => window.destinations)).toEqual(["/files/intake-a/workspace?tool=forms"]);
  await page.evaluate(event => window.deliver(event), cross);
  await expect(page.getByText("Changes were saved in another tab.", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("account changes clear private alert history and suppress late old-session success", async ({ page }) => {
  const errors = await setup(page); await page.evaluate(event => window.deliver(event), cross);
  await page.evaluate(() => { window.fixtureSaveMode = "pending"; }); await page.getByRole("button", { name: "Save balance", exact: true }).click();
  await expect(page.getByText("Saving… You can continue working.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Switch account", exact: true }).click(); await page.evaluate(() => window.finishSave()); await page.waitForTimeout(50);
  await expect(page.getByLabel("Background saves", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^(general )?notifications$/i }).click(); await expect(page.getByRole("article")).toHaveCount(0); expect(errors).toEqual([]);
});
test("same-page navigation awaits all retained tool guards and exposes pending state", async ({ page }) => {
  const errors = await setup(page); await page.evaluate(() => { window.fixtureHoldFlush = true; });
  const link = page.getByRole("link", { name: "Go to coverage", exact: true });
  await expect(link).toHaveAttribute("href", "/files/intake-a/workspace?tool=coverage"); await expect(link).not.toHaveAttribute("target", "_blank");
  await link.click(); await expect(page.getByTestId("navigating")).toHaveText("true"); expect(await page.evaluate(() => window.toolNavigations)).toEqual([]);
  await page.evaluate(() => window.releaseFlush()); await expect(page.getByTestId("tool")).toHaveText("coverage"); await expect(page.getByTestId("navigating")).toHaveText("false");
  expect(await page.evaluate(() => window.flushes)).toEqual(["forms", "earnings"]); expect(await page.evaluate(() => window.toolNavigations)).toEqual([{ tool: "coverage" }]);
  expect(page.context().pages()).toHaveLength(1); expect(errors).toEqual([]);
});
test("a failed guard blocks navigation but still flushes the other mounted tool", async ({ page }) => {
  await setup(page); await page.evaluate(() => { window.fixtureFailFlush = true; }); await page.getByRole("link", { name: "Go to coverage", exact: true }).click();
  await expect(page.getByTestId("navigating")).toHaveText("false"); expect(await page.evaluate(() => window.toolNavigations)).toEqual([]); expect(await page.evaluate(() => window.flushes)).toEqual(["forms", "earnings"]);
});
test("navigation callback absent preserves native new-tab entry behavior", async ({ page }) => {
  await setup(page, "?no-handler"); const link = page.getByRole("link", { name: "Go to coverage", exact: true }); await expect(link).toHaveAttribute("target", "_blank");
  const popup = page.waitForEvent("popup"); await link.click(); const child = await popup; await child.close();
  expect(await page.evaluate(() => window.toolNavigations)).toEqual([]); expect(await page.evaluate(() => window.flushes)).toEqual([]);
});
test("file change during a guard prevents the old tool navigation from completing", async ({ page }) => {
  await setup(page); await page.evaluate(() => { window.fixtureHoldFlush = true; }); await page.getByRole("link", { name: "Go to coverage", exact: true }).click();
  await expect(page.getByTestId("navigating")).toHaveText("true"); await page.getByRole("button", { name: "Switch file", exact: true }).click(); await page.evaluate(() => window.releaseFlush());
  await expect(page.getByTestId("profile")).toHaveText("profile-b"); expect(await page.evaluate(() => window.toolNavigations)).toEqual([]);
});
