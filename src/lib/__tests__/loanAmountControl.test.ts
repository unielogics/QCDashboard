import { describe, expect, it } from "vitest";
import { loanAmountFigures, switchLoanAmountMode } from "../loanAmountControl";
import { dealBudgetWrite, type DealBudget, type DealBudgetCalculation } from "../dealBudget";

const budget = dealBudgetWrite({ revision: 4, currency: "USD", rows: [{ id: "cost-a", label: "Legal", category: "closing_cost", value: 5000, method: "fixed", payer: "borrower", timing: "closing", settlement: "financed", enabled: true }], calculation: {} } as DealBudget);
const calculation: DealBudgetCalculation = { gross_loan_amount: 100000, net_client_cash: 93000, principal_solution: { status: "calculated", gross_loan_amount: 100000, net_client_cash: 93000, financed_closing_costs: 5000, withheld_closing_costs: 2000 } };

describe("grouped loan amount modes", () => {
  it("switches fixed gross to the known client net without confusing it with principal or cash after separate costs", () => {
    const result = switchLoanAmountMode(budget, 100000, { ...calculation, borrower_cash_after_separate_costs: 91000 }, "target_net");
    expect(result).toEqual({ patch: { loan_amount_mode: "target_net", target_net_amount: 93000 }, grossAmount: 100000 });
    expect(budget.rows).toHaveLength(1); expect(budget.loan_amount_mode).toBe("gross_loan");
  });
  it("switches back to the same total principal while retaining other anchors and all cost rows", () => {
    const net = { ...budget, loan_amount_mode: "target_net" as const, target_net_amount: 93000, base_loan_amount: 95000 };
    const result = switchLoanAmountMode(net, 100000, calculation, "gross_loan");
    const after = { ...net, ...result!.patch };
    expect(result!.grossAmount).toBe(100000); expect(after.target_net_amount).toBe(93000); expect(after.base_loan_amount).toBe(95000); expect(after.rows).toBe(budget.rows);
  });
  it("keeps the third base-loan mode by subtracting only complete server-calculated financed closing costs", () => {
    expect(switchLoanAmountMode(budget, 100000, calculation, "base_loan")).toEqual({ patch: { loan_amount_mode: "base_loan", base_loan_amount: 95000 }, grossAmount: 100000 });
  });
  it("does not repeatedly add financed fees when revisiting base mode", () => {
    const base = { ...budget, loan_amount_mode: "base_loan" as const, base_loan_amount: 95000 };
    expect(switchLoanAmountMode(base, 100000, calculation, "base_loan")?.patch.base_loan_amount).toBe(95000);
  });
  it("explicitly re-anchors an incomplete existing mode only from an exact known server figure", () => {
    const net = { ...budget, loan_amount_mode: "target_net" as const, target_net_amount: null };
    expect(loanAmountFigures(net, 100000, calculation).amount).toBeNull();
    expect(switchLoanAmountMode(net, 100000, calculation, "target_net")?.patch.target_net_amount).toBe(93000);
    expect(switchLoanAmountMode(net, 100000, null, "target_net")?.patch.target_net_amount).toBeNull();
    const base = { ...budget, loan_amount_mode: "base_loan" as const, base_loan_amount: null };
    expect(switchLoanAmountMode(base, 100000, calculation, "base_loan")?.patch.base_loan_amount).toBe(95000);
    expect(switchLoanAmountMode(base, 100000, null, "base_loan")?.patch.base_loan_amount).toBeNull();
  });
  it("uses server gross when a calculated net/base anchor has not yet propagated to the loan field", () => {
    const net = { ...budget, loan_amount_mode: "target_net" as const, target_net_amount: 93000 };
    expect(switchLoanAmountMode(net, 98000, calculation, "gross_loan")?.grossAmount).toBe(100000);
  });
  it("allows entering a target when fees are unknown without inventing a net from gross or partial results", () => {
    expect(switchLoanAmountMode(budget, 100000, { gross_loan_amount: 100000 }, "target_net")?.patch.target_net_amount).toBeNull();
    expect(switchLoanAmountMode(budget, 100000, { principal_solution: { status: "unknown", net_client_cash: 93000 } }, "target_net")?.patch.target_net_amount).toBeNull();
    expect(switchLoanAmountMode(budget, 100000, calculation, "target_net", true)).toBeNull();
  });
  it("requires the financed total for advanced base mode rather than substituting net or gross", () => {
    expect(switchLoanAmountMode(budget, 100000, { gross_loan_amount: 100000, net_client_cash: 93000 }, "base_loan")?.patch.base_loan_amount).toBeNull();
  });
  it("preserves a real zero net instead of turning it into an empty field", () => {
    const zero = { principal_solution: { status: "calculated", gross_loan_amount: 100, net_client_cash: 0, financed_closing_costs: 100 } };
    expect(switchLoanAmountMode(budget, 100, zero, "target_net")?.patch.target_net_amount).toBe(0);
    expect(loanAmountFigures({ ...budget, loan_amount_mode: "target_net", target_net_amount: 0 }, 100, zero).amount).toBe(0);
  });
  it("keeps negative entered or calculated amounts visible for review rather than disguising them as zero", () => {
    expect(loanAmountFigures({ ...budget, loan_amount_mode: "target_net", target_net_amount: -1 }, 100000).amount).toBe(-1);
    const negative = { gross_loan_amount: 100000, net_client_cash: -200 };
    expect(loanAmountFigures(budget, 100000, negative).netAmount).toBe(-200);
    expect(switchLoanAmountMode(budget, 100000, negative, "target_net")?.patch.target_net_amount).toBe(-200);
  });
  it("exposes no stale computed counterpart while an exact-input preview is pending", () => {
    const figures = loanAmountFigures(budget, 100000, calculation, true);
    expect(figures.netAmount).toBeNull(); expect(figures.baseAmount).toBeNull(); expect(Object.values(figures.available)).toEqual([false, false, false]);
  });
  it("retains cents without rounding separate fees or making a new financing calculation", () => {
    const cents = { principal_solution: { status: "calculated", gross_loan_amount: 12345.67, net_client_cash: 12000.25, financed_closing_costs: 123.45 } };
    expect(switchLoanAmountMode(budget, 12345.67, cents, "target_net")?.patch.target_net_amount).toBe(12000.25);
    expect(switchLoanAmountMode(budget, 12345.67, cents, "base_loan")?.patch.base_loan_amount).toBe(12222.22);
  });
  it("requires an explicit base when the reported financed total exceeds principal", () => {
    expect(switchLoanAmountMode(budget, 100, { principal_solution: { status: "calculated", gross_loan_amount: 100, financed_closing_costs: 101 } }, "base_loan")?.patch.base_loan_amount).toBeNull();
  });
});
