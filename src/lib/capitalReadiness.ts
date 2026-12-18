import type { ChipTone } from "@/components/ds";

export type CapitalReadinessReviewStatus = "provisional" | "awaiting_review" | "confirmed" | "revised";
export type CapitalReadinessBand =
  | "ready_soon"
  | "three_to_six_months"
  | "six_to_twelve_months"
  | "one_plus_year"
  | "insufficient_evidence";
export type CapitalReadinessMetricStatus = "concerning" | "acceptable" | "healthy" | "very_strong" | "unavailable" | "observed" | "accepted";

export type FinancialFactCitation = {
  file_id: string;
  file_name?: string | null;
  page: number;
  quote: string;
  field: string;
  line_label: string;
  value: string | number;
  verified: boolean;
  status?: string;
  tax_form?: string | null;
  tax_line?: string | null;
  content_hash: string;
  analysis_id: string;
  statement_index?: number | null;
  basis?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  currency?: string | null;
};
export type FinancialCitationStatus = "verified" | "partial" | "unverified";
export type FinancialSourcePreviewAction = (fileId: string, page?: number, expectedContentHash?: string) => void;
export type CapitalReadinessFundingPath = {
  version?: string | number;
  status?: "potential_program_fit" | "needs_evidence" | "capital_readiness_recommended" | "needs_review" | "criteria_unavailable";
  advisory_only?: boolean;
  eligible_programs?: Array<{ program_key: string; name: string }>;
  reasons?: string[];
  next_actions?: string[];
  evidence_gaps?: string[];
  program_results?: unknown[];
};

export type CapitalReadinessWarning = {
  code?: string;
  severity?: string;
  detail?: string;
  message?: string;
  detail_es?: string;
  stated?: number | null;
  derived?: number | null;
  difference?: number | null;
  [key: string]: unknown;
};

export type CapitalReadinessPillar = {
  key: string;
  label: string;
  weight: number;
  score: number | null;
  coverage_pct: number;
  status: string;
};

export type CapitalReadinessMetric = {
  key: string;
  label: string;
  value: number | string | null;
  numerator?: number | null;
  denominator?: number | null;
  unit?: string | null;
  status: CapitalReadinessMetricStatus;
  source_period_id?: string | null;
  confidence_pct?: number | null;
  target_value?: number | null;
  source?: {
    kind?: string | null;
    period?: string | null;
    fact_status?: string | null;
    fact_citations?: FinancialFactCitation[];
    citation_status?: FinancialCitationStatus;
    citation_reason?: string | null;
    trend_percentage_points?: number | null;
    not_applicable?: boolean;
    property_policy?: string | null;
    entity_name?: string | null;
    accounting_basis?: string | null;
    currency?: string | null;
    period_start?: string | null;
    period_end?: string | null;
    source_period_ids?: string[];
    aggregation?: string;
    identity_warning?: boolean;
    provisional?: boolean;
    context_warnings?: CapitalReadinessWarning[];
    [key: string]: unknown;
  } | null;
};

export type CapitalReadinessNarrativeItem = string | {
  key?: string;
  title?: string;
  label?: string;
  detail?: string;
  severity?: string;
  impact?: string | number;
  metric_key?: string;
};

export type CapitalReadinessAction = {
  id?: string;
  action_key?: string;
  profile_id?: string;
  version?: number;
  key?: string;
  title?: string;
  label?: string;
  detail?: string;
  phase?: number | string;
  phase_key?: string;
  status?: string;
  owner_user_id?: string | null;
  due_date?: string | null;
  baseline?: Record<string, unknown> | null;
  target?: Record<string, unknown> | null;
  dependencies?: string[];
  required_evidence?: string[];
  expected_impact?: string | number | null;
  created_at?: string;
  updated_at?: string;
};

export type CapitalReadinessPhase = {
  key: string;
  label: string;
  status: "not_started" | "in_progress" | "ready" | "completed";
  description?: string | null;
  actions: CapitalReadinessAction[];
};

export type CapitalReadinessProgramOpportunity = {
  key?: string;
  program_key?: string;
  title?: string;
  label?: string;
  program_name?: string;
  status?: string;
  detail?: string;
  note?: string | null;
  gaps?: string[];
  eligible?: boolean;
  reasons?: string[];
  evidence_gaps?: string[];
  verified_gaps?: Array<{ requirement_key: string; label?: string; status: string }>;
  rule_results?: Array<{
    field: string;
    operator: string;
    required: unknown;
    observed: unknown;
    status: "pass" | "fail" | "unknown" | string;
    negated?: boolean;
    verification_status?: "verified" | "provisional" | "unknown" | "conflicting" | "profile_input" | string;
    source_refs?: Array<{ fact_citations?: FinancialFactCitation[]; [key: string]: unknown }>;
  }>;
};

export type CapitalReadinessSource = {
  kind: string;
  content_hash: string;
  label?: string;
  file_name?: string;
  period?: string;
  review_status?: string;
};

export type CapitalReadinessMetricChange = {
  key: string;
  previous_value: number | string | null;
  current_value: number | string | null;
  value_delta: number | null;
  previous_status: string | null;
  current_status: string | null;
};

export type CapitalReadinessMaterialChange = {
  previous_snapshot_id?: string;
  previous_snapshot_version: number;
  score_delta: number | null;
  band_changed: boolean;
  previous_band: string;
  current_band: string;
  evidence_coverage_delta: number;
  changed_metrics: CapitalReadinessMetricChange[];
  is_material: boolean;
};

export type ApplicationCapitalReadinessSnapshot = {
  id: string;
  profile_id: string;
  snapshot_version: number;
  policy_key: string;
  policy_version: number;
  formula_version: "score_v2" | string;
  evidence_fingerprint: string;
  as_of: string;
  communication_locale?: "en" | "es";
  display_locale?: "en" | "es";
  review_status: CapitalReadinessReviewStatus;
  score: number | null;
  band: CapitalReadinessBand;
  evidence_coverage_pct: number;
  confidence_pct: number;
  pillars: CapitalReadinessPillar[];
  metrics: CapitalReadinessMetric[];
  strengths: CapitalReadinessNarrativeItem[];
  blockers: CapitalReadinessNarrativeItem[];
  phases: CapitalReadinessPhase[];
  program_opportunities: CapitalReadinessProgramOpportunity[];
  funding_path?: CapitalReadinessFundingPath;
  source_manifest: CapitalReadinessSource[];
  material_change?: CapitalReadinessMaterialChange | null;
  created_at: string;
  reviewed_at?: string | null;
  reviewed_by_user_id?: string | null;
};

export type CapitalReadinessFinancialPeriod = {
  id: string;
  profile_id: string;
  entity_name: string;
  accounting_basis: "cash" | "accrual" | "tax" | "unknown";
  currency: string;
  period_start: string;
  period_end: string;
  months_covered: number;
  source_kind: "stated" | "derived" | "self_reported" | "ai_extracted";
  review_status: "pending" | "confirmed" | "rejected" | "superseded" | string;
  cogs_applicability: "applicable" | "not_applicable" | "unknown";
  revenue: number | null;
  cogs: number | null;
  gross_profit: number | null;
  derived_gross_profit: number | null;
  operating_expenses: number | null;
  operating_income: number | null;
  net_income: number | null;
  ebitda: number | null;
  adjusted_ebitda: number | null;
  confidence: number | null;
  source_file_id: string | null;
  source_analysis_id: string | null;
  extractor_version: string | null;
  content_hash: string | null;
  fact_citations?: Record<string, FinancialFactCitation[]>;
  fact_citation_status?: Record<string, { status: "verified" | "unverified"; reason: string }>;
  reconciliation_warnings: CapitalReadinessWarning[];
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_user_id: string | null;
};

export type CapitalReadinessListSummary = {
  score: number | null;
  band: CapitalReadinessBand;
  review_status?: CapitalReadinessReviewStatus | null;
  evidence_coverage_pct?: number | null;
  confidence_pct?: number | null;
  top_blocker?: string | null;
  critical_blocker_count?: number;
  overdue_milestone_count?: number;
  as_of?: string | null;
};

export const CAPITAL_READINESS_PHASES = [
  { key: "baseline_health_check", number: 1, label: "Baseline health check", detail: "Verify the starting financial and banking metrics." },
  { key: "financial_restructuring", number: 2, label: "Financial restructuring", detail: "Document legitimate adjustments and clean up financial presentation." },
  { key: "system_tracking", number: 3, label: "System tracking", detail: "Monitor behavior, targets, and monthly progress." },
  { key: "pre_underwriting", number: 4, label: "Pre-underwriting", detail: "Verify milestones and build the lender-ready package." },
  { key: "prime_capital", number: 5, label: "Preparing for prime capital", detail: "Align a verified file with an appropriate capital path." },
] as const;

const BAND_LABELS: Record<CapitalReadinessBand, string> = {
  ready_soon: "Ready soon",
  three_to_six_months: "3–6 months",
  six_to_twelve_months: "6–12 months",
  one_plus_year: "1+ year",
  insufficient_evidence: "Insufficient evidence",
};

const BAND_LABELS_ES: Record<CapitalReadinessBand, string> = {
  ready_soon: "Listo pronto",
  three_to_six_months: "3 a 6 meses",
  six_to_twelve_months: "6 a 12 meses",
  one_plus_year: "Más de 1 año",
  insufficient_evidence: "Evidencia insuficiente",
};

const REVIEW_LABELS: Record<CapitalReadinessReviewStatus, string> = {
  provisional: "Provisional",
  awaiting_review: "Awaiting QC review",
  confirmed: "QC reviewed",
  revised: "QC revised",
};

const METRIC_LABELS: Record<CapitalReadinessMetricStatus, string> = {
  concerning: "Concerning",
  acceptable: "Acceptable",
  healthy: "Healthy",
  very_strong: "Very strong",
  unavailable: "Unavailable",
  observed: "Observed",
  accepted: "Accepted",
};

export function capitalReadinessBandLabel(band: CapitalReadinessBand, locale: "en" | "es" = "en"): string {
  return (locale === "es" ? BAND_LABELS_ES : BAND_LABELS)[band] ?? String(band).replaceAll("_", " ");
}

export function capitalReadinessReviewLabel(status: CapitalReadinessReviewStatus): string {
  return REVIEW_LABELS[status] ?? String(status).replaceAll("_", " ");
}

export function capitalReadinessMetricLabel(status: CapitalReadinessMetricStatus): string {
  return METRIC_LABELS[status] ?? String(status).replaceAll("_", " ");
}

export function capitalReadinessBandTone(band: CapitalReadinessBand): ChipTone {
  if (band === "ready_soon") return "ok";
  if (band === "three_to_six_months") return "acc";
  if (band === "six_to_twelve_months") return "warn";
  if (band === "one_plus_year") return "bad";
  return "mut";
}

export function capitalReadinessMetricTone(status: CapitalReadinessMetricStatus): ChipTone {
  if (status === "very_strong" || status === "healthy") return "ok";
  if (status === "acceptable") return "warn";
  if (status === "concerning") return "bad";
  return "mut";
}

export function capitalReadinessReviewTone(status: CapitalReadinessReviewStatus): ChipTone {
  if (status === "confirmed") return "ok";
  if (status === "revised") return "acc";
  if (status === "awaiting_review") return "warn";
  return "mut";
}

export function capitalReadinessItemTitle(item: CapitalReadinessNarrativeItem): string {
  if (typeof item === "string") return item;
  return item.title || item.label || item.detail || item.key?.replaceAll("_", " ") || "Readiness item";
}

export function capitalReadinessItemDetail(item: CapitalReadinessNarrativeItem): string | null {
  if (typeof item === "string") return null;
  const title = capitalReadinessItemTitle(item);
  return item.detail && item.detail !== title ? item.detail : null;
}

export function formatReadinessMetric(metric: CapitalReadinessMetric, locale: "en" | "es" = "en"): string {
  if (metric.value == null || metric.status === "unavailable") return "—";
  if (typeof metric.value === "string") return metric.value;
  if (metric.unit === "percent" || metric.unit === "%" || metric.key.endsWith("_pct")) return `${metric.value.toFixed(1)}%`;
  if (metric.unit === "currency" || metric.unit === "usd") {
    return formatCapitalReadinessMoney(metric.value, metric.source?.currency ?? (metric.unit === "usd" ? "USD" : null), locale);
  }
  if (metric.unit === "ratio" || metric.key.includes("dscr")) return `${metric.value.toFixed(2)}x`;
  return metric.value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function safeCurrency(value: unknown): string | null {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value) || value === "XXX") return null;
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: value }).format(0);
    return value;
  } catch {
    return null;
  }
}

export function formatCapitalReadinessMoney(value: number, currency: unknown, locale: "en" | "es" = "en"): string {
  const code = safeCurrency(currency);
  const number = value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return code ? value.toLocaleString("en-US", { style: "currency", currency: code, maximumFractionDigits: 0 })
    : `${number} (${locale === "es" ? "moneda por confirmar" : "currency unconfirmed"})`;
}

const WARNING_LABELS: Record<string, [string, string]> = {
  gross_profit_reconciliation: ["Printed gross profit differs from revenue minus cost of goods sold. Review the source figures.", "La ganancia bruta indicada difiere de los ingresos menos el costo de ventas. Revise las cifras de origen."],
  nonpositive_revenue: ["Revenue is zero or negative; profitability ratios are unavailable.", "Los ingresos son cero o negativos; los ratios de rentabilidad no están disponibles."],
  cogs_applicability_unknown: ["Confirm whether cost of goods sold applies to this business.", "Confirme si el costo de ventas corresponde a este negocio."],
  entity_mismatch_warning: ["The document name differs from the file identity. Figures remain usable provisionally; review the association.", "El nombre del documento difiere de la identidad del expediente. Las cifras siguen utilizables de forma provisional; revise la vinculación."],
  entity_unconfirmed_warning: ["The document identity is unconfirmed. Figures remain usable provisionally; review the association.", "La identidad del documento no está confirmada. Las cifras siguen utilizables de forma provisional; revise la vinculación."],
  entity_identity_warning: ["Review the document's business identity. This warning does not reject the document or discard its figures.", "Revise la identidad del negocio en el documento. Esta advertencia no rechaza el documento ni descarta sus cifras."],
  entity_mismatch: ["Review the document's business identity. This warning does not reject the document or discard its figures.", "Revise la identidad del negocio en el documento. Esta advertencia no rechaza el documento ni descarta sus cifras."],
  entity_unconfirmed: ["The document identity needs review; its figures remain provisional.", "La identidad del documento requiere revisión; sus cifras siguen siendo provisionales."],
  accounting_basis_unknown: ["The accounting basis needs confirmation.", "La base contable requiere confirmación."],
  currency_unknown: ["The document currency needs confirmation.", "La moneda del documento requiere confirmación."],
  financial_entity_unidentified: ["The document does not identify the business. Its figures remain provisional pending association review.", "El documento no identifica al negocio. Sus cifras siguen siendo provisionales hasta revisar la vinculación."],
  financial_accounting_basis_unknown: ["The accounting basis needs confirmation before combining sources.", "La base contable requiere confirmación antes de combinar fuentes."],
  financial_currency_unknown: ["The document currency needs confirmation before combining sources.", "La moneda del documento requiere confirmación antes de combinar fuentes."],
  financial_period_unknown: ["The financial period needs confirmation before combining or comparing sources.", "El período financiero requiere confirmación antes de combinar o comparar fuentes."],
};

/** Historical string warnings remain readable during the compatible rollout. */
export function capitalReadinessWarningText(warning: CapitalReadinessWarning | string, locale: "en" | "es" = "en"): string {
  if (typeof warning === "string") return warning;
  const code = typeof warning.code === "string" ? warning.code.toLowerCase() : "";
  const known = WARNING_LABELS[code];
  if (locale === "es") return warning.detail_es || known?.[1] || "Los datos de origen requieren revisión. Consulte el documento vinculado.";
  return warning.detail || warning.message || known?.[0] || "Source data requires review. Check the linked document.";
}

export function listReadinessSummary(value: unknown): CapitalReadinessListSummary | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const nested = row.capital_readiness && typeof row.capital_readiness === "object"
    ? row.capital_readiness as Record<string, unknown>
    : null;
  const source = nested ?? row;
  const band = source.band ?? row.capital_readiness_band;
  if (typeof band !== "string" || !(band in BAND_LABELS)) return null;
  const score = source.score ?? row.capital_readiness_score;
  const reviewStatus = source.review_status ?? row.capital_readiness_review_status;
  const coverage = source.evidence_coverage_pct ?? row.capital_readiness_evidence_coverage_pct;
  const confidence = source.confidence_pct ?? row.capital_readiness_confidence_pct;
  const blocker = source.top_blocker ?? row.capital_readiness_top_blocker;
  const criticalBlockerCount = source.critical_blocker_count ?? row.capital_readiness_critical_blocker_count;
  const overdueMilestoneCount = source.overdue_milestone_count ?? row.capital_readiness_overdue_milestone_count;
  const asOf = source.as_of ?? row.capital_readiness_as_of;
  return {
    // Fail closed at the policy's evidence threshold, including when a legacy
    // list endpoint accidentally includes a score that should still be hidden.
    score: typeof score === "number" && (typeof coverage !== "number" || coverage >= 60) ? score : null,
    band: band as CapitalReadinessBand,
    review_status: typeof reviewStatus === "string" && reviewStatus in REVIEW_LABELS ? reviewStatus as CapitalReadinessReviewStatus : null,
    evidence_coverage_pct: typeof coverage === "number" ? coverage : null,
    confidence_pct: typeof confidence === "number" ? confidence : null,
    top_blocker: typeof blocker === "string" ? blocker : null,
    critical_blocker_count: typeof criticalBlockerCount === "number" ? criticalBlockerCount : 0,
    overdue_milestone_count: typeof overdueMilestoneCount === "number" ? overdueMilestoneCount : 0,
    as_of: typeof asOf === "string" ? asOf : null,
  };
}
