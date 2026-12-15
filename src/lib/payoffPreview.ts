import { roundEbitdaMoney as cents } from "./ebitdaRefinance";
import type { Obligation } from "./financialCockpit";
import { payoffAmount, payoffSelection } from "./financingProjection";
import { buildSchedule } from "./loanSchedule";

const nonnegative = (n: number | null): n is number => n != null && Number.isFinite(n) && n >= 0;

/** A starting point for the illustration only. Never approve a payoff or change its evidence. */
export function suggestedPayoff(debts: Obligation[]): number | null {
  const { total } = payoffSelection(debts);
  if (total != null) return total > 0 ? total : null;

  let estimate = 0;
  for (const debt of debts) {
    const amount = debt.payoff_requires_review ? debt.balance : payoffAmount(debt);
    if (!nonnegative(amount) || amount === 0) return null;
    estimate += amount;
  }
  return cents(estimate) || null;
}

type Assumptions = {
  principal: number | null;
  rate: number | null;
  months: number | null;
  replaced: number | null;
  baseline: number | null;
  annual: number | null;
};

/** A standalone, monthly amortizing refinance starting today against the current debt schedule. */
export function payoffPreview({ principal, rate, months, replaced, baseline, annual }: Assumptions) {
  const ratio = (service: number | null) =>
    annual != null && Number.isFinite(annual) && service != null && service > 0 ? annual / service : null;
  const current = nonnegative(baseline) ? cents(baseline) : null;
  const currentCoverage = ratio(current == null ? null : cents(current * 12));
  const unavailable = (error: string, payment: number | null = null) => ({
    payment, freed: null, firstYearFreed: null, after: null, coverage: null, currentCoverage, error,
  });

  if (!nonnegative(principal) || cents(principal) <= 0 || principal > 1e10)
    return unavailable("Enter a positive loan amount up to $10 billion.");
  if (!nonnegative(rate) || rate > 100) return unavailable("Enter an annual rate from 0% to 100%.");
  if (months == null || !Number.isInteger(months) || months < 1 || months > 480)
    return unavailable("Enter a whole number of months from 1 to 480.");

  const schedule = buildSchedule(cents(principal), rate, months, { structure: "amortizing", periodsPerYear: 12 });
  if (!schedule) return unavailable("Check the loan amount, rate and term.");
  const payment = schedule.rows[0].payment;
  if (!nonnegative(replaced)) return unavailable("Confirm the selected monthly payments to compare cash flow.", payment);
  const removed = cents(replaced);
  const retained = current == null ? null : cents(current - removed);
  if (retained != null && retained < 0)
    return unavailable("The selected payments exceed current debt service. Check the debt schedule.", payment);

  // Include the final rounding adjustment and stop at maturity for loans shorter than a year.
  const year = schedule.first_year_actual_debt_service ?? schedule.annual_debt_service;
  return {
    payment,
    freed: cents(removed - payment),
    firstYearFreed: cents(removed * 12 - year),
    after: retained == null ? null : cents(retained + payment),
    coverage: ratio(retained == null ? null : cents(retained * 12 + year)),
    currentCoverage,
    error: null,
  };
}
