import type { LocalPlanEvaluation } from "./cockpitSimulation";
import type { Obligation } from "./financialCockpit";

/** A missing amount is never included as zero in a complete total. */
export type CoveragePlanComparisonTotal = {
  amount: number | null;
  knownSubtotal: number | null;
  missingCount: number;
  complete: boolean;
};

export type CoveragePlanComparisonEvaluation = Partial<Pick<LocalPlanEvaluation,
  "newRegularPayment" | "newPayment" | "loanTerms">>;

type PlanInput = {
  retire: string[];
  evaluation: CoveragePlanComparisonEvaluation;
  newLoanSet: boolean;
  principal?: number | null;
  /** Monthly equivalent of separately modeled recurring fees and expenses. */
  recurringMonthly?: number | null;
  unresolvedSelections?: boolean;
  /** A solved preview has not been applied to this saved plan yet. */
  unavailable?: boolean;
};

export type CoveragePlanComparisonInput = PlanInput & {
  obligations: Obligation[];
  /** The canonical obligation universe is known, independently of DSCR. */
  existingDebtKnown: boolean;
  noDebtDeclared?: boolean;
  /** Undefined preserves the legacy USD model; explicit null is unconfirmed. */
  currency?: string | null;
  sourceIntegrity?: boolean;
  pending?: boolean;
  /** Obligation.payoff can be a balance fallback; only these are recorded quotes. */
  recordedPayoffs?: Record<string, number | null>;
  saved?: (PlanInput & { savedAt?: string | null }) | null;
};

export type CoveragePlanComparison = {
  currency: string | null;
  current: { monthly: CoveragePlanComparisonTotal; balance: CoveragePlanComparisonTotal };
  selected: { count: number; monthly: CoveragePlanComparisonTotal; balance: CoveragePlanComparisonTotal; payoff: CoveragePlanComparisonTotal };
  retained: { monthly: CoveragePlanComparisonTotal; balance: CoveragePlanComparisonTotal };
  added: { currency: "USD"; monthly: CoveragePlanComparisonTotal; principal: CoveragePlanComparisonTotal; recurringMonthly: CoveragePlanComparisonTotal };
  working: { monthly: CoveragePlanComparisonTotal; balance: CoveragePlanComparisonTotal; monthlyRelief: number | null };
  saved: { label: "Saved plan on current debt schedule"; savedAt: string | null; monthly: CoveragePlanComparisonTotal; balance: CoveragePlanComparisonTotal } | null;
  /** Positive monthly/balance means a higher working total; positive relief means less to pay. */
  vsSaved: { monthly: number | null; balance: number | null; monthlyRelief: number | null };
  needsReview: boolean;
  reasons: string[];
};

type CanonicalObligation = Obligation & { status?: string; duplicate_of_id?: string | null; currency?: string | null };

const valid = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const round = (value: number): number | null => {
  const result = Math.round((value + Number.EPSILON) * 100) / 100;
  return Number.isFinite(result) ? result : null;
};
const delta = (before: number | null, after: number | null): number | null => before == null || after == null ? null : round(after - before);
const unknown = (count = 1): CoveragePlanComparisonTotal => ({ amount: null, knownSubtotal: null, missingCount: Math.max(count, 1), complete: false });

function total(values: Array<number | null>, trusted = true, extraMissing = 0): CoveragePlanComparisonTotal {
  const known = values.filter((value): value is number => value != null);
  const missingCount = values.length - known.length + extraMissing;
  const sum = round(known.reduce((amount, value) => amount + value, 0));
  if (sum == null) return unknown(missingCount);
  const knownSubtotal = known.length || trusted && !missingCount ? sum : null;
  return { amount: trusted && !missingCount ? sum : null, knownSubtotal,
    missingCount: missingCount || (trusted ? 0 : 1), complete: trusted && !missingCount };
}

function combine(values: CoveragePlanComparisonTotal[], trusted = true): CoveragePlanComparisonTotal {
  const result = total(values.map(value => value.amount), trusted);
  return { ...result, missingCount: Math.max(result.missingCount, values.reduce((sum, value) => sum + value.missingCount, 0)) };
}

/**
 * Actual saved responsibilities, not the DSCR denominator or a bank-payee replay.
 * Saved and working selections use the same current obligations. This is not an
 * immutable historical-source snapshot and does not reevaluate loan schedules.
 */
export function coveragePlanComparison(input: CoveragePlanComparisonInput): CoveragePlanComparison {
  const reasons = new Set<string>();
  const byId = new Map<string, CanonicalObligation>();
  let integrity = input.sourceIntegrity !== false;
  if (!integrity) reasons.add("Confirm the current debt source and its business association before relying on totals.");
  for (const row of input.obligations as CanonicalObligation[]) {
    if (row.kind === "payee" || row.duplicate_of_id || row.status && row.status !== "active") continue;
    if (!row.id) {
      integrity = false;
      reasons.add("An obligation is missing its identity; reconcile the current debt schedule.");
      continue;
    }
    const previous = byId.get(row.id);
    if (previous) {
      if (["monthly", "balance", "payoff", "payoff_requires_review", "currency"].some(key => previous[key as keyof CanonicalObligation] !== row[key as keyof CanonicalObligation])) {
        integrity = false;
        reasons.add("Conflicting duplicate obligation IDs need reconciliation before totals can be combined.");
      }
    } else byId.set(row.id, row);
  }
  const rows = [...byId.values()];
  const noDebt = input.noDebtDeclared === true && !rows.length;
  if (input.noDebtDeclared && rows.length) {
    integrity = false;
    reasons.add("The no-debt declaration conflicts with active obligations.");
  }
  let currency = input.currency === undefined ? "USD" : input.currency?.trim().toUpperCase() || null;
  if (currency != null && !/^[A-Z]{3}$/.test(currency)) currency = null;
  if (noDebt && (input.newLoanSet || input.saved?.newLoanSet || valid(input.recurringMonthly) || valid(input.saved?.recurringMonthly))) currency = "USD";
  if (rows.some(row => row.currency != null && row.currency.trim().toUpperCase() !== currency)) {
    integrity = false;
    reasons.add("Obligations do not have one confirmed common currency.");
  }
  const amountsKnown = integrity && (currency != null || noDebt);
  if (!amountsKnown && integrity) reasons.add("Confirm the debt currency before combining payments or balances.");
  const universeKnown = (input.existingDebtKnown || noDebt) && (rows.length > 0 || noDebt);
  if (!universeKnown) reasons.add("Confirm the current debt schedule; an empty or partial source is not a no-debt declaration.");
  const sumRows = (group: CanonicalObligation[], key: "monthly" | "balance", trusted = true, missing = 0) => amountsKnown
    ? total(group.map(row => valid(row[key])), trusted, missing) : unknown();
  const current = { monthly: sumRows(rows, "monthly", universeKnown), balance: sumRows(rows, "balance", universeKnown) };

  function evaluate(plan: PlanInput, pending = false) {
    const requested = new Set(plan.retire);
    const selected = rows.filter(row => requested.has(row.id));
    const retained = rows.filter(row => !requested.has(row.id));
    const absent = [...requested].filter(id => !byId.has(id)).length;
    const unresolved = absent || (plan.unresolvedSelections ? 1 : 0);
    if (unresolved) reasons.add("Review previous or unresolved payoff selections before relying on after-plan totals.");
    const selectedTotals = { count: selected.length,
      monthly: sumRows(selected, "monthly", !unresolved, unresolved),
      balance: sumRows(selected, "balance", !unresolved, unresolved),
      payoff: amountsKnown ? total(selected.map(row => row.payoff_requires_review ? null : valid(input.recordedPayoffs?.[row.id])), !unresolved, unresolved) : unknown() };
    const retainedTotals = { monthly: sumRows(retained, "monthly", universeKnown && !unresolved, unresolved),
      balance: sumRows(retained, "balance", universeKnown && !unresolved, unresolved) };
    // The stress-equivalent newPayment is intentionally not a regular payment.
    const monthly = plan.newLoanSet ? valid(plan.evaluation.newRegularPayment) : 0;
    const principal = plan.newLoanSet ? valid(plan.evaluation.loanTerms?.amount) ?? valid(plan.principal) : 0;
    const recurring = plan.recurringMonthly === undefined ? 0 : valid(plan.recurringMonthly);
    const added = { currency: "USD" as const, monthly: pending ? unknown() : total([monthly]),
      principal: total([principal]), recurringMonthly: pending ? unknown() : total([recurring]) };
    const replacementMissing = selected.length > 0 && !plan.newLoanSet;
    if (replacementMissing) reasons.add("Set replacement financing before treating selected payoffs as completed payment relief.");
    const comparable = currency === "USD" || noDebt || !plan.newLoanSet && recurring === 0;
    if (!comparable) reasons.add("Current debt and proposed USD financing or recurring costs cannot be combined without a common currency.");
    if (plan.unavailable) reasons.add("A saved loan calculation has unapplied changes; review and save its principal before comparing that version.");
    const usable = universeKnown && amountsKnown && !unresolved && !replacementMissing && comparable && !pending && !plan.unavailable;
    const blocked = pending || !comparable || !amountsKnown || replacementMissing;
    const after = { monthly: blocked ? unknown() : combine([retainedTotals.monthly, added.monthly, added.recurringMonthly], usable),
      balance: blocked ? unknown() : combine([retainedTotals.balance, added.principal], usable),
      monthlyRelief: null as number | null };
    after.monthlyRelief = delta(after.monthly.amount, current.monthly.amount);
    return { selected: selectedTotals, retained: retainedTotals, added, after };
  }

  const draft = evaluate(input, input.pending === true);
  if (!draft.selected.payoff.complete) reasons.add("Some selected debts have no confirmed recorded payoff; stated balances are shown separately.");
  const prior = input.saved ? evaluate(input.saved) : null;
  const saved = prior && input.saved ? { label: "Saved plan on current debt schedule" as const,
    savedAt: input.saved.savedAt ?? null, monthly: prior.after.monthly, balance: prior.after.balance } : null;
  const monthlyDelta = saved ? delta(saved.monthly.amount, draft.after.monthly.amount) : null;
  return { currency, current, selected: draft.selected, retained: draft.retained, added: draft.added,
    working: draft.after, saved,
    vsSaved: { monthly: monthlyDelta, balance: saved ? delta(saved.balance.amount, draft.after.balance.amount) : null,
      monthlyRelief: monthlyDelta == null ? null : round(-monthlyDelta) },
    needsReview: reasons.size > 0 || !current.monthly.complete || !current.balance.complete || !draft.after.monthly.complete || !draft.after.balance.complete,
    reasons: [...reasons] };
}
