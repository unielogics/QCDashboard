import { expect, test, type Page } from "@playwright/test";
import { workspaceCockpit, workspaceDetail, workspaceReadiness, WORKSPACE_INTAKE, WORKSPACE_PROFILE } from "./fixtures/fileWorkspaceNavigation";
import { marketplaceBudget, marketplacePlan } from "./fixtures/marketplacePanel";

// Runs against the real local Next file page. Every API response is synthetic;
// provider calls, unknown hosts and application mutations are blocked.
test.setTimeout(90_000);
const TERMS = "99000000-0000-4000-8000-000000000050";
function cockpit() {
  const base = workspaceCockpit();
  return { ...base, noi: { ...base.noi, definition: { key: "business_operating_income", label: "Business operating income", formula: "Revenue minus operating expenses" }, scenario: { notes: [], operating_adjustments: [] }, trend: {} },
    metric_review: { inputs: [], calculations: [], corrections: [], stale_corrections: [], exclusions: [] } };
}
async function fixture(page: Page, options: { metricsFailure?: boolean; funded?: boolean; financialAction?: boolean } = {}) {
  const errors: string[] = [], writes: string[] = [];
  page.on("pageerror", error => errors.push(error.stack ?? error.message));
  await page.context().addCookies([{ name: "qc_visual_qa_user", value: "financials-qa@example.test", url: test.info().project.use.baseURL as string }]);
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return route.abort("blockedbyclient");
    if (!url.pathname.startsWith("/api/v1/")) return route.continue();
    const pathname = url.pathname.slice("/api/v1".length);
    let status = 200, body: unknown;
    const json = () => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (!["GET", "HEAD"].includes(request.method()) && !pathname.endsWith("/preview") && !pathname.endsWith("/evaluate")) {
      writes.push(`${request.method()} ${pathname}`); status = 409; body = { detail: "Application writes are disabled in this synthetic check." }; return json();
    }
    if (pathname === "/auth/me") body = { id: "99000000-0000-4000-8000-000000000060", email: "financials-qa@example.test", name: "Synthetic financials operator", role: "super_admin" };
    else if (pathname === `/admin/ai-underwriter-leads/${WORKSPACE_INTAKE}`) body = workspaceDetail();
    else if (pathname.endsWith("/underwriting")) body = { profile_id: WORKSPACE_PROFILE, source_kind: "intake", source_id: WORKSPACE_INTAKE, underwriting_status: options.funded ? "closed_won" : "collecting_docs", approved_amount: null,
      accepted_amount: options.funded ? 175000 : null, accepted_terms_ref: options.funded ? { kind: "application_term_sheet", id: TERMS, version: 1 } : null, loan_id: options.funded ? "synthetic-funding-loan" : null };
    else if (pathname.endsWith("/financial-cockpit")) { status = options.metricsFailure ? 503 : 200; body = options.metricsFailure ? { detail: "Synthetic metrics outage" } : cockpit(); }
    else if (pathname.endsWith("/program-readiness")) body = workspaceReadiness;
    else if (pathname.endsWith("/client-terms")) body = { profile_id: WORKSPACE_PROFILE, term_sheet_id: TERMS, version: 1, status: "draft", amount: 175000, apr_pct: 15, term_months: 36,
      loan_type: "private_loan_bridge", loan_type_label: "Private Loan / Bridge", loan_type_options: [], repayment_frequency: "monthly", conditions: [], financial_plan: { record: marketplacePlan() }, can_edit: true };
    else if (pathname.endsWith("/coverage-closing")) body = { profile_id: WORKSPACE_PROFILE, kind: "application_term_sheet", term_sheet_id: TERMS, term_sheet_version: 1, status: options.funded ? "closed" : "awaiting_decision", revision: 1,
      blockers: [], funding_blockers: [], payoffs: [], loan_principal: "175000.00", servicing_loan_id: options.funded ? "synthetic-servicing-loan" : null, debt_id: options.funded ? "synthetic-funded-debt" : null };
    else if (pathname.endsWith("/closing-stipulations")) body = { items: [], open_count: 0, ready_to_close: true };
    else if (pathname.endsWith("/offer-deliveries")) body = { deliveries: [] };
    else if (pathname.endsWith("/deal-budget") || pathname.endsWith("/deal-budget/preview")) body = marketplaceBudget();
    else if (pathname.endsWith("/collateral")) body = { profile_id: WORKSPACE_PROFILE, revision: 1, enabled: false, can_edit: true, properties: [], assets: [], property_options: [], source_file_options: [] };
    else if (pathname.endsWith("/operating-plan/summary")) body = { has_plan: false, state: "not_started", expense_count: 0, action_count: 0, reviewed_action_count: 0, missing_count: 0, cost_mix: [] };
    else if (pathname.endsWith("/operating-plan/evidence")) body = { files: [], expense_candidates: [], merchant_sources: [], merchant_offers: [], warnings: [] };
    else if (pathname.endsWith("/middesk")) body = { visible: false, enabled: false, runs: [] };
    else if (pathname.endsWith("/business-ein")) body = { ein: null, source: "none", can_edit: true };
    else if (pathname === "/settings") body = { data: {} };
    else { status = 404; body = { detail: "Optional service is unavailable in this synthetic fixture." }; }
    return json();
  });
  await page.goto(`/files/${WORKSPACE_INTAKE}?section=financials${options.financialAction ? "&financial_action=terms" : ""}`, { waitUntil: "domcontentloaded" });
  return { errors, writes };
}

async function assertRuntimeErrors(errors: string[]) {
  // Reproduced twice on the exact pre-change e2831f0 Next dev server with the
  // same intercepted APIs. Opt in explicitly; all other runtime errors fail.
  const signature = "Error: Client Functions cannot be passed directly to Server Functions. Only Functions passed from the Server can be passed back again.";
  const baseline = process.env.QC_E2E_ALLOW_NEXT_DEV_BASELINE === "1"
    ? errors.filter(error => error.split("\n")[0] === signature && error.includes("fetchServerAction")) : [];
  if (process.env.QC_E2E_ALLOW_NEXT_DEV_BASELINE === "1") expect(baseline).toHaveLength(2);
  await test.info().attach("framework-error-baseline", { body: JSON.stringify({ preChangeCommit: "e2831f0d6e0300f65b23c29384b1edb79710929c", baseline }, null, 2), contentType: "application/json" });
  expect(errors.filter(error => !baseline.includes(error))).toEqual([]);
}

const decisions = (page: Page) => page.getByRole("region", { name: "Client decision and closing", exact: true });
test("the full file keeps shared terms and all decisions in Financials, and Underwriting offers research only", async ({ page }, info) => {
  const f = await fixture(page);
  await expect(decisions(page)).toBeVisible();
  await expect(decisions(page).getByRole("button", { name: "Record client approval", exact: true })).toBeEnabled();
  await expect(decisions(page).getByRole("button", { name: "Record client denial", exact: true })).toBeEnabled();
  await expect(decisions(page).locator(".uw-terms-preview")).toHaveCount(0);
  await page.getByRole("button", { name: "Client decision & closing", exact: true }).click();
  await expect(decisions(page).getByRole("tab", { name: /^Client decision/ })).toHaveAttribute("aria-selected", "true");
  await decisions(page).getByRole("button", { name: "Review saved terms", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Client terms editor", exact: true });
  await expect(editor).toHaveCount(1); await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(editor).toHaveCount(0);
  await page.getByRole("tab", { name: "Underwriting", exact: true }).click();
  await expect(page.getByText("Extended research is not available for this file.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "Middesk sandbox research", exact: true })).toHaveCount(0);
  await expect(decisions(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Open Financials", exact: true }).click();
  await expect(decisions(page)).toBeVisible();
  await decisions(page).getByRole("tab", { name: /^Marketplace/ }).click();
  await expect(decisions(page).getByRole("button", { name: "Prepare investor package", exact: true })).toBeVisible();
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
  await page.screenshot({ path: info.outputPath("consolidated-financials.png"), fullPage: true });
});

test("a metrics outage cannot hide saved-term decisions, closing or funded servicing links", async ({ page }) => {
  const f = await fixture(page, { metricsFailure: true, funded: true });
  await expect(decisions(page)).toBeVisible();
  await decisions(page).getByRole("tab", { name: /^Closing/ }).click();
  await expect(decisions(page).getByRole("link", { name: "Open active loan and payments", exact: true })).toHaveAttribute("href", /synthetic-servicing-loan/);
  await expect(decisions(page).getByRole("link", { name: "View funded debt entry", exact: true })).toHaveAttribute("href", /synthetic-funded-debt/);
  await expect(decisions(page).getByRole("button", { name: "Fee collection (ACH)", exact: true })).toBeVisible();
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});

test("the existing terms deep link still opens the shared full terms editor", async ({ page }) => {
  const f = await fixture(page, { financialAction: true });
  await expect(page.getByRole("dialog", { name: "Client terms editor", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Financials", exact: true })).toHaveAttribute("aria-selected", "true");
  expect(f.writes).toEqual([]); await assertRuntimeErrors(f.errors);
});
