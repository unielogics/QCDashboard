import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://background-saves.test";
let script: string, css: string;
test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{BackgroundSaveProvider,useBackgroundSaves}from'@/components/shell/BackgroundSaveProvider';import'@/app/globals.css';const api=async(path,options={})=>{const response=await fetch('${origin}/api'+path,options);const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.detail||'Unavailable'),{status:response.status});return data};window.acknowledged=0;function Workspace(){const[editor,setEditor]=useState(true),[route,setRoute]=useState('file');const saves=useBackgroundSaves();return <><button onClick={()=>setRoute('elsewhere')}>Continue elsewhere</button><h1>{route==='file'?'File workspace':'Other workspace'}</h1><output data-testid='task-count'>{saves.tasks.length}</output><output data-testid='pending'>{String(saves.isPendingProfile('profile-a'))}</output>{editor&&<button onClick={()=>{saves.start({id:'original-request-uuid',entityKey:'payoff:profile-a:row-a',profileId:'profile-a',label:'Closing payoff',context:{amount:58000,readVersion:4},reviewHref:'/file',save:signal=>api('/save',{method:'PATCH',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({amount:58000,idempotency_key:'original-request-uuid'})}),onAcknowledged:()=>{window.acknowledged+=1},refresh:(_ack,signal)=>api('/refresh',{signal})});setEditor(false)}}>Save and close editor</button>}</>}function App(){const[session,setSession]=useState(1);return <><button onClick={()=>setSession(value=>value+1)}>Switch account</button><BackgroundSaveProvider key={session}><Workspace/></BackgroundSaveProvider></>}createRoot(document.getElementById('app')).render(<App/>);` }, write: false, outdir: "fixture", bundle: true, platform: "browser", format: "iife", jsx: "automatic", alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"production"' }, loader: { ".module.css": "local-css" }, plugins: [{ name: "navigation", setup(build: { onResolve: Function; onLoad: Function }) { build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "mock" })); build.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ resolveDir: root, loader: "tsx", contents: "export default function Link({children,...props}){return <a {...props} onClick={event=>event.preventDefault()}>{children}</a>}" })); } }], logLevel: "silent" });
  script = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.text;
  css = result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.text;
});

async function setup(page: Page, options: { holdSave?: boolean; holdRefresh?: boolean; saveFailure?: number; refreshFailure?: boolean } = {}) {
  const writes: unknown[] = [];
  let releaseSave = () => {}, releaseRefresh = () => {}, saveFailure = options.saveFailure, refreshFailure = options.refreshFailure;
  const saveGate = options.holdSave ? new Promise<void>(resolve => { releaseSave = resolve; }) : Promise.resolve();
  const refreshGate = options.holdRefresh ? new Promise<void>(resolve => { releaseRefresh = resolve; }) : Promise.resolve();
  await page.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/save") {
      writes.push(route.request().postDataJSON()); await saveGate;
      if (saveFailure) { const status = saveFailure; saveFailure = undefined; return route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ detail: status === 409 ? "The source changed. Review the original draft." : "Connection lost after submission." }) }); }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 5, amount: 58000 }) }).catch(() => {});
    }
    if (url.pathname === "/api/refresh") {
      await refreshGate;
      if (refreshFailure) { refreshFailure = false; return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Critical pricing is unavailable." }) }); }
      return route.fulfill({ contentType: "application/json", body: "{}" }).catch(() => {});
    }
    return route.fulfill({ contentType: "text/html", body: `<html><head><style>${css}</style></head><body><div id="app"></div><script>${script}</script></body></html>` });
  });
  await page.goto(origin + "/file");
  return { writes, releaseSave, releaseRefresh };
}

test("saving survives editor close and navigation; green waits for server acknowledgement and critical refresh", async ({ page }) => {
  const fixture = await setup(page, { holdSave: true, holdRefresh: true });
  await page.getByRole("button", { name: "Save and close editor" }).click();
  await expect(page.getByRole("button", { name: "Save and close editor" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue elsewhere" }).click();
  await expect(page.getByRole("heading", { name: "Other workspace" })).toBeVisible();
  await expect(page.getByText("Saving… You can continue working.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("pending")).toHaveText("true");
  expect(await page.evaluate(() => (window as unknown as { acknowledged: number }).acknowledged)).toBe(0);
  fixture.releaseSave();
  await expect(page.getByText("Saved. Updating the financial view…", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved and updated.", { exact: true })).toHaveCount(0);
  fixture.releaseRefresh();
  await expect(page.getByText("Saved and updated.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("pending")).toHaveText("false");
  expect(fixture.writes).toHaveLength(1);
});

test("a saved write with failed refresh stays visible and recovers without posting the quote again", async ({ page }) => {
  const fixture = await setup(page, { refreshFailure: true });
  await page.getByRole("button", { name: "Save and close editor" }).click();
  await expect(page.getByText("Saved. The financial view still needs to refresh.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dismiss Closing payoff/ })).toHaveCount(0);
  await expect(page.getByTestId("pending")).toHaveText("true");
  await page.getByRole("button", { name: "Refresh view", exact: true }).click();
  await expect(page.getByText("Saved and updated.", { exact: true })).toBeVisible();
  expect(fixture.writes).toHaveLength(1);
});

test("an uncertain write stays guarded and confirms the same original command", async ({ page }) => {
  const fixture = await setup(page, { saveFailure: 503 });
  await page.getByRole("button", { name: "Save and close editor" }).click();
  await expect(page.getByRole("button", { name: "Confirm save", exact: true })).toBeVisible();
  await expect(page.getByTestId("pending")).toHaveText("true");
  await expect(page.getByRole("button", { name: /Dismiss Closing payoff/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm save", exact: true }).click();
  await expect(page.getByText("Saved and updated.", { exact: true })).toBeVisible();
  expect(fixture.writes).toHaveLength(2); expect(fixture.writes[0]).toEqual(fixture.writes[1]);
});

test("a conflict requires review without a blind save retry", async ({ page }) => {
  await setup(page, { saveFailure: 409 });
  await page.getByRole("button", { name: "Save and close editor" }).click();
  await expect(page.getByText("The source changed. Review the original draft.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm save", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Review", exact: true })).toBeVisible();
  await expect(page.getByTestId("pending")).toHaveText("false");
});

test("account change clears old private task context and suppresses its late acknowledgement", async ({ page }) => {
  const fixture = await setup(page, { holdSave: true });
  await page.getByRole("button", { name: "Save and close editor" }).click();
  await expect(page.getByText("Saving… You can continue working.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Switch account", exact: true }).click();
  await expect(page.getByLabel("Background saves", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("task-count")).toHaveText("0");
  fixture.releaseSave(); await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as unknown as { acknowledged: number }).acknowledged)).toBe(0);
  await expect(page.getByText("Saved and updated.", { exact: true })).toHaveCount(0);
});
