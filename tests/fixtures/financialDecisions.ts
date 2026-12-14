import { expect, test, type Page, type Request } from "@playwright/test";
import { workspaceCockpit, workspaceDetail, workspaceReadiness, WORKSPACE_INTAKE, WORKSPACE_PROFILE } from "./fileWorkspaceNavigation";
import { marketplaceBudget, marketplacePlan } from "./marketplacePanel";

// Runs against the real local Next file page. Every API response is synthetic;
// provider calls, unknown hosts and application mutations are blocked.
const TERMS = "99000000-0000-4000-8000-000000000050";
export function financialCockpitFixture() {
  const base = workspaceCockpit();
  return { ...base, noi: { ...base.noi, definition: { key: "business_operating_income", label: "Business operating income", formula: "Revenue minus operating expenses" }, scenario: { notes: [], operating_adjustments: [] }, trend: {} },
    metric_review: { inputs: [], calculations: [], corrections: [], stale_corrections: [], exclusions: [] } };
}
export async function fixture(page: Page, options: {
  metricsFailure?: boolean; funded?: boolean; accepted?: boolean; financialAction?: boolean;
  financialTab?: "overview" | "decision" | "coverage"; decisionStep?: "terms" | "close" | "offer";
  mock?: (pathname: string, request: Request) => { status?: number; body: unknown } | undefined;
  staffRole?: "super_admin" | "loan_exec";
} = {}) {
  const errors: string[] = [], writes: string[] = [], reads: string[] = [];
  page.on("pageerror", error => errors.push(error.stack ?? error.message));
  // RootLayout always mounts ClerkProvider. The loopback visual-QA hook owns
  // this fixture's identity; preload an inert SDK so no real auth is attempted.
  await page.addInitScript(() => {
    const resources = { client: null, session: null, user: null, organization: null };
    Object.assign(window, { Clerk: {
      ...resources, loaded: true, isSignedIn: false, load: async () => undefined,
      addListener: (listener: (value: typeof resources) => void) => { listener(resources); return () => undefined; },
      __unstable__updateProps: () => undefined, __unstable__setEnvironment: () => undefined,
      on: () => () => undefined, telemetry: { record: () => undefined },
    } });
  });
  await page.context().addCookies([{ name: "qc_visual_qa_user", value: "financials-qa@example.test", url: test.info().project.use.baseURL as string }]);
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.hostname.endsWith(".clerk.accounts.dev") && url.pathname === "/npm/@clerk/clerk-js@5/dist/clerk.browser.js") {
      return route.fulfill({ contentType: "text/javascript", body: "/* Offline SDK preloaded by the synthetic local fixture. */" });
    }
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return route.abort("blockedbyclient");
    if (!url.pathname.startsWith("/api/v1/")) return route.continue();
    const pathname = url.pathname.slice("/api/v1".length);
    if (["GET", "HEAD"].includes(request.method())) reads.push(pathname);
    let status = 200, body: unknown;
    const json = () => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const response = options.mock?.(pathname, request);
    if (response) {
      body = response.body;
      status = response.status ?? 200;
      return json();
    }
    if (!["GET", "HEAD"].includes(request.method()) && !pathname.endsWith("/preview") && !pathname.endsWith("/evaluate")) {
      writes.push(`${request.method()} ${pathname}`); status = 409; body = { detail: "Application writes are disabled in this synthetic check." }; return json();
    }
    if (pathname === "/auth/me") body = { id: "99000000-0000-4000-8000-000000000060", email: "financials-qa@example.test", name: "Synthetic financials operator", role: options.staffRole ?? "super_admin" };
    else if (pathname === `/admin/ai-underwriter-leads/${WORKSPACE_INTAKE}`) body = workspaceDetail();
    else if (pathname.endsWith("/underwriting")) body = { profile_id: WORKSPACE_PROFILE, source_kind: "intake", source_id: WORKSPACE_INTAKE, underwriting_status: options.funded ? "closed_won" : "collecting_docs", approved_amount: null,
      accepted_amount: options.funded || options.accepted ? 175000 : null, accepted_terms_ref: options.funded || options.accepted ? { kind: "application_term_sheet", id: TERMS, version: 1 } : null, loan_id: options.funded ? "synthetic-funding-loan" : null };
    else if (pathname.endsWith("/financial-cockpit")) { status = options.metricsFailure ? 503 : 200; body = options.metricsFailure ? { detail: "Synthetic metrics outage" } : financialCockpitFixture(); }
    else if (pathname.endsWith("/program-readiness")) body = workspaceReadiness;
    else if (pathname.endsWith("/client-terms")) body = { profile_id: WORKSPACE_PROFILE, term_sheet_id: TERMS, version: 1, status: "draft", amount: 175000, apr_pct: 15, term_months: 36,
      loan_type: "private_loan_bridge", loan_type_label: "Private Loan / Bridge", loan_type_options: [], repayment_frequency: "monthly", conditions: [], financial_plan: { record: marketplacePlan() }, can_edit: true };
    else if (pathname.endsWith("/coverage-closing")) body = { profile_id: WORKSPACE_PROFILE, kind: "application_term_sheet", term_sheet_id: TERMS, term_sheet_version: 1, status: options.funded ? "closed" : options.accepted ? "accepted" : "awaiting_decision", revision: 1,
      as_of: "2026-12-09", accepted_on: options.accepted ? "2026-12-09" : null, closing_date: null, first_payment_date: null,
      blockers: [], funding_blockers: [], payoffs: [], loan_principal: "175000.00", servicing_loan_id: options.funded ? "synthetic-servicing-loan" : null, debt_id: options.funded ? "synthetic-funded-debt" : null };
    else if (pathname.endsWith("/closing-stipulations")) body = { items: [], open_count: 0, ready_to_close: true };
    else if (pathname.endsWith("/offer-deliveries")) body = { deliveries: [] };
    else if (pathname.endsWith("/deal-budget") || pathname.endsWith("/deal-budget/preview")) body = marketplaceBudget();
    else if (pathname.endsWith("/collateral")) body = { profile_id: WORKSPACE_PROFILE, revision: 1, enabled: false, can_edit: true, properties: [], assets: [], property_options: [], source_file_options: [] };
    else if (pathname.endsWith("/operating-plan/summary")) body = { has_plan: false, state: "not_started", expense_count: 0, action_count: 0, reviewed_action_count: 0, missing_count: 0, cost_mix: [] };
    else if (pathname.endsWith("/operating-plan/evidence")) body = { files: [], expense_candidates: [], merchant_sources: [], merchant_offers: [], warnings: [] };
    else if (pathname.endsWith("/middesk/production")) body = { enabled: false, block_reason: "pilot_file_required", business: null, run: null };
    else if (pathname.endsWith("/middesk")) body = { visible: false, enabled: false, runs: [] };
    else if (pathname.endsWith("/business-ein")) body = { ein: null, source: "none", can_edit: true };
    else if (pathname === "/settings") body = { data: {} };
    else { status = 404; body = { detail: "Optional service is unavailable in this synthetic fixture." }; }
    return json();
  });
  const params = new URLSearchParams({ section: "financials" });
  if (options.financialAction) params.set("financial_action", "terms");
  if (options.financialTab) params.set("financial_tab", options.financialTab);
  if (options.decisionStep) params.set("decision_step", options.decisionStep);
  await page.goto(`/files/${WORKSPACE_INTAKE}?${params}`, { waitUntil: "domcontentloaded" });
  return { errors, writes, reads };
}

export async function assertRuntimeErrors(errors: string[]) {
  // Reproduced twice on the exact pre-change e2831f0 Next dev server with the
  // same intercepted APIs. Opt in explicitly; all other runtime errors fail.
  const signature = "Error: Client Functions cannot be passed directly to Server Functions. Only Functions passed from the Server can be passed back again.";
  const baseline = process.env.QC_E2E_ALLOW_NEXT_DEV_BASELINE === "1"
    ? errors.filter(error => error.split("\n")[0] === signature && error.includes("fetchServerAction")) : [];
  if (process.env.QC_E2E_ALLOW_NEXT_DEV_BASELINE === "1") expect(baseline).toHaveLength(2);
  await test.info().attach("framework-error-baseline", { body: JSON.stringify({ preChangeCommit: "e2831f0d6e0300f65b23c29384b1edb79710929c", baseline }, null, 2), contentType: "application/json" });
  expect(errors.filter(error => !baseline.includes(error))).toEqual([]);
}
