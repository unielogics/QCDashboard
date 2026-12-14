import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CockpitAccount, CockpitMonth, Obligation } from "@/lib/financialCockpit";
import type { FinancingLoan, FinancingPlan } from "@/lib/financingPlan";
import { projectFinancing } from "@/lib/financingProjection";
import { FinancingImpact, financingReplay, PlanComparison } from "../FinancingImpact";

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
const month = (m: number, overrides: Partial<CockpitMonth> = {}) => ({
  month: `2026-${String(m).padStart(2, "0")}`, accounts: ["Checking"], accepted: true, net: -200, ending_balance: 500,
  low_balance: -10_000, ...overrides,
} as CockpitMonth);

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
    const props = { ...base, saved: projection, savedPlan: plan, earnings: { documented: 12_000, working: 24_000, reviewed: null }, months: [month(1), month(2)] };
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
