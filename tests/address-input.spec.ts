import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The address box in a real browser, with the app's own stylesheets and a
// stand-in for the address service. A made-up address throughout.
//
// What this guards: a client typed a full address, picked the suggestion the
// lookup offered, and the house number was gone, because the lookup knew the
// street and not the building and its answer replaced what was typed. The
// server now keeps the typed number; this checks the box shows it, saves it,
// and sends what was typed along with the pick.
//
// And the second way a number was lost: text typed into the box and not picked
// (a number added in front of a picked street, most often) stayed on screen
// and was never handed to the form. The box now never shows an address the
// form does not hold. Checked on the two kinds of form there are: one that
// stores the address as a single line, and one that stores its parts.
let script: Buffer;
let globalCss: Buffer;
let extrasCss: Buffer;

const ORIGIN = "https://address-input.test";
const STREET_LINE = "Sample Street, Tampa, FL 33602, United States of America";
const FULL_LINE = `12 ${STREET_LINE}`;

// The service as the fixed server behaves: a street it knows without the
// building is offered, and resolved, with the house number that was typed.
const SERVICE = String.raw`
const numberOf=(text)=>{const m=/^\s*(\d+[A-Za-z]?)\s+\S/.exec(text||'');return m?m[1]:null};
const unitOf=(text)=>{const m=/\b(apt\s+\w+)/i.exec(text||'');return m?m[1]:null};
window.__resolveCalls=[];window.__changes=[];window.__olderList=false;window.__lookupDown=false;
window.__suggest=(typed)=>{
  if((typed||'').trim().length<2||!/sample/i.test(typed))return [];
  const number=window.__olderList?null:numberOf(typed);
  return [{place_id:'geoapify:street-1',text:(number?number+' ':'')+'${STREET_LINE}',secondary_text:'Tampa, FL 33602, United States of America',provider:'geoapify'}];
};
window.__resolve=(payload)=>{
  const typed=payload.typed||payload.address||'';const number=numberOf(typed);const unit=unitOf(typed);
  const street=(number?number+' ':'')+'Sample Street';
  return {address:{street,line2:unit,city:'Tampa',state:'FL',zip:'33602',full:street+(unit?' '+unit:'')+', Tampa, FL 33602, United States of America',latitude:27.95,longitude:-82.45},provider:'geoapify',provider_place:null};
};`;

test.beforeAll(async () => {
  const root = process.cwd();
  const projectRequire = createRequire(path.join(root, "package.json"));
  const vitestRequire = createRequire(projectRequire.resolve("vitest/package.json"));
  const viteRequire = createRequire(vitestRequire.resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-address-input-"));
  const hooksSource = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const hookNames = [...hooksSource.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  const standIns: Record<string, string> = {
    useAddressAutocomplete: "(typed)=>({data:window.__suggest(typed),isFetching:false})",
    useResolveAddress: "()=>({isPending:false,mutateAsync:async(payload)=>{window.__resolveCalls.push(payload);if(window.__lookupDown)throw new Error('The address lookup did not answer');return window.__resolve(payload)}})",
  };
  const mocks: Record<string, string> = {
    "@/hooks/useApi": hookNames.map((name) => `export const ${name}=${standIns[name] ?? "()=>({})"};`).join("\n"),
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';
      ${SERVICE}
      import{AddressInput,formatAddressParts}from'@/components/property/GoogleAddressInput';
      import{PropertyAddressLine}from'@/components/file/PropertyAddressLine';
      const query=new URLSearchParams(location.search);
      // A form that stores the address as one line, the way the client's application does.
      function LineForm({typedAsOneLine}){
        const [line,setLine]=React.useState('');
        return <div className="panel" style={{maxWidth:620,margin:'0 auto',padding:16}}>
          <AddressInput label="Property address" acceptTyped={typedAsOneLine} value={line?{full:line}:null} onChange={(next)=>{window.__changes.push(next);setLine(formatAddressParts(next))}}/>
          <p className="sub">Saved on the file as: <output data-testid="saved">{line}</output></p>
        </div>;
      }
      // A form that stores street, city, state and ZIP, the way a loan's property does.
      function PartsForm(){
        const [parts,setParts]=React.useState({street:'',city:'',state:'',zip:''});
        return <div className="panel" style={{maxWidth:620,margin:'0 auto',padding:16}}>
          <AddressInput label="Property address" value={parts} onChange={(next)=>{window.__changes.push(next);setParts({street:next.street??'',city:next.city??'',state:next.state??'',zip:next.zip??''})}}/>
          <p className="sub">Saved on the file as: <output data-testid="saved">{JSON.stringify(parts)}</output></p>
        </div>;
      }
      // The box as the last thing in its card, where a card used to cut the list of suggestions off;
      // with ?form=low the card sits at the bottom of the window.
      function LastInCard({low}){
        const [line,setLine]=React.useState('');
        return <div style={{maxWidth:620,margin:'0 auto',paddingTop:low?'calc(100vh - 190px)':0}}>
          <div className="panel" data-testid="card" style={{padding:16}}>
            <AddressInput label="Property address" acceptTyped helperText="" value={line?{full:line}:null} onChange={(next)=>{window.__changes.push(next);setLine(formatAddressParts(next))}}/>
          </div>
          <p className="sub">Saved on the file as: <output data-testid="saved">{line}</output></p>
        </div>;
      }
      // The file's Contact card, as wide as the rail it sits in.
      function Card(){
        return <div className="panel" style={{maxWidth:330,margin:'0 auto',padding:16}}>
          <div data-testid="street-only"><PropertyAddressLine address="Sample Street, Tampa, FL 33602, United States of America"/></div>
          <div data-testid="numbered"><PropertyAddressLine address="12 Sample Street, Tampa, FL 33602, United States of America"/></div>
          <div data-testid="missing"><PropertyAddressLine address=""/></div>
        </div>;
      }
      const form=query.get('form');
      createRoot(document.getElementById('root')).render(<div className="app" style={{display:'block',minHeight:'100vh',padding:16}}>
        {form==='card'?<Card/>:form==='parts'?<PartsForm/>:form==='last'||form==='low'?<LastInCard low={form==='low'}/>:<LineForm typedAsOneLine={form!=='plain'}/>}
      </div>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    // Never the default API address: on the build box that is the production API.
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "http://api.address-input.test" }), "process.env.NODE_ENV": '"development"' },
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "address-input-fixtures", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
      build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "address-input-fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "address-input-fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = await readFile(path.join(directory, "app.js"));
  execFileSync(path.join(root, "node_modules/.bin/tailwindcss"), ["-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"></head>
<body><div id="root"></div><style>body{margin:0}</style><script src="/app.js"></script></body></html>`;

async function start(page: Page, form: "line" | "plain" | "parts" | "card" | "last" | "low" = "line") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/?form=${form}`);
  if (form !== "card") await expect(box(page)).toBeVisible();
  return errors;
}

const box = (page: Page) => page.getByPlaceholder("Start typing property address...");
const saved = (page: Page) => page.getByTestId("saved");
const suggestion = (page: Page, text: string) => page.getByRole("button", { name: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __resolveCalls: Record<string, unknown>[] }).__resolveCalls);
const part = (page: Page, label: string) => page.locator("label").filter({ hasText: new RegExp(`^${label}`) }).locator("input, select");
const savedParts = async (page: Page) => JSON.parse((await saved(page).textContent()) || "{}") as Record<string, string>;
const noNumber = (page: Page) => page.getByText("No house number", { exact: true });
/** Leaves the box the way a person does: by clicking somewhere else on the page. */
const leave = (page: Page) => page.getByText("Saved on the file as:").click();

test("the house number that was typed is on the suggestion, in the box and on the file", async ({ page }) => {
  const errors = await start(page);
  await box(page).fill("12 Sample Street");
  // The lookup only knows the street; what is offered still reads as the address that was typed.
  await expect(suggestion(page, FULL_LINE)).toBeVisible();
  await suggestion(page, FULL_LINE).click();

  await expect(box(page)).toHaveValue(FULL_LINE);
  await expect(saved(page)).toHaveText(FULL_LINE);
  await expect(page.getByText("Address resolved", { exact: true })).toBeVisible();
  // The split fields carry the number too.
  await expect(page.locator("label").filter({ hasText: /^Street/ }).locator("input")).toHaveValue("12 Sample Street");
  const [call] = await calls(page);
  expect(call).toMatchObject({ place_id: "geoapify:street-1", address: FULL_LINE, typed: "12 Sample Street" });
  expect(typeof call.session_token).toBe("string");
  expect(errors).toEqual([]);
});

test("what was typed goes along with the pick, so the number survives a list that shows the bare street", async ({ page }) => {
  await start(page);
  // A page loaded before the server learned to show the number in its list.
  await page.evaluate(() => { (window as unknown as { __olderList: boolean }).__olderList = true; });
  await box(page).fill("12 Sample St");
  await expect(suggestion(page, STREET_LINE)).toBeVisible();
  await suggestion(page, STREET_LINE).click();

  expect((await calls(page))[0]).toMatchObject({ address: STREET_LINE, typed: "12 Sample St" });
  await expect(box(page)).toHaveValue(FULL_LINE);
  await expect(saved(page)).toHaveText(FULL_LINE);
});

test("an address with no number typed is saved as the lookup gives it", async ({ page }) => {
  await start(page);
  await box(page).fill("Sample Street");
  await suggestion(page, STREET_LINE).click();
  await expect(saved(page)).toHaveText(STREET_LINE);
  // Said in place, so it is not found out later from the file.
  await expect(noNumber(page)).toBeVisible();
});

test("a house number typed in front of a picked street is saved with the rest of the address", async ({ page }, testInfo) => {
  const errors = await start(page);
  await box(page).fill("Sample Street");
  await suggestion(page, STREET_LINE).click();
  await expect(noNumber(page)).toBeVisible();

  // The person sees the number is missing and types it in front. Nothing is picked this time.
  await box(page).fill(FULL_LINE);
  await leave(page);

  await expect(saved(page)).toHaveText(FULL_LINE);
  await expect(box(page)).toHaveValue(FULL_LINE);
  await expect(noNumber(page)).toHaveCount(0);
  // Still the address that was looked up: the same street, with its number.
  await expect(page.getByText("Address resolved", { exact: true })).toBeVisible();
  await expect(part(page, "Street")).toHaveValue("12 Sample Street");
  await expect(part(page, "City")).toHaveValue("Tampa");
  await expect(part(page, "ZIP")).toHaveValue("33602");
  expect(await calls(page)).toHaveLength(1);
  // The list of suggestions closes once the box is left; it does not sit over the fields.
  await expect(page.getByRole("button", { name: "Enter address manually" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("number-added.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("a form that stores the parts gets the number that was typed in front", async ({ page }) => {
  await start(page, "parts");
  await box(page).fill("Sample Street");
  await suggestion(page, STREET_LINE).click();
  await expect.poll(() => savedParts(page)).toEqual({ street: "Sample Street", city: "Tampa", state: "FL", zip: "33602" });
  await expect(box(page)).toHaveValue("Sample Street, Tampa FL 33602");

  await box(page).fill("12 Sample Street, Tampa FL 33602");
  await leave(page);
  await expect.poll(() => savedParts(page)).toEqual({ street: "12 Sample Street", city: "Tampa", state: "FL", zip: "33602" });
  await expect(box(page)).toHaveValue("12 Sample Street, Tampa FL 33602");
  await expect(noNumber(page)).toHaveCount(0);
});

test("an address typed and not picked reaches a form that stores the parts, split where that is certain", async ({ page }, testInfo) => {
  const errors = await start(page, "parts");
  await box(page).fill("12 Sample Street, Tampa, FL 33602");
  await leave(page);

  await expect.poll(() => savedParts(page)).toEqual({ street: "12 Sample Street", city: "Tampa", state: "FL", zip: "33602" });
  // The split fields open, so the person sees how the line was read.
  await expect(part(page, "Street")).toHaveValue("12 Sample Street");
  await expect(part(page, "City")).toHaveValue("Tampa");
  await expect(part(page, "State")).toHaveValue("FL");
  await expect(part(page, "ZIP")).toHaveValue("33602");
  await expect(page.getByText("Manual · Unverified", { exact: true })).toBeVisible();
  expect(await calls(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("typed-into-parts.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("a typed line that cannot be split with certainty is kept whole as the street", async ({ page }) => {
  await start(page, "parts");
  await box(page).fill("12 Sample Street Tampa");
  await leave(page);
  await expect.poll(() => savedParts(page)).toEqual({ street: "12 Sample Street Tampa", city: "", state: "", zip: "" });
  await expect(part(page, "Street")).toHaveValue("12 Sample Street Tampa");
});

test("a form that stores one line keeps a typed address word for word", async ({ page }) => {
  await start(page, "plain");
  await box(page).fill("12 Sample Street, Tampa, FL 33602");
  await leave(page);
  await expect(saved(page)).toHaveText("12 Sample Street, Tampa, FL 33602");
  await expect(box(page)).toHaveValue("12 Sample Street, Tampa, FL 33602");
  expect(await calls(page)).toEqual([]);
});

test("emptying the box clears the address on the form", async ({ page }) => {
  await start(page, "parts");
  await box(page).fill("12 Sample Street");
  await suggestion(page, FULL_LINE).click();
  await expect.poll(async () => (await savedParts(page)).street).toBe("12 Sample Street");

  await box(page).fill("");
  await leave(page);
  await expect.poll(() => savedParts(page)).toEqual({ street: "", city: "", state: "", zip: "" });
  await expect(box(page)).toHaveValue("");
});

test("the address that was picked is kept when the lookup does not answer", async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(() => { (window as unknown as { __lookupDown: boolean }).__lookupDown = true; });
  await box(page).fill("12 Sample Street");
  await suggestion(page, FULL_LINE).click();

  await expect(saved(page)).toHaveText(FULL_LINE);
  await expect(box(page)).toHaveValue(FULL_LINE);
  await expect(page.getByText("Typed · Unverified", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the whole list of suggestions can be reached when the box is the last thing in its card", async ({ page }, testInfo) => {
  const errors = await start(page, "last");
  await box(page).fill("12 Sample Street");
  const manual = page.getByRole("button", { name: "Enter address manually" });
  await expect(suggestion(page, FULL_LINE)).toBeVisible();
  // A card hides whatever hangs out of it. Each choice must take a click where it is drawn.
  await suggestion(page, FULL_LINE).click({ trial: true });
  await manual.click({ trial: true });
  const list = (await page.locator(".popmenu").boundingBox())!;
  const input = (await box(page).boundingBox())!;
  const card = (await page.getByTestId("card").boundingBox())!;
  expect(list.y).toBeGreaterThanOrEqual(input.y + input.height);
  // It does hang out of the card, which is the case this guards.
  expect(list.y + list.height).toBeGreaterThan(card.y + card.height);
  expect(Math.abs(list.x - card.x)).toBeLessThan(40);
  await page.screenshot({ path: testInfo.outputPath("list-below-card.png"), fullPage: true });

  await suggestion(page, FULL_LINE).click();
  await expect(saved(page)).toHaveText(FULL_LINE);
  await expect(page.locator(".popmenu")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the list opens upward when the box sits at the bottom of the window", async ({ page }, testInfo) => {
  await start(page, "low");
  await box(page).fill("12 Sample Street");
  await expect(suggestion(page, FULL_LINE)).toBeVisible();
  const list = (await page.locator(".popmenu").boundingBox())!;
  const input = (await box(page).boundingBox())!;
  expect(list.y).toBeGreaterThanOrEqual(0);
  expect(list.y + list.height).toBeLessThanOrEqual(input.y);
  await page.getByRole("button", { name: "Enter address manually" }).click({ trial: true });
  // The suggested address is readable to its end, on a phone too: it wraps inside the list.
  const choice = suggestion(page, FULL_LINE);
  expect(await choice.evaluate((button) => button.scrollWidth <= button.clientWidth + 1)).toBe(true);
  expect(await page.locator(".popmenu").evaluate((menu) => menu.scrollWidth <= menu.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("list-above-box.png"), fullPage: false });

  await suggestion(page, FULL_LINE).click();
  await expect(saved(page)).toHaveText(FULL_LINE);
});

test("the Contact card marks a property address that is on file without a house number", async ({ page }, testInfo) => {
  const errors = await start(page, "card");
  const mark = (id: string) => page.getByTestId(id).getByText("No house number", { exact: true });
  await expect(mark("street-only")).toBeVisible();
  await expect(page.getByTestId("street-only")).toContainText("Sample Street, Tampa, FL 33602");
  await expect(mark("numbered")).toHaveCount(0);
  await expect(page.getByTestId("missing")).toContainText("Not provided");
  await expect(mark("missing")).toHaveCount(0);
  // Nothing pushes the card wider than its rail.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("contact-card.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("a typed unit is kept, also after one of the split fields is corrected", async ({ page }) => {
  await start(page);
  await box(page).fill("12 Sample Street Apt 4B");
  await suggestion(page, FULL_LINE).click();
  await expect(saved(page)).toHaveText("12 Sample Street Apt 4B, Tampa, FL 33602, United States of America");

  // Correcting the ZIP rebuilds the line from its parts: the unit stays with the street.
  await part(page, "ZIP").fill("33603");
  await expect(saved(page)).toHaveText("12 Sample Street Apt 4B, Tampa FL 33603");
  await expect(box(page)).toHaveValue("12 Sample Street Apt 4B, Tampa FL 33603");
});

test("an address typed and not picked from the list is kept exactly as typed", async ({ page }) => {
  await start(page);
  await box(page).fill("12 Sample Street, Tampa FL 33602");
  await leave(page);
  await expect(saved(page)).toHaveText("12 Sample Street, Tampa FL 33602");
  await expect(page.getByText("Typed · Unverified", { exact: true })).toBeVisible();
  expect(await calls(page)).toEqual([]);
});
