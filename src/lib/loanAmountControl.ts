import type { DealBudgetCalculation, DealBudgetWrite } from "./dealBudget";

export type LoanAmountMode = NonNullable<DealBudgetWrite["loan_amount_mode"]>;
export const LOAN_AMOUNT_LABELS: Record<LoanAmountMode, string> = { gross_loan: "Total loan amount", target_net: "Net to client", base_loan: "Base loan before financed fees" };
export const loanAmountNumber = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const inputNumber = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

function solved(calculation?: DealBudgetCalculation | null) {
  const value = calculation?.principal_solution;
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

/** Read the existing server solution; this control does not solve or estimate fees. */
export function loanAmountFigures(value: DealBudgetWrite | null | undefined, grossAmount: number | null, calculation?: DealBudgetCalculation | null, pending = false) {
  const mode = value?.loan_amount_mode ?? "gross_loan";
  const solution = pending ? null : solved(calculation);
  const calculated = !pending && calculation != null && (!solution || solution.status === "calculated");
  const gross = calculated ? loanAmountNumber(solution?.gross_loan_amount ?? calculation?.gross_loan_amount) : null;
  const net = calculated ? inputNumber(solution?.net_client_cash ?? calculation?.net_client_cash) : null;
  const financed = calculated ? loanAmountNumber(solution?.financed_closing_costs) : null;
  // Subtract only the server's complete, cent-rounded financed closing total.
  const base = gross != null && financed != null && financed <= gross ? Math.round((gross - financed) * 100) / 100 : null;
  return {
    mode,
    amount: mode === "target_net" ? inputNumber(value?.target_net_amount) : mode === "base_loan" ? inputNumber(value?.base_loan_amount) : inputNumber(grossAmount),
    grossAmount: gross ?? loanAmountNumber(grossAmount),
    netAmount: net,
    baseAmount: base,
    available: { gross_loan: Boolean(value) && !pending, target_net: Boolean(value) && !pending, base_loan: Boolean(value) && !pending },
  };
}

/** Re-anchor the same calculated financing while retaining all fee rows and other mode inputs. */
export function switchLoanAmountMode(value: DealBudgetWrite, grossAmount: number | null, calculation: DealBudgetCalculation | null | undefined, mode: LoanAmountMode, pending = false): { patch: Partial<DealBudgetWrite>; grossAmount: number | null } | null {
  const current = loanAmountFigures(value, grossAmount, calculation, pending);
  if (!current.available[mode]) return null;
  if (mode === "target_net") return { patch: { loan_amount_mode: mode, target_net_amount: current.mode === mode ? value.target_net_amount ?? current.netAmount : current.netAmount }, grossAmount: current.grossAmount };
  if (mode === "base_loan") return { patch: { loan_amount_mode: mode, base_loan_amount: current.mode === mode ? value.base_loan_amount ?? current.baseAmount : current.baseAmount }, grossAmount: current.grossAmount };
  return { patch: { loan_amount_mode: mode }, grossAmount: current.grossAmount };
}
