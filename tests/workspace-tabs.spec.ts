import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const origin = "https://workspace-tabs.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-workspace-tabs-"));
  await esbuild.build({ stdin: { resolveDir: root, loader: "tsx", contents: `
    import React,{useState}from'react';import{createRoot}from'react-dom/client';import{WorkspaceTabs}from'@/components/ds/WorkspaceTabs';import'@/app/globals.css';import'@/app/app-extras.css';
    const query=new URLSearchParams(location.search),id='file-workflow';
    function App(){const[value,setValue]=useState('program'),[disabled,setDisabled]=useState(false);window.fixtureDisabled=setDisabled;window.fixtureChanges=[];
      const tabs=[{value:'program',label:'Program criteria / use of funds',description:'Choose the program and define the funding purpose.',icon:<svg viewBox='0 0 16 16'><path d='M3 3h10v10H3z' fill='none' stroke='currentColor'/></svg>},{value:'coverage',label:'Coverage',description:'Select debt and compare payment relief.',disabled:query.has('skip-coverage')},{value:'terms',label:'Loan terms',description:'Review and record the client offer.'}];
      return <main className='app' data-dark={query.has('dark')?'1':'0'}><section className='fixture'><header><div><p className='eyebrow'>CLIENT FINANCIAL WORKSPACE</p><h1>Example Fabrication</h1></div><button>Supporting tools</button></header><WorkspaceTabs id={id} label='Funding workflow' tabs={tabs} value={value} disabled={disabled} variant={query.has('compact')?undefined:'workflow'} onChange={next=>{window.fixtureChanges.push(next);setValue(next)}}/>
      {tabs.map(tab=><section key={tab.value} role='tabpanel' id={id+'-panel-'+tab.value} aria-labelledby={id+'-tab-'+tab.value} hidden={value!==tab.value} className='fixture-panel'><h2>{tab.label}</h2><p>{tab.description}</p>{tab.value==='program'?<label>Funding purpose<input aria-label='Funding purpose' defaultValue='Refinance existing advances'/></label>:tab.value==='coverage'?<label><input aria-label='Retain payoff selection' type='checkbox'/> Include example advance</label>:<label>Loan principal<input aria-label='Loan principal' type='number' defaultValue='150000'/></label>}</section>)}</section></main>};createRoot(document.getElementById('root')).render(<App/>);
  ` }, outfile: path.join(directory, "app.js"), bundle: true, platform: "browser", format: "iife", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") }, define: { "process.env.NODE_ENV": '"development"' }, loader: { ".module.css": "local-css" }, logLevel: "silent" });
  script = await readFile(path.join(directory, "app.js"));
  const config = require("tailwindcss/loadConfig")(path.join(root, "tailwind.config.ts"));
  css = Buffer.from((await require("postcss")([require("tailwindcss")({ ...config, content: [path.join(root, "src/**/*.{ts,tsx}")] })]).process(await readFile(path.join(directory, "app.css"), "utf8"), { from: path.join(directory, "app.css") })).css);
});

async function open(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${origin}/**`, route => {
    const pathname = new URL(route.request().url()).pathname;
    return route.fulfill(pathname === "/app.js" ? { contentType: "text/javascript", body: script } : pathname === "/app.css" ? { contentType: "text/css", body: css } : { contentType: "text/html", body: `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><style>.app{display:block;min-height:100vh;padding:48px 24px}.fixture{max-width:1050px;margin:auto}.fixture header{display:flex;gap:16px;align-items:center;justify-content:space-between;margin-bottom:22px}.fixture header p{margin:0 0 4px;color:var(--muted);font-size:10px;letter-spacing:.12em}.fixture h1{font-size:25px}.fixture header button{padding:10px 12px;border:1px solid var(--line2);border-radius:9px;background:var(--surface);color:var(--ink);font-size:12px}.fixture-panel{margin-top:20px;padding:24px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}.fixture-panel h2{font-size:19px}.fixture-panel p{margin:6px 0 22px;color:var(--muted)}.fixture-panel label{display:block;font-size:13px}.fixture-panel input:not([type=checkbox]){display:block;margin-top:7px;max-width:100%;width:360px;padding:12px;border:1px solid var(--line2);border-radius:8px;background:var(--surface);color:var(--ink)}@media(max-width:600px){.app{padding:24px 14px}.fixture header{align-items:flex-start}.fixture h1{font-size:21px}.fixture header button{max-width:100px}.fixture-panel{padding:20px}}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
  });
  await page.goto(`${origin}/${query}`);
  await expect(page.getByRole("tablist", { name: "Funding workflow", exact: true })).toBeVisible();
  return errors;
}

async function screenshot(page: Page, name: string, project: string) {
  const directory = process.env.QC_WORKSPACE_TABS_SHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `workflow-tabs-${name}-${project}.png`), fullPage: true });
}

test("all three workflow steps stay visible and preserve retained panel edits", async ({ page }, info) => {
  const errors = await open(page), rail = page.getByRole("tablist", { name: "Funding workflow" });
  const program = rail.getByRole("tab", { name: "Program criteria / use of funds", exact: true });
  await expect(program).toHaveAccessibleDescription("Choose the program and define the funding purpose.");
  await expect(page.getByRole("tabpanel", { includeHidden: true })).toHaveCount(3);
  const geometry = await rail.getByRole("tab").evaluateAll(nodes => nodes.map(node => {
    const bounds = node.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, height: bounds.height, width: node.clientWidth, scrollWidth: node.scrollWidth };
  }));
  for (const tab of geometry) { expect(tab.left).toBeGreaterThanOrEqual(0); expect(tab.right).toBeLessThanOrEqual(page.viewportSize()!.width); expect(tab.height).toBeGreaterThanOrEqual(44); expect(tab.scrollWidth).toBeLessThanOrEqual(tab.width + 1); }
  expect(Math.max(...geometry.map(tab => tab.height)) - Math.min(...geometry.map(tab => tab.height))).toBeLessThanOrEqual(1);
  await page.getByRole("textbox", { name: "Funding purpose", exact: true }).fill("Refinance selected advances and retain working capital");
  await rail.getByRole("tab", { name: "Coverage", exact: true }).click();
  const selection = page.getByRole("checkbox", { name: "Retain payoff selection", exact: true });
  await selection.check();
  await selection.evaluate(node => { (window as unknown as { retainedCheckbox: Element }).retainedCheckbox = node; });
  await rail.getByRole("tab", { name: "Loan terms", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Loan principal", exact: true }).fill("175000");
  await program.click();
  await expect(page.getByRole("textbox", { name: "Funding purpose", exact: true })).toHaveValue("Refinance selected advances and retain working capital");
  await screenshot(page, "light", info.project.name);
  await rail.getByRole("tab", { name: "Coverage", exact: true }).click();
  await expect(selection).toBeChecked();
  expect(await selection.evaluate(node => node === (window as unknown as { retainedCheckbox: Element }).retainedCheckbox)).toBe(true);
  await rail.getByRole("tab", { name: "Loan terms", exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: "Loan principal", exact: true })).toHaveValue("175000");
  for (const tab of await rail.getByRole("tab").all()) {
    const panelId = await tab.getAttribute("aria-controls");
    await expect(page.locator(`[id="${panelId}"]`)).toHaveAttribute("aria-labelledby", (await tab.getAttribute("id"))!);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("keyboard navigation skips disabled steps, wraps and respects busy state", async ({ page }) => {
  const errors = await open(page, "?skip-coverage"), rail = page.getByRole("tablist", { name: "Funding workflow" });
  const first = rail.getByRole("tab", { name: "Program criteria / use of funds", exact: true }), last = rail.getByRole("tab", { name: "Loan terms", exact: true });
  await expect(rail.getByRole("tab", { name: "Coverage", exact: true })).toBeDisabled();
  await first.focus(); await page.keyboard.press("ArrowRight"); await expect(last).toBeFocused(); await expect(last).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight"); await expect(first).toBeFocused();
  await page.keyboard.press("ArrowLeft"); await expect(last).toBeFocused();
  await page.keyboard.press("Home"); await expect(first).toBeFocused();
  await page.keyboard.press("End"); await expect(last).toBeFocused();
  await expect(rail.locator('[tabindex="0"]')).toHaveCount(1);
  await page.evaluate(() => (window as unknown as { fixtureDisabled: (value: boolean) => void }).fixtureDisabled(true));
  await expect(rail).toHaveAttribute("aria-busy", "true");
  for (const tab of await rail.getByRole("tab").all()) await expect(tab).toBeDisabled();
  await expect(last).toHaveAttribute("aria-selected", "true");
  await page.evaluate(() => (window as unknown as { fixtureDisabled: (value: boolean) => void }).fixtureDisabled(false));
  await expect(last).toBeEnabled(); await expect(last).toHaveAttribute("tabindex", "0");
  expect(errors).toEqual([]);
});

test("compact tabs keep the existing controlled keyboard and ARIA contract", async ({ page }) => {
  const errors = await open(page, "?compact"), rail = page.getByRole("tablist", { name: "Funding workflow" });
  const first = rail.getByRole("tab", { name: "Program criteria / use of funds", exact: true });
  await first.focus(); await page.keyboard.press("End");
  await expect(rail.getByRole("tab", { name: "Loan terms", exact: true })).toBeFocused();
  await page.keyboard.press("Home"); await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(rail.getByRole("tab")).toHaveCount(3);
  await expect(first).not.toContainText("1");
  expect(errors).toEqual([]);
});

test("workflow uses the dark theme and removes transitions for reduced motion", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await open(page, "?dark"), rail = page.getByRole("tablist", { name: "Funding workflow" });
  const selected = rail.getByRole("tab", { name: "Program criteria / use of funds", exact: true });
  const styles = await selected.evaluate(node => {
    const actual = getComputedStyle(node), parent = getComputedStyle(node.parentElement!);
    return { background: actual.backgroundColor, color: actual.color, duration: actual.transitionDuration, rail: parent.backgroundColor };
  });
  expect(styles.background).toBe("rgb(20, 28, 38)"); expect(styles.color).toBe("rgb(238, 242, 247)");
  expect(styles.rail).toBe("rgb(29, 38, 50)"); expect(styles.duration).toBe("0s");
  await selected.focus(); await expect(selected).toHaveCSS("outline-style", "solid");
  await screenshot(page, "dark", info.project.name);
  expect(errors).toEqual([]);
});
