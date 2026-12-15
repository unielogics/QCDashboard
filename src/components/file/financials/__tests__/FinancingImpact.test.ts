import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CockpitAccount, CockpitMonth, Obligation } from "@/lib/financialCockpit";
import type { FinancingLoan, FinancingPlan } from "@/lib/financingPlan";
import { projectFinancing } from "@/lib/financingProjection";
import { FinancingImpact, financingReplay, FinancingSnapshot, PlanComparison } from "../FinancingImpact";

const loan: FinancingLoan = {
  id: "option", name: "Term loan", funder: "", program_key: null, included: true, amount_mode: "typed",
  amount: 12_000, funds: 0, fee_pct: 0, closing_costs: 0, reserve_pct: 0, fee_basis: "loan", rate_pct: 0,
  term_months: 12, io_months: 0, extra_monthly: 0, structure: "amortizing", frequency: "monthly",
  start_month: 1, takeout_id: null, stackable: false, linked_ids: [], debt_ids: ["debt"], collateral: [],
};
const plan: FinancingPlan = { loans: [loan], basis: "working", funding_date: null, add_backs: [], income_override: null, override_note: "" };
const debts = [{ id: "debt", lender: "First", in_debt_service: true, monthly: 1_500, payoff: 8_000 }] as Obligation[];
const projection = projectFinancing(plan, debts, 1_500, 24_000, 12_000);
const base = { debts, plan, projection };
const earnings = { documented: 12_000, working: 24_000, reviewed: null };
const impactProps = { ...base, saved: projection, savedPlan: plan, documented: 12_000, earnings, months: [] };
const month = (m: number, overrides: Partial<CockpitMonth> = {}) => ({
  month: `2026-${String(m).padStart(2, "0")}`, accounts: ["Checking"], accepted: true, net: -200, ending_balance: 500,
  low_balance: -10_000, ...overrides,
} as CockpitMonth);

describe("first-year refinancing impact", () => {
  it("compares actual earnings before the plan with the selected basis after the plan", () => {
    const html = renderToStaticMarkup(createElement(FinancingSnapshot, impactProps));
    expect(html).toContain("+$500");
    expect(html).toContain("+$6,000");
    expect(html).toContain("+$12,000");
    expect(html).toContain("working earnings plan");
    expect(html).toContain("0.67x");
    expect(html).toContain("2.00x");
    expect(html).toContain("+1.33x");
    // The projection's phase-by-phase ratio uses the selected income on both sides.
    expect(projection.today.coverage).toBeCloseTo(1.33);
  });

  it("includes the maturity balloon in annual averages and exposes individual month payments", () => {
    const balloon = { ...plan, loans: [{ ...loan, structure: "interest_only" as const, rate_pct: 12 }] };
    const priced = projectFinancing(balloon, debts, 1_500, 24_000, 12_000);
    const html = renderToStaticMarkup(createElement(FinancingImpact, { ...impactProps, projection: priced, plan: balloon }));
    expect(html).toContain("+$380");
    expect(html).toContain("+$4,560");
    expect(html.match(/type="radio"/g)).toHaveLength(12);
    expect(html).toContain('aria-label="Month 1 payments"');
    expect(html).toContain("+$1,380");
    expect(html).toContain("-$1,500");
    expect(html).toContain("+$120");
    expect(priced.months[11].freed).toBe(-10_620);
  });

  it("keeps higher payments distinct from earnings changes and draws across zero", () => {
    const override = { ...plan, income_override: -6_000, basis: "documented" as const,
      add_backs: [{ label: "One time cost", amount: 3_000 }], loans: [{ ...loan, amount: 24_000 }] };
    const priced = projectFinancing(override, debts, 1_500, -3_000, -6_000);
    const html = renderToStaticMarkup(createElement(FinancingSnapshot, {
      ...impactProps, projection: priced, plan: override, earnings: { ...earnings, documented: -3_000 },
    }));
    expect(html).toContain("Cash flow reduction");
    expect(html).toContain("-$500");
    expect(html).toContain("-$6,000");
    expect(html).toContain("staff override + add-backs");
    expect(html).toContain("-$15,000");
    expect(html).toContain("use the yearly shortfall");
    expect(html).toContain("left:20%;width:80%");
    expect(html).toContain("left:0%;width:20%");
    expect(html).not.toMatch(/(?:width|height):-/);
  });

  it("distinguishes a confirmed zero baseline from unconfirmed figures without changing EBITDA", () => {
    const standalone = { ...plan, basis: "documented" as const, loans: [{ ...loan, debt_ids: [] }] };
    const priced = projectFinancing(standalone, [], 0, 12_000, 12_000);
    const html = renderToStaticMarkup(createElement(FinancingSnapshot, {
      ...impactProps, plan: standalone, projection: priced,
    }));
    expect(html).toContain("-$1,000");
    expect(html).toContain("Refinancing alone leaves EBITDA unchanged.");
    expect(html).toContain("No change");
    expect(html).toContain("1.00x");
    expect(html).not.toMatch(/0\.00x|Confirm current debt payments/);
  });

  it("does not turn missing cash flow or coverage into zero savings", () => {
    const unknown = projectFinancing(plan, debts, null, null, null);
    const props = { ...impactProps, projection: unknown, documented: null,
      earnings: { documented: null, working: null, reviewed: null } };
    const html = renderToStaticMarkup(createElement(FinancingSnapshot, props));
    expect(html).toContain("Confirm current debt payments.");
    expect(html).toContain("Confirm earnings");
    expect(html).not.toMatch(/NaN|Infinity|\$0|0\.00x|No change/);
    expect(renderToStaticMarkup(createElement(FinancingImpact, props))).not.toContain('type="radio"');
  });
});

describe("financing cash-flow replay", () => {
  it("adds the actual first six plan changes to the last six accepted calendar months", () => {
    const months = [month(8, { accepted: false }), ...[7, 6, 5, 4, 3, 2, 1].map(m => month(m))];
    const result = financingReplay({ ...base, months });
    expect(result.rows).toHaveLength(6);
    expect(result.rows[0]).toMatchObject({ month: "2026-02", netAfter: 300, endingAfter: 1_000 });
    expect(result.rows[5]).toMatchObject({ month: "2026-07", netAfter: 300, endingAfter: 3_500, cumulative: 3_000 });
    expect(result.rows[5]).not.toHaveProperty("low_balance");
  });

  it("resets after a gap or changed account selection and keeps unavailable balances blank", () => {
    const months = [month(1), month(3), month(4, { accounts: ["Savings"], ending_balance: null }), month(5, { accounts: ["Savings"] })];
    const { rows } = financingReplay({ ...base, months });
    expect(rows).toHaveLength(2);
    expect(rows[0].endingAfter).toBeNull();
    expect(rows[1].endingAfter).toBe(1_500);
    expect(financingReplay({ ...base, months: [month(1), month(3)] }).rows).toHaveLength(1);
  });

  it("blocks unresolved payoff evidence and overlapping payees", () => {
    const months = [month(1)];
    const needsReview = [{ ...debts[0], replay_requires_review: true }];
    const shared = ["debt", "other"].map(id => ({ ...debts[0], id, linked_payee_key: "same-payee" }));
    for (const rows of [needsReview, shared]) {
      expect(financingReplay({ ...base, months, debts: rows }).blocked).toMatch(/Review the statement payments/);
    }
  });

  it("requires an accepted statement from each counted account for combined ending balances", () => {
    const months = [month(1, { accounts: ["Checking", "Payroll"], ending_balance: 999_999 })];
    const accounts = [
      { key: "checking", label: "Checking", series: [month(1)] },
      { key: "payroll", label: "Payroll", series: [month(1, { accounts: ["Payroll"], ending_balance: 50 })] },
    ] as CockpitAccount[];
    const result = financingReplay({ ...base, months, accounts });
    expect(result.rows[0]).toMatchObject({ ending: 550, endingAfter: 1_050 });
    accounts[1].series[0].accepted = false;
    expect(financingReplay({ ...base, months, accounts }).rows).toHaveLength(0);
  });

  it("never carries a fabricated change through an unpriced first month or incompatible currency", () => {
    const unknown = projectFinancing(plan, debts, null, null, null);
    const result = financingReplay({ ...base, months: [month(1), month(2)], projection: unknown });
    expect(result.rows[1]).toMatchObject({ netAfter: null, endingAfter: null, cumulative: null });
    expect(financingReplay({ ...base, months: [{ ...month(1), currency: "CAD" } as CockpitMonth] }).blocked).toMatch(/currency/);
  });

  it("renders comparison, annual impact and a chart for accepted statements", () => {
    const props = { ...impactProps, months: [month(1), month(2)] };
    const impact = renderToStaticMarkup(createElement(FinancingImpact, props));
    expect(impact).toContain("Ending balance by month, actual and with the plan");
    expect(impact).toContain("Coverage calculation bases");
    expect(impact).toContain("2.00x");
    expect(impact).toContain("First · $8,000 payoff");
    const comparison = renderToStaticMarkup(createElement(PlanComparison, { ...props, hasSaved: false }));
    expect(comparison).toContain("Save your first plan");
    expect(comparison).toContain("Change vs saved");
  });
});
