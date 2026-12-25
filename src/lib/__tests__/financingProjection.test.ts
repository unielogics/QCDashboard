import { describe, expect, it } from "vitest";
import type { Obligation } from "../financialCockpit";
import type { FinancingLoan, FinancingPlan, FinancingRecord } from "../financingPlan";
import { financingNeedsRefresh, payoffSelection, projectFinancing, setLoanIncluded } from "../financingProjection";
import { initialDecision } from "../loanApprovals";

function loan(id: string, patch: Partial<FinancingLoan> = {}): FinancingLoan {
  return {
    id, name: id, funder: "", program_key: null, included: true,
    amount_mode: "typed", amount: 12_000, funds: 0, fee_pct: 0, fee_basis: "loan",
    closing_costs: 0, reserve_pct: 0, rate_pct: 0, term_months: 12, io_months: 0,
    extra_monthly: 0, structure: "amortizing", frequency: "monthly", start_month: 1,
    takeout_id: null, stackable: false, linked_ids: [], debt_ids: [], collateral: [], ...patch,
  };
}
function plan(...loans: FinancingLoan[]): FinancingPlan {
  return { loans, basis: "working", funding_date: null, add_backs: [], income_override: null, override_note: "" };
}
const debt = (id: string, payoff: number | null, monthly: number | null, patch: Partial<Obligation> = {}): Obligation =>
  ({ id, lender: id, payoff, monthly, in_debt_service: true, ...patch } as Obligation);
const selected = (p: FinancingPlan) => p.loans.filter(row => row.included).map(row => row.id);

describe("multiple loans on one file", () => {
  it("counts only debt-service payments and keeps unconfirmed payoff totals pending", () => {
    const a = debt("a", 1200.25, 140.10);
    const b = debt("b", null, 50, { balance: 100, in_debt_service: false });
    expect(payoffSelection([a, b])).toEqual({ total: 1300.25, monthly: 140.1, review: 0 });
    expect(payoffSelection([a, { ...b, payoff_requires_review: true }])).toEqual({ total: null, monthly: 140.1, review: 1 });
    expect(payoffSelection([debt("c", 0, null)])).toEqual({ total: null, monthly: null, review: 1 });
  });

  it("keeps mutually linked loans, removes competing options and never mutates alternatives", () => {
    const a = loan("a", { stackable: true, linked_ids: ["b"] });
    const b = loan("b", { stackable: true, linked_ids: ["a"], included: false });
    const c = loan("c", { included: false });
    const original = plan(a, b, c);
    const stack = setLoanIncluded(original, "b", true);
    expect(selected(stack)).toEqual(["a", "b"]);
    expect(selected(setLoanIncluded(stack, "c", true))).toEqual(["c"]);
    expect(selected(original)).toEqual(["a"]);
    const result = projectFinancing(stack, [], 0, 24_000, 10_000);
    expect(result.errors).toEqual([]);
    expect(result.firstYear).toMatchObject({ service: 24_000, freed: -24_000, coverage: 1, shortfall: 14_000 });
    const oneWay = plan(a, { ...b, linked_ids: [] });
    expect(selected(setLoanIncluded(oneWay, "b", true))).toEqual(["b"]);
    expect(projectFinancing(plan(a, { ...c, included: true }), [], 0, null, null).errors[0]).toContain("overlap");
  });

  it("automatically includes predecessors and removes dependent takeouts", () => {
    const a = loan("a", { included: false });
    const b = loan("b", { included: false, start_month: 4, takeout_id: "a" });
    const c = loan("c", { included: false, start_month: 7, takeout_id: "b" });
    const staged = setLoanIncluded(plan(c, b, a), "c", true);
    expect(selected(staged)).toEqual(["c", "b", "a"]);
    expect(selected(setLoanIncluded(staged, "b", false))).toEqual(["a"]);
    expect(selected(setLoanIncluded(staged, "a", false))).toEqual([]);
    expect(projectFinancing(staged, [], 0, null, null).errors).toEqual([]);
  });

  it("allows competing payoff proposals while only one is included", () => {
    const a = loan("a", { debt_ids: ["debt"] });
    const b = loan("b", { debt_ids: ["debt"], start_month: 13 });
    const debts = [debt("debt", 8_000, 1_000)];
    const both = projectFinancing(plan(a, b), debts, 1_000, 50_000, 50_000);
    expect(both.errors[0]).toContain("same debt");
    expect(both.firstYear.service).toBeNull();
    const chosen = setLoanIncluded(plan(a, b), "b", true);
    expect(selected(chosen)).toEqual(["b"]);
    const result = projectFinancing(chosen, debts, 1_000, 50_000, 50_000);
    expect(result.errors).toEqual([]);
    expect(result.firstYear.retained).toBe(12_000);
    expect(result.phases[1].retained).toBe(0);
  });

  it("matches the bridge, reserve credit, and staged equipment payoff in the prototype", () => {
    const bridge = loan("B", {
      amount_mode: "built", debt_ids: ["advances"], fee_pct: 4, fee_basis: "payoffs",
      reserve_pct: 10, rate_pct: 23.99, term_months: 24, io_months: 6, structure: "simple_interest",
    });
    const sba = loan("C", {
      amount: 1_150_000, rate_pct: 9.75, term_months: 120, start_month: 7, takeout_id: "B", debt_ids: ["note"],
    });
    const result = projectFinancing(plan(sba, bridge), [debt("advances", 867_800, 60_000), debt("note", 212_400, 4_800)],
      64_800, 182_897, -22_377);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.loans.B).toMatchObject({ amount: 989_292, reserve: 86_780, fee: 34_712, monthly: 19_777.60 });
    expect(result.loans.B.rows[6].payment).toBe(74_738.27);
    expect(result.loans.C).toMatchObject({ takeout: 902_512, funds: 35_088, monthly: 15_038.58 });
    expect(result.phases.map(row => row.label)).toEqual(["Months 1–6", "Month 7 on"]);
    expect(result.phases[0]).toMatchObject({ retained: 4_800, service: 24_577.60, freed: 40_222.4 });
    expect(result.phases[1]).toMatchObject({ retained: 0, service: 15_038.58, shortfall: 202_839.96 });
    expect(result.firstYear).toMatchObject({ service: 237_697.08, freed: 539_902.92, shortfall: 260_074.08 });
    expect(result.firstYear.coverage).toBeCloseTo(0.77);
  });

  it("grosses up loan-based fees and solves the typed payoff-based fee with proceeds", () => {
    const a = loan("a", { amount_mode: "built", funds: 1_000, fee_pct: 10, reserve_pct: 10,
      debt_ids: ["d"], closing_costs: 200 });
    const debts = [debt("d", 3_000, 500, { balance: 5_000 })];
    expect(projectFinancing(plan(a), debts, 500, 0, 0).loans.a).toMatchObject({
      amount: 5_000, funds: 1_000, fee: 500, reserve: 300, payoffs: 3_000,
    });
    const b = { ...a, amount_mode: "typed" as const, amount: 4_900, fee_basis: "payoffs" as const };
    expect(projectFinancing(plan(b), debts, 500, 0, 0).loans.a).toMatchObject({
      amount: 4_900, funds: 1_000, fee: 400, reserve: 300,
    });
  });

  it("accounts for maturity principal and caps extra principal at the remaining balance", () => {
    const a = loan("a", { rate_pct: 12, structure: "interest_only" });
    const result = projectFinancing(plan(a), [], 0, 13_440, null);
    expect(result.loans.a.rows[11]).toMatchObject({ balance: 0, payment: 12_120, principal: 12_000 });
    expect(result.firstYear).toMatchObject({ coverage: 1, service: 13_440, shortfall: null });
    const early = projectFinancing(plan({ ...a, extra_monthly: 5_000 }), [], 0, null, null);
    expect(early.loans.a.rows).toHaveLength(3);
    expect(early.loans.a.rows[2]).toMatchObject({ balance: 0, interest: 20, principal: 2_000 });
    expect(early.firstYear.service).toBe(12_210);
    expect(early.months[3].service).toBe(0);
  });

  it.each([["weekly", 52], ["daily", 252]] as const)("models %s installments and groups without losing a cent", (frequency, count) => {
    const a = loan("a", { frequency, rate_pct: 9, io_months: 3 });
    const result = projectFinancing(plan(a), [], 0, 1_000, 1_000);
    expect(result.loans.a.rows).toHaveLength(count);
    expect(result.loans.a.rows.at(-1)).toMatchObject({ balance: 0, month: 12 });
    expect(result.firstYear.service).toBe(result.loans.a.total);
    expect(result.loans.a.total! - result.loans.a.interest!).toBeCloseTo(a.amount);
    expect(result.phases.map(row => row.start)).toEqual([1, 4]);
  });

  it("does not invent cash relief for unknown service, an unresolved payoff or insufficient proceeds", () => {
    const a = loan("a", { debt_ids: ["d"] });
    for (const d of [debt("d", 5_000, null), debt("d", null, 200), debt("d", 5_000, 200, { payoff_requires_review: true }), debt("d", 13_000, 200)]) {
      const result = projectFinancing(plan(a), [d], 200, 10_000, 10_000);
      expect(result.firstYear.service).toBeNull();
      expect(result.phases[0].freed).toBeNull();
      expect(result.warnings.length).toBeGreaterThan(0);
    }
    expect(projectFinancing(plan(), [], null, null, null).today.service).toBeNull();
    expect(projectFinancing(plan(), [], 0, null, null).firstYear.service).toBe(0);
    expect(projectFinancing(plan(), [], 0, null, null).today.coverage).toBeNull();
  });

  it("does not project invalid takeout timing or malformed drafts", () => {
    const a = loan("a");
    for (const start_month of [0, 1, 1.5, 13, 121]) {
      const b = loan("b", { start_month, takeout_id: "a" });
      const result = projectFinancing(plan(a, b), [], 0, 10_000, 10_000);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.phases[0].service).toBeNull();
    }
  });

  it("preserves saved and funded repayment terms while subtracting only current, confirmed payments", () => {
    const p = plan(loan("a", { amount_mode: "built", debt_ids: ["d"] }));
    const saved = { lender: "d", payoff: 10_000, balance: 12_000, monthly: 1_000, in_debt_service: true, payoff_requires_review: false };
    const record: FinancingRecord = {
      plan: p, revision: 1, payoffs: { d: saved }, versions: { a: 1 }, decisions: {},
      updated_at: null, profile_id: "fixture",
    };
    const old = debt("d", 10_000, 1_000, saved);
    const revised = [{ ...old, payoff: 9_000, monthly: 900 }];
    expect(financingNeedsRefresh(record, [old])).toBe(false);
    expect(financingNeedsRefresh(record, revised)).toBe(true);
    expect(financingNeedsRefresh(record, [{ ...old, in_debt_service: false }])).toBe(true);
    expect(financingNeedsRefresh(record, [])).toBe(true);
    const working = projectFinancing(p, revised, 900, 50_000, 50_000, record);
    const historical = projectFinancing(p, revised, 900, 50_000, 50_000, record, true);
    expect(working.loans.a.amount).toBe(9_000);
    expect(historical.loans.a.amount).toBe(10_000);
    expect(historical.phases[0].retained).toBe(0);
    record.decisions.a = { ...initialDecision, closing: "funded" };
    expect(financingNeedsRefresh(record, [])).toBe(false);
    expect(projectFinancing(p, revised, 900, 50_000, 50_000, record).loans.a.amount).toBe(10_000);
    const later = projectFinancing(p, [], 0, 50_000, 50_000, record);
    expect(later.loans.a.amount).toBe(10_000);
    expect(later.firstYear.service).toBeNull();
    expect(later.errors).toEqual([]);
    expect(later.warnings[0]).toContain("saved payoff");
    const settled = projectFinancing(p, [], 500, 50_000, 50_000, record, false, new Set(["d"]));
    expect(settled.loans.a.amount).toBe(10_000);
    expect(settled.phases[0].retained).toBe(500);
    expect(settled.firstYear.service).toBeGreaterThan(6_000);
  });

  it("posts a single monthly extra payment on a business-day loan before pricing the takeout", () => {
    const first = loan("a", { frequency: "daily", structure: "interest_only", rate_pct: 0, extra_monthly: 500 });
    const second = loan("b", { start_month: 3, takeout_id: "a", amount_mode: "built" });
    const result = projectFinancing(plan(first, second), [], 0, null, null);
    expect(result.loans.a.rows[19].principal).toBe(0);
    expect(result.loans.a.rows[20].principal).toBe(500);
    expect(result.loans.b.takeout).toBe(11_000);
    expect(result.months[1].payments).toBe(500);
    expect(result.months[2].payments).toBe(916.67);
  });

  it("compares overlap only during the active interval of a bridge loan", () => {
    const bridge = loan("a");
    const takeout = loan("b", { takeout_id: "a", start_month: 7, stackable: true, linked_ids: ["c"] });
    const extra = loan("c", { start_month: 7, stackable: true, linked_ids: ["b"], included: false });
    const stack = setLoanIncluded(plan(bridge, takeout, extra), "c", true);
    expect(selected(stack)).toEqual(["a", "b", "c"]);
    const result = projectFinancing(stack, [], 0, null, null);
    expect(result.errors).toEqual([]);
    expect(result.months[5].payments).toBe(1_000);
    expect(result.months[6].payments).toBe(2_000);
    expect(result.firstYear.payments).toBe(18_000);
  });
});
