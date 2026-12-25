import type { Obligation } from "./financialCockpit";
import type { FinancingLoan, FinancingPlan, FinancingRecord } from "./financingPlan";
import { buildSchedule } from "./loanSchedule";
import { roundEbitdaMoney as cents } from "./ebitdaRefinance";

export type Phase = {
  label: string;
  start: number;
  service: number | null;
  retained: number | null;
  payments: number | null;
  freed: number | null;
  coverage: number | null;
  shortfall: number | null;
};

export type ProjectedLoan = {
  amount: number | null;
  payoffs: number | null;
  takeout: number | null;
  fee: number | null;
  reserve: number | null;
  funds: number | null;
  interest: number | null;
  total: number | null;
  rows: { period: number; month: number; payment: number; principal: number; interest: number; balance: number }[];
  monthly: number | null;
};

export type FinancingProjection = {
  loans: Record<string, ProjectedLoan>;
  today: Phase;
  phases: Phase[];
  firstYear: Phase;
  months: Phase[];
  errors: string[];
  warnings: string[];
};

const periods = { monthly: 12, weekly: 51.96, daily: 252 };
const nonnegative = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n >= 0;
const sum = (values: (number | null)[]): number | null => {
  let total = 0;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) return null;
    total += v;
  }
  return cents(total);
};

export function payoffAmount(debt: Pick<Obligation, "payoff" | "balance" | "payoff_requires_review">) {
  const value = debt.payoff ?? debt.balance;
  return nonnegative(value) && value > 0 && !debt.payoff_requires_review ? value : null;
}

export function payoffSelection(debts: Obligation[]) {
  const amounts = debts.map(payoffAmount);
  const monthly = debts.filter(row => row.in_debt_service).map(row => nonnegative(row.monthly) ? row.monthly : null);
  return { total: sum(amounts), review: amounts.filter(value => value == null).length, monthly: sum(monthly) };
}

function endOfTerm(loan: FinancingLoan) {
  return loan.start_month + loan.term_months;
}

/** An approval must refer to the same payoff evidence that was reviewed at save time. */
export function financingNeedsRefresh(record: FinancingRecord, debts: Obligation[]): boolean {
  if (!record.plan || !record.payoffs) return false;
  const current = new Map(debts.map(debt => [debt.id, debt]));
  return record.plan.loans.some(loan => record.decisions[loan.id]?.closing !== "funded" && loan.debt_ids.some(id => {
    const saved = record.payoffs?.[id];
    const live = current.get(id);
    return !live || !saved || live.lender !== saved.lender || live.monthly !== saved.monthly ||
      live.balance !== saved.balance || live.payoff !== saved.payoff ||
      Boolean(live.payoff_requires_review) !== Boolean(saved.payoff_requires_review) ||
      Boolean(live.in_debt_service) !== Boolean(saved.in_debt_service);
  }));
}

/** End months are exclusive. A takeout ends the prior loan when the new one starts. */
function endsOfLoans(selected: FinancingLoan[]) {
  const ends = new Map(selected.map(loan => [loan.id, endOfTerm(loan)]));
  for (const loan of selected) {
    if (loan.takeout_id && Number.isInteger(loan.start_month) && loan.start_month > 0) {
      ends.set(loan.takeout_id, loan.start_month);
    }
  }
  return ends;
}

function conflict(a: FinancingLoan, b: FinancingLoan, ends: Map<string, number>) {
  if (a.takeout_id && a.takeout_id === b.takeout_id) return "take out the same loan";
  if (a.debt_ids.some(id => b.debt_ids.includes(id))) return "pay off the same debt";
  if (a.start_month >= ends.get(b.id)! || b.start_month >= ends.get(a.id)!) return null;
  if (a.stackable && b.stackable && a.linked_ids.includes(b.id) && b.linked_ids.includes(a.id)) return null;
  return "overlap and must be linked as stackable";
}

/** Keep the chosen alternative and its bridge loans, along with any compatible selections. */
export function setLoanIncluded(plan: FinancingPlan, id: string, included: boolean): FinancingPlan {
  const byId = new Map(plan.loans.map(loan => [loan.id, loan]));
  if (!byId.has(id)) return plan;
  const required = new Set<FinancingLoan>();
  if (included) {
    let loan = byId.get(id);
    while (loan && !required.has(loan)) {
      required.add(loan);
      loan = loan.takeout_id ? byId.get(loan.takeout_id) : undefined;
    }
  }
  const selected = new Set(plan.loans.filter(loan => loan.included && loan.id !== id));
  for (const loan of required) selected.add(loan);
  // Removing one alternative may leave a dependent loan orphaned or extend its predecessor.
  let size: number;
  do {
    size = selected.size;
    const ends = endsOfLoans([...selected]);
    for (const loan of selected) {
      if (required.has(loan)) continue;
      if ((loan.takeout_id && !selected.has(byId.get(loan.takeout_id)!)) ||
          [...required].some(chosen => conflict(loan, chosen, ends))) selected.delete(loan);
    }
  } while (selected.size !== size);
  return { ...plan, loans: plan.loans.map(loan => loan.included === selected.has(loan) ? loan : { ...loan, included: selected.has(loan) }) };
}

function sources(loan: FinancingLoan, payoffs: number | null, takeout: number | null): ProjectedLoan {
  const built = loan.amount_mode === "built";
  const projected: ProjectedLoan = {
    payoffs, takeout, amount: built ? null : cents(loan.amount), funds: built ? cents(loan.funds) : null,
    reserve: null, fee: null, monthly: null, total: null, interest: null, rows: [],
  };
  if (payoffs == null || takeout == null || loan.fee_pct >= 100) return projected;
  const payoff = cents(payoffs + takeout);
  const reserve = cents(payoff * loan.reserve_pct / 100);
  const costs = cents(loan.closing_costs + reserve);
  const rate = loan.fee_pct / 100;
  const onLoan = loan.fee_basis === "loan";
  // Solve for the fee rather than charging a fee on itself a second time.
  const base = cents(payoff + loan.funds);
  projected.reserve = reserve;
  if (built) {
    const gross = onLoan ? cents((base + costs) / (1 - rate)) : cents(base + costs + cents(base * rate));
    projected.amount = gross;
    projected.fee = cents(gross - base - costs);
  } else {
    const amount = cents(loan.amount);
    const fee = onLoan ? amount * rate : Math.max(0, amount - costs) * rate / (1 + rate);
    projected.fee = cents(fee);
    projected.funds = cents(amount - payoff - costs - projected.fee);
  }
  return projected;
}

/** Use the terms editor's schedule. Extra principal posts once at the end of each payment month.
 * Keep the regular installment unchanged, recalculate interest, and stop once principal is repaid. */
function price(loan: FinancingLoan, projected: ProjectedLoan) {
  const amount = projected.amount;
  if (!nonnegative(amount) || amount === 0) return;
  const ppy = periods[loan.frequency];
  const schedule = buildSchedule(amount, loan.rate_pct, loan.term_months, {
    structure: loan.structure, interestOnlyMonths: loan.io_months, periodsPerYear: ppy,
  });
  if (!schedule) return;
  // Group the first round(ppy * m / 12) installments into the first m months, as for IO boundaries.
  const paymentMonth = (period: number) => Math.floor((period - 0.5) * 12 / ppy) + 1;
  let balance = amount;
  for (const row of schedule.rows) {
    const month = paymentMonth(row.period);
    const extra = paymentMonth(row.period + 1) > month ? loan.extra_monthly : 0;
    const interest = loan.extra_monthly && loan.structure !== "simple_interest"
      ? cents(balance * (loan.rate_pct / 100 / ppy)) : row.interest;
    const regular = row.phase === "amortizing" ? cents(row.payment - interest) : row.principal;
    // The final cash installment includes any maturity balloon exactly once.
    const principal = row.period === schedule.periods ? balance : Math.min(balance, cents(regular + extra));
    balance = cents(balance - principal);
    projected.rows.push({ period: row.period, month, interest, principal, payment: cents(interest + principal), balance });
    if (balance === 0) break;
  }
  projected.total = sum(projected.rows.map(row => row.payment));
  projected.interest = sum(projected.rows.map(row => row.interest));
  const ordinary = cents((schedule.payment_io_monthly ?? schedule.payment_after_monthly ?? 0) + loan.extra_monthly);
  projected.monthly = Math.min(ordinary, projected.total ?? ordinary);
}

function termsError(loan: FinancingLoan): string | null {
  const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!within(loan.term_months, 1, 480)) return "Enter a term from 1 to 480 months.";
  if (!within(loan.io_months, 0, loan.term_months)) return "Interest-only months must be within the loan term.";
  if (!within(loan.start_month, 1, 120)) return "Choose a start month from 1 to 120.";
  if (!nonnegative(loan.fee_pct) || loan.fee_pct > 99) return "Enter a fee between 0% and 99%.";
  if ([loan.rate_pct, loan.reserve_pct].some(n => !nonnegative(n) || n > 100)) return "Enter a rate and reserve between 0% and 100%.";
  if ([loan.amount, loan.funds, loan.closing_costs, loan.extra_monthly].some(n => !nonnegative(n) || n > 1e10)) return "Enter amounts between $0 and $10 billion.";
  if (loan.included && loan.amount_mode === "typed" && !loan.amount) return "Enter a positive loan amount.";
  return null;
}

function estimateLoans(plan: FinancingPlan, debts: Map<string, Obligation>, errors: string[], warnings: string[],
  record: FinancingRecord | undefined, useSavedPayoffs: boolean) {
  const loans: Record<string, ProjectedLoan> = {};
  const byId = new Map(plan.loans.map(loan => [loan.id, loan]));
  const unavailable = new Set<string>();
  let invalid = false;
  for (const loan of [...plan.loans].sort((a, b) => a.start_month - b.start_month)) {
    const problem = termsError(loan);
    const report = (message: string, blocking = false) => {
      unavailable.add(loan.id);
      if (blocking && loan.included) invalid = true;
      if (blocking || loan.included) (blocking ? errors : warnings).push(`${loan.name || "Loan"} · ${message}`);
    };
    if (problem) report(problem, true);
    if (new Set(loan.debt_ids).size !== loan.debt_ids.length) report("Remove duplicate debt assignments.", true);
    const funded = record?.decisions[loan.id]?.closing === "funded";
    const payoffs = sum(loan.debt_ids.map(id => {
      const live = debts.get(id);
      const saved = record?.payoffs?.[id];
      const debt = (funded || useSavedPayoffs) && saved ? saved : live;
      if (!debt) {
        report("A selected payoff is missing from the debt schedule.", !funded);
        return null;
      }
      if (!live && loan.included) {
        warnings.push(`${loan.name} · ${debt.lender} is no longer on the debt schedule. The saved payoff is shown for reference.`);
      }
      const value = payoffAmount(debt);
      if (value == null) {
        report(`Review the payoff for ${debt.lender}.`);
        return null;
      }
      return value;
    }));
    let takeout: number | null = 0;
    if (loan.takeout_id) {
      const prior = byId.get(loan.takeout_id);
      const previous = loans[loan.takeout_id];
      takeout = null;
      if (!prior || prior.start_month >= loan.start_month || endOfTerm(prior) <= loan.start_month) {
        report("A takeout must fund after the earlier loan starts and before it matures.", true);
      } else if (loan.included && !prior.included) {
        report("Include the earlier loan or remove its takeout.", true);
      } else if (!previous || unavailable.has(prior.id) || previous.reserve == null) {
        report("Finish pricing the earlier loan to calculate the takeout.");
      } else {
        const elapsed = loan.start_month - prior.start_month;
        const balance = previous.rows.findLast(row => row.month <= elapsed)?.balance;
        if (balance == null || balance <= 0) report("The earlier loan has no balance at the takeout date.");
        else takeout = cents(Math.max(0, balance - previous.reserve));
      }
    }
    const projected = sources(loan, payoffs, takeout);
    loans[loan.id] = projected;
    if (projected.amount != null && projected.amount > 1e10) report("The loan amount exceeds $10 billion.");
    if (!problem) price(loan, projected);
    if (projected.amount != null && !projected.rows.length) report("Set an amount or add payoffs and funds.");
    if (projected.funds != null && projected.funds < 0) report("The loan does not cover the selected payoffs, reserve and costs.");
  }
  return { loans, unavailable, invalid };
}

/**
 * Monthly cash includes every installment actually modeled for that month.
 * Phase comparisons use the regular monthly equivalent, separate from maturity
 * principal. The first year sums cash payments, including any balloon due.
 */
export function projectFinancing(
  plan: FinancingPlan, debts: Obligation[], baselineMonthly: number | null,
  annualIncome: number | null, documentedAnnual: number | null,
  record?: FinancingRecord, useSavedPayoffs = false, excluded?: ReadonlySet<string>,
): FinancingProjection {
  const errors: string[] = [], warnings: string[] = [];
  const selected = plan.loans.filter(loan => loan.included);
  const ends = endsOfLoans(selected);
  const actualEnds = new Map<string, number>();
  const byDebt = new Map(debts.map(debt => [debt.id, debt]));
  const { loans, unavailable, invalid } = estimateLoans(plan, byDebt, errors, warnings, record, useSavedPayoffs);
  const removals = new Map<string, number>();
  const events = new Set([1]);
  const payments: number[] = [];
  let hasConflict = false;
  let horizon = 12;

  for (const [index, loan] of selected.entries()) {
    for (const other of selected.slice(0, index)) {
      const reason = conflict(loan, other, ends);
      if (reason) {
        errors.push(`${loan.name} and ${other.name} ${reason}.`);
        hasConflict = true;
      }
    }
    if (termsError(loan)) continue;
    const projected = loans[loan.id];
    const start = loan.start_month;
    events.add(start);
    const end = Math.min(ends.get(loan.id)!, start + (projected.rows.at(-1)?.month ?? loan.term_months));
    actualEnds.set(loan.id, end);
    horizon = Math.max(horizon, end - 1);
    events.add(end);
    const regular = start + loan.io_months;
    if (loan.structure !== "interest_only" && regular < end) events.add(regular);
    for (const row of projected.rows) {
      const month = start + row.month - 1;
      if (month >= end) break;
      payments[month] = (payments[month] ?? 0) + row.payment;
    }
    for (const id of loan.debt_ids) {
      const debt = byDebt.get(id);
      // Repayment terms can be frozen. Only a payment still on today's schedule can be removed.
      if (!debt && excluded?.has(id) && record?.decisions[loan.id]?.closing === "funded") continue;
      if (!debt || debt.in_debt_service) {
        removals.set(id, start);
        if (debt && !nonnegative(debt.monthly)) warnings.push(`Confirm the monthly payment for ${debt.lender}.`);
      }
    }
  }
  const baseline = nonnegative(baselineMonthly) ? baselineMonthly : null;
  if (baseline == null) warnings.push("Confirm existing monthly debt service to calculate coverage.");
  const removed = (month: number) => sum([...removals].map(([id, from]) => {
    const monthly = byDebt.get(id)?.monthly;
    return month < from ? 0 : nonnegative(monthly) ? monthly : null;
  }));
  const allRemoved = removed(horizon);
  if (baseline != null && allRemoved != null && cents(baseline - allRemoved) < 0) {
    warnings.push("The selected payments exceed existing debt service. Review the debt schedule.");
  }

  function phase(label: string, start: number, retained: number | null, added: number | null, yearly = false): Phase {
    const service = sum([retained, added]);
    const annual = service == null ? null : cents(service * (yearly ? 1 : 12));
    const coverage = annual && annualIncome != null && Number.isFinite(annualIncome) ? annualIncome / annual : null;
    const shortfall = annual == null || documentedAnnual == null || !Number.isFinite(documentedAnnual)
      ? null : cents(Math.max(0, annual - documentedAnnual));
    const freed = baseline == null || service == null ? null : cents(baseline * (yearly ? 12 : 1) - service);
    return { label, start, retained, payments: added, service, freed, coverage, shortfall };
  }

  const today = phase("Today", 0, baseline, 0);
  const months = Array.from({ length: horizon }, (_, index) => {
    const month = index + 1;
    const retired = removed(month);
    const retained = baseline == null || retired == null || retired < 0 || cents(baseline - retired) < 0 ? null : cents(baseline - retired);
    const unpriced = invalid || hasConflict || selected.some(loan => unavailable.has(loan.id) && loan.start_month <= month);
    return phase(`Month ${month}`, month, retained, unpriced ? null : cents(payments[month] ?? 0));
  });
  const year = months.slice(0, 12);
  const firstYear = phase("First year", 1, sum(year.map(m => m.retained)), sum(year.map(m => m.payments)), true);
  const starts = [...events].filter(start => start <= horizon).sort((a, b) => a - b);
  const phases = starts.map((start, index) => {
    const next = starts[index + 1];
    const label = next == null ? `Month ${start} on` : next === start + 1 ? `Month ${start}` : `Months ${start}–${next - 1}`;
    const month = months[start - 1];
    const active = selected.filter(loan => loan.start_month <= start && start < actualEnds.get(loan.id)!);
    const regular = sum(active.map(loan => {
      const rows = loans[loan.id].rows;
      const first = rows.find(row => row.month > start - loan.start_month);
      if (!first) return null;
      if (start === loan.start_month) return loans[loan.id].monthly;
      if (loan.structure === "interest_only" || loan.io_months === loan.term_months) {
        return cents(first.interest * periods[loan.frequency] / 12 + loan.extra_monthly);
      }
      const extra = loan.frequency === "monthly" ? 0 : loan.extra_monthly;
      return cents(first.payment * periods[loan.frequency] / 12 + extra);
    }));
    return phase(label, start, month.retained, month.payments == null ? null : regular);
  });
  return { loans, today, phases, firstYear, months, errors, warnings };
}
