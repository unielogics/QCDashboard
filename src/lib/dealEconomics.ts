import { fileWorkspaceHref } from "./fileWorkspace";

export type FeeCategory = "origination" | "consulting";
export type FeePricingControl = {
  row_id: string | null;
  method: "fixed" | "percent";
  value: number | null;
  editable: boolean;
  origin?: string | null;
  source_ref?: string | null;
};
export type FeeEconomicsRow = {
  id: string;
  label: string;
  category: FeeCategory;
  method: "fixed" | "percent";
  value: number | null;
  basis: string;
  amount: number | null;
  enabled: boolean;
  payer: string;
  recipient_role: string;
  applicability: string;
  applies: boolean | null;
};
/** Server-calculated QC closing fees; never add these to legacy fee scalars. */
export type FeeEconomics = {
  source: "deal_budget" | "legacy";
  budget_revision: number;
  currency: string | null;
  amount_basis: "accepted_amount" | "proposal_amount" | "requested_amount" | "unavailable";
  basis_amount: number | null;
  /** Current contractual gross principal used by pricing caps, independent of accepted earnings basis. */
  pricing_loan_amount?: number | null;
  origination_amount: number | null;
  consulting_amount: number | null;
  total_amount: number | null;
  known_subtotal: number;
  complete: boolean;
  rows: FeeEconomicsRow[];
  origination_pricing: FeePricingControl | null;
  consulting_pricing: FeePricingControl | null;
};
export type FeePricingPatch = {
  expected_budget_revision: number;
  origination?: Pick<FeePricingControl, "method" | "value"> & { row_id?: string | null };
  consulting?: Pick<FeePricingControl, "method" | "value"> & { row_id?: string | null };
};
export type ProjectedFeeEconomics = Omit<FeeEconomics, "amount_basis"> & {
  amount_basis: FeeEconomics["amount_basis"] | "actual_funded_amount" | "recorded_funded_amount" | "approved_amount";
  amount_source?: string | null;
  financing_ref?: { term_kind?: string | null; term_sheet_id?: string | null; term_sheet_version?: number | null; facility_id?: string | null } | null;
};
export type ClosingMilestone = {
  date: string | null; source: string; label: string; is_actual: boolean;
  status: "unrecorded" | "planned" | "scheduled" | "closed" | "funded";
  edit_action: "none" | "manage_closing" | "edit_terms" | "edit_plan" | "edit_loan" | "edit_estimate" | "view_servicing";
  facility_id?: string | null; term_kind?: string | null; term_sheet_id?: string | null; term_sheet_version?: number | null;
};
export type FeePricingRead = {
  fee_economics: FeeEconomics;
  projected_fee_economics?: ProjectedFeeEconomics | null;
  closing_milestone?: ClosingMilestone | null;
  default_origination_percent: number;
  default_program_key: string | null;
  qc_fee_cap_percent: number | null;
};

export function feeBasisLabel(basis: ProjectedFeeEconomics["amount_basis"]): string {
  return basis === "actual_funded_amount" ? "Funded loan amount" : basis === "recorded_funded_amount" ? "Recorded funded amount" : basis === "approved_amount" ? "Approved loan amount" : basis === "accepted_amount" ? "Accepted amount" : basis === "proposal_amount" ? "Proposed amount · estimate" : basis === "requested_amount" ? "Requested amount · estimate" : "Amount not established";
}
export type FeeEconomicsSource = {
  fee_economics?: FeeEconomics | null;
  projected_fee_economics?: ProjectedFeeEconomics | null;
  accepted_amount?: number | null;
  forecast_fee_points?: number | null;
  origination_fee_points?: number | null;
  forecast_consulting_fee?: number | null;
  forecast_origination_earnings?: number | null;
  forecast_consulting_earnings?: number | null;
  forecast_earnings?: number | null;
};

export function formatClosingMilestoneDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function economicsWorkflowHref(row: { source_kind?: string; source_id?: string; intake_id?: string | null; loan_id?: string | null; deal_id?: string | null; source_url?: string | null; closing_milestone?: ClosingMilestone | null }): string | null {
  const milestone = row.closing_milestone;
  if (milestone?.facility_id && (milestone.edit_action === "view_servicing" || milestone.is_actual)) return `/loans/servicing/${encodeURIComponent(milestone.facility_id)}`;
  const loanId = row.loan_id ?? (row.source_kind === "loan" ? row.source_id : null);
  if (loanId) return `/loans/${encodeURIComponent(loanId)}${milestone?.edit_action === "manage_closing" || milestone?.is_actual ? "?tab=wire" : ""}`;
  const intakeId = row.intake_id ?? (row.source_kind === "intake" ? row.source_id : null);
  if (intakeId) return fileWorkspaceHref(intakeId, { tool: milestone?.edit_action === "edit_plan" ? "coverage" : "terms" });
  return row.deal_id ? `/deals/${encodeURIComponent(row.deal_id)}` : row.source_url?.startsWith("/") && !row.source_url.startsWith("//") && !row.source_url.includes("\\") ? row.source_url : null;
}

export function formatFeeMoney(amount: number | null | undefined, currency: string | null = "USD"): string {
  if (amount == null || !Number.isFinite(amount)) return "Not available";
  const digits = Number.isInteger(amount) ? 0 : 2;
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: digits }).format(amount); } catch { /* Show the amount without inventing a currency. */ }
  }
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: digits })} (currency unconfirmed)`;
}

/** Show the saved method, including itemized rows; labels never determine payee. */
export function feePricingLabel(economics: FeeEconomics | ProjectedFeeEconomics, category: FeeCategory): string {
  const rows = economics.rows.filter(row => row.category === category && row.enabled);
  const pricing = economics[`${category}_pricing`];
  const label = (method: "fixed" | "percent", value: number | null) => value == null || !Number.isFinite(value)
    ? "Amount not set"
    : method === "percent" ? `${value.toLocaleString("en-US", { maximumFractionDigits: 4 })}%` : `${formatFeeMoney(value, economics.currency)} fixed`;
  if (rows.length > 1) return `${rows.length} itemized fees`;
  if (rows.length === 1) return label(rows[0].method, rows[0].value);
  return pricing?.value != null ? label(pricing.method, pricing.value) : "Not set";
}

/** Missing canonical earnings stay missing, even if obsolete scalars are present. */
export function expectedDealEarnings(source: FeeEconomicsSource): number | null {
  if (source.fee_economics != null) return finiteAmount(source.forecast_earnings);
  return finiteAmount(source.forecast_earnings) ?? calculateDealEarnings(source.accepted_amount, source.forecast_fee_points ?? source.origination_fee_points, source.forecast_consulting_fee);
}

/** Current working projection. Accepted-only collection forecasts remain separate. */
export function projectedFeeEconomics(source: FeeEconomicsSource) {
  const economics = source.projected_fee_economics ?? source.fee_economics;
  if (economics) return {
    total: finiteAmount(economics.total_amount),
    origination: finiteAmount(economics.origination_amount),
    consulting: finiteAmount(economics.consulting_amount),
    originationPricing: feePricingLabel(economics, "origination"),
    consultingPricing: feePricingLabel(economics, "consulting"),
    currency: economics.currency,
    complete: economics.complete,
    knownSubtotal: finiteAmount(economics.known_subtotal),
    basisAmount: finiteAmount(economics.basis_amount),
    basisLabel: feeBasisLabel(economics.amount_basis),
    needsAmount: economics.amount_basis === "unavailable" && economics.rows.some(row => row.enabled && row.applies !== false && row.method === "percent" && row.value != null && row.value !== 0),
  };
  // Older responses may only contain accepted forecasts; never invent a default rate.
  const legacy = feeEconomicsPresentation(source);
  return { total: legacy.earnings, origination: legacy.origination, consulting: legacy.consulting, originationPricing: legacy.originationPricing, consultingPricing: legacy.consultingPricing, currency: legacy.currency, complete: legacy.complete, knownSubtotal: legacy.knownSubtotal, basisAmount: finiteAmount(source.accepted_amount), basisLabel: "Saved file pricing", needsAmount: false };
}

function finiteAmount(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

export function feeEconomicsPresentation(source: FeeEconomicsSource) {
  const economics = source.fee_economics;
  const earnings = expectedDealEarnings(source);
  const preview = economics?.amount_basis === "proposal_amount" || economics?.amount_basis === "requested_amount";
  if (economics) return {
    earnings,
    currency: economics.currency,
    origination: finiteAmount(source.forecast_origination_earnings) ?? (!preview ? finiteAmount(economics.origination_amount) : null),
    consulting: finiteAmount(source.forecast_consulting_earnings) ?? (!preview ? finiteAmount(economics.consulting_amount) : null),
    originationPricing: feePricingLabel(economics, "origination"),
    consultingPricing: feePricingLabel(economics, "consulting"),
    preview,
    previewTotal: preview ? finiteAmount(economics.total_amount) : null,
    previewOrigination: preview ? finiteAmount(economics.origination_amount) : null,
    previewConsulting: preview ? finiteAmount(economics.consulting_amount) : null,
    previewLabel: feeBasisLabel(economics.amount_basis),
    complete: economics.complete,
    knownSubtotal: finiteAmount(economics.known_subtotal),
    basis: economics.amount_basis,
  };
  const points = source.forecast_fee_points ?? source.origination_fee_points;
  return {
    earnings,
    currency: "USD",
    origination: finiteAmount(source.forecast_origination_earnings) ?? (source.accepted_amount != null && points != null ? source.accepted_amount * points / 100 : null),
    consulting: finiteAmount(source.forecast_consulting_fee),
    originationPricing: points == null ? "Not set" : `${points.toLocaleString("en-US", { maximumFractionDigits: 4 })}%`,
    consultingPricing: source.forecast_consulting_fee == null ? "Not set" : `${formatFeeMoney(source.forecast_consulting_fee)} fixed`,
    preview: false,
    previewTotal: null,
    previewOrigination: null,
    previewConsulting: null,
    previewLabel: "Accepted amount",
    complete: earnings != null,
    knownSubtotal: earnings,
    basis: "accepted_amount" as const,
  };
}

export type DealEconomicsDraftValues = {
  acceptedAmount: string;
  originationFeePoints: string;
  consultingFee: string;
};

export type ParsedDealEconomics = {
  acceptedAmount: number | null;
  originationFeePoints: number | null;
  consultingFee: number | null;
  acceptedAmountValid: boolean;
  originationFeePointsValid: boolean;
  consultingFeeValid: boolean;
  valid: boolean;
  earnings: number | null;
};

function parseOptionalNumber(value: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Expected QC earnings use the amount the client accepted, never a requested
 * or approved fallback. A fixed consulting fee can stand on its own.
 */
export function calculateDealEarnings(
  acceptedAmount: number | null | undefined,
  originationFeePoints: number | null | undefined,
  consultingFee: number | null | undefined,
): number | null {
  const hasPercentageEarnings = acceptedAmount != null && originationFeePoints != null;
  if (!hasPercentageEarnings && consultingFee == null) return null;
  const percentageEarnings = hasPercentageEarnings
    ? Number(acceptedAmount) * Number(originationFeePoints) / 100
    : 0;
  return percentageEarnings + Number(consultingFee ?? 0);
}

export function parseDealEconomicsDraft(
  values: DealEconomicsDraftValues,
  options: { maxOriginationFeePoints?: number | null } = {},
): ParsedDealEconomics {
  const acceptedAmount = parseOptionalNumber(values.acceptedAmount);
  const originationFeePoints = parseOptionalNumber(values.originationFeePoints);
  const consultingFee = parseOptionalNumber(values.consultingFee);
  const acceptedAmountValid = values.acceptedAmount.trim() === "" || (acceptedAmount != null && acceptedAmount >= 0);
  const maxOriginationFeePoints = options.maxOriginationFeePoints ?? 100;
  const originationFeePointsValid = values.originationFeePoints.trim() === ""
    || (originationFeePoints != null && originationFeePoints >= 0 && originationFeePoints <= maxOriginationFeePoints);
  const consultingFeeValid = values.consultingFee.trim() === "" || (consultingFee != null && consultingFee >= 0);
  return {
    acceptedAmount,
    originationFeePoints,
    consultingFee,
    acceptedAmountValid,
    originationFeePointsValid,
    consultingFeeValid,
    valid: acceptedAmountValid && originationFeePointsValid && consultingFeeValid,
    earnings: calculateDealEarnings(acceptedAmount, originationFeePoints, consultingFee),
  };
}

/** Human-readable review copy; policy reason codes stay out of the editor. */
export function feeReviewMessage(reason?: string | null, cap?: number | null): string {
  if (reason && reason !== "legacy_qc_fee_above_published_cap") return reason;
  return cap == null ? "Review the saved origination pricing against the selected program’s fee policy." : `Saved origination pricing exceeds the configured ${cap}% program limit. Review the closing fees.`;
}
