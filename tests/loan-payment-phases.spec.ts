import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { marketplaceBudget } from "./fixtures/marketplacePanel";

const BASE = "https://loan-payment-review.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const api = await readFile(path.join(root, "src/hooks/useApi.ts"), "utf8");
  const mocks = Object.fromEntries([...api.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(([,name]) => [name,
    name === "useAuthedApi" ? "const useAuthedApi = () => request"
    : name === "useClientTermsSummary" ? "const useClientTermsSummary = id => useQuery({queryKey:['application-client-terms',id],queryFn:()=>request('/application-profiles/'+id+'/client-terms')})"
    : `const ${name} = () => ({})`]));
  const modules: Record<string, string> = {
    "@/hooks/useApi": `import { useQuery } from '@tanstack/react-query'; const request=async(url,opts)=>{ const r=await fetch('/api/v1'+url,opts); return r.json(); }; ${Object.values(mocks).map(code => "export " + code + ";").join("\n")}`,
    "@/lib/consoleAuth": "export const useConsoleAuth=()=>({isSignedIn:false,getToken:async()=>null});export const visualQaUser=()=>null;",
    "@/store/role": "export const useActiveProfile=()=>({email:'synthetic@example.test'});",
  };
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React from 'react'; import { createRoot } from 'react-dom/client';
      import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
      import Fixture from '@/app/qa/loan-payments/LoanPaymentsFixture';
      import '@/app/globals.css'; import '@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Fixture /></QueryClientProvider>);
    ` },
    outfile: "fixture.js", write: false, bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "fixture-auth", setup(build: {
      onResolve(options: { filter: RegExp }, callback: (args: { path: string; importer: string }) => unknown): void;
      onLoad(options: { filter: RegExp; namespace: string }, callback: (args: { path: string }) => unknown): void;
    }) {
      build.onResolve({ filter: /.*/ }, args => {
        const key = args.path === "./useApi" && /[\\/]hooks[\\/]/.test(args.importer) ? "@/hooks/useApi" : args.path;
        return key in modules ? { path: key, namespace: "fixture" } : undefined;
      });
      build.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: modules[args.path], resolveDir: root }));
    } }],
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});
const terms = { profile_id: "loan-payments-qa", version: 1, status: "draft", amount: 89934, apr_pct: 29.99, term_months: 24, loan_type: "term", loan_type_label: "Term loan", loan_type_options: [{ value: "term", label: "Term loan" }], funder_type: "other", repayment_frequency: "monthly", debt_service_treatment: "additive", loan_structure: "amortizing", interest_only_months: 6, repayment_config: { amortization_months: 60 }, expiration_days: 7, closing_estimate_days: 5, co_brand_enabled: false, conditions: [], calculation: { cash_flow_value: 180000, current_annual_debt_service: 31626, dscr_method: "business", annual_property_carrying_costs: null, dscr_before: 5.69, dscr_after: 1.27, dscr_explanation: "Fictional annual earnings divided by annual debt service.", source: "Fictional P&L" } };

async function harness(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  await page.route(`${BASE}/**`, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/qa/loan-payments") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    if (path === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (path === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    const budget = { ...marketplaceBudget(), profile_id: terms.profile_id };
    const body = path.endsWith("/client-terms") ? terms
      : path.endsWith("/collateral") ? { profile_id: terms.profile_id, revision: 1, can_edit: true, enabled: false, properties: [], assets: [], property_options: [], source_file_options: [] }
      : path.endsWith("/deal-budget") || path.endsWith("/deal-budget/preview") ? budget : [];
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${BASE}/qa/loan-payments`);
  return errors;
}

test.setTimeout(90_000);

test("all four terms tabs align with the card heading and save action", async ({ page }) => {
  await harness(page);
  await page.getByRole("button", { name: "Expand full loan terms", exact: true }).click();
  const card = page.getByRole("region", { name: "Client financing terms", exact: true });
  for (const tab of ["Loan terms", "Collateral", "Investment & closing costs", "Amortization & risk"]) {
    await card.getByRole("tab", { name: tab, exact: true }).click();
    await expect(card.getByRole("tabpanel", { name: tab, exact: true })).toBeVisible();
    const inset = await card.evaluate(section => {
      const frame = section.getBoundingClientRect();
      const box = (selector: string) => section.querySelector(selector)!.getBoundingClientRect();
      const panel = box('[role="tabpanel"]:not([hidden])');
      return {
        left: panel.left - frame.left,
        right: frame.right - panel.right,
        heading: box(".client-terms-heading h3").left - frame.left,
        firstTab: box('[role="tab"]').left - frame.left,
        save: box(".client-terms-footer button").left - frame.left,
      };
    });
    expect(inset.left).toBeGreaterThanOrEqual(12);
    expect(inset.left).toBeLessThanOrEqual(20);
    for (const edge of [inset.right, inset.heading, inset.firstTab, inset.save]) {
      expect(Math.abs(edge - inset.left)).toBeLessThanOrEqual(1);
    }
  }
});

test("ordinary IO and repayment amounts are visible separately from balloon stress", async ({ page }, info) => {
  const errors = await harness(page);
  const phases = page.getByRole("region", { name: "Scheduled loan payments" });
  await expect(phases).toContainText("$2,247.60");
  await expect(phases).toContainText("$2,909.12");
  await expect(phases).toContainText("$75,126.11");
  await expect(phases).toContainText("18 scheduled monthly payments");
  await expect(phases).toContainText("$9,169.63");
  await expect(page.getByRole("region", { name: "Selected loan and monthly payment totals" })).toContainText("Principal-and-interest monthly equivalent");
  await page.screenshot({ path: info.outputPath("payment-phases.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("full terms, expand, schedule and reopen preserve the same unsaved loan", async ({ page }, info) => {
  const errors = await harness(page);
  await page.getByRole("button", { name: "Expand full loan terms", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Client terms editor" });
  await expect(dialog.getByRole("textbox", { name: "Loan term / maturity in months" })).toHaveValue("24");
  await expect(dialog.getByRole("spinbutton", { name: "Amortization after interest-only (months)" })).toHaveValue("60");
  await dialog.getByRole("textbox", { name: "APR", exact: true }).fill("20");
  await expect(dialog).toHaveClass(/drawer--fullscreen/);
  await dialog.getByRole("button", { name: "Restore loan workspace size", exact: true }).click();
  const scrollBeforeExpand = await dialog.locator(".drawer-b").evaluate((node) => { node.scrollTop = 250; return node.scrollTop; });
  await dialog.getByRole("button", { name: "Expand loan workspace", exact: true }).click();
  await expect(dialog).toHaveClass(/drawer--fullscreen/);
  const scrollAfterExpand = await dialog.locator(".drawer-b").evaluate(node => node.scrollTop);
  // Wrapped labels change height when the drawer expands. Keep the same reading position.
  const rowHeight = await dialog.getByRole("textbox", { name: "Loan term / maturity in months" }).evaluate(input => input.closest("label")?.getBoundingClientRect().height ?? input.getBoundingClientRect().height);
  expect(Math.abs(scrollAfterExpand - scrollBeforeExpand)).toBeLessThanOrEqual(rowHeight);
  await expect(dialog.getByRole("textbox", { name: "APR", exact: true })).toHaveValue("20");
  await dialog.getByRole("tab", { name: "Amortization & risk" }).click();
  await expect(dialog.getByRole("region", { name: "Amortization and loan risk review" })).toBeVisible();
  const review = dialog.getByRole("region", { name: "Amortization and loan risk review" });
  await expect(review.getByText("Total repayment", { exact: true })).toBeVisible();
  await expect(review.getByRole("region", { name: "Financials coverage comparison" })).toBeVisible();
  const installments = review.getByRole("region", { name: "Detailed amortization schedule" });
  await expect(installments).toBeHidden();
  await review.locator("summary").filter({ hasText: "Payment-by-payment schedule" }).click();
  await expect(installments.getByRole("button", { name: "Inspect payment 24, month 24", exact: true })).toBeVisible();
  await installments.getByRole("button", { name: "Inspect payment 24, month 24", exact: true }).click();
  await expect(review.getByRole("region", { name: "Payment 24 details" })).toContainText("residual principal due at maturity");
  await review.locator("summary").filter({ hasText: "Payment-by-payment schedule" }).click();
  await expect(dialog).toContainText("Maturity stays at 24 months");
  await page.screenshot({ path: info.outputPath("expanded-loan-schedule.png"), fullPage: true });
  await dialog.getByRole("tab", { name: "Loan terms", exact: true }).click();
  await dialog.getByRole("button", { name: "Restore loan workspace size", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "APR", exact: true })).toHaveValue("20");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Expand full loan terms", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "APR", exact: true })).toHaveValue("20");
  await dialog.getByRole("textbox", { name: "Interest-only months first", exact: true }).fill("3");
  await dialog.getByRole("textbox", { name: "Loan term / maturity in months" }).fill("30");
  await dialog.getByRole("spinbutton", { name: "Amortization after interest-only (months)" }).fill("72");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Expand full loan terms", exact: true }).click();
  await dialog.getByRole("tab", { name: "Amortization & risk" }).click();
  const updated = dialog.getByRole("region", { name: "Scheduled loan payments" });
  await expect(updated).toContainText("Maturity stays at 30 months");
  await expect(updated).toContainText("72-month amortization");
  expect(errors).toEqual([]);
});

test("zero APR is a valid quote while blank APR and fractional IO do not produce payments", async ({ page }) => {
  const errors = await harness(page);
  await page.getByRole("button", { name: "Expand full loan terms", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Client terms editor" });
  const apr = dialog.getByRole("textbox", { name: "APR", exact: true });
  await apr.fill("0");
  const riskTab = dialog.getByRole("tab", { name: "Amortization & risk" });
  const riskPanel = dialog.getByRole("tabpanel", { name: "Amortization & risk" });
  await riskTab.click();
  await expect(riskPanel.getByRole("region", { name: "Scheduled loan payments" })).toContainText("$1,498.90");
  await dialog.getByRole("tab", { name: "Loan terms", exact: true }).click();
  await apr.fill("");
  await riskTab.click();
  await expect(riskPanel.getByRole("region", { name: "Scheduled loan payments" })).toHaveCount(0);
  await riskPanel.getByRole("button", { name: "Edit loan terms" }).click();
  await apr.fill("29.99");
  await dialog.getByRole("textbox", { name: "Interest-only months first", exact: true }).fill("6.5");
  await riskTab.click();
  await expect(riskPanel).toContainText("whole number");
  await expect(riskPanel.getByRole("region", { name: "Scheduled loan payments" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
