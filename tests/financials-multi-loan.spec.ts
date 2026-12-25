import { syntheticLinks } from "./fixtures/uccTracking";
import { expect, test, type Page, type Request } from "@playwright/test";
import type { FinancingDecisionWrite, FinancingLoan, FinancingPlan, FinancingRecord } from "../src/lib/financingPlan";
import type { PublicFundingProgram } from "../src/lib/fundingPrograms";
import { referenceWorkspace } from "../src/lib/__tests__/fixtures/earningsPlanReferencePlan";
import { initialDecision } from "../src/lib/loanApprovals";
import { workspaceFinancial, WORKSPACE_PROFILE } from "./fixtures/fileWorkspaceNavigation";
import { assertRuntimeErrors, financialCockpitFixture, fixture } from "./fixtures/financialDecisions";

test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

const A = "91000000-0000-4000-8000-000000000001";
const B = "91000000-0000-4000-8000-000000000002";
const C = "91000000-0000-4000-8000-000000000003";
const path = `/application-profiles/${WORKSPACE_PROFILE}/financing-plan`;
const debts = [
  { id: "row:94000000-0000-4000-8000-000000000001", lender: "Northline Advance", monthly: 1200, balance: 8250, payoff: 8000, is_mca: true },
  { id: "row:94000000-0000-4000-8000-000000000002", lender: "Harbor Equipment", monthly: 800, balance: 5250, payoff: 5000, is_mca: false },
];

function programCatalog(): PublicFundingProgram[] {
  const terms = {
    id: "95000000-0000-4000-8000-000000000001", version: 2, status: "published",
    minimum_amount: 5000, maximum_amount: 50000, minimum_term_months: 12, maximum_term_months: 36,
    minimum_pricing: 9, maximum_pricing: 15, pricing_basis: "interest_rate",
    qc_fee_cap_percent: 0, qc_fee_default_percent: 0, disclosures: [], source_reference: "Demo policy",
    effective_date: "2026-01-01", published_at: "2026-01-01T00:00:00Z",
    analysis_config: {
      pricing_mode: "fixed", amortization: "level_payment", fee_treatment: "none", sizing_method: "dscr",
      minimum_dscr: 1.25, earnings_basis: "reported_profit", policy_source: "Demo policy",
    },
  } satisfies NonNullable<PublicFundingProgram["commercial_terms"]>;
  const ready = {
    status: "ready", criteria_version: 3, terms_version: 2, issues: [],
    capabilities: { screening: true, payment: true, capacity: true, future_planning: true },
  } satisfies NonNullable<PublicFundingProgram["blueprint_readiness"]>;
  const row = (key: string, name: string): PublicFundingProgram => ({
    program_key: key, name, public_slug: key, short_description: null, display_order: 0,
    verticals: ["main_street"], commercial_terms: terms, blueprint_readiness: ready,
  });
  return [
    row("term", "Demo term loan"),
    { ...row("indexed", "Indexed working capital"), commercial_terms: {
      ...terms, id: "95000000-0000-4000-8000-000000000002", minimum_pricing: null, maximum_pricing: null,
      analysis_config: { ...terms.analysis_config, pricing_mode: "indexed", index_name: "Demo index", index_rate_pct: 6,
        index_as_of: "2026-01-01", index_valid_through: "2099-12-31", minimum_margin_pct: 2, maximum_margin_pct: 4 },
    } },
    { ...row("inactive", "Disabled program"), blueprint_readiness: { ...ready, status: "blocked", capabilities: {} } },
    { ...row("partial", "Incomplete program"), blueprint_readiness: { ...ready, status: "partial", capabilities: { screening: true } } },
    { ...row("draft", "Draft program"), commercial_terms: { ...terms, status: "draft" } },
    { ...row("missing", "No published terms"), commercial_terms: null },
    { ...row("unknown", "Unknown readiness"), blueprint_readiness: null },
  ];
}

function cockpit() {
  const base = financialCockpitFixture();
  const headline = { ...base.dscr.headline, numerator: 48_000, currency_comparable: true, value: 2 };
  return {
    ...base, coverage: { ...base.coverage, debt_rows: 2 },
    dscr: { ...base.dscr, headline, candidates: [headline] },
    baseline: { metrics: { current: { debt_service: 24_000, ebitda: 48_000, dscr: 2, free_cash_flow: 24_000 } } },
    debt: {
      ...base.debt, service: { ...base.debt.service, monthly: 2000, annual: 24000, currency: "USD", source: "debt_schedule_rows", schedule_authoritative: true },
      schedule: { ...base.debt.schedule, rows: 2 },
      rows: debts.map(row => ({ ...row, id: row.id.slice(4), monthly_payment: row.monthly, payoff_amount: row.payoff })),
      obligations: debts.map(row => ({ ...row, category: row.is_mca ? "advance" : "equipment", kind: "row", in_debt_service: true,
        original_amount: 10_000, originated_on: "2026-03-01", balance_as_of: "2026-12-01", cadence: "monthly",
        count_in_dscr: true, source: "debt_schedule_row", origin: "admin", payoff_requires_review: false })),
    },
  };
}

function record(): FinancingRecord {
  const base: FinancingLoan = {
    id: A, name: "Bridge", funder: "Demo Credit", included: true, debt_ids: [debts[0].id], linked_ids: [B], stackable: true,
    amount_mode: "typed", amount: 12_000, rate_pct: 0, term_months: 24, start_month: 1, io_months: 0,
    structure: "amortizing", frequency: "monthly", takeout_id: null, fee_basis: "loan", fee_pct: 0, closing_costs: 0,
    reserve_pct: 0, extra_monthly: 0, program_key: null, funds: 0, collateral: [],
  };
  const plan: FinancingPlan = {
    basis: "documented", funding_date: "2026-12-01", income_override: null, override_note: "", add_backs: [],
    loans: [
      base,
      { ...base, id: B, name: "Equipment", funder: "Demo Leasing", amount: 18_000, debt_ids: [debts[1].id], linked_ids: [A] },
      { ...base, id: C, name: "Consolidation", funder: "Demo Bank", amount: 36_000, stackable: false, included: false, linked_ids: [], debt_ids: debts.map(d => d.id) },
    ],
  };
  return {
    profile_id: WORKSPACE_PROFILE, revision: 8, plan, updated_at: "2026-12-14T18:00:00Z",
    payoffs: Object.fromEntries(debts.map(row => [row.id, { ...row, in_debt_service: true, payoff_requires_review: false }])),
    versions: { [A]: 3, [B]: 1, [C]: 2 },
    decisions: {
      [A]: { ...initialDecision, desk: "approved", lender: "prequalified" },
      [B]: { ...initialDecision, desk: "approved", lender: "submitted" },
    },
  };
}

// This state lives only in the test. The shared fixture blocks every unhandled write and remote request.
function financingApi(catalog: PublicFundingProgram[] = []) {
  const state = record();
  const saves: { expected_revision: number; plan: FinancingPlan }[] = [];
  const batches: { expected_revision: number; updates: FinancingDecisionWrite[] }[] = [];
  const conflict = { status: 409, body: { detail: "The saved financing plan changed." } };
  function mock(url: string, request: Request) {
    if (request.method() === "GET") {
      if (url.endsWith("/financial-cockpit")) return { body: cockpit() };
      if (url === "/public/funding-programs") return { body: catalog };
      if (url === path) return { body: state };
    }
    if (url === path && request.method() === "PUT") {
      const payload = request.postDataJSON();
      saves.push(payload);
      if (payload.expected_revision !== state.revision) return conflict;
      for (const loan of payload.plan.loans as FinancingLoan[]) {
        const prior = state.plan!.loans.find(item => item.id === loan.id);
        if (!prior || JSON.stringify({ ...prior, included: loan.included }) !== JSON.stringify(loan)) {
          state.versions[loan.id] = (state.versions[loan.id] ?? 0) + 1;
          delete state.decisions[loan.id];
        }
      }
      state.plan = payload.plan;
      state.revision++;
      return { body: state };
    }
    if (url === path + "/decisions" && request.method() === "POST") {
      const payload: typeof batches[number] = request.postDataJSON();
      batches.push(payload);
      if (payload.expected_revision !== state.revision || payload.updates.some(item => item.version !== state.versions[item.loan_id])) return conflict;
      for (const item of payload.updates) state.decisions[item.loan_id] = item.decision;
      state.revision++;
      return { body: state };
    }
  }
  return { mock, saves, batches, state };
}

function emptyPlan(catalog: PublicFundingProgram[]) {
  const api = financingApi(catalog);
  api.state.plan = { ...api.state.plan!, loans: [] };
  api.state.decisions = {};
  api.state.versions = {};
  return api;
}

const table = (page: Page, name: string) => page.getByRole("table", { name, exact: true });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Financials views" }).getByRole("tab", { name, exact: true });
const terms = (page: Page) => region(page, "Loan terms");
const selector = (page: Page, name: string) => table(page, "Loans on the file").getByRole("checkbox", { name: "Include " + name, exact: true });
const editLoan = (page: Page, name: string) => table(page, "Loans on the file").getByRole("button", { name, exact: true }).click();
const amount = (page: Page) => terms(page).getByLabel("Loan amount, $", { exact: true });
const planHeader = (page: Page) => region(page, "Plan at a glance");
const totals = (page: Page) => region(page, "Selection and plan totals");
const schedule = (page: Page) => region(page, "Debts on the schedule");
const scheduleActions = (page: Page) => schedule(page).getByRole("button", { name: "Debt schedule actions", exact: true });
const scheduleMenu = (page: Page) => page.getByRole("menu", { name: "Debt schedule actions", exact: true });
async function selectScheduleAction(page: Page, name: "Tick all" | "Untick all") {
  await scheduleActions(page).click();
  await scheduleMenu(page).getByRole("menuitem", { name, exact: true }).click();
}

const payoff = (page: Page, lender: string) => schedule(page).getByRole("checkbox", { name: "Pay off " + lender, exact: true });
const debtRow = (page: Page, lender: string) => table(page, "Debt schedule").getByRole("row").filter({
  has: page.getByRole("checkbox", { name: "Pay off " + lender, exact: true }),
});
const whatIf = (page: Page) => schedule(page).getByRole("region", { name: "What-if financing", exact: true });
const createLoan = (page: Page) => schedule(page).getByRole("button", { name: "Create loan", exact: true });
const addLoan = (page: Page) => region(page, "Financing in this plan").getByRole("button", { name: "Add loan", exact: true });

async function openPrograms(page: Page, action: "Add loan" | "Create loan") {
  await (action === "Add loan" ? addLoan(page) : createLoan(page)).click();
  const menu = page.getByRole("menu", { name: action, exact: true });
  // Both entry points must exclude private terms, inactive, partial and unpublished programs.
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await expect(menu.getByRole("menuitem", { name: /Demo term loan/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Indexed working capital/ })).toBeVisible();
  return menu;
}

async function assertWidth(page: Page) {
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('[id^="financials-workspace-panel-"]')!;
    return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, panel.scrollWidth - panel.clientWidth);
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

test("linked loans, exclusive terms, payoff assignments and independent versions survive a save and reload", async ({ page }, info) => {
  const api = financingApi();
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const a = selector(page, "A · Bridge"), b = selector(page, "B · Equipment"), c = selector(page, "C · Consolidation");
  await expect(a).toBeChecked();
  await expect(b).toBeChecked();
  await expect(c).not.toBeChecked();
  await expect(planHeader(page)).toContainText("2 of 2 debts paid off");
  await expect(planHeader(page)).toContainText("$9,000 freed in the first year");
  await expect(planHeader(page)).toContainText("3.20x");
  const impact = region(page, "First-year impact");
  await expect(impact).toContainText("+$750");
  await expect(impact).toContainText("+$9,000");
  await expect(impact).toContainText("Annual EBITDA");
  await expect(impact).toContainText("$48,000");
  await expect(impact.getByRole("button", { name: "View monthly cash flow" })).toBeVisible();
  await assertWidth(page);
  await region(page, "Financing in this plan").evaluate(element => element.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("financials-linked-loans.png"), fullPage: true });

  await c.check();
  await expect(a).not.toBeChecked();
  await expect(b).not.toBeChecked();
  await expect(planHeader(page)).toContainText("$6,000 freed in the first year");
  await expect(impact).toContainText("+$500");
  await expect(impact).toContainText("+$6,000");
  await a.check();
  await b.check();
  await expect(c).not.toBeChecked();
  await expect(planHeader(page)).toContainText("A · Bridge + B · Equipment");

  const owner = table(page, "Debt schedule").getByLabel("Paid off by for Northline Advance");
  await expect(owner).toHaveValue(A);
  await owner.selectOption(B);
  await expect(owner).toHaveValue(B);
  await expect(table(page, "Loans on the file").getByRole("row").filter({ hasText: "B · Equipment" })).toContainText("2 debts");
  await expect(planHeader(page)).toContainText("2 of 2 debts paid off");
  await owner.selectOption(A);

  await editLoan(page, "A · Bridge");
  await amount(page).fill("14400");
  await terms(page).evaluate(element => element.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("financials-editing.png") });
  await terms(page).getByRole("button", { name: "Review plan changes" }).click();
  await expect(region(page, "Coverage plan").getByRole("button", { name: "Save plan" })).toBeInViewport();
  await expect(planHeader(page)).toContainText("$7,800 freed in the first year");
  await editLoan(page, "B · Equipment");
  await expect(amount(page)).toHaveValue("18000");
  await tab(page, "Overview").click();
  await expect(table(page, "Coverage and approval by loan")).toContainText("Review draft");
  await tab(page, "Decision & closing").click();
  await expect(table(page, "Loan approvals").getByLabel("Select all loans")).toBeDisabled();
  await tab(page, "Coverage plan").click();
  await editLoan(page, "A · Bridge");
  await expect(amount(page)).toHaveValue("14400");
  await totals(page).getByRole("button", { name: "Compare plans", exact: true }).click();
  await expect(table(page, "Plan comparison").getByRole("row").filter({ hasText: "Cash freed, first year" })).toContainText("$7,800");
  expect(api.saves).toHaveLength(0);
  expect(api.batches).toHaveLength(0);
  await region(page, "Coverage plan").getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(table(page, "Loans on the file")).toContainText("terms v4");
  expect(api.saves).toHaveLength(1);
  expect(api.saves[0]).toMatchObject({ expected_revision: 8, plan: { loans: [
    { id: A, amount: 14400, debt_ids: [debts[0].id], linked_ids: [B] },
    { id: B, amount: 18000, debt_ids: [debts[1].id], linked_ids: [A] },
    { id: C, included: false },
  ] } });
  await assertRuntimeErrors(f.errors.splice(0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(a).toBeChecked();
  await expect(b).toBeChecked();
  await expect(owner).toHaveValue(A);
  await expect(planHeader(page)).toContainText("$7,800 freed in the first year");
  await tab(page, "Decision & closing").click();
  const approvals = table(page, "Loan approvals");
  const first = approvals.getByRole("row").filter({ hasText: "A · Bridge" });
  const second = approvals.getByRole("row").filter({ hasText: "B · Equipment" });
  await expect(first).toContainText("Not started");
  await expect(second).toContainText("Submitted");
  await first.getByRole("checkbox").check();
  await second.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Record next step", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Review loan records" });
  await expect(dialog).toContainText("Desk approval");
  await expect(dialog).toContainText("Lender approval");
  await dialog.getByRole("button", { name: "Save records" }).click();
  await expect(dialog).toBeHidden();
  expect(api.batches).toHaveLength(1);
  expect(api.batches[0]).toMatchObject({ expected_revision: 9, updates: [
    { loan_id: A, version: 4, decision: { desk: "approved", lender: "pending" } },
    { loan_id: B, version: 1, decision: { desk: "approved", lender: "approved" } },
  ] });
  await expect(first).toContainText("Lender submission");
  await expect(second).toContainText("Client delivery");
  await expect(region(page, "Client decision and closing")).toBeVisible();
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("financials-loan-decisions.png"), fullPage: true });
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("a later takeout ends the first payment stream and shows the residual payoff", async ({ page }, info) => {
  const api = financingApi();
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock, staffRole: "loan_exec" });
  await editLoan(page, "B · Equipment");
  await terms(page).getByRole("button", { name: "Month 7", exact: true }).click();
  await terms(page).getByLabel("Takes out an earlier loan when it funds").selectOption(A);
  await expect(terms(page)).toContainText("Earlier loan, net of reserve$9,000");
  const phases = table(page, "The plan by phase");
  await expect(phases.getByRole("row").filter({ hasText: "Months 1–6" })).toContainText("$1,300");
  await expect(phases.getByRole("row").filter({ hasText: "Month 7 on" })).toContainText("$750");
  await expect(planHeader(page)).toContainText("$11,700 freed in the first year");
  await terms(page).getByRole("button", { name: "Closing and schedule" }).click();
  await expect(table(page, "Payment schedule").getByRole("row")).toHaveCount(13);
  await page.getByRole("button", { name: "Show all 24 payments" }).click();
  await expect(table(page, "Payment schedule").getByRole("row")).toHaveCount(25);
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("financials-loan-schedule.png"), fullPage: true });
  await page.getByRole("group", { name: "Coverage plan views" }).getByRole("button", { name: "Financial impact", exact: true }).click();
  await expect(region(page, "What the plan changes")).toContainText("Takes out A · Bridge for $9,000");
  await expect(table(page, "Original and plan")).toContainText("$12,300");
  const monthly = region(page, "Monthly cash flow");
  await expect(monthly.getByRole("radio")).toHaveCount(12);
  await monthly.getByRole("radio", { name: "Month 7", exact: true }).check();
  await expect(monthly.getByRole("group", { name: "Month 7 payments" })).toContainText("$1,250");
  await monthly.evaluate(element => element.scrollIntoView({ block: "center" }));
  await monthly.screenshot({ path: info.outputPath("financials-monthly.png") });
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("financials-takeout-impact.png"), fullPage: true });
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("add only published, ready programs, link, discard, and resolve a conflicting revision", async ({ page }) => {
  const api = emptyPlan(programCatalog());
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const save = region(page, "Coverage plan").getByRole("button", { name: "Save plan" });
  const menu = await openPrograms(page, "Add loan");
  await menu.getByRole("menuitem", { name: /Indexed working capital/ }).click();
  await expect(terms(page).getByLabel("Rate, % a year")).toHaveValue("8");
  await expect(terms(page).getByRole("combobox", { name: "Program", exact: true }).locator("option")).toHaveCount(2);
  await terms(page).getByLabel("Loan name").fill("Working capital");
  await amount(page).fill("12000");
  await terms(page).getByRole("button", { name: "Yes", exact: true }).click();
  await addLoan(page).click();
  await page.getByRole("menuitem", { name: /Demo term loan/ }).click();
  await expect(terms(page).getByLabel("Rate, % a year")).toHaveValue("9");
  await amount(page).fill("24000");
  await terms(page).getByRole("button", { name: "Yes", exact: true }).click();
  await terms(page).getByLabel("Link A · Working capital").check();
  await selector(page, "B · Demo term loan").check();
  await expect(planHeader(page)).toContainText("A · Working capital + B · Demo term loan");
  await save.click();
  await expect(table(page, "Loans on the file")).toContainText("terms v1");
  const [a,b] = api.state.plan!.loans;
  expect(a.linked_ids).toEqual([b.id]);
  expect(b.linked_ids).toEqual([a.id]);
  await amount(page).fill("30000");
  await tab(page, "Statements and bank").click();
  await expect(region(page, "Tax returns")).toBeVisible();
  await tab(page, "Coverage plan").click();
  await expect(amount(page)).toHaveValue("30000");
  api.state.revision++;
  api.state.plan!.loans[1].amount = 25500;
  await save.click();
  await expect(page.getByText(/newer revision was saved elsewhere/)).toBeVisible();
  await expect(amount(page)).toHaveValue("30000");
  await region(page, "Coverage plan").getByRole("button", { name: "Discard changes" }).click();
  await expect(amount(page)).toHaveValue("25500");
  await assertRuntimeErrors(f.errors);
});

test("working debt schedule drives coverage before filing and drops paid-off payments exactly once", async ({ page }) => {
  const api = emptyPlan([]);
  const base = cockpit();
  // Synthetic five-to-four obligation case. Keep the official figures stale until filing.
  const row = (key: number, lender: string, monthly: number, balance: number) => ({
    ...base.debt.obligations[1], id: "row:94000000-0000-4000-8000-00000000000" + key,
    lender, monthly, balance, payoff: balance, original_amount: balance,
  });
  const line = row(1, "Citizens", 2_500, 250_000);
  const working = [
    row(2, "Credibly", 22_988, 237_000), row(3, "On Deck", 12_080, 102_109.20),
    row(4, "Finvest", 3_200, 35_000), row(5, "Revenue", 11_176, 91_897.13),
  ];
  const original = [line, { ...working[0], balance: 280_000, payoff: 280_000 }, ...working.slice(1)];
  const actions: string[] = [];
  let removed: "mark_paid_off" | "delete" | null = null, filed = false;
  function scheduleSnapshot() {
    const draft = workspaceFinancial("debt_schedule", 4 + actions.length, filed);
    draft.body.debts = [line, ...working].map(item => ({
      id: item.id.slice(4), lender: item.lender, balance: String(item.balance), monthly_payment: String(item.monthly),
      status: item === line && removed ? "dismissed" : "active",
      ...(item === line && removed === "mark_paid_off" && { evidence: { removed: { reason: "paid_off" } } }),
    }));
    draft.completion!.active_rows = removed ? 4 : 5;
    if (filed) {
      draft.accepted_version_id = draft.current_version_id;
      draft.accepted_completion = draft.completion;
    }
    return draft;
  }
  const earnings = 741_660;
  // A complete Earnings plan with older saved terms must follow the same working
  // debt as Coverage without losing an in-progress staff review on a tab switch.
  const operating = referenceWorkspace();
  const { baseline } = operating.evaluation.plan;
  baseline.ebitda = earnings;
  for (const group of baseline.groups) operating.body.source.confirmations[group.key] = "confirmed";
  operating.body.category_answers = { ptx: "included", trn: "not_applicable" };
  for (const change of operating.body.changes) change.note ||= "Supported by the draft agreement.";
  operating.body.attestation = true;
  const f = await fixture(page, { financialTab: "coverage", mock: (url, request) => {
    const draft = scheduleSnapshot();
    if (request.method() === "POST" && url.endsWith("/financial-workspace/debts/actions")) {
      const { op } = request.postDataJSON();
      expect(["mark_paid_off", "restore", "delete"]).toContain(op);
      expect(request.postDataJSON()).toEqual({
        row_id: line.id.slice(4), op, expected_revision: draft.draft.revision, family_id: draft.family_id,
      });
      actions.push(op);
      removed = op === "restore" ? null : op;
      return { body: scheduleSnapshot() };
    }
    if (request.method() === "GET" && url.endsWith("/financial-workspace")) return { body: draft };
    if (request.method() === "GET" && url.endsWith("/operating-plan/v2")) return { body: operating };
    if (request.method() !== "GET" || !url.endsWith("/financial-cockpit")) return api.mock(url, request);
    const obligations = filed ? working : original;
    const monthly = filed ? 49_444 : 51_944, annual = monthly * 12;
    const preview = { obligations: removed ? working : [line, ...working], complete: true, excluded_count: removed ? 1 : 0,
      no_debt: false, monthly: removed ? 49_444 : 51_944, balance: removed ? 466_006.33 : 716_006.33 };
    const headline = { ...base.dscr.headline, numerator: earnings, denominator: annual, value: earnings / annual };
    return { body: {
      ...base, coverage: { ...base.coverage, debt_rows: obligations.length },
      baseline: { metrics: { current: { debt_service: annual, ebitda: earnings, dscr: earnings / annual, free_cash_flow: earnings - annual } } },
      dscr: { ...base.dscr, headline, candidates: [headline] },
      debt: {
        ...base.debt, obligations, service: { ...base.debt.service, monthly, annual },
        rows: obligations.map(item => ({ ...item, id: item.id.slice(4), monthly_payment: item.monthly, payoff_amount: item.payoff })),
        schedule: { ...base.debt.schedule, rows: obligations.length },
        review: {
          workspace: draft, candidates: [], working: { complete: true, active_rows: preview.obligations.length, monthly: preview.monthly },
          published: { version_id: draft.accepted_version_id ?? null, complete: filed, monthly },
          ...(!filed && { preview }),
        },
      },
    } };
  } });
  const save = region(page, "Coverage plan").getByRole("button", { name: "Save plan", exact: true });
  const banner = page.getByRole("status").filter({ hasText: "Working debt schedule" });
  const dialog = page.getByRole("dialog", { name: /Advanced financial review/ });
  const review = banner.getByRole("button", { name: "Review schedule" });
  const editor = page.locator('[data-earnings-plan="staff"]');
  const live = editor.getByRole("complementary", { name: "Live metrics" });
  const metric = (key: string) => live.locator(`[data-metric="${key}"] [class*="metricValue"]`);
  const note = editor.locator('[data-review="l:sal"]').getByLabel("Review reason");
  const saveVersion = editor.getByRole("button", { name: "Save version and PDF" });
  const requestPlan = editor.getByRole("button", { name: "Request client plan" });
  async function checkEarnings(includesLine: boolean, firstVisit = false) {
    await tab(page, "Earnings plan").click();
    await expect(editor).toContainText("Working debt schedule");
    const annual = includesLine ? "$623,328" : "$593,328";
    await expect(metric("debt_service")).toHaveText(`${annual}→${annual}`);
    // The fixture's proposed changes add $205,274 to annual earnings.
    await expect(metric("dscr")).toHaveText(includesLine ? "1.19x→1.52x" : "1.25x→1.60x");
    await expect(metric("ebitda")).toHaveText("$741,660→$946,934");
    await expect(metric("free_cash_flow").locator("span").first()).toHaveText(includesLine ? "$118,332" : "$148,332");
    await expect(saveVersion).toBeDisabled();
    await expect(requestPlan).toBeDisabled();
    if (firstVisit) {
      await editor.getByRole("button", { name: /Changes and review/ }).click();
      await editor.getByLabel("Review a change", { exact: true }).selectOption("l:sal");
      await note.fill("Check the payroll estimate.");
    }
    await expect(note).toHaveValue("Check the payroll estimate.");
    await tab(page, "Coverage plan").click();
  }
  async function excludeLine(paidOff: boolean) {
    await review.click();
    await dialog.getByRole("button", { name: "Manage Citizens" }).click();
    await page.getByRole("menuitem", { name: paidOff ? "Already paid off…" : "Remove row…" }).click();
    await page.getByRole("button", { name: paidOff ? "Mark as already paid off" : "Remove from schedule" }).click();
    await expect(dialog.getByRole("table")).toContainText("$466,006.33");
    await expect(dialog.getByRole("table")).toContainText("$49,444.00");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(banner).toContainText("4 active · 1 excluded");
    await expect(banner).toContainText("$466,006.33 outstanding");
    await expect(banner).toContainText("$2,500.00 less per month");
  }
  const assertWorking = async () => {
    await expect(table(page, "Debt schedule").getByRole("checkbox")).toHaveCount(4);
    await expect(payoff(page, "Citizens")).toHaveCount(0);
    await expect(debtRow(page, "Credibly")).toContainText("$237,000");
    await expect(debtRow(page, "Credibly")).not.toContainText("$280,000");
    await expect(planHeader(page)).toContainText("$49,444");
    await expect(totals(page)).toContainText("$593,328");
    await expect(totals(page)).toContainText("1.25x");
    const ebitda = region(page, "First-year impact").getByRole("group", { name: "Annual EBITDA" });
    await expect(ebitda).toContainText("$741,660");
    await expect(ebitda).toContainText("No change");
  };
  await expect(planHeader(page)).toContainText("$51,944");
  await expect(totals(page)).toContainText("1.19x");
  await checkEarnings(true, true);
  await payoff(page, "Citizens").check();
  await excludeLine(true);
  await assertWorking();
  await expect(whatIf(page)).toHaveCount(0);
  await checkEarnings(false);
  await review.click();
  await dialog.getByText(/1 excluded row · kept for history/).click();
  await expect(dialog).toContainText("Citizens · Already paid off");
  await dialog.getByRole("button", { name: "Restore Citizens" }).click();
  await page.getByRole("button", { name: "Restore to schedule" }).click();
  await expect(dialog.getByRole("table")).toContainText("$51,944.00");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(payoff(page, "Citizens")).toBeVisible();
  await expect(payoff(page, "Citizens")).not.toBeChecked();
  await expect(totals(page)).toContainText("$623,328");
  await expect(totals(page)).toContainText("1.19x");
  await checkEarnings(true);
  await excludeLine(false);
  await assertWorking();
  await page.getByLabel("Month 1 funding date").fill("2027-01-15");
  await expect(region(page, "Coverage plan")).toContainText("Unsaved changes");
  await expect(save).toBeDisabled();

  await tab(page, "Statements and bank").click();
  const strip = region(page, "Debt coverage and financial review");
  await expect(strip.locator('[data-metric="debt_service"]')).toContainText("$593,328");
  await expect(strip.locator('[data-metric="dscr"]')).toContainText("1.25x");
  await expect(strip.locator('[data-metric="free_cash_flow"]')).toContainText("$148,332");
  await expect(strip.locator('[data-metric="ebitda"]')).toContainText("$741,660");
  // The filed schedule now matches the preview. A refetch keeps the plan edit and unlocks save.
  filed = true;
  await page.getByRole("button", { name: "Refresh the figures", exact: true }).click();
  await tab(page, "Coverage plan").click();
  await expect(page.getByLabel("Month 1 funding date")).toHaveValue("2027-01-15");
  await assertWorking();
  await expect(banner).toHaveCount(0);
  await expect(save).toBeEnabled();
  await tab(page, "Earnings plan").click();
  await expect(editor).not.toContainText("Working debt schedule");
  await expect(note).toHaveValue("Check the payroll estimate.");
  await expect(saveVersion).toBeEnabled();
  await expect(requestPlan).toBeEnabled();
  expect(actions).toEqual(["mark_paid_off", "restore", "delete"]);
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("the debt schedule switches between financing and live payoff math with totals above it", async ({ page }, info) => {
  const api = emptyPlan(programCatalog());
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const financing = region(page, "Financing in this plan");
  const builder = schedule(page).getByRole("group", { name: "New loan from selected debts" });
  const preview = whatIf(page);
  const debtsTable = table(page, "Debt schedule");
  const desktop = page.viewportSize()!.width >= 1280;
  const north = payoff(page, "Northline Advance"), harbor = payoff(page, "Harbor Equipment");
  const viewFinancing = schedule(page).getByRole("button", { name: "View financing", exact: true });
  const assertAlongside = async (panel: typeof financing) => {
    await expect(panel).toBeVisible();
    if (!desktop) return;
    const left = (await debtsTable.boundingBox())!;
    const right = (await panel.boundingBox())!;
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width - 1);
    expect(right.y).toBeLessThan(left.y + left.height);
    expect(right.y + right.height).toBeGreaterThan(left.y);
  };

  await expect(addLoan(page)).toBeEnabled();
  await expect(totals(page)).toBeVisible();
  await expect(table(page, "Plan comparison")).toBeHidden();
  await totals(page).evaluate(el => el.scrollIntoView({ block: "start" }));
  const summary = (await totals(page).boundingBox())!;
  expect(summary.y + summary.height).toBeLessThanOrEqual((await debtsTable.boundingBox())!.y + 1);
  await assertAlongside(financing);
  await expect(preview).toBeHidden();
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("financials-schedule-idle.png") });

  const actions = ["Tick all", "Untick all", "Edit debt schedule", "Balance dates", "Print debt schedule"];
  const trigger = scheduleActions(page);
  const menu = scheduleMenu(page);
  for (const name of actions) await expect(schedule(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  await trigger.press("Enter");
  await expect(menu.getByRole("menuitem")).toHaveText(actions);
  await expect(menu.getByRole("menuitem", { name: "Tick all", exact: true })).toBeFocused();
  await expect(menu.getByRole("menuitem", { name: "Untick all" })).toBeDisabled();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Edit debt schedule" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await north.press("Space");
  await expect(north).toBeChecked();
  await expect(financing).toBeHidden();
  await assertAlongside(builder);
  if (desktop) {
    await expect(north).toBeInViewport();
    await expect(preview.getByText("Cash freed per month")).toBeInViewport();
  }
  await page.screenshot({ path: info.outputPath("financials-schedule-preview.png") });
  const term = preview.getByLabel("Term, months", { exact: true });
  await term.fill("20");
  await preview.getByLabel("Annual rate, %", { exact: true }).fill("0");
  await expect(preview).toContainText("+$800.00");
  await viewFinancing.click();
  await expect(preview).toBeHidden();
  await expect(financing).toBeVisible();
  await expect(north).toBeChecked();
  await schedule(page).getByRole("button", { name: "Back to preview", exact: true }).click();
  await expect(term).toHaveValue("20");
  await viewFinancing.click();
  await harbor.check();
  await expect(preview).toContainText("+$1,350.00");
  await expect(financing).toBeHidden();
  await harbor.uncheck();
  await expect(preview).toContainText("+$800.00");
  await north.uncheck();
  await expect(preview).toBeHidden();
  await assertAlongside(financing);
  await expect(addLoan(page)).toBeEnabled();
  await assertWidth(page);
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("a long schedule keeps the last debt and the cash change visible together", async ({ page }, info) => {
  const api = emptyPlan([]);
  const data = cockpit();
  data.debt.obligations = Array.from({ length: 10 }, (_, index) => ({
    ...data.debt.obligations[index % 2],
    id: "row:94000000-0000-4000-8000-" + String(index + 1).padStart(12, "0"),
    lender: "Demo lender " + (index + 1), monthly: 200, payoff_requires_review: index === 0,
  }));
  data.coverage.debt_rows = data.debt.schedule.rows = data.debt.obligations.length;
  const f = await fixture(page, { financialTab: "coverage", mock: (url, request) =>
    url.endsWith("/financial-cockpit") && request.method() === "GET" ? { body: data } : api.mock(url, request) });
  await region(page, "Coverage plan").evaluate(el => el.scrollIntoView({ block: "start" }));
  await payoff(page, "Demo lender 1").check();
  const last = payoff(page, "Demo lender 10");
  await last.check();
  await expect(last).toBeInViewport();
  await expect(whatIf(page).getByText("Cash freed per month")).toBeInViewport();
  await expect(whatIf(page).getByLabel("Loan amount, $", { exact: true })).toHaveValue("13250");
  await expect(createLoan(page)).toBeDisabled();
  await expect(schedule(page)).toContainText("1 payoff needs review");
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("coverage-long-schedule.png") });
  await last.uncheck();
  await expect(whatIf(page).getByLabel("Loan amount, $", { exact: true })).toHaveValue("8250");
  await expect(whatIf(page).getByText("Cash freed per month")).toBeInViewport();
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("clicking a debt row previews financing even without eligible programs and leaves file edits separate", async ({ page }, info) => {
  const api = emptyPlan([]);
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const north = debtRow(page, "Northline Advance");
  const monthly = north.getByRole("cell", { name: /\$1,200/ });
  const check = payoff(page, "Northline Advance");
  await monthly.click();
  await expect(check).toBeChecked();
  const preview = whatIf(page);
  const principal = preview.getByLabel("Loan amount, $", { exact: true });
  await expect(principal).toHaveValue("8000");
  await monthly.click();
  await expect(check).not.toBeChecked();
  await expect(preview).toHaveCount(0);

  // The row is clickable, but the existing file editors and assignment dropdown own their clicks.
  for (const [amount, name] of [["$8,250", "Edit balance"], ["$8,000", "Closing payoff"]] as const) {
    await north.getByRole("button", { name: amount, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: name + " — Northline Advance" });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(check).not.toBeChecked();
  }
  await north.getByRole("combobox").click();
  await page.keyboard.press("Escape");
  await expect(check).not.toBeChecked();
  await north.getByRole("rowheader").locator("label").click();
  await expect(check).toBeChecked();
  await debtRow(page, "Harbor Equipment").getByRole("cell", { name: /\$800/ }).click();
  await expect(principal).toHaveValue("13000");
  await north.getByRole("button", { name: /Preview loan/ }).click();
  await expect(preview).toBeInViewport();
  await expect(check).toBeChecked();
  await expect(createLoan(page)).toBeDisabled();
  await principal.fill("12000");
  await preview.getByLabel("Term, months", { exact: true }).fill("12");
  await preview.getByLabel("Annual rate, %", { exact: true }).fill("0");
  await expect(preview).toContainText("$1,000.00");
  await expect(preview).toContainText("$12,000.00");
  await expect(preview).toContainText("4.00x");
  await preview.getByLabel("Annual EBITDA, $", { exact: true }).fill("36000");
  await expect(preview).toContainText("3.00x");
  await assertWidth(page);
  await schedule(page).screenshot({ path: info.outputPath("debt-row-preview.png") });
  await preview.getByRole("button", { name: "Reset example" }).click();
  await expect(principal).toHaveValue("13000");
  await expect(preview.getByLabel("Annual EBITDA, $", { exact: true })).toHaveValue("48000");
  await preview.getByRole("button", { name: "36 mo", exact: true }).click();
  await expect(preview.getByLabel("Term, months", { exact: true })).toHaveValue("36");
  await preview.evaluate(element => element.scrollIntoView({ block: "center" }));
  await preview.screenshot({ path: info.outputPath("financing-what-if.png") });
  await principal.fill("120000");
  await expect(preview).toContainText("Cash freed per month-$");
  await preview.getByLabel("Term, months", { exact: true }).fill("0");
  await expect(preview).toContainText("Enter a whole number of months");
  await expect(preview).not.toContainText("Cash freed per month-$");
  await expect(terms(page)).toHaveCount(0);
  await expect(region(page, "Coverage plan").getByRole("button", { name: "Save plan" })).toBeDisabled();
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("ticking debts first builds one program loan from the payoffs and preserves assignments after reload", async ({ page }, info) => {
  const api = emptyPlan(programCatalog());
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const north = payoff(page, "Northline Advance"), harbor = payoff(page, "Harbor Equipment");
  await north.check();
  await expect(harbor).not.toBeChecked();
  await selectScheduleAction(page, "Tick all");
  await expect(harbor).toBeChecked();
  await selectScheduleAction(page, "Untick all");
  await expect(north).not.toBeChecked();
  await expect(harbor).not.toBeChecked();
  await north.check();
  await harbor.check();
  await expect(schedule(page)).toContainText("$13,000");
  await expect(schedule(page)).toContainText("$2,000");
  await expect(terms(page)).toHaveCount(0);
  await assertWidth(page);
  await schedule(page).screenshot({ path: info.outputPath("financials-ticked-debts.png") });
  // Only the selected debts carry into the program. Trial numbers never replace its terms.
  await whatIf(page).getByLabel("Loan amount, $", { exact: true }).fill("18000");
  await whatIf(page).getByLabel("Annual rate, %", { exact: true }).fill("0");
  const menu = await openPrograms(page, "Create loan");
  await menu.getByRole("menuitem", { name: /Demo term loan/ }).click();
  await expect(selector(page, "A · Demo term loan")).toBeChecked();
  await expect(terms(page).getByRole("button", { name: "Built from payoffs and funds" })).toHaveAttribute("aria-pressed", "true");
  await expect(terms(page)).toContainText("Total loan amount$13,000.00");
  await expect(terms(page).getByLabel("Rate, % a year")).toHaveValue("9");
  await expect(terms(page).getByLabel("Funds to the business, $", { exact: true })).toHaveValue("0");
  await expect(planHeader(page)).toContainText("2 of 2 debts paid off");
  await harbor.uncheck();
  await expect(terms(page)).toContainText("Total loan amount$8,000.00");
  await schedule(page).getByRole("combobox", { name: "Assign new ticks to" }).selectOption({ label: "A · Demo term loan" });
  await harbor.check();
  await expect(terms(page)).toContainText("Total loan amount$13,000.00");
  await assertWidth(page);
  const impact = region(page, "First-year impact");
  await impact.evaluate(element => element.scrollIntoView({ block: "center" }));
  const size = await impact.evaluate(element => ({ height: element.clientHeight, content: element.scrollHeight }));
  expect(size.height).toBeGreaterThan(90);
  expect(size.content).toBeLessThanOrEqual(size.height + 1);
  await impact.screenshot({ path: info.outputPath("financials-payoff-impact.png") });
  await impact.getByRole("button", { name: "View monthly cash flow" }).click();
  await expect(region(page, "Monthly cash flow")).toContainText("+$1,586.60");
  await page.getByRole("group", { name: "Coverage plan views" }).getByRole("button", { name: "Refinance plan" }).click();
  expect(api.saves).toHaveLength(0);
  await region(page, "Coverage plan").getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(table(page, "Loans on the file")).toContainText("terms v1");
  expect(api.saves).toHaveLength(1);
  expect(api.saves[0].plan.loans).toEqual([expect.objectContaining({
    included: true, program_key: "term", amount_mode: "built", funds: 0, debt_ids: debts.map(d => d.id),
  })]);
  const loan = api.saves[0].plan.loans[0];
  await assertRuntimeErrors(f.errors.splice(0));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(terms(page)).toContainText("Total loan amount$13,000.00");
  for (const debt of debts) {
    await expect(payoff(page, debt.lender)).toBeChecked();
    await expect(schedule(page).getByLabel("Paid off by for " + debt.lender)).toHaveValue(loan.id);
  }
  expect(api.saves).toHaveLength(1);
  expect(api.batches).toHaveLength(0);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("starting another loan from unassigned debts keeps existing payoffs in place", async ({ page }) => {
  const api = financingApi(programCatalog());
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  await payoff(page, "Harbor Equipment").uncheck();
  await expect(schedule(page).getByRole("combobox", { name: "Assign new ticks to" }).locator("option:checked")).toHaveText("New loan");
  await debtRow(page, "Harbor Equipment").getByRole("cell", { name: /\$800/ }).click();
  await expect(whatIf(page).getByLabel("Loan amount, $", { exact: true })).toHaveValue("5000");
  await selectScheduleAction(page, "Untick all");
  await expect(payoff(page, "Northline Advance")).toBeChecked();
  await expect(payoff(page, "Harbor Equipment")).not.toBeChecked();
  await selectScheduleAction(page, "Tick all");
  const menu = await openPrograms(page, "Create loan");
  await menu.getByRole("menuitem", { name: /Demo term loan/ }).click();
  await expect(terms(page)).toContainText("Total loan amount$5,000.00");
  await expect(selector(page, "D · Demo term loan")).not.toBeChecked();
  await expect(selector(page, "A · Bridge")).toBeChecked();
  await expect(selector(page, "B · Equipment")).toBeChecked();
  await expect(schedule(page).getByLabel("Paid off by for Northline Advance")).toHaveValue(A);
  await expect(payoff(page, "Harbor Equipment")).not.toBeChecked();
  await expect(region(page, "Coverage plan").getByRole("button", { name: "Save plan" })).toBeEnabled();
  expect(api.saves).toHaveLength(0);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("an empty eligible catalog still permits payoff selection and points to Settings without a private fallback", async ({ page }, info) => {
  const catalog = programCatalog().filter(row => row.program_key === "partial");
  const api = emptyPlan(catalog);
  const data = cockpit();
  data.debt.obligations[0].payoff_requires_review = true;
  const f = await fixture(page, { financialTab: "coverage", mock: (url, request) =>
    url.endsWith("/financial-cockpit") && request.method() === "GET" ? { body: data } : api.mock(url, request) });
  await expect(addLoan(page)).toBeDisabled();
  await payoff(page, "Northline Advance").check();
  await payoff(page, "Harbor Equipment").check();
  await expect(schedule(page)).toContainText("1 payoff needs review");
  await expect(whatIf(page).getByLabel("Loan amount, $", { exact: true })).toHaveValue("13250");
  await expect(schedule(page)).not.toContainText("$13,000");
  await expect(schedule(page)).toContainText("Settings");
  await expect(addLoan(page)).toBeHidden();
  await expect(createLoan(page)).toBeDisabled();
  await schedule(page).screenshot({ path: info.outputPath("financials-settings-pending.png") });
  await expect(payoff(page, "Northline Advance")).toBeChecked();
  await expect(terms(page)).toHaveCount(0);
  await assertWidth(page);
  await expect(region(page, "Coverage plan").getByRole("button", { name: "Save plan" })).toBeDisabled();
  await tab(page, "Overview").click();
  await expect(region(page, "Loans on this file").getByRole("button", { name: "Add loan" })).toBeDisabled();
  await tab(page, "Coverage plan").click();
  await expect(payoff(page, "Northline Advance")).toBeChecked();
  catalog.push(...programCatalog());
  await schedule(page).getByRole("button", { name: "Refresh programs" }).click();
  await expect(createLoan(page)).toBeEnabled();
  await expect(payoff(page, "Northline Advance")).toBeChecked();
  await region(page, "Coverage plan").getByRole("button", { name: "Discard changes" }).click();
  await expect(payoff(page, "Northline Advance")).not.toBeChecked();
  await expect(createLoan(page)).toHaveCount(0);
  expect(api.saves).toHaveLength(0);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("ticking for a new loan leaves funded payoffs locked and permits assignment back to an editable loan", async ({ page }) => {
  const api = financingApi();
  api.state.decisions[A].closing = "funded";
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const north = payoff(page, "Northline Advance");
  const harbor = payoff(page, "Harbor Equipment");
  await expect(north).toBeDisabled();
  await expect(schedule(page).getByLabel("Paid off by for Northline Advance")).toBeDisabled();
  await debtRow(page, "Northline Advance").getByRole("cell", { name: /\$1,200/ }).click();
  await expect(north).toBeChecked();
  await expect(whatIf(page)).toHaveCount(0);
  await selectScheduleAction(page, "Untick all");
  await expect(north).toBeChecked();
  await expect(harbor).not.toBeChecked();
  const destination = schedule(page).getByRole("combobox", { name: "Assign new ticks to" });
  await destination.selectOption({ label: "New loan" });
  await schedule(page).getByRole("rowheader", { name: /Harbor Equipment/ }).locator("label").click();
  await expect(harbor).toBeChecked();
  await expect(createLoan(page)).toBeDisabled();
  await expect(schedule(page).getByRole("group", { name: "New loan from selected debts" })).toContainText("$5,000.00");
  await destination.selectOption(B);
  await expect(createLoan(page)).toHaveCount(0);
  await expect(schedule(page).getByLabel("Paid off by for Harbor Equipment")).toHaveValue(B);
  await expect(north).toBeChecked();
  await expect(north).toBeDisabled();
  expect(api.saves).toHaveLength(0);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("earnings changes update EBITDA and coverage independently of payments saved", async ({ page }, info) => {
  const api = financingApi();
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const views = page.getByRole("group", { name: "Coverage plan views" });
  const impact = region(page, "First-year impact");
  const ebitda = impact.getByRole("group", { name: "Annual EBITDA" });
  await expect(ebitda).toContainText("No change");
  await views.getByRole("button", { name: "Adjustments" }).click();
  await page.getByLabel("Add-back", { exact: true }).fill("One-time repair");
  await page.getByLabel("Amount a year, $").fill("12000");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await views.getByRole("button", { name: "Financial impact" }).click();
  await expect(ebitda).toContainText("+$12,000");
  await expect(ebitda).toContainText("$48,000");
  await expect(ebitda).toContainText("$60,000");
  await expect(impact).toContainText("+$750");
  await expect(impact).toContainText("+$9,000");
  const coverage = impact.getByRole("group", { name: "Coverage (DSCR)" });
  await expect(coverage).toContainText("2.00x");
  await expect(coverage).toContainText("4.00x");
  await impact.evaluate(element => element.scrollIntoView({ block: "center" }));
  await impact.screenshot({ path: info.outputPath("financials-adjusted-earnings.png") });
  await region(page, "Coverage plan").getByRole("button", { name: "Discard changes" }).click();
  await expect(ebitda).toContainText("No change");
  await expect(coverage).toContainText("3.20x");
  expect(api.saves).toHaveLength(0);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("the file opens straight into earnings and keeps review notes when switching tabs", async ({ page }, info) => {
  const api = financingApi();
  const f = await fixture(page, { financialTab: "coverage", staffRole: "loan_exec", mock: (url, request) =>
    url.endsWith("/operating-plan/v2") && request.method() === "GET" ? { body: referenceWorkspace() } : api.mock(url, request) });
  await tab(page, "Earnings plan").click();
  const editor = page.locator('[data-earnings-plan="staff"]');
  await expect(editor).toBeVisible();
  await expect(planHeader(page)).toBeHidden();
  await editor.getByRole("button", { name: /Changes and review/ }).click();
  await editor.getByLabel("Review a change", { exact: true }).selectOption("l:sal");
  const salary = editor.locator('[data-review="l:sal"]');
  await expect(salary.getByRole("button", { name: "Close review" })).toBeFocused();
  await salary.getByLabel("Review reason").fill("Review the updated offer letter.");
  await expect(salary.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  expect(await editor.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  if (page.viewportSize()!.width >= 1280) {
    const live = editor.getByRole("complementary", { name: "Live metrics" });
    await expect(live).toBeInViewport({ ratio: 0.9 });
    await expect(live.getByText("Live impact", { exact: true })).toBeInViewport();
  }
  await page.screenshot({ path: info.outputPath("financials-inline-review.png") });
  await tab(page, "Coverage plan").click();
  await expect(planHeader(page)).toBeVisible();
  await tab(page, "Earnings plan").click();
  await expect(salary.getByLabel("Review reason")).toHaveValue("Review the updated offer letter.");
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("a standalone proposal opens the underwriting draft without changing official terms", async ({ page }) => {
  const api = financingApi();
  api.state.plan!.loans.forEach(row => { row.included = row.id === C; });
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  await expect(selector(page, "C · Consolidation")).toBeChecked();
  await tab(page, "Earnings plan").click();
  await expect(page.locator("#financials-workspace-panel-earnings")).toBeVisible();
  await tab(page, "Coverage plan").click();
  await page.getByRole("group", { name: "Coverage plan views" }).getByRole("button", { name: "Adjustments" }).click();
  await page.getByLabel("Documented EBITDA override, $ a year").fill("-5000");
  await expect(planHeader(page)).toContainText("-$5,000");
  await region(page, "Coverage plan").getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("group", { name: "Coverage plan views" }).getByRole("button", { name: "Refinance plan" }).click();
  await terms(page).getByRole("button", { name: "Review in underwriting" }).click();
  const draft = region(page, "New loan terms");
  await expect(draft).toBeVisible();
  await expect(draft.getByLabel("New loan rate percent")).toHaveValue("0");
  await expect(draft.getByLabel("New loan term in months")).toHaveValue("24");
  await expect(draft.getByLabel("New loan amount", { exact: true })).toHaveValue(/36,?000/);
  expect(f.writes).toEqual([]);
  expect(api.saves).toHaveLength(0);
  await assertRuntimeErrors(f.errors);
});

test("funded loans on one file link to the correct servicing records and stay separate from proposals", async ({ page }, info) => {
  const api = financingApi();
  const [bridge, equipment, consolidation] = api.state.plan!.loans;
  Object.assign(bridge, { rate_pct: 12, term_months: 18 });
  Object.assign(equipment, { rate_pct: 9.5, term_months: 36 });
  Object.assign(consolidation, { rate_pct: 11, term_months: 36 });
  api.state.servicing = [
    { id: "98000000-0000-4000-8000-000000000001", name: "Prior equipment loan", principal: 21500, closed_on: "2025-02-20", status: "current" },
    { id: "98000000-0000-4000-8000-000000000002", name: "First advance", principal: 14500, closed_on: "2025-06-15", status: "paid_off" },
  ];
  const f = await fixture(page, { financialTab: "overview", mock: api.mock });
  const servicing = table(page, "Funded loans");
  for (const loan of api.state.servicing) {
    const row = servicing.getByRole("row").filter({ hasText: loan.name });
    await expect(row.getByRole("link", { name: "Loan and payments" })).toHaveAttribute("href", "/loans/servicing/" + loan.id);
    await expect(table(page, "Loans on the file")).not.toContainText(loan.name);
  }
  await tab(page, "Coverage plan").click();
  await expect(table(page, "Loans on the file")).toContainText("9.5%");
  await expect(servicing).toHaveCount(0);
  await assertWidth(page);
  await page.getByRole("tablist", { name: "Financials views" }).evaluate(el => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: info.outputPath("multi-loan-coverage.png") });
  await tab(page, "Decision & closing").click();
  await expect(servicing.getByRole("link")).toHaveCount(2);
  await table(page, "Loan approvals").evaluate(el => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("multi-loan-decisions.png") });
  const conditions = region(page, "Lender conditions");
  await conditions.getByLabel("Add a condition").fill("Confirm payoff letter");
  await conditions.getByRole("button", { name: "Add", exact: true }).click();
  const condition = conditions.getByLabel("Confirm payoff letter");
  await condition.check();
  const approvals = table(page, "Loan approvals");
  await approvals.getByRole("button", { name: "B · Equipment" }).click();
  await expect(condition).toHaveCount(0);
  await approvals.getByRole("button", { name: "A · Bridge" }).click();
  await expect(condition).toBeChecked();
  await page.getByRole("button", { name: "Save loan details" }).click();
  const review = page.getByRole("dialog", { name: "Review loan records" });
  await review.getByRole("button", { name: "Save records" }).click();
  await expect(review).toBeHidden();
  expect(api.batches[0].updates).toEqual([expect.objectContaining({
    loan_id: A, decision: expect.objectContaining({ conditions: [{ label: "Confirm payoff letter", cleared: true }] }),
  })]);
  expect(api.state.decisions[B].conditions).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("each saved loan opens its own terms and decision history", async ({ page }) => {
  const api = financingApi();
  const f = await fixture(page, { financialTab: "decision", mock: (url, request) => {
    if (url.startsWith(path + "/loans/") && url.endsWith("/history")) {
      const row = api.state.plan!.loans.find(item => url.includes(item.id))!;
      return { body: { profile_id: WORKSPACE_PROFILE, loan_id: row.id, entries: [{
        loan: row, version: api.state.versions[row.id], recorded_at: api.state.updated_at, revision: api.state.revision,
        decision: { ...api.state.decisions[row.id], note: "Saved decision for " + row.name },
      }] } };
    }
    return api.mock(url, request);
  } });
  await page.getByText("Terms and decision history · A · Bridge").click();
  await expect(table(page,"Loan history")).toContainText("Saved decision for Bridge");
  await table(page,"Loan approvals").getByRole("button", { name: "B · Equipment" }).click();
  await page.getByText("Terms and decision history · B · Equipment").click();
  await expect(table(page,"Loan history")).toContainText("Saved decision for Equipment");
  await expect(table(page,"Loan history")).not.toContainText("Saved decision for Bridge");
  await assertRuntimeErrors(f.errors);
});

test("UCC tracking from a debt row preselects the debt without assigning a payoff", async ({ page }) => {
  const api = emptyPlan(programCatalog());
  const links = syntheticLinks(A, debts[0].id, debts[0].lender);
  links.record.debts[0].planned_payoff = false;
  const f = await fixture(page, { financialTab: "coverage", mock: (url, request) =>
    url.includes("/middesk/production/ucc-tracking")
      ? links.tracking(request.method(), url, request.postDataJSON()) : api.mock(url, request) });
  const row = payoff(page, debts[0].lender);
  await expect(row).not.toBeChecked();
  await schedule(page).getByRole("button", { name: "Link UCC for Northline Advance" }).click();
  const picker = page.getByRole("dialog", { name: "Choose a UCC filing" });
  await picker.getByRole("button", { name: /SYNTH-UCC-569/ }).click();
  const editor = page.getByRole("dialog", { name: "Review UCC filing" });
  await expect(editor.getByRole("checkbox", { name: /Northline Advance/ })).toBeChecked();
  await editor.getByLabel("Release tracking").selectOption("requested");
  await editor.getByRole("button", { name: "Save UCC review" }).click();
  await expect(schedule(page).getByRole("button", { name: "1 UCC · Release requested for Northline Advance" })).toBeVisible();
  await expect(row).not.toBeChecked();
  expect(links.writes).toHaveLength(1);
  expect(links.writes[0].debt_ids).toEqual([debts[0].id]);
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("program UCC settings follow the selected loan in the coverage plan", async ({ page }) => {
  const api = emptyPlan(programCatalog());
  api.state.new_loan_ucc_by_program = { term: true, indexed: false };
  const f = await fixture(page, { financialTab: "coverage", mock: api.mock });
  const menu = await openPrograms(page, "Add loan");
  await expect(menu.getByRole("menuitem", { name: /Indexed working capital/ })).toContainText("No new UCC planned");
  const add = menu.getByRole("menuitem", { name: /Demo term loan/ });
  await expect(add).toContainText("New UCC planned");
  await add.click();
  await expect(planHeader(page)).toContainText("1 new UCC filing planned");
  await expect(terms(page)).toContainText("New UCC planned");
  await terms(page).getByRole("combobox", { name: "Program", exact: true }).selectOption("indexed");
  await expect(planHeader(page)).toContainText("0 new UCC filings planned");
  await expect(terms(page)).toContainText("No new UCC planned");
  await terms(page).getByRole("button", { name: "Closing and schedule" }).click();
  await terms(page).getByLabel("Blanket UCC lien").check();
  await expect(terms(page)).toContainText("Confirm whether a new filing is needed");
  await assertWidth(page);
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});
