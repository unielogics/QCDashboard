import { expect, test, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The local QA fixture, real comparison and real drawer in a browser. Only
// sign-in and API responses are stand-ins; no Next server or live file is used.
const BASE = "http://coverage-review.test";
const EXAMPLE_COMPANY = "Example Wellness Studio LLC";
const LONG_COMPANY = "Example Therapy Services Incorporated and Affiliated Holdings LLC";
let script: Buffer, css: Buffer, globalCss: Buffer, extrasCss: Buffer;

test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const directory = await mkdtemp(path.join(os.tmpdir(), "qc-coverage-review-"));
  const mocks: Record<string, string> = {
    "@/lib/consoleAuth": "const getToken=async()=>null;export const useConsoleAuth=()=>({isLoaded:true,isSignedIn:true,userId:'qa-user',sessionId:'qa-session',getToken});export const visualQaUser=()=> 'admin@example.test';export const isVisualQa=true;",
    "@/components/application/FinancialWorkspace": "export function FinancialWorkspace(){return null;}",
  };
  await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import NegativeDscrFixture from '@/app/qa/negative-dscr/NegativeDscrFixture';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><NegativeDscrFixture/></QueryClientProvider>);
    ` },
    outfile: path.join(directory, "app.js"), bundle: true, format: "iife", platform: "browser", jsx: "automatic",
    nodePaths: [path.join(root, "node_modules")], alias: { "@": path.join(root, "src") },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(BASE) },
    loader: { ".module.css": "local-css" },
    plugins: [{ name: "synthetic-auth", setup(build: { onResolve: (filter: { filter: RegExp }, callback: (args: { path: string }) => unknown) => void; onLoad: (filter: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown) => void }) {
      build.onResolve({ filter: /.*/ }, (args) => args.path in mocks ? { path: args.path, namespace: "fixture" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({ contents: mocks[args.path], loader: "tsx", resolveDir: root }));
    } }],
  });
  [script, css] = await Promise.all([readFile(path.join(directory, "app.js")), readFile(path.join(directory, "app.css"))]);
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "src/app/globals.css", "-o", path.join(directory, "globals.css")], { cwd: root, stdio: "ignore" });
  [globalCss, extrasCss] = await Promise.all([readFile(path.join(directory, "globals.css")), readFile(path.join(root, "src/app/app-extras.css"))]);
});

const PAGE = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/globals.css"><link rel="stylesheet" href="/extras.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;

async function harness(page: Page) {
  const errors: string[] = [];
  const planWrites: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route(`${BASE}/**`, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/globals.css") return route.fulfill({ contentType: "text/css", body: globalCss });
    if (pathname === "/extras.css") return route.fulfill({ contentType: "text/css", body: extrasCss });
    if (pathname === "/qa/negative-dscr") return route.fulfill({ contentType: "text/html", body: PAGE });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.route(/\/api\/v1\//, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/financial-plan") && request.method() !== "GET") planWrites.push(path);
    const budget = { profile_id: "negative-dscr-qa-0", revision: 1, can_edit: true, funding_mode: "single_investor", costs_confirmed: true, investor_funding_amount: null, minimum_investor_contribution: null, currency: "USD", rows: [], calculation: {} };
    const body = path.endsWith("/auth/me") ? { id: "qa-user", email: "admin@example.test", role: "super_admin" }
      : path.endsWith("/deal-budget/preview") ? { ...budget, financial_plan_evaluation: null }
        : path.endsWith("/deal-budget") ? budget
          : path.endsWith("/collateral") ? { profile_id: "negative-dscr-qa-0", enabled: false, properties: [], assets: [], revision: 1, can_edit: true, property_options: [], source_file_options: [] }
            : [];
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${BASE}/qa/negative-dscr`);
  await page.getByRole("button", { name: "Open coverage review", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Advanced financial review — ${EXAMPLE_COMPANY}`, exact: true });
  await expect(dialog).toBeVisible();
  return { dialog, errors, planWrites };
}

async function selectPayoffs(dialog: Locator) {
  await dialog.getByRole("checkbox", { name: "Pay off Wayflyer with the new loan", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "Pay off Specialty Capital with the new loan", exact: true }).check();
  // These are distinct recorded loans at one lender; only the first is selected.
  const onDeck = dialog.getByRole("checkbox", { name: "Pay off OnDeck with the new loan", exact: true });
  await expect(onDeck).toHaveCount(2);
  await onDeck.nth(0).check();
  await expect(onDeck.nth(1)).not.toBeChecked();
}

async function assertComparisonFlow(dialog: Locator) {
  const workspace = dialog.getByRole("region", { name: "Coverage plan workspace", exact: true });
  const comparison = workspace.getByRole("region", { name: "Coverage comparison", exact: true });
  const today = comparison.getByRole("region", { name: "Coverage today", exact: true });
  const plan = comparison.getByRole("region", { name: "Coverage with the plan", exact: true });
  const impact = workspace.getByRole("region", { name: "Plan financial impact", exact: true });
  const debts = workspace.getByRole("region", { name: "Debt obligations", exact: true });
  const loan = workspace.getByRole("region", { name: "New loan terms", exact: true });
  const supporting = workspace.getByRole("region", { name: "Loan supporting details", exact: true });
  const box = async (locator: Locator) => {
    const value = await locator.boundingBox();
    expect(value).not.toBeNull();
    return value!;
  };
  const [workspaceBox, comparisonBox, todayBox, planBox, impactBox, debtBox, loanBox, supportingBox] = await Promise.all([
    box(workspace), box(comparison), box(today), box(plan), box(impact), box(debts), box(loan), box(supporting),
  ]);

  // These are snapshots, rather than a tall narrative column stranding the
  // other half of the row. Extra plan detail occupies its own full-width row.
  expect(todayBox.height).toBeLessThan(440);
  expect(planBox.height).toBeLessThan(440);
  if (workspaceBox.width > 640) {
    expect(Math.abs(todayBox.y - planBox.y)).toBeLessThanOrEqual(1);
    expect(planBox.x).toBeGreaterThanOrEqual(todayBox.x + todayBox.width);
    expect(Math.abs(todayBox.height - planBox.height)).toBeLessThan(150);
  } else {
    expect(planBox.y).toBeGreaterThanOrEqual(todayBox.y + todayBox.height);
  }
  expect(impactBox.y - (comparisonBox.y + comparisonBox.height)).toBeGreaterThanOrEqual(0);
  expect(impactBox.y - (comparisonBox.y + comparisonBox.height)).toBeLessThanOrEqual(24);
  expect(Math.abs(impactBox.width - comparisonBox.width)).toBeLessThanOrEqual(1);
  // Only the collapsed EBITDA source disclosure separates impact and editors.
  expect(debtBox.y - (impactBox.y + impactBox.height)).toBeLessThan(100);
  expect(debtBox.y).toBeGreaterThanOrEqual(impactBox.y + impactBox.height);
  if (workspaceBox.width >= 1100) {
    expect(Math.abs(debtBox.y - loanBox.y)).toBeLessThanOrEqual(1);
    expect(loanBox.x).toBeGreaterThanOrEqual(debtBox.x + debtBox.width);
  } else {
    expect(loanBox.y).toBeGreaterThanOrEqual(debtBox.y + debtBox.height);
  }
  const editorsBottom = Math.max(debtBox.y + debtBox.height, loanBox.y + loanBox.height);
  expect(supportingBox.y - editorsBottom).toBeGreaterThanOrEqual(0);
  expect(supportingBox.y - editorsBottom).toBeLessThanOrEqual(24);
  expect(Math.abs(supportingBox.width - comparisonBox.width)).toBeLessThanOrEqual(1);
  const amountBox = await box(loan.getByRole("spinbutton", { name: "New loan amount", exact: true }));
  expect(amountBox.width).toBeGreaterThanOrEqual(140);
  // The wide debt table may scroll locally; the comparison and drawer do not.
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await workspace.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await debts.evaluate((node, other) => Boolean(node.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING), await loan.elementHandle())).toBe(true);
  return { workspace, comparison, today, plan, impact, debts, loan, supporting };
}

test.setTimeout(90_000);

test("expanded debt table has live actual totals immediately beneath it", async ({ page }, info) => {
  const { dialog, errors, planWrites } = await harness(page);
  await selectPayoffs(dialog);
  await dialog.getByRole("spinbutton", { name: "New loan amount", exact: true }).fill("80000");
  await dialog.getByRole("spinbutton", { name: "New loan rate percent", exact: true }).fill("12");
  await dialog.getByRole("spinbutton", { name: "New loan term in months", exact: true }).fill("36");
  await dialog.getByRole("combobox", { name: "New loan structure", exact: true }).selectOption("amortizing");
  const debts = dialog.getByRole("region", { name: "Debt obligations", exact: true });
  const footer = debts.getByRole("region", { name: "Debt table plan totals", exact: true });
  await expect(footer.getByLabel("Selected obligations totals")).toContainText("$11,600.09");
  await expect(footer.getByLabel("Selected obligations totals")).toContainText("$65,644");
  await expect(footer.getByLabel("Retained obligations totals")).toContainText("$5,978.17");
  await expect(footer.getByLabel("New loan totals")).toContainText("$80,000");
  const matrix = footer.getByRole("table", { name: "Before, saved and working plan totals" });
  const monthly = matrix.getByRole("row", { name: /^Monthly payments/ });
  await expect(monthly.getByRole("cell").nth(0)).toContainText("$17,578.26");
  await expect(monthly.getByRole("cell").nth(2)).toContainText("$8,635.31");
  await expect(matrix.getByRole("columnheader", { name: "Last saved", exact: true })).toHaveCount(1);
  const sourceTable = debts.locator('table.fc-obligations');
  const sourceViewport = debts.getByRole("region", { name: "Loan obligations, scroll across for origination dates and paid-down percentages", exact: true });
  const sourceBox = await sourceViewport.boundingBox(), footerBox = await footer.boundingBox();
  expect(sourceBox && footerBox).toBeTruthy(); expect(footerBox!.y - (sourceBox!.y + sourceBox!.height)).toBeGreaterThanOrEqual(0); expect(footerBox!.y - (sourceBox!.y + sourceBox!.height)).toBeLessThan(20);
  expect(await sourceTable.evaluate((node, target) => Boolean(node.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING), await footer.elementHandle())).toBe(true);
  const details = debts.locator("details").filter({ hasText: "Coverage calculation details" });
  await expect(details).not.toHaveAttribute("open", ""); await details.locator("summary").click(); await expect(details).toHaveAttribute("open", ""); await details.locator("summary").click();
  await footer.scrollIntoViewIfNeeded();
  expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.QC_PLAN_COMPARISON_SHOT_DIR) { await mkdir(process.env.QC_PLAN_COMPARISON_SHOT_DIR, { recursive: true }); await page.screenshot({ path: path.join(process.env.QC_PLAN_COMPARISON_SHOT_DIR, `expanded-${info.project.name}.png`), fullPage: true }); }
  expect(planWrites).toEqual([]); expect(errors).toEqual([]);
});

test("a zero loan amount cannot make selected payoffs look like financed relief", async ({ page }) => {
  const { dialog, errors, planWrites } = await harness(page); await selectPayoffs(dialog);
  await dialog.getByRole("spinbutton", { name: "New loan amount", exact: true }).fill("0");
  const footer = dialog.getByRole("region", { name: "Debt obligations", exact: true }).getByRole("region", { name: "Debt table plan totals", exact: true });
  await expect(footer.getByLabel("Selected obligations totals")).toContainText("$11,600.09");
  await expect(footer.getByLabel("Selected obligations totals")).toContainText("$65,644");
  const monthly = footer.getByRole("table", { name: "Before, saved and working plan totals" }).getByRole("row", { name: /^Monthly payments/ });
  await expect(monthly.getByRole("cell").nth(2)).toContainText("—");
  await expect(monthly.getByRole("cell").nth(2)).not.toContainText("$0");
  expect(planWrites).toEqual([]); expect(errors).toEqual([]);
});

test("comparison snapshots stay compact and debt and loan editors follow without a blank column", async ({ page }, info) => {
  const { dialog, errors, planWrites } = await harness(page);
  await selectPayoffs(dialog);
  let layout = await assertComparisonFlow(dialog);
  await expect(layout.today).toContainText("Signed DSCR -0.26x");
  await expect(layout.plan).toContainText("Signed DSCR -0.76x");
  await expect(layout.impact).toContainText("Loan the plan needs$70,000 (payoffs $65,644)");
  await expect(layout.impact).toContainText("Net cash flow per month, today → plan-$2,448 → $9,153");
  await expect(layout.impact).toContainText("Ending balance, last month, today → plan$1,614 → $71,215");
  await expect(layout.impact).toContainText("Months dipping below zero, today → plan2 → 0");
  const changes = layout.impact.locator("details");
  await expect(changes).not.toHaveAttribute("open", "");
  await expect(changes.getByRole("list")).not.toBeVisible();
  await changes.locator("summary").click();
  await expect(changes.getByRole("list")).toBeVisible();
  await expect(changes).toContainText("Wayflyer");
  await expect(changes).toContainText("Specialty Capital");
  await changes.locator("summary").click();
  await expect(changes.getByRole("list")).not.toBeVisible();
  await expect(layout.workspace.locator("summary").filter({ hasText: "EBITDA sources and plan adjustments" })).toBeVisible();
  await expect(layout.debts.getByRole("checkbox", { name: /^Pay off .* with the new loan$/ })).toHaveCount(5);

  // The container, rather than screen width, decides whether both editors fit.
  await dialog.getByRole("button", { name: "Expand financial review", exact: true }).click();
  await dialog.getByRole("spinbutton", { name: "New loan amount", exact: true }).fill("88934");
  await dialog.getByRole("spinbutton", { name: "New loan rate percent", exact: true }).fill("12");
  await dialog.getByRole("spinbutton", { name: "New loan term in months", exact: true }).fill("36");
  await dialog.getByRole("combobox", { name: "New loan structure", exact: true }).selectOption("amortizing");
  await expect(layout.plan).toContainText("Negative earnings");
  await expect(layout.impact).not.toContainText("Calculating");
  layout = await assertComparisonFlow(dialog);
  await layout.comparison.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("coverage-comparison-expanded.png"), fullPage: true });
  await layout.debts.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("coverage-editors-expanded.png"), fullPage: true });
  await layout.supporting.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("coverage-supporting-details.png"), fullPage: true });
  if (info.project.name === "desktop-1600") {
    // The original report came from a very wide canvas. Exercise the actual
    // container query there too, rather than assuming a 1600px result scales.
    await page.setViewportSize({ width: 3200, height: 1400 });
    layout = await assertComparisonFlow(dialog);
    await layout.comparison.evaluate((node) => node.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: info.outputPath("coverage-comparison-wide-3200.png"), fullPage: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("incomplete loan warnings stay outside the collapsed plan changes", async ({ page }, info) => {
  const { dialog, errors, planWrites } = await harness(page);
  await dialog.getByRole("spinbutton", { name: "New loan amount", exact: true }).fill("70000");
  const impact = dialog.getByRole("region", { name: "Plan financial impact", exact: true });
  const changes = impact.locator("details");
  await expect(changes).not.toHaveAttribute("open", "");
  await expect(impact.getByText("Bank projection needs review.", { exact: true })).toBeVisible();
  await expect(impact).toContainText("The new loan payment is unknown");
  await expect(changes).not.toContainText("Bank projection needs review.");
  await expect(dialog.getByRole("region", { name: "Coverage today", exact: true })).toContainText("Signed DSCR -0.26x");
  await expect(dialog.getByRole("region", { name: "Coverage with the plan", exact: true })).toContainText("Signed DSCR —");
  await impact.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("coverage-visible-warning.png"), fullPage: true });
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("negative earnings show payment relief while preserving the signed ratio", async ({ page }, info) => {
  const { dialog, errors, planWrites } = await harness(page);
  await expect(dialog.getByText("Negative earnings", { exact: true })).toHaveCount(2);
  await expect(dialog).toContainText("Signed DSCR -0.26x");
  const gap = dialog.getByRole("region", { name: "Coverage with zero or negative earnings" });
  await expect(gap).toBeVisible();
  const initialBox = await gap.boundingBox();
  expect(initialBox && initialBox.y).toBeLessThan(page.viewportSize()!.height);
  await selectPayoffs(dialog);
  await expect(gap.getByRole("heading", { name: "The plan reduces the funding shortfall" })).toBeVisible();
  await expect(gap).toContainText(/\$139,201(?:\.08)? less annual funding needed/);
  await expect(gap).toContainText(/Monthly debt-service relief \(coverage basis\)\$11,600(?:\.09)?/);
  await expect(dialog).toContainText("Signed DSCR -0.76x");
  await expect(dialog.getByText("Negative earnings", { exact: true })).toHaveCount(2);
  await dialog.locator('[class*="reviewBody"]').evaluate((node) => { node.scrollTop = 0; });
  await page.screenshot({ path: info.outputPath("negative-earnings-relief.png"), fullPage: true });
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("complete payoff removes the denominator without manufacturing positive earnings", async ({ page }) => {
  const { dialog, errors, planWrites } = await harness(page);
  const checkboxes = dialog.getByRole("checkbox", { name: /^Pay off .* with the new loan$/ });
  await expect(checkboxes).toHaveCount(5);
  for (const checkbox of await checkboxes.all()) await checkbox.check();
  await expect(dialog.getByText("No debt service", { exact: true })).toBeVisible();
  await expect(dialog).toContainText("DSCR not applicable · Operating loss remains");
  await expect(dialog).not.toContainText("Nothing left to cover");
  await expect(dialog).not.toContainText("Very strong");
  const gap = dialog.getByRole("region", { name: "Coverage with zero or negative earnings" });
  await expect(gap).toContainText(/Annual shortfall with the plan\$54,369(?:\.00)?/);
  await expect(dialog.getByRole("img", { name: "Debt service coverage with the plan" })).toHaveCount(0);
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("increased payments worsen the shortfall even when signed DSCR moves toward zero", async ({ page }) => {
  const { dialog, errors, planWrites } = await harness(page);
  await dialog.getByRole("textbox", { name: "Or type the new monthly payment", exact: true }).fill("20000");
  const gap = dialog.getByRole("region", { name: "Coverage with zero or negative earnings" });
  await expect(gap.getByRole("heading", { name: "The plan increases the funding shortfall" })).toBeVisible();
  await expect(gap).toContainText(/\$240,000(?:\.00)? more annual funding needed/);
  await expect(gap).toContainText(/Monthly debt-service increase \(coverage basis\)\$20,000(?:\.00)?/);
  await expect(dialog).toContainText("Signed DSCR -0.12x");
  await expect(dialog.getByText("Negative earnings", { exact: true })).toHaveCount(2);
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("review header follows the current company through expansion and file switching", async ({ page }, info) => {
  const { dialog, errors, planWrites } = await harness(page);
  await expect(dialog.getByRole("heading", { name: `Advanced financial review ${EXAMPLE_COMPANY}` })).toBeVisible();
  await dialog.getByRole("button", { name: "Expand financial review", exact: true }).click();
  await expect(dialog).toHaveClass(/drawer--fullscreen/);
  await expect(dialog.getByRole("heading", { name: `Advanced financial review ${EXAMPLE_COMPANY}` })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("combobox", { name: "Fictional file", exact: true }).selectOption("1");
  await page.getByRole("button", { name: "Open coverage review", exact: true }).click();
  const switched = page.getByRole("dialog", { name: `Advanced financial review — ${LONG_COMPANY}`, exact: true });
  const heading = switched.getByRole("heading", { name: `Advanced financial review ${LONG_COMPANY}` });
  await expect(heading).toBeVisible();
  await expect(heading).not.toContainText(EXAMPLE_COMPANY);
  const box = await heading.boundingBox();
  expect(box && box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: info.outputPath("company-header.png"), fullPage: true });
  await switched.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("combobox", { name: "Fictional file", exact: true }).selectOption("2");
  await page.getByRole("button", { name: "Open coverage review", exact: true }).click();
  const missing = page.getByRole("dialog", { name: "Advanced financial review — Company name unavailable", exact: true });
  await expect(missing.getByRole("heading", { name: "Advanced financial review Company name unavailable" })).toBeVisible();
  await expect(missing.getByRole("heading", { name: /Advanced financial review/ })).not.toContainText(LONG_COMPANY);
  expect(planWrites).toEqual([]);
  expect(errors).toEqual([]);
});
