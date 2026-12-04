import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ORIGIN = "https://utility-actions.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-action-icon-"));
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ActionIcon}from'@/components/ds/ActionIcon';import{Btn,IconBtn}from'@/components/ds';import{Icon}from'@/components/design-system/Icon';import{IconButton}from'@/components/design-system/IconButton';import{Drawer}from'@/components/ds/Drawer';
    window.actions=[];function App(){const[dialog,setDialog]=useState(false),[child,setChild]=useState(false),[pressed,setPressed]=useState(false),[busy,setBusy]=useState(true),[reportUrl]=useState(()=>URL.createObjectURL(new Blob(['reference,version\\nQC-EXAMPLE-007,7\\n'],{type:'text/csv'})));const[copied,setCopied]=useState(false);const record=name=>()=>window.actions.push(name);return<main className='app' data-dark={new URLSearchParams(location.search).has('dark')?'1':'0'}><div className='gallery'><h1>Utility actions</h1><p>Actual shared action controls; synthetic records only.</p><section aria-label='Utility action gallery' className='gallery-row'>
      <ActionIcon id='copy-reference' data-testid='copy-action' icon='copy' label={copied?'Copied loan reference':'Copy loan reference'} tooltip={copied?'Copied reference QC-EXAMPLE-007':'Copy the reference for this loan'} aria-describedby='reference-help' aria-controls='reference-result' aria-expanded={true} onClick={()=>{window.actions.push('copy');setCopied(true)}}/><span id='reference-help'>Uses the current loan reference.</span><span id='reference-result'>QC-EXAMPLE-007</span>
      <ActionIcon icon='check' label='Pin loan' pressed={pressed} onClick={()=>{setPressed(x=>!x);window.actions.push('pin')}}/>
      <ActionIcon icon='download' label='Download saved report' href={reportUrl} download='loan-report-v7.csv' rel='nofollow' onLinkClick={record('download')}/>
      <ActionIcon icon='link' label='Open source in a new tab' href='/source' target='_blank' rel='nofollow' />
      <ActionIcon icon='trash' label='Remove saved document' disabled disabledReason='This immutable saved document cannot be removed.' onClick={record('disabled-button')}/>
      <ActionIcon icon='refresh' label='Refresh loan figures' busy={busy} tooltip='Refresh the saved loan figures' onClick={record('busy-button')}/>
      <ActionIcon icon='download' label='Download unavailable report' href='/blocked-report' disabled disabledReason='Permission to download this report is required.' onLinkClick={record('disabled-link')}/>
      <ActionIcon icon='link' label='Open updating source' href='/blocked-source' busy={busy} tooltip='Wait for this source to finish updating.' onLinkClick={record('busy-link')}/>
      <button onClick={()=>setBusy(false)}>Complete synthetic operation</button>
      </section><form aria-label='Native form' onSubmit={event=>{event.preventDefault();window.actions.push('submit')}}><ActionIcon icon='copy' label='Copy without submitting' onClick={record('form-copy')}/><ActionIcon icon='send' label='Submit native form' type='submit'/></form>
      <div className='clickable-row' onClick={record('row')}><span>Clickable loan row</span><ActionIcon icon='eye' label='Preview row document' onClick={record('row-preview')}/><ActionIcon icon='copy' label='Copy row without opening it' onClick={event=>{event.stopPropagation();window.actions.push('row-copy')}}/><IconBtn aria-label='Inspect row with native icon control' onClick={event=>{event.stopPropagation();window.actions.push('native-icon')}}><Icon name='eye' aria-hidden='true'/></IconBtn><IconButton name='trash' label='Remove row using legacy control' onClick={record('legacy-remove')}/></div>
      <section aria-label='Clipped action row' className='clipped-row'><ActionIcon icon='eye' label='Inspect source evidence' tooltip='Inspect the current saved source evidence and its document version'/></section>
      <Btn onClick={()=>setDialog(true)}>Open actions drawer</Btn><Drawer open={dialog} onClose={()=>setDialog(false)} title='Parent actions drawer' width='md'><ActionIcon icon='eye' label='Preview parent document' tooltip='Preview the exact saved parent document'/><Btn onClick={()=>setChild(true)}>Open child drawer</Btn><Drawer open={child} onClose={()=>setChild(false)} title='Child actions drawer' width='md'><ActionIcon icon='copy' label='Copy child reference' tooltip='Copy the exact child reference'/></Drawer></Drawer>
    </div></main>};createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env": JSON.stringify({ NODE_ENV: "development" }) }, loader: { ".module.css": "local-css" }, logLevel: "silent" });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  const globals = (await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") })).css;
  css = Buffer.from([globals, await readFile(path.join(root, "src/app/app-extras.css"), "utf8"), await readFile(path.join(directory, "app.css"), "utf8")].join("\n"));
});

async function open(page: Page, query = "") {
  const errors: string[] = [], destinations: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${ORIGIN}/**`, route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/report.csv") return route.fulfill({ contentType: "text/csv", body: "reference,version\nQC-EXAMPLE-007,7\n" });
    if (["/blocked-report", "/blocked-source", "/source"].includes(pathname)) { destinations.push(pathname); return route.fulfill({ contentType: "text/html", body: "Synthetic destination" }); }
    return route.fulfill(pathname === "/app.js" ? { contentType: "text/javascript", body: script } : pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>.app{display:block;padding:24px;min-height:100vh}.gallery{max-width:1000px;margin:auto}.gallery h1{font-size:24px}.gallery>p{color:var(--muted);margin:8px 0 22px}.gallery-row,.clickable-row,form{display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:18px;border:1px solid var(--line);border-radius:10px;background:var(--surface);margin-bottom:16px}.gallery-row>button:not([class]){padding:10px;border:1px solid var(--line);border-radius:8px}.clipped-row{height:42px;width:220px;overflow:hidden;border:1px solid var(--line);margin:20px 0}.clipped-row>*{margin-left:175px}form{max-width:300px}@media(max-width:600px){.app{padding:14px}.gallery-row,.clickable-row{gap:12px;padding:14px}}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>' });
  });
  await page.goto(`${ORIGIN}/${query}`); await expect(page.getByRole("heading", { name: "Utility actions", exact: true })).toBeVisible();
  return { errors, destinations };
}
const actions = (page: Page) => page.evaluate(() => (window as unknown as { actions: string[] }).actions);
async function screenshot(page: Page, name: string, project: string) {
  const directory = process.env.QC_ACTION_ICON_SHOT_DIR; if (!directory) return;
  await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, `utility-actions-${name}-${project}.png`), fullPage: true });
}

test("named icon buttons retain attributes, keyboard activation and native form semantics", async ({ page }) => {
  const f = await open(page), copy = page.getByRole("button", { name: "Copy loan reference", exact: true });
  await expect(copy).toHaveAttribute("id", "copy-reference"); await expect(copy).toHaveAttribute("data-testid", "copy-action"); await expect(copy).toHaveAttribute("aria-controls", "reference-result"); await expect(copy).toHaveAttribute("aria-expanded", "true"); expect(await copy.innerText()).toBe(""); await expect(copy.locator("svg")).toHaveAttribute("aria-hidden", "true");
  await copy.focus(); await expect(copy).toHaveAccessibleDescription(/Uses the current loan reference/); await page.keyboard.press("Enter"); await page.keyboard.press("Space"); expect(await actions(page)).toEqual(["copy", "copy"]); await expect(page.getByRole("tooltip")).toContainText("Copied reference QC-EXAMPLE-007");
  const pin = page.getByRole("button", { name: "Pin loan", exact: true }); await expect(pin).toHaveAttribute("aria-pressed", "false"); await pin.click(); await expect(pin).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Copy without submitting", exact: true }).click(); expect(await actions(page)).not.toContain("submit"); await page.getByRole("button", { name: "Submit native form", exact: true }).click(); expect((await actions(page)).filter(value => value === "submit")).toHaveLength(1); expect(f.errors).toEqual([]);
});

test("download links preserve the exact filename and safe new-tab attributes", async ({ page }) => {
  const f = await open(page), external = page.getByRole("link", { name: "Open source in a new tab", exact: true });
  await expect(external).toHaveAttribute("href", "/source"); await expect(external).toHaveAttribute("target", "_blank"); const rel = (await external.getAttribute("rel"))!.split(/\s+/); expect(rel).toEqual(expect.arrayContaining(["nofollow", "noopener", "noreferrer"]));
  const link = page.getByRole("link", { name: "Download saved report", exact: true }); await expect(link).toHaveAttribute("download", "loan-report-v7.csv"); const downloadPromise = page.waitForEvent("download"); await link.click(); const download = await downloadPromise; expect(download.suggestedFilename()).toBe("loan-report-v7.csv"); expect(await download.failure()).toBeNull(); expect(await actions(page)).toContain("download"); expect(f.errors).toEqual([]);
});

test("disabled and busy actions block activation and explain why they are unavailable", async ({ page }) => {
  const f = await open(page), disabled = page.getByRole("button", { name: "Remove saved document", exact: true }), busy = page.getByRole("button", { name: "Refresh loan figures", exact: true });
  await expect(disabled).toBeDisabled(); await expect(busy).toBeDisabled(); await expect(busy).toHaveAttribute("aria-busy", "true");
  for (const name of ["Download unavailable report", "Open updating source"]) { const blocked = page.getByRole("button", { name, exact: true }); await expect(blocked).toBeDisabled(); await expect(blocked).not.toHaveAttribute("href"); await blocked.dispatchEvent("click"); }
  await disabled.locator("..").hover(); await expect(page.getByRole("tooltip")).toContainText("This immutable saved document cannot be removed.");
  const disabledHelp = page.getByRole("group", { name: "Remove saved document", exact: true }); await disabledHelp.focus(); await expect(disabledHelp).toBeFocused(); await expect(disabledHelp).toHaveAccessibleDescription("This immutable saved document cannot be removed."); await page.keyboard.press("Escape"); await expect(page.getByRole("tooltip")).toBeHidden(); await expect(disabledHelp).toBeFocused();
  expect(f.destinations).toEqual([]); expect(await actions(page)).toEqual([]);
  await page.getByRole("button", { name: "Complete synthetic operation", exact: true }).click(); await expect(busy).toBeEnabled(); await busy.click(); expect(await actions(page)).toEqual(["busy-button"]); await expect(page.getByRole("link", { name: "Open updating source", exact: true })).toHaveAttribute("href", "/blocked-source"); expect(f.errors).toEqual([]);
});

test("tooltips appear on hover and focus outside overflow and Escape leaves the dialog open", async ({ page }, info) => {
  const f = await open(page), clipped = page.getByRole("button", { name: "Inspect source evidence", exact: true });
  await clipped.hover(); const tooltip = page.getByRole("tooltip"); await expect(tooltip).toContainText("Inspect the current saved source evidence"); const bounds = await tooltip.boundingBox(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await tooltip.evaluate(node => Boolean(node.closest(".clipped-row")))).toBe(false);
  await page.mouse.move(1, 1); await expect(tooltip).toBeHidden(); await page.getByRole("button", { name: "Open actions drawer", exact: true }).click(); const parent = page.getByRole("dialog", { name: "Parent actions drawer", exact: true }); await parent.getByRole("button", { name: "Open child drawer", exact: true }).click(); const child = page.getByRole("dialog", { name: "Child actions drawer", exact: true }), copy = child.getByRole("button", { name: "Copy child reference", exact: true });
  await copy.focus(); await expect(page.getByRole("tooltip")).toContainText("Copy the exact child reference"); await screenshot(page, "tooltip", info.project.name); await page.keyboard.press("Escape"); await expect(page.getByRole("tooltip")).toBeHidden(); await expect(child).toBeVisible(); await expect(copy).toBeFocused(); await page.keyboard.press("Escape"); await expect(child).toHaveCount(0); await expect(parent).toBeVisible(); await page.keyboard.press("Escape"); await expect(parent).toHaveCount(0); await expect(page.getByRole("button", { name: "Open actions drawer", exact: true })).toBeFocused(); expect(f.errors).toEqual([]);
});

test("row actions preserve caller propagation and the legacy icon control contract", async ({ page }) => {
  const f = await open(page);
  await page.getByRole("button", { name: "Preview row document", exact: true }).click(); expect(await actions(page)).toEqual(["row-preview", "row"]);
  await page.getByRole("button", { name: "Copy row without opening it", exact: true }).click(); await page.getByRole("button", { name: "Inspect row with native icon control", exact: true }).click(); await page.getByRole("button", { name: "Remove row using legacy control", exact: true }).click(); expect(await actions(page)).toEqual(["row-preview", "row", "row-copy", "native-icon", "legacy-remove"]); expect(f.errors).toEqual([]);
});

test("icon targets remain usable in the dark theme on desktop and phones", async ({ page }, info) => {
  const f = await open(page, "?dark"), action = page.getByRole("button", { name: "Copy loan reference", exact: true });
  const bounds = await action.boundingBox(); expect(bounds!.width).toBeGreaterThanOrEqual(info.project.name === "mobile-390" ? 44 : 30); expect(bounds!.height).toBeGreaterThanOrEqual(info.project.name === "mobile-390" ? 44 : 30);
  await action.focus(); await expect(action).toHaveCSS("outline-style", "solid"); await expect(page.getByRole("tooltip")).toContainText("Copy the reference for this loan"); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await screenshot(page, "dark", info.project.name); expect(f.errors).toEqual([]);
});
