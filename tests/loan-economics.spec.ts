import { expect, test, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";

const origin = "https://loan-economics.test";
let script: Buffer, css: Buffer;
test.beforeAll(async () => {
  const root = process.cwd(), require = createRequire(path.join(root, "package.json"));
  const esbuild = createRequire(createRequire(require.resolve("vitest/package.json")).resolve("vite/package.json"))("esbuild");
  const result = await esbuild.build({
    stdin: { resolveDir: root, loader: "tsx", contents: `
      import React,{useState} from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';
      import{LoanEconomics}from'@/components/loans/LoanEconomics';import'@/app/globals.css';import'@/app/app-extras.css';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      function Fixture(){const [focus,setFocus]=useState(0);window.focusMarketplace=()=>setFocus(v=>v+1);return <div className="app" data-dark="0" style={{padding:16,display:'block'}}><LoanEconomics loan={{id:'loan-a',profile_id:'profile-a',status:'current'}} user={{id:'staff-a'}} marketplaceFocusRequest={focus}/></div>}
      createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><Fixture/></QueryClientProvider>);` },
    bundle: true, write: false, outdir: "fixture", format: "iife", platform: "browser", jsx: "automatic",
    alias: { "@": path.join(root, "src") }, loader: { ".module.css": "local-css" },
    define: { "process.env": "{}", "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "loan-api", setup(build: { onResolve: Function; onLoad: Function }) {
      build.onResolve({ filter: /^@\/hooks\/useApi$/ }, () => ({ path: "api", namespace: "qa" }));
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "qa" }));
      build.onLoad({ filter: /.*/, namespace: "qa" }, (args: { path: string }) => ({ resolveDir: root, loader: "tsx", contents: args.path === "link"
        ? "export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}"
        : "import{ApiError}from'@/lib/api';const request=async(p,o)=>{const r=await fetch('/api/v1'+p,o);const b=await r.json();if(!r.ok)throw new ApiError(r.status,b.detail||'Request failed');return b};export const useAuthedApi=()=>request;" }));
    } }],
  });
  script = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".js"))!.contents);
  css = Buffer.from(result.outputFiles.find((file: { path: string }) => file.path.endsWith(".css"))!.contents);
});

const fee = { id: "fee-1", label: "Maintenance and technology", category: "maintenance", payer: "investor", timing: "monthly", method: "fixed", value: 25, basis: "loan_amount", settlement: "withheld", recipient_role: "platform", enabled: true, reserve_release: "unknown" };
const base = {
  loan_id: "loan-a", profile_id: "profile-a", currency: "USD",
  source: { term_kind: "application_term_sheet", term_sheet_id: "funded-sheet", term_sheet_version: 2, closed_on: "2026-10-01", deal_budget_revision: 3, has_approved_budget: true },
  approved_fees: [{ ...fee, id: "closing-fee", label: "Approved origination", category: "origination", timing: "closing", value: 900 }, fee],
  forecast: { investor_net_income: 6500, platform_fee_revenue: 1200, investor_gross_receipts: 108000, investor_funding_amount: 100000, issues: [] },
  prospective_forecast: null,
  received: { cash_received_cents: 20000, client_credit_cents: 5000, remaining_scheduled_cents: 100000, scheduled_cents: 125000, investor_paid_cents: null, platform_paid_cents: null },
  policy: { revision: 0, effective_from: null, rows: [fee], reason: null, source: "approved_terms" },
  credits: [{ id: "credit-old", installment_id: "installment-1", amount_cents: 5000, reason: "Service courtesy", effective_on: "2026-11-01", created_at: "2026-11-01T17:00:00Z" }],
  marketplace: { listing: null, can_manage: true, new_listing_href: null, borrower_payment_frequency: "monthly", needs_investor_payment_frequency: false }, warnings: [],
};

async function harness(page: Page, mode: "normal" | "unknown" | "credit-error" | "credit-validation" | "negative" | "needs-frequency" | "fee-conflict" = "normal") {
  let data = JSON.parse(JSON.stringify(base));
  if (mode === "unknown") { data.forecast = null; data.source.has_approved_budget = false; data.marketplace.can_manage = false; }
  if (mode === "negative") data.forecast.investor_net_income = -500;
  if (mode === "needs-frequency") { data.marketplace.needs_investor_payment_frequency = true; data.marketplace.borrower_payment_frequency = "weekly"; }
  const feeWrites: Record<string, unknown>[] = [], creditWrites: Record<string, unknown>[] = [], listingWrites: string[] = [], listingBodies: Record<string, unknown>[] = [], runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  await page.route(`${origin}/**`, async route => {
    const request = route.request(), p = new URL(request.url()).pathname;
    if (p === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>' });
    if (p === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (p === "/fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (p.endsWith("/economics")) {
      if (request.method() === "PUT") {
        const body = request.postDataJSON(); feeWrites.push(body);
        if (mode === "fee-conflict" && feeWrites.length === 1) {
          data.policy = { ...data.policy, revision: 1, source: "staff_override", rows: [{ ...fee, value: 30 }] };
          return route.fulfill({ status: 409, json: { detail: "A newer fee policy is on file." } });
        }
        data.policy = { revision: body.expected_revision + 1, rows: body.rows, reason: body.reason, effective_from: body.effective_from, source: "staff_override" };
        data.prospective_forecast = { ...data.forecast, platform_fee_revenue: 1500, assumptions: ["Future fees do not amend signed borrower payments or automatically transfer funds."] };
      }
      return route.fulfill({ json: data });
    }
    if (p.endsWith("/payments")) return route.fulfill({ json: { installments: [{ id: "installment-1", sequence: 1, due_date: "2027-01-01", remaining_cents: 8000, amount_cents: 10000 }] } });
    if (p.endsWith("/credits")) {
      const body = request.postDataJSON(); creditWrites.push(body);
      if (mode === "credit-error" && creditWrites.length === 1) return route.fulfill({ status: 503, json: { detail: "The credit result is temporarily unavailable." } });
      if (mode === "credit-validation" && creditWrites.length === 1) return route.fulfill({ status: 422, json: { detail: "Review the selected installment." } });
      data.credits.push({ id: "credit-new", ...body, effective_on: "2026-12-01", created_at: "2026-12-01T18:00:00Z" });
      data.received.client_credit_cents += body.amount_cents;
      return route.fulfill({ json: data });
    }
    if (p.endsWith("/marketplace/draft")) {
      listingWrites.push(p); listingBodies.push(request.postDataJSON()); data.marketplace.listing = { id: "listing-1", ref: "LN-100", status: "draft", name: "Funded facility", href: "/admin/marketplace/listing-1" };
      return route.fulfill({ json: data.marketplace.listing });
    }
    throw new Error("Unexpected economics request: " + p);
  });
  await page.goto(origin + "/");
  await expect(page.getByRole("region", { name: "Loan earnings and fees" })).toBeVisible();
  return { feeWrites, creditWrites, listingWrites, listingBodies, runtimeErrors };
}

test("earnings separates forecast income, returned capital and recorded cash", async ({ page }, testInfo) => {
  const state = await harness(page);
  await expect(page.getByRole("img", { name: /Forecast income/ })).toBeVisible();
  await expect(page.getByText("USD 6,500.00", { exact: true })).toBeVisible();
  await expect(page.getByText("USD 1,200.00", { exact: true })).toBeVisible();
  await expect(page.getByText("USD 200.00", { exact: true })).toBeVisible();
  await expect(page.getByText("Not established", { exact: true })).toHaveCount(2);
  await expect(page.getByText("Client credits · noncash", { exact: true })).toBeVisible();
  expect(await page.getByRole("region", { name: "Loan earnings and fees" }).evaluate(element => element.getBoundingClientRect().width / innerWidth)).toBeGreaterThan(0.85);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath("earnings.png"), fullPage: true });
  expect(state.runtimeErrors).toEqual([]);
});

test("staff recurring-fee edits retain funded closing fees and require future dates and reasons", async ({ page }) => {
  const state = await harness(page);
  await page.getByRole("button", { name: "Edit future fees", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save future fees", exact: true })).toBeDisabled();
  const date = page.getByLabel("Future fees effective from", { exact: true });
  const future = await date.getAttribute("min");
  await date.fill(future!);
  await page.getByLabel("Future fee change reason", { exact: true }).fill("Adjusted ongoing technology support");
  await page.getByLabel("Recurring fee 1 value", { exact: true }).fill("35");
  await page.getByRole("button", { name: "Save future fees", exact: true }).click();
  await expect(page.getByText("Future recurring fees saved. The funded agreement remains on file.")).toBeVisible();
  expect(state.feeWrites).toHaveLength(1);
  expect(state.feeWrites[0]).toMatchObject({ expected_revision: 0, effective_from: future, reason: "Adjusted ongoing technology support" });
  expect(state.feeWrites[0].rows).toEqual([expect.objectContaining({ id: "fee-1", value: 35, timing: "monthly" })]);
  await page.getByRole("button", { name: "Future fee policy", exact: true }).click();
  await expect(page.getByText("USD 1,500.00", { exact: true })).toBeVisible();
  await expect(page.getByText(/Future intervals from .* only; earlier periods are excluded/)).toBeVisible();
  await expect(page.getByText("Future fees do not amend signed borrower payments or automatically transfer funds.")).toBeVisible();
  await page.getByText("Approved fees from the funded file", { exact: true }).click();
  await expect(page.getByText("Approved origination", { exact: true })).toBeVisible();
  expect(state.runtimeErrors).toEqual([]);
});

test("uncertain client credits retry the same adjustment and do not increase received cash", async ({ page }) => {
  const state = await harness(page, "credit-error");
  await page.getByRole("button", { name: "Credit the client", exact: true }).click();
  await page.getByLabel("Client credit amount", { exact: true }).fill("20");
  await page.getByLabel("Client credit reason", { exact: true }).fill("Courtesy for service delay");
  await page.getByRole("button", { name: "Record client credit", exact: true }).click();
  await expect(page.getByRole("button", { name: "Retry same credit", exact: true })).toBeEnabled();
  await expect(page.getByLabel("Client credit amount", { exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Retry same credit", exact: true }).click();
  await expect(page.getByText("Client credit recorded as a noncash adjustment.")).toBeVisible();
  expect(state.creditWrites).toHaveLength(2); expect(state.creditWrites[0]).toEqual(state.creditWrites[1]);
  expect(state.creditWrites[0]).toMatchObject({ installment_id: "installment-1", amount_cents: 2000, reason: "Courtesy for service delay" });
  await expect(page.getByText("USD 200.00", { exact: true })).toBeVisible();
  await expect(page.getByText("USD 70.00", { exact: true })).toBeVisible();
  expect(state.runtimeErrors).toEqual([]);
});

test("confirmed credit validation failures keep an editable draft", async ({ page }) => {
  const state = await harness(page, "credit-validation");
  await page.getByRole("button", { name: "Credit the client", exact: true }).click();
  await page.getByLabel("Client credit amount", { exact: true }).fill("20");
  await page.getByLabel("Client credit reason", { exact: true }).fill("Courtesy for service delay");
  await page.getByRole("button", { name: "Record client credit", exact: true }).click();
  await expect(page.getByText(/Review the selected installment/)).toBeVisible();
  await expect(page.getByLabel("Client credit amount", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("Client credit amount", { exact: true })).toHaveValue("20");
  await expect(page.getByRole("button", { name: "Cancel credit", exact: true })).toBeEnabled();
  expect(state.creditWrites).toHaveLength(1); expect(state.runtimeErrors).toEqual([]);
});

test("marketplace creates a draft for this exact funded facility and leaves publication for review", async ({ page }) => {
  const state = await harness(page);
  await expect(page.getByRole("heading", { name: "Marketplace resale", exact: true })).toBeVisible();
  await expect(page.getByText(/The original initial funding listing stays in Funded history/)).toBeVisible();
  await page.getByRole("button", { name: "Create marketplace draft", exact: true }).click();
  await expect(page.getByRole("link", { name: "Review marketplace listing", exact: true })).toHaveAttribute("href", "/admin/marketplace/listing-1");
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(page.getByText("Resale", { exact: true })).toBeVisible();
  expect(state.listingWrites).toEqual(["/api/v1/servicing/loans/loan-a/marketplace/draft"]);
  expect(state.runtimeErrors).toEqual([]);
});

test("unknown amounts remain unknown and staff without marketplace rights cannot create listings", async ({ page }) => {
  const state = await harness(page, "unknown");
  await expect(page.getByText(/No approved cost budget is attached/)).toBeVisible();
  await expect(page.getByRole("img", { name: /Forecast income/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create marketplace draft", exact: true })).toHaveCount(0);
  expect(state.listingWrites).toHaveLength(0); expect(state.runtimeErrors).toEqual([]);
});

test("investor losses are shown as losses without an unavailable-data message", async ({ page }) => {
  await harness(page, "negative");
  await expect(page.getByText("-USD 500.00", { exact: true })).toBeVisible();
  await expect(page.getByText(/projected investor loss is shown above/)).toBeVisible();
  await expect(page.getByRole("img", { name: /Forecast income/ })).toHaveCount(0);
});

test("weekly borrower payments require a separate investor distribution choice", async ({ page }) => {
  const state = await harness(page, "needs-frequency");
  await expect(page.getByRole("button", { name: "Create marketplace draft", exact: true })).toBeDisabled();
  await expect(page.getByText(/The borrower pays weekly/)).toBeVisible();
  await page.getByLabel("Investor distribution frequency", { exact: true }).selectOption("quarterly");
  await page.getByRole("button", { name: "Create marketplace draft", exact: true }).click();
  await expect(page.getByRole("link", { name: "Review marketplace listing", exact: true })).toBeVisible();
  expect(state.listingBodies).toEqual([{ investor_payment_frequency: "quarterly" }]);
});

test("fee conflicts preserve edits until staff explicitly load the newest revision", async ({ page }) => {
  const state = await harness(page, "fee-conflict");
  await page.getByRole("button", { name: "Edit future fees", exact: true }).click();
  await page.getByLabel("Future fee change reason", { exact: true }).fill("Adjusted ongoing support");
  await page.getByLabel("Recurring fee 1 value", { exact: true }).fill("35");
  await page.getByRole("button", { name: "Save future fees", exact: true }).click();
  await expect(page.getByRole("button", { name: "Load latest fee settings", exact: true })).toBeVisible();
  await expect(page.getByLabel("Recurring fee 1 value", { exact: true })).toHaveValue("35");
  await expect(page.getByRole("button", { name: "Save future fees", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Load latest fee settings", exact: true }).click();
  await expect(page.getByLabel("Recurring fee 1 value", { exact: true })).toHaveValue("30");
  await page.getByLabel("Future fee change reason", { exact: true }).fill("Reviewed the newer policy");
  await page.getByRole("button", { name: "Save future fees", exact: true }).click();
  await expect(page.getByText("Future recurring fees saved. The funded agreement remains on file.")).toBeVisible();
  expect(state.feeWrites.map(write => write.expected_revision)).toEqual([0, 1]);
  expect(state.runtimeErrors).toEqual([]);
});

test("the loan sale action focuses the loaded marketplace control once per request", async ({ page }) => {
  await harness(page);
  await page.evaluate(() => (window as unknown as { focusMarketplace: () => void }).focusMarketplace());
  await expect(page.getByRole("button", { name: "Create marketplace draft", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Create marketplace draft", exact: true }).click();
  const listing = page.getByRole("link", { name: "Review marketplace listing", exact: true });
  await expect(listing).toBeVisible();
  await expect(listing).not.toBeFocused();
  await page.evaluate(() => (window as unknown as { focusMarketplace: () => void }).focusMarketplace());
  await expect(listing).toBeFocused();
});
