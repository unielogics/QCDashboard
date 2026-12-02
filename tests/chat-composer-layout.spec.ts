import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://chat-composer-layout.test";
let script: Buffer, css: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), resolve = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(resolve.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React, {useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {ChatComposer} from '@/components/ds/ChatComposer';
      import '@/app/globals.css'; import '@/app/app-extras.css';
      function Fixture() {
        const [tab,setTab]=useState('email'), [consented,setConsented]=useState(false);
        const [draft,setDraft]=useState(''), [storedDraft,setStoredDraft]=useState('Draft stays visible');
        const [narrow,setNarrow]=useState(false);
        return <div className='app' data-dark='0' style={{display:'block',padding:16}}>
          <main style={{maxWidth:960,minWidth:0}}>
            <nav role='tablist' aria-label='Communication channels' style={{display:'flex',gap:8,marginBottom:16}}>
              {['email','sms'].map(name=><button type='button' role='tab' aria-selected={name===tab} onClick={()=>setTab(name)} key={name}>{name==='email'?'Email':'SMS'}</button>)}
            </nav>
            <section role='tabpanel' aria-label='Email' hidden={tab!=='email'}>
              <ChatComposer value='' onChange={()=>{}} onSend={()=>{}} placeholder='Write an email reply'/>
            </section>
            <section role='tabpanel' aria-label='SMS' hidden={tab!=='sms'}>
              <div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:16}}>
                <label><input type='checkbox' checked={consented} onChange={event=>setConsented(event.target.checked)}/> Enable text delivery</label>
                <button type='button' onClick={()=>setNarrow(value=>!value)}>{narrow?'Restore composer width':'Narrow composer'}</button>
              </div>
              <div data-testid='composer-frame' style={{width:narrow?184:'100%',minWidth:0}}>
                <ChatComposer value={draft} onChange={setDraft} onSend={()=>{}} disabled={!consented}
                  placeholder='Write a text to the client' sendLabel='Send SMS'
                  hint={consented?'Text delivery available':'Text consent is required before sending.'}/>
              </div>
              <ChatComposer value={storedDraft} onChange={setStoredDraft} onSend={()=>{}}
                placeholder='Existing message draft' sendLabel='Send saved draft'/>
            </section>
          </main>
        </div>;
      }
      createRoot(document.getElementById('root')).render(<Fixture/>);
    ` },
    write: false, bundle: true, platform: "browser", jsx: "automatic", outdir: "fixture",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    external: ["/fonts/*", "/images/*", "/icons/*"],
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' },
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

async function setup(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", entry => { if (entry.type() === "error" && /ResizeObserver/i.test(entry.text())) errors.push(entry.text()); });
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (url.pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(origin);
  await expect(page.getByRole("tab", { name: "Email", exact: true })).toHaveAttribute("aria-selected", "true");
  // The SMS composers really mount while their panel has display:none.
  await expect(page.getByRole("tabpanel", { name: "SMS", exact: true })).toBeHidden();
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "SMS", exact: true })).toBeVisible();
  return errors;
}

const input = (page: Page) => page.getByPlaceholder("Write a text to the client", { exact: true });
const height = (page: Page) => input(page).evaluate(element => element.getBoundingClientRect().height);
async function frames(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test("a hidden-mounted SMS composer reveals its full line even when consent disables it", async ({ page }) => {
  const errors = await setup(page);
  await expect(input(page)).toBeDisabled();
  await expect.poll(() => height(page)).toBeGreaterThanOrEqual(34);
  const bounds = await input(page).evaluate(element => {
    const style = getComputedStyle(element), line = parseFloat(style.lineHeight);
    const textHeight = element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return { textHeight, line, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight };
  });
  expect(bounds.textHeight).toBeGreaterThanOrEqual(bounds.line - 1);
  expect(bounds.scrollHeight).toBeLessThanOrEqual(bounds.clientHeight + 1);
  // Generic legacy form styling must not paint a white strip inside the shared composer.
  await expect(input(page)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(input(page)).toHaveCSS("border-top-width", "0px");
  await expect(page.getByPlaceholder("Existing message draft")).toHaveValue("Draft stays visible");
  expect(await page.getByPlaceholder("Existing message draft").evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(34);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  await frames(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("revealed-sms-composer.png"), fullPage: true });
});

test("typing multiline content grows the composer and clearing restores one line", async ({ page }) => {
  const errors = await setup(page);
  await page.getByRole("checkbox", { name: "Enable text delivery" }).check();
  await expect(input(page)).toBeEnabled();
  await expect.poll(() => height(page)).toBeGreaterThanOrEqual(34);
  const initial = await height(page);
  await input(page).fill("First line\nSecond line\nThird line\nFourth line\nFifth line\nSixth line");
  await expect.poll(() => height(page)).toBeGreaterThan(initial + 60);
  expect(await height(page)).toBeLessThanOrEqual(170);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeEnabled();
  await page.getByRole("tab", { name: "Email", exact: true }).click();
  await page.getByRole("tab", { name: "SMS", exact: true }).click();
  await expect.poll(() => height(page)).toBeGreaterThan(initial + 60);
  await input(page).fill("");
  await expect.poll(() => height(page)).toBeLessThanOrEqual(initial + 1);
  await expect.poll(() => height(page)).toBeGreaterThanOrEqual(34);
  await expect(page.getByRole("button", { name: "Send SMS", exact: true })).toBeDisabled();
  await frames(page);
  expect(errors).toEqual([]);
});

test("the unchanged draft reflows after its parent width changes without resize loops", async ({ page }) => {
  const errors = await setup(page);
  await page.getByRole("checkbox", { name: "Enable text delivery" }).check();
  const draft = "Payment reminder for the next monthly installment. Please review the due date and contact our loan team if you need help with this payment.";
  await input(page).fill(draft);
  await frames(page);
  const wide = await height(page);
  await page.getByRole("button", { name: "Narrow composer", exact: true }).click();
  await expect.poll(() => height(page)).toBeGreaterThan(wide + 20);
  expect(await height(page)).toBeLessThanOrEqual(170);
  await expect(input(page)).toHaveValue(draft);
  await page.getByRole("button", { name: "Restore composer width", exact: true }).click();
  await expect.poll(() => height(page)).toBeLessThanOrEqual(wide + 1);
  await expect(input(page)).toHaveValue(draft);
  await frames(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
