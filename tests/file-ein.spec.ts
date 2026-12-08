import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Real Contact-card and Files-table components, styles, fetcher and clipboard.
// Every request is intercepted. All EINs and identities below are fictional.
const ORIGIN = "https://file-ein.test";
const PROFILE = "synthetic-profile-a";
const OTHER_PROFILE = "synthetic-profile-b";
const SHOWN = "12-3456789";
const OTHER = "98-7654321";
let script: Buffer, css: Buffer, globals: Buffer, extras: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-file-ein-"));
  const hooks = `import{useSyncExternalStore}from'react';import{api}from'@/lib/api';
    const call=(path,options={})=>api(path,{...options,authToken:window.fixtureScope});
    const subscribe=fn=>{window.addEventListener('fixture-account',fn);return()=>window.removeEventListener('fixture-account',fn)};
    export const useAuthedApi=()=>call;
    export const useCurrentUser=()=>({authScope:useSyncExternalStore(subscribe,()=>window.fixtureScope),authReady:true});`;
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{FileEinControl}from'@/components/file/FileEinControl';
      import{FileTableEin}from'@/components/file/FileTableEin';
      const query=new URLSearchParams(location.search);const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
      window.fixtureRefetch=()=>client.refetchQueries({queryKey:['file-ein'],type:'active'});
      window.fixtureScope='synthetic-staff-a';window.fixtureChangeAccount=scope=>{window.fixtureScope=scope;window.dispatchEvent(new Event('fixture-account'))};window.fixtureRowOpens=0;
      function App(){const[profileId,setProfileId]=useState(query.has('unlinked')?null:'${PROFILE}');const[revision,setRevision]=useState(0);
        window.fixtureChangeProfile=setProfileId;window.fixtureRefresh=()=>setRevision(value=>value+1);
        return <div className='app' data-dark={query.has('dark')?'1':undefined} style={{display:'block',minHeight:'100vh',padding:16}}>
          {query.has('table')?<div className='tblwrap'><table className='tbl file-list-table' style={{minWidth:760}}><thead><tr><th>File / Owner</th><th>Requested amount</th></tr></thead>
            <tbody><tr onClick={()=>window.fixtureRowOpens++}><td className='lead-file-cell' style={{width:260}}><button type='button' className='linky'>Synthetic Fixture LLC</button>
              <FileTableEin profileId={profileId} fileName='Synthetic Fixture LLC'/><div className='sub num'>QC-SYNTHETIC</div></td><td>$250,000</td></tr></tbody></table></div>:null}
          {!query.has('table')||query.has('withContact')?<aside aria-label='Contact' style={{width:'min(320px,100%)',marginLeft:'auto'}}><h2>Contact</h2>
            <FileEinControl profileId={profileId} canEdit={!query.has('readonly')} refreshKey={String(revision)}/></aside>:null}</div>}
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: ORIGIN }) },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "synthetic-account", setup(build: {
      onResolve: (options: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void;
      onLoad: (options: { filter: RegExp; namespace: string }, callback: () => unknown) => void;
    }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "hooks", namespace: "synthetic" }));
      build.onLoad({ filter: /.*/, namespace: "synthetic" }, () => ({ contents: hooks, loader: "tsx", resolveDir: root }));
    } }],
  });
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [script, css, globals, extras] = await Promise.all([
    readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css")).catch(() => Buffer.from("")),
    readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css")),
  ]);
});

type Ein = { ein: string | null; source: "manual" | "file" | null; source_label: string | null; conflict: boolean };
type ApiCall = { method: string; path: string; actor: string; body: unknown };
type FixtureOptions = { value?: Ein; readonly?: boolean; unlinked?: boolean; dark?: boolean; failRead?: boolean; failSave?: boolean; holdRead?: boolean; table?: boolean; withContact?: boolean };
const manual = (ein = SHOWN): Ein => ({ ein, source: "manual", source_label: null, conflict: false });
const empty = (): Ein => ({ ein: null, source: null, source_label: null, conflict: false });
const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head>
  <body><div id="root"></div><style>body{margin:0}</style><script src="/app.js"></script></body></html>`;

async function fixture(page: Page, options: FixtureOptions = {}) {
  const calls: ApiCall[] = [], errors: string[] = [], unexpected: string[] = [];
  const records: Record<string, Ein> = { [PROFILE]: options.value ?? manual(), [OTHER_PROFILE]: manual(OTHER) };
  const state = {
    failRead: options.failRead ?? false, failSave: options.failSave ?? false,
    holdRead: options.holdRead ?? false, holdSave: false, settledReads: 0, settledSaves: 0,
    releaseRead: () => {}, releaseSave: () => {}, records,
  };
  page.on("pageerror", error => errors.push(error.message));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.origin !== ORIGIN) { unexpected.push(request.url()); return route.abort("blockedbyclient"); }
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globals });
    if (url.pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extras });
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    const match = url.pathname.match(/^\/api\/v1\/application-profiles\/(synthetic-profile-[ab])\/business-ein$/);
    if (!match) { unexpected.push(`${request.method()} ${url.pathname}`); return json({ detail: "Unexpected synthetic request" }, 404); }
    const method = request.method(), profileId = match[1], actor = request.headers().authorization ?? "";
    const body = method === "GET" ? null : request.postDataJSON();
    calls.push({ method, path: url.pathname, actor, body });
    if (method === "GET") {
      const value = actor === "Bearer synthetic-staff-b" ? manual(OTHER) : { ...records[profileId] };
      if (state.holdRead) { state.holdRead = false; await new Promise<void>(resolve => { state.releaseRead = resolve; }); }
      return json(state.failRead ? { detail: "Synthetic EIN service unavailable." } : value, state.failRead ? 503 : 200)
        .catch(() => {}).finally(() => { state.settledReads++; }); // A scope switch may abort this synthetic reply.
    }
    if (method === "PATCH") {
      if (state.holdSave) { state.holdSave = false; await new Promise<void>(resolve => { state.releaseSave = resolve; }); }
      if (state.failSave) return json({ detail: "Synthetic EIN service unavailable." }, 503).catch(() => {}).finally(() => { state.settledSaves++; });
      const ein = (body as { ein: string | null }).ein;
      records[profileId] = ein === null ? { ...empty(), source: "manual" } : manual(ein);
      return json(records[profileId]).catch(() => {}).finally(() => { state.settledSaves++; });
    }
    unexpected.push(`${method} ${url.pathname}`);
    return json({ detail: "Unsupported synthetic method" }, 405);
  });
  const query = new URLSearchParams();
  if (options.readonly) query.set("readonly", "");
  if (options.unlinked) query.set("unlinked", "");
  if (options.dark) query.set("dark", "");
  if (options.table) query.set("table", "");
  if (options.withContact) query.set("withContact", "");
  await page.goto(`${ORIGIN}/?${query}`);
  await expect(options.table ? tableEin(page) : control(page)).toBeVisible();
  return { calls, errors, unexpected, state };
}

const control = (page: Page) => page.getByRole("region", { name: "Business EIN", exact: true });
const tableEin = (page: Page) => page.getByRole("group", { name: "EIN for Synthetic Fixture LLC", exact: true });
const tableCopy = (page: Page) => tableEin(page).getByRole("button", { name: /^(Copy EIN|EIN copied) for Synthetic Fixture LLC$/ });
const field = (page: Page) => control(page).getByRole("textbox", { name: "EIN", exact: true });
const save = (page: Page) => control(page).getByRole("button", { name: "Save EIN", exact: true });
const writes = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.method !== "GET");
const reads = (f: Awaited<ReturnType<typeof fixture>>) => f.calls.filter(call => call.method === "GET");
const clean = (f: Awaited<ReturnType<typeof fixture>>) => { expect(f.errors).toEqual([]); expect(f.unexpected).toEqual([]); };
async function edit(page: Page) { await control(page).getByRole("button", { name: /^(Edit|Add) EIN$/ }).click(); await expect(field(page)).toBeVisible(); }
async function changeScope(page: Page, change: "profile" | "account") {
  if (change === "profile") await page.evaluate(profile => (window as unknown as { fixtureChangeProfile: (id: string) => void }).fixtureChangeProfile(profile), OTHER_PROFILE);
  else await page.evaluate(() => (window as unknown as { fixtureChangeAccount: (id: string) => void }).fixtureChangeAccount("synthetic-staff-b"));
}
async function paint(page: Page) { await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))); }

test("an existing manual EIN is readable and a GET never writes or resolves a profile", async ({ page }) => {
  const f = await fixture(page);
  await expect(control(page)).toContainText(SHOWN);
  await expect(control(page)).toContainText("Entered manually");
  await expect(control(page).getByRole("button", { name: "Edit EIN", exact: true })).toBeVisible();
  expect(reads(f)).toHaveLength(1); expect(writes(f)).toEqual([]); clean(f);
});

test("a file-derived EIN names the synthetic evidence without converting it into a manual entry", async ({ page }) => {
  const f = await fixture(page, { value: { ein: SHOWN, source: "file", source_label: "Synthetic application.pdf", conflict: false } });
  await expect(control(page)).toContainText(SHOWN);
  await expect(control(page)).toContainText("From files");
  await expect(control(page)).toContainText("Synthetic application.pdf");
  expect(writes(f)).toEqual([]); clean(f);
});

test("a file refresh picks up newly extracted evidence without a manual write", async ({ page }) => {
  const f = await fixture(page, { value: empty() }); await expect(control(page)).toContainText("Not provided");
  f.state.records[PROFILE] = { ein: OTHER, source: "file", source_label: "New synthetic application.pdf", conflict: false };
  await page.evaluate(() => (window as unknown as { fixtureRefresh: () => void }).fixtureRefresh());
  await expect(control(page)).toContainText(OTHER); await expect(control(page)).toContainText("New synthetic application.pdf");
  expect(reads(f)).toHaveLength(2); expect(writes(f)).toEqual([]); clean(f);
});

test("conflicting file evidence asks for the correct EIN and makes no automatic write", async ({ page }) => {
  const f = await fixture(page, { value: { ...empty(), conflict: true } });
  await expect(control(page)).toContainText("Conflicting EINs in files");
  await expect(control(page)).toContainText("Enter the correct EIN");
  await edit(page); await expect(field(page)).toHaveValue("");
  expect(writes(f)).toEqual([]); clean(f);
});

test("a missing EIN can be added as nine digits and survives a browser reload", async ({ page }) => {
  const f = await fixture(page, { value: empty() });
  await expect(control(page)).toContainText("Not provided");
  await expect(control(page).getByRole("button", { name: "Copy EIN", exact: true })).toHaveCount(0);
  await edit(page); await field(page).fill("123456789"); await save(page).click();
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(SHOWN);
  await expect(control(page).getByRole("button", { name: "Edit EIN", exact: true })).toBeFocused();
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0]).toMatchObject({ method: "PATCH", body: { ein: "123456789" } });
  await page.reload(); await expect(control(page)).toContainText(SHOWN); await expect(control(page)).toContainText("Entered manually");
  expect(writes(f)).toHaveLength(1); expect(reads(f).length).toBeGreaterThan(1); clean(f);
});

test("a formatted EIN is normalized to nine digits when it is saved", async ({ page }) => {
  const f = await fixture(page);
  await edit(page); await field(page).fill(OTHER); await save(page).click();
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(OTHER);
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({ ein: "987654321" }); clean(f);
});

for (const invalid of ["12-345678", "1234567890", "00-0000000", "AB-1234567"]) test(`validation refuses ${invalid} without a PATCH`, async ({ page }) => {
  const f = await fixture(page);
  await edit(page); await field(page).fill(invalid); await save(page).click();
  await expect(field(page)).toBeVisible(); await expect(control(page).getByRole("alert")).toContainText("Enter a nine-digit EIN");
  await expect(field(page)).toHaveAttribute("aria-invalid", "true");
  expect(writes(f)).toEqual([]); clean(f);
});

test("Cancel discards the draft and leaves the stored EIN unchanged", async ({ page }) => {
  const f = await fixture(page);
  await edit(page); await field(page).fill(OTHER); await control(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(SHOWN);
  await expect(control(page).getByRole("button", { name: "Edit EIN", exact: true })).toBeFocused();
  await edit(page); await expect(field(page)).toHaveValue(SHOWN);
  expect(writes(f)).toEqual([]); clean(f);
});

test("an explicit clear remains empty after reload even when the original EIN came from a file", async ({ page }) => {
  const f = await fixture(page, { value: { ein: SHOWN, source: "file", source_label: "Synthetic application.pdf", conflict: false } });
  await edit(page); await field(page).fill(""); await save(page).click();
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText("Not provided");
  await expect(control(page).getByRole("button", { name: "Add EIN", exact: true })).toBeFocused();
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({ ein: null });
  await page.reload(); await expect(control(page)).toContainText("Not provided"); await expect(control(page)).not.toContainText(SHOWN);
  await expect(control(page)).toContainText("Removed manually");
  expect(writes(f)).toHaveLength(1); clean(f);
});

test("a failed save preserves the draft and only an explicit retry writes again", async ({ page }) => {
  const f = await fixture(page, { failSave: true });
  await edit(page); await field(page).fill(OTHER); await save(page).click();
  await expect(control(page)).toContainText("Synthetic EIN service unavailable."); await expect(field(page)).toHaveValue(OTHER);
  expect(writes(f)).toHaveLength(1); await expect(save(page)).toBeEnabled();
  f.state.failSave = false; await save(page).click(); await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(OTHER);
  expect(writes(f)).toHaveLength(2); expect(writes(f).map(call => call.body)).toEqual([{ ein: "987654321" }, { ein: "987654321" }]); clean(f);
});

for (const target of ["save", "clear"] as const) test(`an older background GET cannot overwrite a successful manual ${target}`, async ({ page }) => {
  const f = await fixture(page); await expect(control(page)).toContainText(SHOWN);
  await edit(page); await field(page).fill(target === "save" ? OTHER : "");
  f.state.holdRead = true;
  await page.evaluate(() => { void (window as unknown as { fixtureRefetch: () => Promise<void> }).fixtureRefetch(); });
  await expect.poll(() => reads(f).length).toBe(2); // The held reply contains the old EIN.
  await save(page).click(); await expect(field(page)).toHaveCount(0);
  await expect(control(page)).toContainText(target === "save" ? OTHER : "Not provided");
  f.state.releaseRead(); await expect.poll(() => f.state.settledReads).toBe(2); await paint(page);
  await expect(control(page)).toContainText(target === "save" ? OTHER : "Not provided"); await expect(control(page)).not.toContainText(SHOWN);
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({ ein: target === "save" ? "987654321" : null });
  await page.reload(); await expect(control(page)).toContainText(target === "save" ? OTHER : "Not provided");
  expect(writes(f)).toHaveLength(1); clean(f);
});

for (const target of ["save", "clear"] as const) test(`a file refresh during a held manual ${target} cannot overwrite the successful result`, async ({ page }) => {
  const f = await fixture(page); await expect(control(page)).toContainText(SHOWN); f.state.holdSave = true;
  await edit(page); await field(page).fill(target === "save" ? OTHER : ""); await save(page).click();
  await expect.poll(() => writes(f).length).toBe(1); f.state.holdRead = true;
  await page.evaluate(() => (window as unknown as { fixtureRefresh: () => void }).fixtureRefresh());
  await expect.poll(() => reads(f).length).toBe(2); // This refresh also captured the old EIN before PATCH completed.
  f.state.releaseSave(); await expect(field(page)).toHaveCount(0);
  await expect(control(page)).toContainText(target === "save" ? OTHER : "Not provided");
  f.state.releaseRead(); await expect.poll(() => f.state.settledReads).toBe(2); await paint(page);
  await expect(control(page)).toContainText(target === "save" ? OTHER : "Not provided"); await expect(control(page)).not.toContainText(SHOWN);
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({ ein: target === "save" ? "987654321" : null }); clean(f);
});

test("Copy EIN copies the displayed formatted value without writing to the API", async ({ page }) => {
  const f = await fixture(page);
  await expect(control(page)).toContainText(SHOWN); await page.evaluate(() => navigator.clipboard.writeText("previous clipboard"));
  await control(page).getByRole("button", { name: "Copy EIN", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SHOWN);
  expect(writes(f)).toEqual([]); clean(f);
});

test("a failed read shows an explicit retry and never writes or substitutes a missing EIN", async ({ page }) => {
  const f = await fixture(page, { failRead: true });
  await expect(control(page)).toContainText("Unavailable");
  await expect(control(page).getByRole("alert")).toContainText("The EIN could not be loaded");
  await expect(control(page).getByRole("button", { name: /^(Edit|Add) EIN$/ })).toHaveCount(0);
  expect(writes(f)).toEqual([]); f.state.failRead = false;
  await control(page).getByRole("button", { name: "Retry EIN", exact: true }).click();
  await expect(control(page)).toContainText(SHOWN); expect(writes(f)).toEqual([]); clean(f);
});

test("read-only viewers can read and copy an EIN but have no editor", async ({ page }) => {
  const f = await fixture(page, { readonly: true });
  await expect(control(page)).toContainText(SHOWN);
  await expect(control(page).getByRole("button", { name: /^(Edit|Add) EIN$/ })).toHaveCount(0);
  await expect(field(page)).toHaveCount(0); await control(page).getByRole("button", { name: "Copy EIN", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SHOWN);
  expect(writes(f)).toEqual([]); clean(f);
});

test("an unlinked file shows no editor and never creates or resolves a profile", async ({ page }) => {
  const f = await fixture(page, { unlinked: true });
  await expect(control(page).getByRole("button", { name: /^(Edit|Add) EIN$/ })).toHaveCount(0);
  await expect(field(page)).toHaveCount(0); expect(f.calls).toEqual([]); clean(f);
});

for (const change of ["profile", "account"] as const) test(`changing the ${change} discards the previous file's unsaved draft`, async ({ page }) => {
  const f = await fixture(page);
  await edit(page); await field(page).fill("11-1111111");
  await changeScope(page, change);
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(OTHER);
  await edit(page); await expect(field(page)).toHaveValue(OTHER);
  expect(writes(f)).toEqual([]); clean(f);
});

for (const change of ["profile", "account"] as const) test(`a delayed read from the previous ${change} cannot replace the current EIN`, async ({ page }) => {
  const f = await fixture(page, { holdRead: true });
  await expect.poll(() => reads(f).length).toBe(1);
  await changeScope(page, change);
  await expect(control(page)).toContainText(OTHER); f.state.releaseRead();
  await expect.poll(() => f.state.settledReads).toBe(2); await paint(page);
  await expect(control(page)).toContainText(OTHER); await expect(control(page)).not.toContainText(SHOWN);
  expect(writes(f)).toEqual([]); clean(f);
});

for (const change of ["profile", "account"] as const) test(`a delayed save from the previous ${change} cannot replace the current EIN`, async ({ page }) => {
  const f = await fixture(page); f.state.holdSave = true;
  await edit(page); await field(page).fill("11-1111111"); await save(page).click();
  await expect.poll(() => writes(f).length).toBe(1);
  await changeScope(page, change);
  await expect(control(page)).toContainText(OTHER); f.state.releaseSave();
  await expect.poll(() => f.state.settledSaves).toBe(1); await paint(page);
  await expect(field(page)).toHaveCount(0); await expect(control(page)).toContainText(OTHER);
  await expect(control(page)).not.toContainText("11-1111111"); expect(writes(f)).toHaveLength(1); clean(f);
});

test("the value and inline editor fit the Contact card and remain clickable at every viewport", async ({ page }, info) => {
  const f = await fixture(page, { dark: true }); await expect(control(page)).toContainText(SHOWN);
  await page.screenshot({ path: info.outputPath("file-ein-contact.png"), fullPage: false }); await edit(page);
  await field(page).fill(OTHER);
  const hitTargets = await control(page).locator("button,input").evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect(), hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { label: element.getAttribute("aria-label") ?? element.textContent, left: box.left, right: box.right, top: box.top, bottom: box.bottom, hit: hit === element || element.contains(hit) };
  }));
  expect(hitTargets.length).toBeGreaterThanOrEqual(3);
  const card = await page.getByRole("complementary", { name: "Contact", exact: true }).boundingBox();
  const viewport = page.viewportSize()!;
  for (const item of hitTargets) {
    expect(item.left, item.label ?? "control").toBeGreaterThanOrEqual(card!.x);
    expect(item.right, item.label ?? "control").toBeLessThanOrEqual(card!.x + card!.width + 1);
    expect(item.top).toBeGreaterThanOrEqual(0); expect(item.bottom).toBeLessThanOrEqual(viewport.height); expect(item.hit).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("file-ein-editor.png"), fullPage: false });
  await control(page).getByRole("button", { name: "Cancel", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(field(page)).toHaveCount(0); expect(writes(f)).toEqual([]); clean(f);
});

for (const source of ["manual", "file"] as const) test(`Files table displays the canonical ${source} EIN in the file name cell`, async ({ page }) => {
  const f = await fixture(page, { table: true, value: { ein: "123456789", source, source_label: source === "file" ? "Synthetic taxes.pdf" : null, conflict: false } });
  await expect(tableEin(page)).toContainText(SHOWN);
  const nameCell = page.getByRole("cell").filter({ has: page.getByRole("button", { name: "Synthetic Fixture LLC", exact: true }) });
  await expect(nameCell).toContainText(SHOWN);
  await expect(nameCell.getByRole("group", { name: "EIN for Synthetic Fixture LLC", exact: true })).toBeVisible();
  await expect(tableCopy(page)).toBeVisible();
  await expect(tableEin(page).getByRole("textbox")).toHaveCount(0);
  expect(reads(f)).toHaveLength(1); expect(writes(f)).toEqual([]); clean(f);
});

test("Files table Copy supports mouse and keyboard without opening the file or writing client data", async ({ page }) => {
  const f = await fixture(page, { table: true });
  await expect(tableEin(page)).toContainText(SHOWN);
  for (const activation of ["mouse", "keyboard"] as const) {
    await page.evaluate(() => navigator.clipboard.writeText("previous synthetic clipboard"));
    if (activation === "mouse") await tableCopy(page).click();
    else { await tableCopy(page).focus(); await page.keyboard.press("Enter"); }
    await expect(tableEin(page).getByRole("status")).toContainText("EIN copied.");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SHOWN);
    expect(await page.evaluate(() => (window as unknown as { fixtureRowOpens: number }).fixtureRowOpens)).toBe(0);
  }
  expect(writes(f)).toEqual([]); clean(f);
});

for (const missing of ["empty", "conflict"] as const) test(`Files table ${missing} EIN has no Copy button and does not make a manual entry`, async ({ page }) => {
  const f = await fixture(page, { table: true, value: { ...empty(), conflict: missing === "conflict" } });
  await expect(tableEin(page)).toContainText(missing === "conflict" ? "Needs review" : "Not provided");
  await expect(tableCopy(page)).toHaveCount(0);
  expect(writes(f)).toEqual([]); clean(f);
});

test("Files table unlinked files remain unavailable without resolving or creating a profile", async ({ page }) => {
  const f = await fixture(page, { table: true, unlinked: true });
  await expect(tableEin(page)).toContainText("Unavailable");
  await expect(tableCopy(page)).toHaveCount(0);
  expect(f.calls).toEqual([]); clean(f);
});

test("Files table loading and failed reads never expose a stale Copy button and can be retried", async ({ page }) => {
  const f = await fixture(page, { table: true, holdRead: true, failRead: true });
  await expect.poll(() => reads(f).length).toBe(1);
  await expect(tableEin(page)).toContainText("Loading");
  await expect(tableCopy(page)).toHaveCount(0);
  f.state.releaseRead();
  await expect(tableEin(page)).toContainText("Unavailable");
  await expect(tableCopy(page)).toHaveCount(0);
  f.state.failRead = false;
  await tableEin(page).getByRole("button", { name: "Retry EIN for Synthetic Fixture LLC", exact: true }).click();
  await expect(tableEin(page)).toContainText(SHOWN);
  await expect(tableCopy(page)).toBeVisible();
  expect(writes(f)).toEqual([]); clean(f);
});

for (const change of ["profile", "account"] as const) test(`Files table delayed read from a previous ${change} cannot expose another file's EIN`, async ({ page }) => {
  const f = await fixture(page, { table: true, holdRead: true });
  await expect.poll(() => reads(f).length).toBe(1);
  await changeScope(page, change);
  await expect(tableEin(page)).toContainText(OTHER);
  f.state.releaseRead(); await expect.poll(() => f.state.settledReads).toBe(2); await paint(page);
  await expect(tableEin(page)).toContainText(OTHER);
  await expect(tableEin(page)).not.toContainText(SHOWN);
  await tableCopy(page).click();
  await expect(tableEin(page).getByRole("status")).toContainText("EIN copied.");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(OTHER);
  expect(writes(f)).toEqual([]); clean(f);
});

for (const target of ["save", "clear"] as const) test(`Files table shares a Contact ${target} immediately without a second canonical read`, async ({ page }) => {
  const f = await fixture(page, { table: true, withContact: true });
  await expect(tableEin(page)).toContainText(SHOWN);
  await expect(control(page)).toContainText(SHOWN);
  expect(reads(f)).toHaveLength(1);
  await edit(page); await field(page).fill(target === "save" ? OTHER : ""); await save(page).click();
  await expect(field(page)).toHaveCount(0);
  await expect(tableEin(page)).toContainText(target === "save" ? OTHER : "Not provided");
  if (target === "clear") await expect(tableCopy(page)).toHaveCount(0);
  else {
    await tableCopy(page).click();
    await expect(tableEin(page).getByRole("status")).toContainText("EIN copied.");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(OTHER);
  }
  expect(reads(f)).toHaveLength(1);
  expect(writes(f)).toHaveLength(1); // Only the explicit synthetic Contact save writes.
  expect(writes(f)[0].body).toEqual({ ein: target === "save" ? "987654321" : null }); clean(f);
});

test("Files table EIN and Copy fit the name column in dark mode at each viewport", async ({ page }, info) => {
  const f = await fixture(page, { table: true, dark: true });
  await expect(tableEin(page)).toContainText(SHOWN);
  const cell = page.getByRole("cell").filter({ has: tableEin(page) });
  const bounds = await cell.boundingBox();
  const hit = await tableCopy(page).evaluate(element => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { left: box.left, right: box.right, hit: hit === element || element.contains(hit) };
  });
  expect(hit.left).toBeGreaterThanOrEqual(bounds!.x);
  expect(hit.right).toBeLessThanOrEqual(bounds!.x + bounds!.width);
  expect(hit.hit).toBe(true);
  await page.screenshot({ path: info.outputPath("file-table-ein.png"), fullPage: false });
  expect(writes(f)).toEqual([]); clean(f);
});

test("Files table resets copied confirmation when the canonical Contact EIN changes", async ({ page }) => {
  const f = await fixture(page, { table: true, withContact: true });
  await expect(tableEin(page)).toContainText(SHOWN);
  await tableCopy(page).click();
  await expect(tableEin(page).getByRole("status")).toContainText("EIN copied.");
  await edit(page); await field(page).fill(OTHER); await save(page).click();
  await expect(tableEin(page)).toContainText(OTHER);
  await expect(tableEin(page).getByRole("status")).toHaveCount(0);
  await expect(tableEin(page).getByRole("button", { name: "Copy EIN for Synthetic Fixture LLC", exact: true })).toBeVisible();
  await tableCopy(page).click();
  await expect(tableEin(page).getByRole("status")).toContainText("EIN copied.");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(OTHER);
  expect(writes(f)).toHaveLength(1); expect(writes(f)[0].body).toEqual({ ein: "987654321" }); clean(f);
});
