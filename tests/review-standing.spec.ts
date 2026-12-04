import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Live intelligence in a real browser: the real panel, the real hook that asks
// where the file's review stands, and the app's own stylesheets, fed a made-up
// file. The answers are scripted, so each state the backend can report is
// shown as the desk would see it, and a review that finishes by itself is
// loaded without anyone pressing anything.
let script: Buffer;
let moduleCss: Buffer;
let globalCss: Buffer;
let extrasCss: Buffer;

const ORIGIN = "https://review-standing.test";

const FIXTURES = String.raw`
const result=(status,dscr)=>({probability_status:status,executive_summary:'Six months of statements and two returns are on file.',one_next_step:'Collect the debt schedule.',confidence:'medium',
  key_metrics:{annualized_adjusted_deposits:1840000,estimated_debt_burden:212000,estimated_dscr:dscr},strengths:['Steady deposits'],risks:['Debt schedule missing'],missing_or_incomplete_items:[]});
const response=(status,dscr)=>({intake:{id:'file-1',variant:'dealer_gatekeeper_v1',status:'reviewed',full_name:'Jordan Sample',business_name:'Sample Fabrication LLC',email:'jordan.sample@example.com',
  requested_loan_amount:250000,asset_rows:[],intake_state:{},result_snapshot:result(status,dscr)},assistant_message:'',requested_documents:[],files:[],messages:[],
  latest_review:{status:'completed',result:result(status,dscr)}});
window.__response=response('Promising but needs one clarification',1.18);
window.__after=response('Good probability - book call',1.42);
window.__standing={state:'current',message:'Up to date with the file.',reasons:[],starts_at:null,review_id:null,progress:null,reviewed_at:new Date(Date.now()-12*60000).toISOString()};
window.__asked=0;window.__finished=[];window.__reruns=0;
// An MCA refinance held for the desk: no review, and the figures the server now works out from the documents.
if(new URLSearchParams(location.search).has('held')){
  window.__response={intake:{id:'file-1',variant:'mca_refi_v1',status:'manual_review',full_name:'Jordan Sample',business_name:'Sample Diner LLC',email:'jordan.sample@example.com',
    requested_loan_amount:200000,asset_rows:[],intake_state:{},
    result_snapshot:{key_metrics:{annualized_adjusted_deposits:1840000,estimated_debt_burden:212000,estimated_dscr:1.18,dscr_basis:'profit_and_loss',financial_metrics_basis:'current_documents_no_ai_review'}}},
    mca_refinance_policy:{review_mode:'manual_review',auto_underwriting_allowed:false,reason_codes:['more_than_two_active_mcas'],active_mca_count:4,requested_amount:200000,max_amount:350000,max_term_months:120,max_active_mcas:2},
    assistant_message:'',requested_documents:[],files:[],messages:[],latest_review:null};
  window.__standing={state:'blocked',message:'Automatic review is off for this file because it has more than 2 active MCAs. Under the MCA refinance rules the desk reviews it by hand.',reasons:['it has more than 2 active MCAs'],starts_at:null,review_id:null,progress:null,reviewed_at:null};
}
`;

test.beforeAll(async () => {
  const root = process.cwd();
  const projectRequire = createRequire(path.join(root, "package.json"));
  const vitestRequire = createRequire(projectRequire.resolve("vitest/package.json"));
  const viteRequire = createRequire(vitestRequire.resolve("vite/package.json"));
  const esbuild = viteRequire("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-review-standing-"));
  const hooksSource = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const hookNames = [...hooksSource.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map((match) => match[1]);
  const mocks: Record<string, string> = {
    "@/hooks/useApi": hookNames.map((name) => `export const ${name}=()=>({});`).join("\n"),
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({getToken:async()=>null,isSignedIn:false,isLoaded:true});export const isVisualQa=()=>false;",
    "@/components/design-system/ConfirmationProvider": "export const useConfirmAction=()=>async()=>true;",
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';
      import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      ${FIXTURES}
      import{LeadCockpit}from'@/components/admin/LeadCockpit';
      import{useReviewStanding}from'@/hooks/useReviewStanding';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});window.__client=client;
      const nothing=async()=>{throw new Error('not in this test')};
      const adapter={sendChat:nothing,uploadInit:nothing,uploadComplete:nothing,runReview:nothing,reload:nothing,loadClientThread:async()=>({messages:[]}),replyClientThread:nothing};
      function Host(){
        const [response,setResponse]=React.useState(window.__response);
        const standing=useReviewStanding({fileId:'file-1',enabled:true,
          read:async()=>{window.__asked+=1;return JSON.parse(JSON.stringify(window.__standing))},
          onFinished:(now,before)=>{window.__finished.push([before.state,now.state]);setResponse(window.__after)}});
        return <LeadCockpit hideFinancialForms response={response} adapter={adapter} reviewStanding={standing} onRequestRerun={()=>{window.__reruns+=1}}/>;
      }
      const dark=new URLSearchParams(location.search).has('dark');
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><div className="app" data-dark={dark?'1':undefined} style={{display:'block',minHeight:'100vh',padding:16}}><Host/></div></QueryClientProvider>);` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic", nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    // Never the default API address: on the build box that is the production API.
    define: { "process.env": JSON.stringify({ NODE_ENV: "development", NEXT_PUBLIC_API_URL: "http://api.review-standing.test" }), "process.env.NODE_ENV": '"development"' },
    external: ["node:module", "node:fs", "node:fs/promises", "node:url", "node:path", "@napi-rs/canvas"],
    loader: { ".module.css": "local-css" }, logLevel: "silent",
    plugins: [{ name: "review-standing-fixtures", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
      build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "review-standing-fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "review-standing-fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
    } }],
  });
  script = await readFile(path.join(directory, "app.js"));
  moduleCss = await readFile(path.join(directory, "app.css")).catch(() => Buffer.from(""));
  execFileSync(process.execPath, [projectRequire.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  globalCss = await readFile(path.join(directory, "globals.css"));
  extrasCss = await readFile(path.join(root, "src/app/app-extras.css"));
});

const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head>
<body><div id="root"></div><style>body{margin:0}</style><script src="/app.js"></script></body></html>`;

type Standing = { state: string; message: string; reasons: string[]; starts_at: string | null; review_id: string | null; progress: Record<string, unknown> | null; reviewed_at: string | null };

async function start(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: moduleCss });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/${query}`);
  await expect(page.getByText("Live intelligence", { exact: true })).toBeVisible();
  await expect(note(page)).toBeVisible();
  return errors;
}

const panel = (page: Page) => page.locator("section.panel").filter({ hasText: "Live intelligence" });
const note = (page: Page) => panel(page).getByRole("status").first();
const rerun = (page: Page) => panel(page).getByRole("button", { name: /Re-run review|Review updating…|Re-running review…/ });

/** Script the next answer and have the page ask again now, as its timer would a moment later. */
async function answer(page: Page, standing: Partial<Standing>) {
  await page.evaluate(async (next) => {
    const state = window as unknown as { __standing: Standing; __client: { invalidateQueries: (filter: { queryKey: string[] }) => Promise<void> } };
    state.__standing = { state: "current", message: "", reasons: [], starts_at: null, review_id: null, progress: null, reviewed_at: null, ...next } as Standing;
    await state.__client.invalidateQueries({ queryKey: ["review-standing"] });
  }, standing);
}

/** The note reads on one or two lines and never pushes the panel sideways. */
async function expectTidy(page: Page) {
  const measured = await page.evaluate(() => {
    const section = [...document.querySelectorAll("section.panel")].find((item) => item.textContent?.includes("Live intelligence")) as HTMLElement;
    const status = section.querySelector('[role="status"]') as HTMLElement;
    const head = section.querySelector(".panel-h") as HTMLElement;
    const box = (element: Element) => element.getBoundingClientRect();
    return {
      note_height: Math.round(box(status).height), note_width: Math.round(box(status).width), panel_width: Math.round(box(section).width),
      note_below_heading: box(status).top >= box(head).bottom - 1,
      page_scrolls_sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      chip_width: Math.round(box(status.firstElementChild as Element).width),
    };
  });
  expect(measured.page_scrolls_sideways).toBe(false);
  expect(measured.note_below_heading).toBe(true);
  expect(measured.note_width).toBeLessThanOrEqual(measured.panel_width);
  expect(measured.note_height).toBeLessThanOrEqual(120);
  expect(measured.chip_width).toBeGreaterThan(40);
}

test("an up-to-date review says so, when it was made, and that it updates by itself", async ({ page }) => {
  const errors = await start(page);
  await expect(note(page)).toHaveAttribute("data-state", "current");
  await expect(note(page)).toContainText("Up to date");
  await expect(note(page)).toContainText("Reviewed 12 minutes ago. It updates by itself when the file changes.");
  await expect(rerun(page)).toBeEnabled();
  await expectTidy(page);
  expect(errors).toEqual([]);
});

test("a change to the file shows as an update on its way, then as the review running, then loads the new review by itself", async ({ page }) => {
  const errors = await start(page);
  await expect(panel(page)).toContainText("1.18x");

  await answer(page, { state: "waiting", reasons: ["documents were added, replaced or removed"], starts_at: new Date(Date.now() + 100_000).toISOString(), reviewed_at: null });
  await expect(note(page)).toHaveAttribute("data-state", "waiting");
  await expect(note(page)).toContainText("Update coming");
  await expect(note(page)).toContainText("Documents were added, replaced or removed. A new review starts by itself in about 2 minutes.");
  await expectTidy(page);

  await answer(page, { state: "running", review_id: "review-2", progress: { stage: "analyzing", label: "Analyzing Bank statement June.pdf…", percent: 40 }, reviewed_at: null });
  await expect(note(page)).toContainText("Updating 40%");
  await expect(note(page)).toContainText("Analyzing Bank statement June.pdf…");
  await expect(note(page).locator(".spinner")).toBeVisible();
  // Nobody can start a second review on top of the one that is running.
  await expect(rerun(page)).toBeDisabled();
  await expect(rerun(page)).toHaveAccessibleName("Review updating…");
  await expectTidy(page);
  // While it runs the page asks again by itself, without being told to.
  const asked = await page.evaluate(() => (window as unknown as { __asked: number }).__asked);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __asked: number }).__asked), { timeout: 9_000 }).toBeGreaterThan(asked);

  await answer(page, { state: "current", message: "Up to date with the file.", reviewed_at: new Date().toISOString() });
  await expect(note(page)).toContainText("Reviewed just now.");
  // The new review is on screen, and nobody pressed anything.
  await expect(panel(page)).toContainText("1.42x");
  expect(await page.evaluate(() => (window as unknown as { __finished: string[][] }).__finished)).toEqual([["running", "current"]]);
  expect(await page.evaluate(() => (window as unknown as { __reruns: number }).__reruns)).toBe(0);
  await expect(rerun(page)).toBeEnabled();
  expect(errors).toEqual([]);
});

test("the same review reported again, or an older one, loads nothing", async ({ page }) => {
  await start(page);
  const shown = await page.evaluate(() => (window as unknown as { __standing: Standing }).__standing.reviewed_at as string);
  await answer(page, { state: "current", reviewed_at: shown });
  await answer(page, { state: "current", reviewed_at: shown });
  await answer(page, { state: "current", reviewed_at: new Date(Date.parse(shown) - 3_600_000).toISOString() });
  await expect(note(page)).toContainText("Up to date");
  // Only a review newer than the one already shown is news.
  expect(await page.evaluate(() => (window as unknown as { __finished: string[][] }).__finished)).toEqual([]);
});

test("a file held for the desk says why, and offers no Re-run that could not run", async ({ page }) => {
  await start(page);
  await answer(page, { state: "blocked", message: "Automatic review is off for this file because it has more than 2 active MCAs. Under the MCA refinance rules the desk reviews it by hand.", reasons: ["it has more than 2 active MCAs"] });
  await expect(note(page)).toContainText("Desk review only");
  await expect(note(page)).toContainText("because it has more than 2 active MCAs");
  await expect(rerun(page)).toHaveCount(0);
  await expectTidy(page);

  await answer(page, { state: "needs_answers", message: "Confirm the number of active MCAs on this file. The review starts by itself once that is done." });
  await expect(note(page)).toContainText("Waiting on an answer");
  await expect(rerun(page)).toHaveCount(0);
});

test("a desk-held file keeps its historical ratio distinct from unconnected current financial sources", async ({ page }) => {
  const errors = await start(page, "?held");
  await expect(note(page)).toHaveAttribute("data-state", "blocked");
  await expect(note(page)).toContainText("Desk review only");
  await expect(note(page)).toContainText("because it has more than 2 active MCAs");
  await expect(note(page)).toContainText("The figures below come from the documents on file, not from an AI review.");
  await expect(rerun(page)).toHaveCount(0);
  await expect(panel(page)).toContainText("Review snapshot · current data unavailable");
  const card = (label: string) => panel(page).getByRole("article").filter({ has: page.getByText(label, { exact: true }) });
  await expect(card("Historical DSCR estimate")).toContainText("1.18x");
  await expect(card("Annual EBITDA")).toContainText("—");
  await expect(card("Monthly responsibility")).toContainText("—");
  // An ambiguously monthly/annual AI burden is not promoted into an actual monthly obligation.
  await expect(card("Monthly responsibility")).not.toContainText("$212k");
  await expectTidy(page);
  expect(errors).toEqual([]);
});

test("a paused update, documents still being read, and a file with none each read plainly and keep Re-run", async ({ page }) => {
  await start(page);
  await answer(page, { state: "paused", message: "The automatic review ran twice on the file as it stands and did not settle. Run it by hand." });
  await expect(note(page)).toContainText("Update paused");
  await expect(note(page)).toContainText("Run it by hand.");
  await expect(rerun(page)).toBeEnabled();
  await rerun(page).click();
  expect(await page.evaluate(() => (window as unknown as { __reruns: number }).__reruns)).toBe(1);

  await answer(page, { state: "reading", message: "New documents are still being read. The review starts when they are done.", reasons: ["documents were added, replaced or removed"] });
  await expect(note(page)).toContainText("Reading documents");
  await expect(note(page).locator(".spinner")).toBeVisible();

  await answer(page, { state: "empty", message: "No documents yet. The review starts by itself once documents arrive." });
  await expect(note(page)).toContainText("No documents yet");
  await expectTidy(page);
});

test("switched off in Settings, the panel is as it was before: a Re-run button and no note", async ({ page }) => {
  await start(page);
  await answer(page, { state: "off", message: "Automatic review is switched off in Settings." });
  await expect(panel(page).getByRole("status")).toHaveCount(0);
  await expect(rerun(page)).toBeEnabled();
});

test("the note keeps the dark theme readable", async ({ page }) => {
  await start(page, "?dark");
  await answer(page, { state: "waiting", reasons: ["the file's answers changed"], starts_at: new Date(Date.now() + 30_000).toISOString() });
  await expect(note(page)).toContainText("The file's answers changed. A new review starts by itself in under a minute.");
  const colours = await note(page).evaluate((element) => {
    const detail = element.lastElementChild as HTMLElement;
    return { text: getComputedStyle(detail).color, band: getComputedStyle(element).backgroundColor };
  });
  expect(colours.text).not.toBe(colours.band);
  await expectTidy(page);
});
