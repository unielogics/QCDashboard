import type { CoveragePlanComparisonTotal } from "./coveragePlanComparison";
import type { Obligation } from "./financialCockpit";

export type CoveragePayoffRangeTotal = CoveragePlanComparisonTotal;
export type CoveragePayoffRangeInput = {
  obligations: Obligation[];
  retire: string[];
  currency?: string | null;
  sourceIntegrity?: boolean;
  unresolvedSelections?: boolean;
  recordedPayoffs?: Record<string, number | null>;
  /** Expected server calculation day; omitted means the latest selected reading day. */
  on?: string | null;
  pending?: boolean;
};
export type CoveragePayoffRange = {
  currency: string | null;
  selectedCount: number;
  estimatedCount: number;
  enteredFallbackCount: number;
  fallbackReasons: Array<{ code: string; message: string; count: number }>;
  estimate: CoveragePayoffRangeTotal;
  entered: CoveragePayoffRangeTotal;
  quoted: CoveragePayoffRangeTotal;
  /** Endpoints keep their meaning; they are never sorted into a false floor/ceiling. */
  range: { estimate: number; entered: number } | null;
  order: "estimate_below_input" | "equal" | "estimate_above_input" | null;
  estimatedOn: string | null;
  statedAsOf: { earliest: string | null; latest: string | null };
  needsReview: boolean;
  reasons: string[];
  basis: string;
};

type Row = Obligation & { status?: string; duplicate_of_id?: string | null; currency?: string | null };
const amount = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const cents = (value: number): number | null => {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Number.isFinite(rounded) ? rounded : null;
};
function day(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}
const unknown = (missingCount: number): CoveragePayoffRangeTotal => ({ amount: null, knownSubtotal: null, missingCount, complete: false });
function total(values: Array<number | null>, missing = 0): CoveragePayoffRangeTotal {
  const known = values.filter((value): value is number => value != null);
  const missingCount = values.length - known.length + missing;
  const subtotal = cents(known.reduce((sum, value) => sum + value, 0));
  if (subtotal == null) return unknown(Math.max(missingCount, 1));
  return { amount: missingCount ? null : subtotal,
    knownSubtotal: known.length || !missingCount ? subtotal : null, missingCount, complete: missingCount === 0 };
}

const FALLBACK = {
  revolving: "Revolving balances retained as entered; future draws and payments are not projected.",
  delinquent: "Delinquent balances retained as entered; scheduled payments cannot be assumed.",
  needs_date: "Balances without a valid statement date retained as entered.",
  needs_payment: "Balances without a supported payment amount retained as entered.",
  needs_rate: "Balances without a required interest rate retained as entered.",
  not_started: "Balances whose start date has not arrived retained as entered.",
  no_balance: "Rows without a supported balance projection retained as entered where known.",
  no_estimate: "Balances without a calculated reading retained as entered.",
  invalid_estimate: "Unsupported or invalid calculated readings replaced by entered balances where known.",
  changed_balance: "Changed balance inputs retained as entered until their estimate is refreshed.",
  changed_date: "Changed statement dates retained as entered until their estimate is refreshed.",
  stale_estimate: "Readings from another calculation day replaced by entered balances where known.",
  pending: "Entered balances retained while their updated readings are being calculated.",
} satisfies Record<string, string>;
type FallbackCode = keyof typeof FALLBACK;

/** Aggregate backend readings only. This never projects payments or sizes a loan. */
export function coveragePayoffRange(input: CoveragePayoffRangeInput): CoveragePayoffRange {
  const requested = new Set(input.retire), byId = new Map<string, Row>();
  const reasons = new Set<string>();
  let integrity = input.sourceIntegrity !== false;
  for (const row of input.obligations as Row[]) {
    if (row.kind === "payee" || row.duplicate_of_id || row.status && row.status !== "active") continue;
    const prior = byId.get(row.id);
    if (prior && JSON.stringify([prior.balance, prior.balance_as_of, prior.currency, prior.payoff_requires_review, prior.today])
      !== JSON.stringify([row.balance, row.balance_as_of, row.currency, row.payoff_requires_review, row.today])) {
      integrity = false;
      reasons.add("Conflicting obligation identities must be reconciled before combining a payoff range.");
    } else if (row.id) byId.set(row.id, row);
  }
  const rows = [...byId.values()].filter(row => requested.has(row.id));
  const absent = [...requested].filter(id => !byId.has(id)).length;
  const missingSelection = absent || (input.unresolvedSelections ? 1 : 0);
  if (missingSelection) reasons.add("Some selected loans no longer match the current debt schedule. Review those selections.");
  let currency = input.currency === undefined ? "USD" : input.currency?.trim().toUpperCase() || null;
  if (currency != null && !/^[A-Z]{3}$/.test(currency)) currency = null;
  if (currency == null || rows.some(row => row.currency != null && row.currency.trim().toUpperCase() !== currency)) {
    integrity = false;
    reasons.add("A payoff range needs one confirmed common currency; no conversion is assumed.");
  }
  if (input.sourceIntegrity === false) reasons.add("Confirm the debt source and business association before relying on the selected totals.");
  const unavailableCount = Math.max(rows.length + missingSelection, 1);
  const entered = integrity ? total(rows.map(row => amount(row.balance)), missingSelection) : unknown(unavailableCount);
  const quoted = integrity ? total(rows.map(row => row.payoff_requires_review ? null : amount(input.recordedPayoffs?.[row.id])), missingSelection) : unknown(unavailableCount);
  const dates = rows.map(row => day(row.balance_as_of) ?? (amount(row.balance) === amount(row.today?.stated_balance) ? day(row.today?.as_of) : null))
    .filter((value): value is string => value != null).sort();
  const readingDays = rows.filter(row => row.today?.status === "estimated" || row.today?.status === "interest_only")
    .map(row => day(row.today?.on)).filter((value): value is string => value != null).sort();
  const expectedDay = input.on === undefined ? readingDays.at(-1) ?? null : day(input.on);
  let estimatedCount = 0, enteredFallbackCount = 0;
  const fallbackCounts = new Map<FallbackCode, number>();
  function fallback(row: Row, code: FallbackCode) {
    fallbackCounts.set(code, (fallbackCounts.get(code) ?? 0) + 1);
    const enteredAmount = amount(row.balance);
    if (enteredAmount != null) enteredFallbackCount++;
    return enteredAmount;
  }
  function reading(row: Row): number | null {
    if (!integrity) return null;
    const stated = amount(row.balance), today = row.today;
    if (stated == null) return fallback(row, "no_balance");
    if (input.pending) return fallback(row, "pending");
    if (!today) return fallback(row, "no_estimate");
    if (today.status !== "estimated" && today.status !== "interest_only") {
      const code = Object.prototype.hasOwnProperty.call(FALLBACK, today.status) ? today.status as FallbackCode : "invalid_estimate";
      return fallback(row, code);
    }
    if (today.kind === "revolving") return fallback(row, "revolving");
    const value = amount(today.balance), oldInput = amount(today.stated_balance);
    if (value == null || oldInput == null) return fallback(row, "invalid_estimate");
    if (Math.abs(stated - oldInput) > 0.005) return fallback(row, "changed_balance");
    const asOf = day(today.as_of), on = day(today.on);
    if (!asOf || !on || asOf > on) return fallback(row, "needs_date");
    if (row.balance_as_of != null && day(row.balance_as_of) !== asOf) return fallback(row, "changed_date");
    if (!expectedDay || on !== expectedDay) return fallback(row, "stale_estimate");
    estimatedCount++;
    if (today.matured || today.paid_pct_doubtful || today.origination && today.origination.reading !== "consistent") {
      reasons.add("Some calculated readings have maturity or origination warnings. Confirm the current lender position.");
    }
    return value;
  }
  const readings = rows.map(reading);
  let estimate = integrity ? total(readings, missingSelection) : unknown(unavailableCount);
  if (!estimatedCount) estimate = unknown(rows.length + missingSelection);
  const fallbackReasons = [...fallbackCounts].map(([code, count]) => ({ code, count, message: FALLBACK[code] }));
  if (enteredFallbackCount) reasons.add(`${enteredFallbackCount} entered ${enteredFallbackCount === 1 ? "amount is" : "amounts are"} retained in the calculation; no payment reduction is assumed for those rows.`);
  if (!entered.complete) reasons.add("The full selected input total is unavailable; known subtotals are not a complete payoff range.");
  if (rows.length && !estimatedCount) reasons.add("No selected row has a usable calculated estimate. Only the entered amounts are available.");
  const range = rows.length && estimate.complete && entered.complete && estimate.amount != null && entered.amount != null
    ? { estimate: estimate.amount, entered: entered.amount } : null;
  const order = range ? range.estimate > range.entered ? "estimate_above_input" : range.estimate < range.entered ? "estimate_below_input" : "equal" : null;
  if (order === "estimate_above_input") reasons.add("The calculated estimate exceeds the entered amount. Confirm the inputs; the endpoints have not been clamped or relabeled.");
  const basis = `Scheduled-payment illustration${estimatedCount && expectedDay ? ` as of ${expectedDay}` : ""}${enteredFallbackCount ? `; ${enteredFallbackCount} entered ${enteredFallbackCount === 1 ? "amount" : "amounts"} retained` : ""}. This is not a guaranteed lender payoff. Estimates do not replace entered balances; saved closing payoffs are separate funding inputs.`;
  return { currency, selectedCount: rows.length, estimatedCount, enteredFallbackCount, fallbackReasons,
    estimate, entered, quoted, range, order, estimatedOn: estimatedCount ? expectedDay : null,
    statedAsOf: { earliest: dates[0] ?? null, latest: dates.at(-1) ?? null },
    needsReview: reasons.size > 0 || !quoted.complete, reasons: [...reasons], basis };
}
