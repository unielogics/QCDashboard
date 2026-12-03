export const FUNDING_OPPORTUNITY_STATES = ["opportunity", "improving", "needs_review", "watch", "unavailable", "pending", "error", "inactive"] as const;
export type FundingOpportunityState = (typeof FUNDING_OPPORTUNITY_STATES)[number];
export type FundingOpportunityChange = {
  metric: string; label: string; before: unknown; after: unknown; delta: number | null;
  unit: string | null; comparable: boolean;
};
export type FundingOpportunitySummary = {
  profile_id: string; revision: number; state: FundingOpportunityState; label: string; reason: string;
  as_of: string | null; is_new: boolean; reviewed_at: string | null;
  metrics: Record<string, unknown>; changes: FundingOpportunityChange[];
};
export type FundingOpportunityRecord = {
  id: string; revision: number; state: FundingOpportunityState; label: string; reason: string;
  evaluated_at: string | null; input_signature: string | null; reviewed_at: string | null;
  metrics: Record<string, unknown>; changes: FundingOpportunityChange[];
  reasons: unknown[]; supported_programs: unknown[];
};
export type FundingOpportunityDetail = {
  summary: FundingOpportunitySummary; current: FundingOpportunityRecord | null; history: FundingOpportunityRecord[];
};
export type FundingOpportunityTarget = { profileId: string; name: string; intakeId?: string | null; href?: string | null };
export type FundingOpportunityFilter = "all" | "opportunity" | "improving" | "needs_review" | "pending" | "unavailable" | "watch";
export const FUNDING_OPPORTUNITY_FILTERS: Array<{ value: FundingOpportunityFilter; label: string }> = [
  { value: "all", label: "All funding signals" }, { value: "opportunity", label: "Opportunity identified" },
  { value: "improving", label: "Improving" }, { value: "needs_review", label: "Needs review" },
  { value: "pending", label: "Check pending" }, { value: "unavailable", label: "Not evaluated / unavailable" }, { value: "watch", label: "Watch" },
];
const LABELS: Record<FundingOpportunityState, string> = {
  opportunity: "Opportunity identified", improving: "Improving", needs_review: "Needs review", watch: "Watch",
  unavailable: "Unavailable", pending: "Check pending", error: "Check unavailable", inactive: "Inactive",
};
export const fundingOpportunityStaff = (role: string | null | undefined) => role === "super_admin" || role === "loan_exec";
export const fundingOpportunityLabel = (summary?: FundingOpportunitySummary | null) => summary ? summary.label || LABELS[summary.state] || "Not evaluated" : "Not evaluated";
export const fundingOpportunityTone = (state?: FundingOpportunityState) => state === "opportunity" ? "ok" : state === "improving" || state === "needs_review" ? "warn" : "mut";
export const fundingOpportunityMatches = (summary: FundingOpportunitySummary | null | undefined, filter: FundingOpportunityFilter = "all") => filter === "all" || (filter === "unavailable" ? !summary || summary.state === "unavailable" || summary.state === "error" : summary?.state === filter);
export const opportunityText = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
export const opportunityNumber = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
export const opportunityObject = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
function state(value: unknown): FundingOpportunityState {
  return FUNDING_OPPORTUNITY_STATES.includes(value as FundingOpportunityState) ? value as FundingOpportunityState : "unavailable";
}
function changes(value: unknown): FundingOpportunityChange[] {
  return Array.isArray(value) ? value.map(opportunityObject).filter(item => opportunityText(item.metric) || opportunityText(item.label)).map(item => ({
    metric: opportunityText(item.metric) || "metric", label: opportunityText(item.label) || opportunityText(item.metric) || "Financial change",
    before: item.before ?? null, after: item.after ?? null, delta: opportunityNumber(item.delta), unit: opportunityText(item.unit), comparable: item.comparable === true,
  })) : [];
}
function record(value: unknown): FundingOpportunityRecord | null {
  if (!value || typeof value !== "object") return null;
  const item = opportunityObject(value);
  return { id: opportunityText(item.id) || "", revision: opportunityNumber(item.revision) ?? 0, state: state(item.state),
    label: opportunityText(item.label) || LABELS[state(item.state)], reason: opportunityText(item.reason) || "No explanation recorded.",
    evaluated_at: opportunityText(item.evaluated_at), input_signature: opportunityText(item.input_signature), reviewed_at: opportunityText(item.reviewed_at),
    metrics: opportunityObject(item.metrics), changes: changes(item.changes), reasons: Array.isArray(item.reasons) ? item.reasons : [], supported_programs: Array.isArray(item.supported_programs) ? item.supported_programs : [] };
}
export function normalizeFundingOpportunityDetail(value: unknown, profileId: string): FundingOpportunityDetail {
  const detail = opportunityObject(value), raw = opportunityObject(detail.summary);
  if (opportunityText(raw.profile_id) && raw.profile_id !== profileId) throw new Error("This funding signal belongs to another file. Reload this file to continue.");
  const current = record(detail.current), summaryState = state(raw.state);
  return { summary: { profile_id: profileId, revision: opportunityNumber(raw.revision) ?? current?.revision ?? 0,
    state: summaryState, label: opportunityText(raw.label) || LABELS[summaryState], reason: opportunityText(raw.reason) || current?.reason || "No funding evaluation has been recorded.",
    as_of: opportunityText(raw.as_of) || current?.evaluated_at || null, is_new: raw.is_new === true, reviewed_at: opportunityText(raw.reviewed_at),
    metrics: opportunityObject(raw.metrics), changes: changes(raw.changes) }, current, history: Array.isArray(detail.history) ? detail.history.map(record).filter((item): item is FundingOpportunityRecord => item !== null) : [] };
}
export function fundingOpportunityValue(value: unknown, unit?: string | null, currency?: string | null): string {
  const number = opportunityNumber(value);
  if (number == null) return opportunityText(value) || "Unavailable";
  if (unit === "x" || unit === "ratio") return `${number.toFixed(2)}x`;
  if (unit === "%" || unit === "percent" || unit === "pct") return `${number.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const period = unit === "currency/year" ? "/yr" : unit === "currency/month" ? "/mo" : "";
  const code = unit && /^[A-Z]{3}$/i.test(unit) ? unit.toUpperCase() : unit === "dollars" ? "USD" : currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
  if (period || unit === "currency" || code) {
    if (code) {
      try { return `${new Intl.NumberFormat("en-US", { style: "currency", currency: code, maximumFractionDigits: 0 }).format(number)}${period}`; } catch { /* Keep unrecognized currency explicit below. */ }
    }
    return `${number.toLocaleString("en-US", { maximumFractionDigits: 2 })}${period} · currency unconfirmed`;
  }
  return `${number.toLocaleString("en-US", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;
}

export type FundingOpportunityInlineMetric = {
  key: "monthly_responsibility" | "total_debt_balance" | "annual_earnings" | "dscr";
  label: string; value: string; hint: string | null; description: string;
};

/** Present recorded totals independently; the DSCR denominator is not a payment total. */
export function fundingOpportunityInlineMetrics(summary?: FundingOpportunitySummary | null): FundingOpportunityInlineMetric[] {
  const stale = Boolean(summary && ["pending", "error", "inactive"].includes(summary.state));
  const metrics: Record<string, unknown> = stale ? {} : opportunityObject(summary?.metrics);
  const availability = !summary ? "Not evaluated" : stale ? fundingOpportunityLabel(summary) : "Unavailable";
  const debtCurrency = opportunityText(metrics.debt_totals_currency);
  const earningsCurrency = opportunityText(metrics.currency);
  const basis = ({ accepted_debt_schedule: "Accepted debt schedule", completed_saved_schedule: "Completed saved schedule", declared_none: "Declared no debt", unavailable: "Saved schedule unavailable" } as Record<string, string>)[String(metrics.debt_totals_basis)] || "Saved debt schedule";
  const debtReason = opportunityText(metrics.debt_totals_reason);
  const amount = (value: unknown, currency: string | null) => {
    const number = opportunityNumber(value);
    return number == null ? "—" : currency ? fundingOpportunityValue(number, currency) : number.toLocaleString("en-US", { maximumFractionDigits: 2 });
  };
  const debt = (key: "monthly_responsibility" | "total_debt_balance", label: string, meaning: string): FundingOpportunityInlineMetric => {
    const complete = metrics[`${key}_complete`] === true;
    const number = complete ? opportunityNumber(metrics[key]) : null;
    return { key, label, value: amount(number, debtCurrency),
      hint: number != null && !debtCurrency ? "Currency unconfirmed" : !stale && summary && metrics[`${key}_complete`] === false ? "Review schedule" : null,
      description: number == null ? debtReason || availability : `${meaning} · ${basis}${debtCurrency ? ` · ${debtCurrency}` : " · currency unconfirmed"}` };
  };
  const ebitda = opportunityNumber(metrics.ebitda_annual);
  const earnings = opportunityNumber(metrics.earnings_annual);
  const kind = opportunityText(metrics.earnings_kind) || "";
  const tax = /tax/i.test(kind) || /tax/i.test(opportunityText(metrics.earnings_label) || "");
  const income = ebitda ?? earnings;
  const earningsLabel = ebitda != null ? "Annual EBITDA" : tax ? "Annual earnings (tax est.)" : earnings != null ? "Annual earnings (est.)" : "Annual EBITDA";
  const dscr = opportunityNumber(metrics.dscr);
  const provisionalDscr = dscr != null && !opportunityText(metrics.source_signature);
  return [
    debt("monthly_responsibility", "Monthly responsibility", "All active saved contractual monthly payments"),
    debt("total_debt_balance", "Total debt balance", "Reported saved balances"),
    { key: "annual_earnings", label: earningsLabel, value: amount(income, earningsCurrency), hint: income != null && !earningsCurrency ? "Currency unconfirmed" : null,
      description: income == null ? availability : [opportunityText(metrics.earnings_label) || earningsLabel, opportunityText(metrics.period), earningsCurrency || "Currency unconfirmed"].filter(Boolean).join(" · ") },
    { key: "dscr", label: provisionalDscr ? "DSCR (est.)" : "DSCR", value: dscr == null ? "—" : fundingOpportunityValue(dscr, "x"), hint: provisionalDscr ? "Needs source review" : null,
      description: dscr == null ? availability : provisionalDscr ? "Provisional coverage ratio; review the source basis." : "Recorded debt service coverage ratio" },
  ];
}
