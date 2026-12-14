import { expect, test, type Page, type Request } from "@playwright/test";
import type { FinancingDecisionWrite, FinancingLoan, FinancingPlan, FinancingRecord } from "../src/lib/financingPlan";
import { initialDecision } from "../src/lib/loanApprovals";
import { WORKSPACE_PROFILE } from "./fixtures/fileWorkspaceNavigation";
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
function financingApi() {
  const state = record();
  const saves: { expected_revision: number; plan: FinancingPlan }[] = [];
  const batches: { expected_revision: number; updates: FinancingDecisionWrite[] }[] = [];
  const conflict = { status: 409, body: { detail: "The saved financing plan changed." } };
  function mock(url: string, request: Request) {
    if (request.method() === "GET") {
      if (url.endsWith("/financial-cockpit")) return { body: cockpit() };
      if (url === "/public/funding-programs") return { body: [] };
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

const table = (page: Page, name: string) => page.getByRole("table", { name, exact: true });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Financials views" }).getByRole("tab", { name, exact: true });
const terms = (page: Page) => region(page, "Loan terms");
const selector = (page: Page, name: string) => table(page, "Loans on the file").getByRole("checkbox", { name: "Include " + name, exact: true });
const editLoan = (page: Page, name: string) => table(page, "Loans on the file").getByRole("button", { name, exact: true }).click();
const amount = (page: Page) => terms(page).getByLabel("Loan amount, $", { exact: true });
const planHeader = (page: Page) => region(page, "Plan at a glance");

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
  await assertWidth(page);
  await region(page, "Financing in this plan").evaluate(element => element.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("financials-linked-loans.png"), fullPage: true });

  await c.check();
  await expect(a).not.toBeChecked();
  await expect(b).not.toBeChecked();
  await expect(planHeader(page)).toContainText("$6,000 freed in the first year");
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
  await assertWidth(page);
  await page.screenshot({ path: info.outputPath("financials-takeout-impact.png"), fullPage: true });
  expect(api.saves).toEqual([]);
  expect(f.writes).toEqual([]);
  await assertRuntimeErrors(f.errors);
});

test("add private and program loans, link, discard, and resolve a conflicting revision", async ({ page }) => {
  const api = financingApi();
  api.state.plan = { ...api.state.plan!, loans: [] };
  api.state.decisions = {};
  api.state.versions = {};
  const f = await fixture(page, { financialTab: "coverage", mock: (url, request) => {
    if (url === "/public/funding-programs") return { body: [{ name: "Demo term loan", program_key: "term", commercial_terms: {
      status: "published", minimum_amount: 5000, maximum_amount: 50000, maximum_term_months: 36, minimum_pricing: 9, maximum_pricing: 15, pricing_basis: "interest_rate",
    } }] };
    return api.mock(url, request);
  } });
  const add = region(page, "Financing in this plan").getByRole("button", { name: "Add loan" });
  const save = region(page, "Coverage plan").getByRole("button", { name: "Save plan" });
  await add.click();
  await page.getByRole("menuitem", { name: /private terms/ }).click();
  await terms(page).getByLabel("Loan name").fill("Working capital");
  await amount(page).fill("12000");
  await terms(page).getByRole("button", { name: "Yes", exact: true }).click();
  await add.click();
  await page.getByRole("menuitem", { name: /Demo term loan/ }).click();
  await expect(terms(page).getByLabel("Rate, % a year")).toHaveValue("9");
  await amount(page).fill("24000");
  await terms(page).getByRole("button", { name: "Yes", exact: true }).click();
  await terms(page).getByLabel("Link A · Working capital").check();
  await selector(page, "B · Demo term loan").check();
  await expect(planHeader(page)).toContainText("A · Working capital + B · Demo term loan");
  await save.click();
  await expect(table(page, "Loans on the file")).toContainText("terms v1");
  const [a,b] = api.state.plan.loans;
  expect(a.linked_ids).toEqual([b.id]);
  expect(b.linked_ids).toEqual([a.id]);
  await amount(page).fill("30000");
  await tab(page, "Statements and bank").click();
  await expect(region(page, "Tax returns")).toBeVisible();
  await tab(page, "Coverage plan").click();
  await expect(amount(page)).toHaveValue("30000");
  api.state.revision++;
  api.state.plan.loans[1].amount = 25500;
  await save.click();
  await expect(page.getByText(/newer revision was saved elsewhere/)).toBeVisible();
  await expect(amount(page)).toHaveValue("30000");
  await region(page, "Coverage plan").getByRole("button", { name: "Discard changes" }).click();
  await expect(amount(page)).toHaveValue("25500");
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
