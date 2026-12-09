import type { RepaymentConfig } from "./loanSchedule";
import type { FeeEconomics, FeePricingPatch } from "./dealEconomics";
export type ApplicationSourceKind = "deal" | "loan" | "intake" | "dealer";
export type UnderwritingLifecycleStatus =
  | "screening"
  | "submitted"
  | "collecting_docs"
  | "in_underwriting"
  | "term_sheet_provided"
  | "approved"
  | "closed_won"
  | "closed_lost"
  | "denied";

export type ApplicationProfile = {
  id: string;
  client_id: string | null;
  deal_id: string | null;
  loan_id: string | null;
  intake_id: string | null;
  dealer_id: string | null;
  primary_bucket_id: string | null;
  plaid_assets_enabled: boolean;
  plaid_statements_enabled: boolean;
  plaid_policy_updated_at: string | null;
  plaid_policy_updated_by_user_id: string | null;
  vertical: "real_estate" | "main_street" | "dealer" | "mca";
  funding_category: string | null;
  entity_type: string | null;
  industry: string | null;
  subindustry: string | null;
  naics_code: string | null;
  naics_label: string | null;
  custom_industry: string | null;
  industry_entry_id: string | null;
  subindustry_entry_id: string | null;
  activity_entry_id: string | null;
  taxonomy_version: string;
  classification_provenance: Record<string, unknown> | null;
  classification_revision: number;
  backfill_needs_review: boolean;
  is_draft: boolean;
  draft_finalized_at: string | null;
  extraction_reviewed_at: string | null;
  bank_verification_override_at: string | null;
  bank_verification_override_reason: string | null;
  underwriting_status: UnderwritingLifecycleStatus;
  underwriting_approved_amount: number | null;
  underwriting_term_sheet_amount: number | null;
  underwriting_current_dscr: number | null;
  underwriting_target_dscr: number | null;
  underwriting_approved_dscr: number | null;
  underwriting_close_outcome: string | null;
  underwriting_notes: string | null;
  underwriting_updated_by_user_id: string | null;
  underwriting_updated_at: string | null;
  /** Internal origination forecast. One point equals one percent of the client-accepted amount. */
  forecast_fee_points: number | null;
  origination_fee_points: number | null;
  /** Client-accepted amount; the only basis used for percentage earnings. */
  underwriting_accepted_amount: number | null;
  /** Fixed consulting revenue added to percentage-based origination revenue. */
  forecast_consulting_fee: number | null;
  forecast_origination_earnings: number | null;
  forecast_consulting_earnings?: number | null;
  fee_economics?: FeeEconomics | null;
  projected_fee_economics?: import("./dealEconomics").ProjectedFeeEconomics | null;
  closing_milestone?: import("./dealEconomics").ClosingMilestone | null;
  forecast_earnings: number | null;
  qc_fee_cap_percent: number | null;
  qc_fee_review_required: boolean;
  qc_fee_review_reason: string | null;
  fee_label: string;
  /** Operator-estimated closing day. This is not the actual funded/closed timestamp. */
  estimated_close_date: string | null;
  /** Actual gross amount funded when the lifecycle reaches closed_won. */
  underwriting_funded_amount: number | null;
  program_selection_mode: "auto" | "manual";
  program_selection_locked_at: string | null;
  program_selection_locked_by_user_id: string | null;
  missing_item_email_enabled: boolean;
  missing_item_email_last_sent_at: string | null;
  missing_item_email_next_send_at: string | null;
  missing_item_email_attempts: number;
  missing_item_email_requirement_key: string | null;
  owner_storage: "application" | "dealer";
  /** Client/file language. It is independent from the signed-in employee's UI locale. */
  communication_locale?: "en" | "es";
  communication_locale_source?: string | null;
};

export type RequirementStateStatus =
  | "missing"
  | "requested"
  | "received_unverified"
  | "verified"
  | "waived"
  | "not_applicable"
  | "stale"
  | "failed";

/**
 * A requirement's state in the words the desk uses. The raw tokens
 * ("received_unverified") said what the machine knew, not what to do next.
 */
export function requirementStatusLabel(
  status: RequirementStateStatus | string | null | undefined,
  options: { needsPerson?: boolean } = {},
): string {
  switch (status) {
    case "missing": return "Not received";
    case "requested": return "Waiting on client";
    case "received_unverified": return options.needsPerson ? "Needs your review" : "Received · under review";
    case "verified": return "Accepted";
    case "waived": return "Waived";
    case "not_applicable": return "Not needed";
    case "stale": return "Received · out of date";
    case "failed": return "Not accepted";
    default: return String(status ?? "").replaceAll("_", " ") || "Unknown";
  }
}

export type ProgramRecommendationStatus =
  | "recommended"
  | "needs_information"
  | "not_eligible"
  | "criteria_unavailable";

export type EvidenceDecisionStatus =
  | "processing"
  | "accepted"
  | "needs_more"
  | "rejected"
  | "failed";

export type ProgramFitCandidate = {
  rule_results?: Array<{ field?: string; operator?: string; op?: string; required?: unknown; observed?: unknown; status?: string; state?: string; negated?: boolean }>;
  fact_sources?: { annual_ebitda?: { verification_status?: string; kind?: string; currency?: string | null; period?: string | null; months_covered?: number | null; annualization_factor?: number | null; basis?: string | null; accounting_basis?: string | null; corrected_inputs?: unknown[]; reason?: string | null; action?: string | null; source_refs?: import("./financialMetrics").MetricSourceRef[] } };
  program_key: string;
  program_name: string;
  catalog_id: string;
  public_slug: string;
  playbook_id: string | null;
  playbook_version: number | null;
  eligible: boolean;
  recommendation_status: ProgramRecommendationStatus;
  fit_score: number;
  confidence: number;
  priority: number;
  preference_score?: number;
  preference_reasons?: string[];
  reasons: string[];
  // Sent by the backend since the rule gate opened to estimates (2026-11-03);
  // optional here because older snapshots in tests omit them.
  scope_status?: "matched" | "unknown" | "outside_scope";
  rule_state?: "pass" | "fail" | "unknown" | "unavailable";
  requires_review?: boolean;
  evidence_gaps?: string[];
};

export type ApplicationProgramSelection = {
  id: string;
  program_key: string;
  program_name: string;
  playbook_id: string | null;
  playbook_version: number | null;
  source: "ai_auto" | "operator";
  fit_score: number | null;
  fit_confidence: number | null;
  fit_reasons: string[];
  selected_at: string;
  needs_scope_review: boolean;
  /** The catalog row behind this selection has been retired. The file keeps
   *  working off its pinned playbook version; the desk decides what to do. */
  program_retired?: boolean;
};

export type EvidencePolicySelection = {
  id: string;
  policy_key: string;
  policy_name: string;
  playbook_id: string;
  playbook_version: number;
  selected_at: string;
};

export type UnlockedCopyRequestState = {
  requested_document_id: string | null;
  request_status: string;
  delivery_id: string | null;
  delivery_status: string | null;
  requested_at: string | null;
  last_delivery_at: string | null;
  replacement_review_state?: "requested" | "checking" | "received" | "needs_another_copy" | null;
};

export type UnlockedCopyRequestResult = UnlockedCopyRequestState & {
  source_file_id: string;
  room_url: string;
  recipient_masked: string | null;
  provider_accepted: boolean;
  deduplicated: boolean;
};

export type ApplicationRequirementEvidence = {
  identity_association?: import("./documentAssociation").DocumentAssociation | null;
  file_id: string;
  file_name: string;
  bucket_id: string;
  created_at: string;
  preview_url?: string | null;
  source: "automatic" | "filename_suggestion" | "operator";
  verified: boolean;
  verified_at: string | null;
  ai_decision: EvidenceDecisionStatus;
  ai_reason_code: string | null;
  ai_explanation: string | null;
  ai_confidence: string | null;
  decision_actor: "ai" | "staff" | "system" | null;
  analysis_id: string | null;
  detected_classification?: string | null;
  analysis_confidence?: string | null;
  coverage_contribution: Record<string, unknown>;
  usability_status?: "processing" | "usable" | "usable_with_warning" | "needs_review" | "needs_replacement" | "unsafe";
  document_type_candidates?: { classification: string; confidence: string; page_start?: number | null; page_end?: number | null }[];
  evidence_claims?: { capability: string; confidence: string; page_start?: number | null; page_end?: number | null; period_start?: string | null; period_end?: string | null; entity?: string | null }[];
  is_password_protected?: boolean;
  unlocked_copy_request?: UnlockedCopyRequestState | null;
  /** A document somebody uploaded, a form somebody filled in (the PDF is our
   *  rendering of their answers), or a certificate generated when they signed. */
  origin?: "uploaded" | "filled_form" | "signed";
  /** For a filled form, which one. */
  form_kind?: "pfs" | "debt_schedule" | "p_and_l" | "balance_sheet" | "real_estate_schedule" | "operating_plan" | null;
};

export type ApplicationBankEvidenceFile = {
  identity_association?: import("./documentAssociation").DocumentAssociation | null;
  file_id: string;
  file_name: string;
  bucket_id: string;
  created_at: string;
  preview_url?: string | null;
  source: "automatic" | "filename_suggestion" | "operator" | null;
  verified: boolean;
  verified_at: string | null;
  ai_decision: EvidenceDecisionStatus | null;
  ai_reason_code: string | null;
  ai_explanation: string | null;
  ai_confidence: string | null;
  decision_actor: "ai" | "staff" | "system" | null;
  analysis_id: string | null;
  coverage_contribution: Record<string, unknown>;
  content_type?: string;
  size_bytes?: number;
  linked_to_requirement?: boolean;
  analysis_status?: string | null;
  usability_status?: string;
  document_type_candidates?: { classification: string; confidence: string }[];
  evidence_claims?: Record<string, unknown>[];
  analysis_classification?: string | null;
  analysis_confidence?: string | null;
  analysis_summary?: string | null;
  analysis_reason_code?: string | null;
  analysis_detail?: string | null;
  is_password_protected?: boolean;
  unlocked_copy_request?: UnlockedCopyRequestState | null;
};

export type ApplicationEvidenceOption = {
  file_id: string;
  file_name: string;
  bucket_id: string;
  created_at: string;
  preview_url?: string | null;
};

export type ApplicationRequirement = {
  requirement_key: string;
  requirement_kind?: "field" | "document" | "form" | "consent" | "human_review";
  canonical_key?: string | null;
  collection_config?: Record<string, unknown>;
  response?: Record<string, unknown> | null;
  label: string;
  category: string;
  required_level: "required" | "recommended" | "optional";
  status: RequirementStateStatus;
  requested_document_id: string | null;
  evidence_file_id: string | null;
  evidence_file_name: string | null;
  evidence_files: ApplicationRequirementEvidence[];
  evidence_count: number;
  verified_evidence_count: number;
  coverage: Record<string, unknown>;
  verified_coverage: Record<string, unknown>;
  coverage_complete: boolean;
  verified_coverage_complete: boolean;
  allow_multiple_files: boolean;
  verification_required: boolean;
  review_checks?: { key: string; label: string; instructions: string; severity: "review" | "block" }[];
  source_program_keys: string[];
  source_policy_keys: string[];
  program_overrides: Record<string, string>;
  client_visible: boolean;
  can_waive: boolean;
  state_reason: string | null;
  last_requested_at: string | null;
  received_at: string | null;
  verified_at: string | null;
  provenance: Record<string, unknown>;
  can_remove?: boolean;
  derived_required?: boolean;
  removal_reason?: string | null;
  qualification_review?: import("./requirementCollectionCompletion").QualificationReview;
  collection_completion?: {
    complete: boolean;
    can_complete: boolean;
    fingerprint: string;
    reason: string | null;
    eligible_file_ids: string[];
    suggested_file_ids: string[];
    source: "files" | "linked_owner_credit" | "use_of_funds";
    summary?: {
      allocated_amount: number;
      requested_amount: number | null;
      item_count: number;
      complete: boolean;
      revision: number;
      funding_request_revision: number;
    };
    completed_at?: string | null;
    completed_by?: string | null;
  };
};

export type ProgramReadinessItem = {
  selection_id: string;
  program_key: string;
  program_name: string;
  complete: boolean;
  completion_percent: number;
  required_count: number;
  satisfied_count: number;
  blocking_requirement_keys: string[];
  requirement_keys: string[];
  qualification_blocking_requirement_keys?: string[];
  collection_complete?: boolean;
  qualification_warnings?: string[];
};

export type MissingItemAutomation = {
  enabled: boolean;
  eligible: boolean;
  next_requirement_key: string | null;
  next_send_at: string | null;
  last_sent_at: string | null;
  attempts: number;
  max_attempts: number;
  stop_reason: string | null;
};

export type ApplicationEvidenceSummary = {
  bank_statement_months: string[];
  bank_statement_required_months: number;
  bank_statement_file_count: number;
  bank_statement_accepted_count: number;
  bank_statement_processing_count: number;
  bank_statement_needs_more_count: number;
  bank_statement_rejected_count: number;
  bank_statement_failed_count: number;
  bank_statement_coverage_complete: boolean;
};

export type ApplicationProgramReadiness = {
  profile_id: string;
  selection_signature?: string | null;
  lending_applicable: boolean;
  selection_mode: "auto" | "manual";
  selections: ApplicationProgramSelection[];
  evidence_policies: EvidencePolicySelection[];
  candidates: ProgramFitCandidate[];
  programs: ProgramReadinessItem[];
  requirements: ApplicationRequirement[];
  inactive_requirements?: ApplicationRequirement[];
  available_evidence_files: ApplicationEvidenceOption[];
  evidence_summary?: ApplicationEvidenceSummary;
  can_advance: boolean;
  automatic_stage_status: "not_ready" | "ready" | "advanced" | "already_in_underwriting" | "not_applicable";
  automation: MissingItemAutomation;
};

export type ApplicationRequirementAIReviewResult = {
  readiness: ApplicationProgramReadiness;
  reviewed_file_count: number;
  verified_file_count: number;
  already_verified_count: number;
  retained_for_staff_count: number;
  analysis_required_count: number;
};

/** The terms an acceptance answers: enough to say "accepted v1" and to notice when the terms moved on. */
export type AcceptedTermsRef = { kind: "production_term_sheet" | "application_term_sheet"; id: string; version: number; amount: number | null; rate_pct: number | null; term_months: number | null; label: string };

export type ApplicationUnderwritingState = {
  /** Read-only projection from the shared plan and current financial evidence. */
  financing?: {
    proposed_amount?: number | null;
    current_dscr?: number | null;
    with_plan_dscr?: number | null;
    current_annual_debt_service?: number | null;
    with_plan_annual_debt_service?: number | null;
    source?: string | null;
    terms_ref?: unknown;
    terms_state?: string | null;
    plan_updated_at?: string | null;
    collateral_revision?: number | null;
    terms_collateral_revision?: number | null;
    collateral_stale?: boolean;
  };
  profile_id: string;
  source_kind: ApplicationSourceKind | null;
  source_id: string | null;
  loan_id: string | null;
  underwriting_status: UnderwritingLifecycleStatus;
  approved_amount: number | null;
  term_sheet_amount: number | null;
  current_dscr: number | null;
  target_dscr: number | null;
  approved_dscr: number | null;
  close_outcome: string | null;
  reviewer_notes: string | null;
  forecast_fee_points: number | null;
  origination_fee_points: number | null;
  accepted_amount: number | null;
  forecast_consulting_fee: number | null;
  forecast_origination_earnings: number | null;
  forecast_consulting_earnings?: number | null;
  fee_economics?: FeeEconomics | null;
  projected_fee_economics?: import("./dealEconomics").ProjectedFeeEconomics | null;
  closing_milestone?: import("./dealEconomics").ClosingMilestone | null;
  forecast_earnings: number | null;
  qc_fee_cap_percent: number | null;
  qc_fee_review_required: boolean;
  qc_fee_review_reason: string | null;
  fee_label: string;
  estimated_close_date: string | null;
  /** When the acceptance was recorded and which terms it answered. */
  accepted_at: string | null;
  accepted_terms_ref: AcceptedTermsRef | null;
  funded_amount: number | null;
  updated_by_user_id: string | null;
  updated_at: string | null;
};

export type ApplicationUnderwritingPatch = Partial<{
  fee_pricing: FeePricingPatch;
  underwriting_status: UnderwritingLifecycleStatus;
  approved_amount: number | null;
  term_sheet_amount: number | null;
  current_dscr: number | null;
  target_dscr: number | null;
  approved_dscr: number | null;
  close_outcome: string | null;
  reviewer_notes: string | null;
  forecast_fee_points: number | null;
  origination_fee_points: number | null;
  accepted_amount: number | null;
  forecast_consulting_fee: number | null;
  estimated_close_date: string | null;
  accepted_terms_ref: AcceptedTermsRef | null;
  funded_amount: number | null;
}>;

export type ClientTermsFunderType = "bank" | "credit_union" | "private_fund" | "private_capital" | "family_office" | "balance_sheet" | "warehouse" | "table_funder" | "other";
export type ClientTermsRepaymentFrequency = "daily" | "weekly" | "biweekly" | "monthly" | "custom";
export type ClientTermsDebtTreatment = "additive" | "refinance";

export type ClientTermsCalculation = {
  regular_payment_monthly?: number | null; interest_only_payment_monthly?: number | null; repayment_payment_monthly?: number | null;
  payment_phases?: import("./loanSchedule").LoanPaymentPhase[]; first_year_regular_debt_service?: number | null;
  /** The structure the payment stands on, the interest-only months first and the payment during them. */
  loan_structure?: "amortizing" | "simple_interest" | "interest_only" | null;
  interest_only_months?: number;
  repayment_config?: RepaymentConfig | null;
  interest_only_payment?: number | null;
  structure_label?: string | null;
  periodic_payment: number | null;
  payment_count: number | null;
  payments_per_year: number | null;
  annual_debt_service: number | null;
  total_repayment: number | null;
  financing_cost: number | null;
  dscr_before: number | null;
  dscr_after: number | null;
  cash_flow_value: number | null;
  cash_flow_label: string;
  current_annual_debt_service: number | null;
  annual_property_carrying_costs: number | null;
  projected_annual_debt_service: number | null;
  dscr_method: "business" | "real_estate";
  dscr_status: "ready" | "needs_evidence";
  dscr_explanation: string;
  source: string;
};

export type ApplicationClientTerms = {
  expected_funding_date?: string | null;
  maturity_date?: string | null;
  maturity_date_mode?: "automatic" | "manual";
  date_note?: string | null;
  deal_budget_snapshot?: Partial<import("./dealBudget").DealBudget>;
  deal_budget_revision?: number | null;
  current_deal_budget_revision?: number;
  deal_budget_stale?: boolean;
  current_deal_budget?: Partial<import("./dealBudget").DealBudget>;
  collateral_snapshot?: Partial<Pick<import("./investorCollateral").InvestorCollateral, "enabled" | "properties" | "assets" | "revision" | "updated_at">>;
  collateral_revision?: number | null;
  current_collateral?: Partial<import("./investorCollateral").InvestorCollateral>;
  current_collateral_revision?: number;
  collateral_stale?: boolean;
  /** Returned by an atomic terms + working financial-plan save. */
  financial_plan?: import("./financialCockpit").FinancialPlanRead;
  profile_id: string;
  term_sheet_id: string | null;
  version: number;
  status: "not_started" | "draft" | "issued";
  loan_type: string | null;
  loan_type_label: string | null;
  amount: number | null;
  apr_pct: number | null;
  term_months: number | null;
  funder_type: ClientTermsFunderType | null;
  funder_name: string | null;
  repayment_frequency: ClientTermsRepaymentFrequency;
  custom_payments_per_year: number | null;
  custom_repayment_label: string | null;
  debt_service_treatment: ClientTermsDebtTreatment;
  retained_annual_debt_service: number | null;
  /** amortizing | simple_interest | interest_only (rows saved before the structure existed read as amortizing) and the interest-only months before principal starts. */
  loan_structure?: "amortizing" | "simple_interest" | "interest_only" | null;
  interest_only_months?: number | null; repayment_config?: RepaymentConfig | null;
  expiration_days: number | null;
  closing_estimate_days: number | null;
  co_brand_enabled: boolean;
  sponsor_name: string | null;
  client_note: string | null;
  conditions: string[];
  issued_at: string | null;
  expires_on: string | null;
  updated_at: string | null;
  updated_by_user_id: string | null;
  client_email: string | null;
  direct_client_contact_suppressed: boolean;
  loan_type_options: Array<{ value: string; label: string; description: string | null }>;
  calculation: ClientTermsCalculation;
  /** What the Financials tab says: the plan in words, coverage today and with the plan, and whether its loan mirrors these terms. */
  plan?: {
    active: boolean;
    modifications: string[];
    dscr?: { before: number | null; after: number | null; basis?: string | null } | null;
    debt_service_monthly?: { before: number | null; after: number | null } | null;
    income_annual?: { before: number | null; after: number | null } | null;
    loan?: { payments_per_year?: number | null; amount?: number | null; rate_pct?: number | null; term_months?: number | null; interest_only?: boolean; structure?: string | null; interest_only_months?: number | null; repayment_config?: RepaymentConfig | null; payment_monthly?: number | null; payment_io?: number | null; payment_after?: number | null; source?: string | null; describe?: string | null } | null;
    terms_link?: { state: string; summary: string; differences: string[] } | null;
  } | null;
};

export type ApplicationClientTermsWrite = {
  expected_funding_date?: string | null;
  maturity_date?: string | null;
  maturity_date_mode?: "automatic" | "manual";
  deal_budget?: import("./dealBudget").DealBudgetWrite;
  idempotency_key?: string;
  expected_deal_budget_revision?: number;
  expected_collateral_revision?: number;
  financial_plan?: import("./financialCockpit").FinancialPlanWrite;
  expected_version: number;
  loan_type: string;
  amount: number;
  apr_pct: number;
  term_months: number;
  funder_type: ClientTermsFunderType;
  funder_name: string | null;
  repayment_frequency: ClientTermsRepaymentFrequency;
  custom_payments_per_year: number | null;
  custom_repayment_label: string | null;
  debt_service_treatment: ClientTermsDebtTreatment;
  retained_annual_debt_service: number | null;
  loan_structure: "amortizing" | "simple_interest" | "interest_only" | null;
  interest_only_months: number | null;
  repayment_config?: RepaymentConfig | null;
  expiration_days: number;
  closing_estimate_days: number;
  co_brand_enabled: boolean;
  sponsor_name: string | null;
  client_note: string | null;
  conditions: string[];
};

export type FileOwner = {
  id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  ownership_pct: number | null;
  is_primary: boolean;
  is_guarantor: boolean;
  invite_sent_at: string | null;
  invite_opened_at: string | null;
  has_invite: boolean;
  credit_score: number | null;
  credit_tier: string | null;
  credit_pulled_at: string | null;
  credit_required: boolean;
  credit_complete: boolean;
  credit_collection_status?: "collected" | "missing" | "processing" | "needs_review" | "stale";
  credit_collection_reason?: string | null;
  credit_contact_complete: boolean;
  // How the owner's credit was linked (services/credit_links.py): the pull
  // behind the step, where its number came from, and the words to show when
  // the bureau returned nothing.
  credit_pull_id: string | null;
  credit_fico_source: string | null;
  credit_score_verified: boolean;
  credit_report_available: boolean;
  credit_report_import_status?: "completed" | "pending" | null;
  credit_risk?: import("./types").CreditRiskReview | null;
  credit_link_how: string | null;
  credit_attention: string | null;
  credit_expires_at: string | null;
  backfill_needs_review: boolean;
  source: "application" | "dealer";
  review_fingerprint?: string;
};

export type OwnerCreditCandidate = {
  pull_id: string;
  status: string;
  score: number | null;
  fico_source: string | null;
  score_verified: boolean;
  report_available: boolean;
  attention: string | null;
  pulled_at: string | null;
  expires_at: string | null;
  expired: boolean;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  dob_on_file: boolean;
  client_id: string | null;
  evidence: { name_match?: boolean; dob_match?: boolean | null; email_match?: boolean; same_client?: boolean };
  confidence: "exact" | "likely" | "weak";
  why: string;
  linked_to_this_owner: boolean;
  linked_elsewhere: boolean;
};

export type CreditLinkEntry = {
  owner_id: string;
  owner_name: string;
  profile_id: string;
  intake_id: string | null;
  how: string;
  words: string;
  pull_id: string;
  score: number | null;
  fico_source: string | null;
  pulled_at: string | null;
};

export type ProfileCreditLinkReport = {
  profile_id: string;
  linked: CreditLinkEntry[];
  waiting: { owner_id: string; owner_name: string; reason: string }[];
};

export type FileOwnerRequirementState = {
  ownership_total: number;
  ownership_complete: boolean;
  owner_contact_complete: boolean;
  owner_count: number;
  required_credit_owner_count: number;
  completed_credit_owner_count: number;
  pending_credit_owner_ids: string[];
  missing_credit_contact_owner_ids: string[];
  bank_linked: boolean;
  bank_connection_count: number;
  bank_statement_months: number;
  credit_returned: boolean;
  owner_credit_complete: boolean;
  business_banking_complete: boolean;
  evidence_complete: boolean;
  ready_for_step_2: boolean;
  unlocked: boolean;
  ownership_blockers: string[];
  credit_blockers: string[];
  banking_blockers: string[];
  blockers: string[];
};

export type FileCreditInvite = {
  owner_id: string;
  owner_name: string;
  token: string | null;
  path: string | null;
  delivered: boolean;
  channel: string;
  detail: string;
};

export type ApplicationBankConnection = {
  id: string;
  institution_name: string | null;
  accounts_label: string | null;
  status: string;
  environment: string;
  error: string | null;
  update_mode_reason: string | null;
  update_mode_account_selection: boolean;
  auto_refresh: boolean;
  is_primary_operating: boolean;
  last_pulled_at: string | null;
  next_refresh_at: string | null;
  statement_months: string[];
  source: "application" | "dealer";
  products: string[];
  consented_products: string[];
  billed_products: string[];
  unavailable_products: string[];
  pending_products: string[];
  authorization_state: string;
  products_checked_at: string | null;
};

export type PlaidAssetReport = {
  id: string;
  status: string;
  environment: string;
  days_requested: number;
  error: string | null;
  ready_at: string | null;
  created_at: string;
};

export type ApplicationBankState = {
  enabled: boolean;
  environment: string;
  consent_granted: boolean;
  disclosure_version: string;
  disclosure_text: string;
  items: ApplicationBankConnection[];
  manual_override: boolean;
  manual_override_reason: string | null;
  manual_statement_months: string[];
  manual_statement_file_count: number;
  manual_statement_accepted_count: number;
  manual_statement_pending_count: number;
  manual_statement_rejected_count: number;
  manual_statement_failed_count?: number;
  evidence_processing_count?: number;
  manual_statement_files?: ApplicationBankEvidenceFile[];
  evidence_summary?: ApplicationEvidenceSummary;
  assets_enabled: boolean;
  statements_enabled: boolean;
  /** The file's own setting for statement PDFs, before the deployment allowlist:
   *  true with `statements_enabled` false means the Plaid account is not yet
   *  enabled for the product. */
  statements_preferred?: boolean;
  selected_products: string[];
  available_products: string[];
  consent_product_scope: string[];
  connections_requiring_client_authorization: number;
  plaid_policy_updated_at: string | null;
  plaid_policy_updated_by_user_id: string | null;
  asset_reports: PlaidAssetReport[];
};

export type EvidenceWorkspaceFile = import("./documentVersions").DocumentVersionMetadata & {
  identity_association?: import("./documentAssociation").DocumentAssociation | null;
  id: string;
  source_id: string;
  bucket_id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  selected: boolean;
  included_in_review: boolean;
  preview_url: string | null;
  analysis_status?: string | null;
  usability_status?: string;
  document_type_candidates?: { classification: string; confidence: string }[];
  evidence_claims?: Record<string, unknown>[];
  analysis_classification?: string | null;
  analysis_confidence?: string | null;
  analysis_summary?: string | null;
  analysis_reason_code?: string | null;
  analysis_detail?: string | null;
  is_password_protected?: boolean;
  unlocked_copy_request?: UnlockedCopyRequestState | null;
  created_at: string;
};

export type ApplicationEvidenceCollection = {
  profile_id: string;
  sources: Array<{
    id: string;
    kind: string;
    relationship: string;
    label: string;
    bucket_id: string | null;
    active_file_count: number;
    selected_file_count: number;
    accessible_file_count: number;
  }>;
  files: EvidenceWorkspaceFile[];
  total_files: number;
  review_file_count: number;
  blockers: string[];
};

export type FinancialFormSummary = {
  kind: "pfs" | "debt_schedule" | "p_and_l" | "balance_sheet" | "real_estate_schedule" | "operating_plan";
  label: string;
  requested: boolean;
  satisfied: boolean;
  source: "filled" | "uploaded" | "none";
  analysis_pending: boolean;
};

export type SupportingDocumentGroup = {
  id: string;
  bucket_id: string;
  name: string;
  description: string | null;
  required: false;
  allow_multiple_files: true;
  status: string;
  file_count: number;
};

export type EvidenceProcessingSummary = {
  total_files: number;
  analyzing_files: number;
  accepted_files: number;
  needs_attention_files: number;
  failed_files: number;
  skipped_files?: number;
  has_processing: boolean;
};

export type BusinessBankEvidence = {
  source: "none" | "plaid" | "uploaded_statements" | "mixed";
  connected_institutions: number;
  banking_access_complete: boolean;
  accepted_statement_months: string[];
  required_statement_months: number;
  statement_coverage_complete: boolean;
  processing_files: number;
  needs_attention_files: number;
  reconnect_required: boolean;
  /** Account keys the desk chose to count toward the statement requirement; empty when every account counts. */
  counted_accounts?: string[];
};

export type ApplicationEvidenceWorkspace = {
  profile_id: string;
  primary_bucket_id: string | null;
  primary_bucket_name: string | null;
  program_readiness: ApplicationProgramReadiness;
  verification: FileOwnerRequirementState;
  banking: ApplicationBankState;
  bank_evidence: BusinessBankEvidence;
  forms: {
    forms: FinancialFormSummary[];
    packets: Array<{
      packet_id: string;
      created_at: string | null;
      expires_at: string | null;
      completed_kinds: string[];
      revoked: boolean;
    }>;
  };
  evidence: ApplicationEvidenceCollection;
  supporting_group: SupportingDocumentGroup | null;
  processing: EvidenceProcessingSummary;
  can_manage_evidence: boolean;
  can_manage_plaid_settings: boolean;
  can_upload: boolean;
};

export type RoomDeliveryReceipt = {
  id: string;
  requested_document_id?: string | null;
  action_kind: string;
  channel: "email" | "sms" | "none" | string;
  recipient_masked: string | null;
  status: string;
  detail: string | null;
  provider_accepted: boolean;
  initiation_source: string | null;
  attempt_number: number;
  scheduled_for: string | null;
  created_at: string;
  requirement_keys?: string[];
};

export type RoomRequestResult = {
  room_url: string;
  overall_status: "created" | "success" | "partial" | "failed";
  deliveries: RoomDeliveryReceipt[];
};

export type UnifiedAuditEvent = {
  id: string;
  occurred_at: string;
  action: string;
  summary: string;
  actor_name: string | null;
  actor_role: string | null;
  source: string;
  metadata: Record<string, unknown>;
};

export type ClassificationPatch = Pick<
  ApplicationProfile,
  "vertical" | "funding_category" | "entity_type" | "industry" | "subindustry" | "naics_code" | "naics_label" | "custom_industry" | "industry_entry_id" | "subindustry_entry_id" | "activity_entry_id"
>;

export type TaxonomyEntry = {
  id: string;
  level: 2 | 3 | 6;
  code: string | null;
  label: string;
  parent_id: string | null;
  source: string;
  taxonomy_version: string;
  status: "official" | "approved" | "pending" | "rejected" | "merged";
  aliases: string[];
  originating_profile_id: string | null;
  canonical_entry_id: string | null;
  path?: Array<{ id: string; level: 2 | 3 | 6; code: string | null; label: string; parent_id: string | null }>;
};

export type TaxonomySearch = { items: TaxonomyEntry[]; total: number; page: number; page_size: number };
export type FundingCategory = { id: string; vertical: string; slug: string; label: string; status: string; is_system: boolean };
export type ExtractedFact = { id: string; field_key: string; canonical_field_key?: string | null; value: { value?: unknown }; normalized_value: string | null; confidence: number | null; source_file_id: string | null; status: string; extraction_method: string; created_at: string };
export type ApplicationDraftAnalysisStatus = { profile_id: string; uploaded_file_count: number; analyzed_file_count: number; processing_file_count: number; failed_file_count: number; suggested_fact_count: number; reviewed_fact_count: number; can_finalize: boolean };
export type ApplicationIntelligence = { profile_id: string; metrics: Array<{ key: string; label: string; applicable: boolean; value: string | number | null; unit: string | null; status: "ready" | "needs_evidence" | "not_applicable"; confidence: number | null; period: string | null; source: string | null; action: string | null; calculation_status?: string | null; review_needed?: boolean; status_reason?: string | null }>; dscr_inputs: Record<string, unknown> };

export type ClassificationPreview = {
  profile_id: string;
  current_revision: number;
  before: ClassificationPatch;
  after: ClassificationPatch;
  effects: string[];
  requires_confirmation: boolean;
};

// ---- Production Package term sheet (recorded on the profile before any final exists) ----
// Shapes live in the mirrored production-package tree (ProductionTermSheetRead /
// ProductionTermSheetState on the backend); re-exported here so the admin file
// pages can type the Underwriting strip without reaching into the tree.
export type {
  TermSheet as ApplicationTermSheet,
  TermSheetBody as ApplicationTermSheetBody,
  TermSheetState as ApplicationTermSheetState,
  TermSheetResult as ApplicationTermSheetResult,
} from "@/production-package/types";
