import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The phone and email actions on a file's Contact card, in a real browser with
// the app's own stylesheets. A made-up contact; nothing is dialled or sent.
//
// What this guards: the menu's choices are the thing under the pointer (a
// see-through layer once sat on top of them, so a click only closed the menu),
// Copy puts the number on the clipboard, and the screen shows that it did.
let script: Buffer;
let globalCss: Buffer;
let extrasCss: Buffer;

const ORIGIN = "https://contact-actions.test";
const SHOWN = "+1 (704) 555-0148";
const RAW = "+17045550148";
const EMAIL = "jordan.sample@example.com";

test.beforeAll(async () => {
  const root = process.cwd();
  const projectRequire = createRequire(path.join(root, "package.json"));
  const vitestRequire = createRequire(projectRequire.resolve("vitest/package.json"));
  const viteRequire = createRequire(vitestRequire.resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-contact-actions-"));
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';
      import{PhoneContact,EmailContact}from'@/components/file/ContactActions';
      window.__texted=0;window.__composed=0;
      const query=new URLSearchParams(location.search);const low=query.has('low');
      createRoot(document.getElementById('root')).render(<div className="app" data-dark={query.has('dark')?'1':undefined} style={{display:'block',minHeight:'100vh',padding:16}}>
        <aside aria-label="Contact" style={{width:320,marginLeft:'auto',marginTop:low?'calc(100vh - 170px)':0}}>
          <EmailContact email="${EMAIL}" onCompose={()=>{window.__composed+=1}}/>
          <PhoneContact phone="${RAW}" firstName="Jordan" onText={()=>{window.__texted+=1}}/>
        </aside>
      </div>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "http://api.contact-actions.test" }), "process.env.NODE_ENV": '"development"' },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
  });
  script = await readFile(path.join(directory, "app.js"));
  execFileSync(path.join(root, "node_modules/.bin/tailwindcss"), ["-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"></head>
<body><div id="root"></div><style>body{margin:0}</style><script src="/app.js"></script></body></html>`;

async function start(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/${query}`);
  await expect(number(page)).toBeVisible();
  // Something else is on the clipboard first, so a copy that did nothing shows.
  await page.evaluate(() => navigator.clipboard.writeText("something else"));
  return errors;
}

const number = (page: Page) => page.getByRole("button", { name: SHOWN, exact: true });
const menu = (page: Page) => page.getByRole("menu", { name: `Call or text ${SHOWN}`, exact: true });
const choice = (page: Page, name: RegExp) => menu(page).getByRole("menuitem", { name });
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/** The element a click at the middle of each choice would land on. */
const underPointer = (page: Page) => menu(page).getByRole("menuitem").evaluateAll((items) => items.map((item) => {
  const box = item.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return { choice: (item.textContent ?? "").trim(), lands_on_it: hit === item || item.contains(hit), inside_screen: box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth };
}));

test("every choice in the phone menu is the thing under the pointer", async ({ page }) => {
  const errors = await start(page);
  await number(page).click();
  await expect(menu(page)).toBeVisible();
  const landed = await underPointer(page);
  expect(landed).toHaveLength(3);
  for (const item of landed) expect(item, item.choice).toMatchObject({ lands_on_it: true, inside_screen: true });
  await expect(choice(page, /^Call /)).toHaveAttribute("href", `tel:${RAW}`);
  expect(errors).toEqual([]);
});

test("the menu opens upward near the bottom of the screen and its choices still take the click", async ({ page }) => {
  await start(page, "?low");
  await number(page).click();
  await expect(menu(page)).toBeVisible();
  for (const item of await underPointer(page)) expect(item, item.choice).toMatchObject({ lands_on_it: true, inside_screen: true });
});

test("Copy number copies the number and shows that it did", async ({ page }) => {
  const errors = await start(page);
  await number(page).click();
  await choice(page, /^Copy number/).click();
  // The choice itself turns into the confirmation, where the eye already is.
  await expect(choice(page, /^Copied/)).toBeVisible();
  await expect(choice(page, /^Copied/)).toHaveAttribute("data-state", "copied");
  expect(await clipboard(page)).toBe(RAW);
  // Then the menu gets out of the way on its own, and the number keeps a tick for a moment.
  await expect(menu(page)).toBeHidden();
  await expect(number(page)).toHaveAttribute("data-state", "copied");
  await expect(number(page).locator("svg.contact-done")).toBeVisible();
  await expect(number(page)).not.toHaveAttribute("data-state", "copied", { timeout: 6000 });
  // Back to what it was: opening it again offers Copy number again.
  await number(page).click();
  await expect(choice(page, /^Copy number/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("Copy still works when the browser refuses the clipboard API", async ({ page }) => {
  await start(page);
  await page.evaluate(() => { Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: () => Promise.reject(new DOMException("blocked", "NotAllowedError")) }); });
  await number(page).click();
  await choice(page, /^Copy number/).click();
  await expect(choice(page, /^Copied/)).toBeVisible();
  expect(await clipboard(page)).toBe(RAW);
  // The helper box used for the older way of copying is gone again.
  await expect(page.locator("body > textarea")).toHaveCount(0);
});

test("says so in the menu when nothing could be copied, and keeps the number in view", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: () => Promise.reject(new DOMException("blocked", "NotAllowedError")) });
    document.execCommand = () => false;
  });
  await number(page).click();
  await choice(page, /^Copy number/).click();
  const failed = choice(page, /^Could not copy/);
  await expect(failed).toBeVisible();
  await expect(failed).toHaveAttribute("data-state", "failed");
  await expect(failed).toContainText(SHOWN);
  expect(await clipboard(page)).toBe("something else");
  await expect(number(page)).not.toHaveAttribute("data-state", "copied");
});

test("the menu keeps the dark theme and its copied tick stays readable there", async ({ page }) => {
  await start(page, "?dark");
  await number(page).click();
  // Drawn inside the app's own root, where the theme lives; outside it the menu was a white box on a dark page.
  expect(await menu(page).evaluate((element) => Boolean(element.closest(".app")))).toBe(true);
  const colours = () => menu(page).evaluate((element) => ({ menu: getComputedStyle(element).backgroundColor, page: getComputedStyle(element.closest(".app") as Element).backgroundColor }));
  expect((await colours()).menu).toBe("rgb(20, 28, 38)");
  for (const item of await underPointer(page)) expect(item, item.choice).toMatchObject({ lands_on_it: true, inside_screen: true });
  await choice(page, /^Copy number/).click();
  await expect(choice(page, /^Copied/)).toBeVisible();
  expect(await clipboard(page)).toBe(RAW);
});

test("Text opens the conversation and closes the menu", async ({ page }) => {
  await start(page);
  await number(page).click();
  await choice(page, /^Text Jordan/).click();
  await expect(menu(page)).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { __texted: number }).__texted)).toBe(1);
});

test("Escape and a click elsewhere close the menu without copying", async ({ page }) => {
  await start(page);
  await number(page).click();
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(number(page)).toBeFocused();
  await number(page).click();
  await expect(menu(page)).toBeVisible();
  await page.mouse.click(12, 12);
  await expect(menu(page)).toBeHidden();
  expect(await clipboard(page)).toBe("something else");
});

test("the copy icon beside the email copies the address and turns into a tick", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Copy email address", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
  expect(await clipboard(page)).toBe(EMAIL);
  await expect(page.getByRole("button", { name: "Copy email address", exact: true })).toBeVisible({ timeout: 6000 });
  expect(await page.evaluate(() => (window as unknown as { __composed: number }).__composed)).toBe(0);
});
