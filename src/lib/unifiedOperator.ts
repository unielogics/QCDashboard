import type { ChipTone } from "@/components/ds";
import { fileHref } from "@/lib/fileRoutes";
import { expectedDealEarnings, projectedFeeEconomics, type FeeEconomics, type FeePricingPatch } from "@/lib/dealEconomics";
import type { CapitalReadinessBand, CapitalReadinessListSummary, CapitalReadinessReviewStatus } from "@/lib/capitalReadiness";
import type { FundingOpportunitySummary } from "@/lib/fundingOpportunity";

export type UnifiedVertical = "real_estate" | "main_street" | "dealer" | "mca";
export type UnifiedOrigin = "console" | "agent" | "rep" | "dealer" | "ai_intake";
export type UnifiedSourceKind = "deal" | "loan" | "intake" | "bucket" | "dealer";
export type UnifiedStageFamily = "working" | "funding";
export type UnifiedTone = ChipTone;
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

export type UnifiedStage = {
  key: string;
  label: string;
  index: number;
  total: number;
  family: UnifiedStageFamily;
};

export type UnifiedDocumentProgress = {
  docs_uploaded: number;
  docs_total: number;
  signatures_uploaded: number;
  signatures_total: number;
  bucket_progress_label: string;
};

export type PlaidMonitoring = {
  status: "reconnect" | "error" | "overdue" | "paused" | "pending" | "active" | "disconnected";
  connection_count: number;
  auto_refresh_count: number;
  last_evidence_at: string | null;
  next_refresh_at: string | null;
  latest_report_status: string | null;
};

export type UnifiedFileRow = import("./pipelineReviews").ApplicationSource & {
  id: string;
  source_kind: UnifiedSourceKind;
  source_id: string;
  ref?: string;
  title?: string;
  label: string;
  subtitle: string | null;
  principal?: string | null;
  phone?: string | null;
  client_id: string | null;
  client_name: string | null;
  business_name: string | null;
  vertical: UnifiedVertical;
  vertical_label: string;
  origin: UnifiedOrigin;
  origin_label: string;
  source_label?: string;
  stage: UnifiedStage;
  amount: number | null;
  /** Canonical application-profile forecast fields. These are internal only. */
  profile_id?: string | null;
  experience_mode?: "blueprint" | "application";
  blueprint_revision?: number;
  funding_opportunity?: FundingOpportunitySummary | null;
  requested_amount?: number | null;
  funded_amount?: number | null;
  accepted_amount?: number | null;
  forecast_fee_points?: number | null;
  origination_fee_points?: number | null;
  forecast_consulting_fee?: number | null;
  forecast_origination_earnings?: number | null;
  forecast_consulting_earnings?: number | null;
  fee_economics?: FeeEconomics | null;
  projected_fee_economics?: import("./dealEconomics").ProjectedFeeEconomics | null;
  closing_milestone?: import("./dealEconomics").ClosingMilestone | null;
  forecast_amount?: number | null;
  forecast_amount_basis?: "requested" | "approved" | "funded" | string | null;
  forecast_earnings?: number | null;
  qc_fee_cap_percent?: number | null;
  qc_fee_review_required?: boolean;
  qc_fee_review_reason?: string | null;
  fee_label?: string;
  estimated_close_date?: string | null;
  /** Advisory financial preparedness. This is distinct from evidence and program readiness. */
  capital_readiness?: CapitalReadinessListSummary | null;
  capital_readiness_score?: number | null;
  capital_readiness_band?: CapitalReadinessBand | null;
  capital_readiness_review_status?: CapitalReadinessReviewStatus | null;
  capital_readiness_evidence_coverage_pct?: number | null;
  capital_readiness_confidence_pct?: number | null;
  capital_readiness_top_blocker?: string | null;
  capital_readiness_critical_blocker_count?: number;
  capital_readiness_overdue_milestone_count?: number;
  capital_readiness_as_of?: string | null;
  plaid_monitoring?: PlaidMonitoring | null;
  health: string;
  health_tone: UnifiedTone;
  coverage: string;
  stage_tone?: UnifiedTone;
  normalized_stage?: string;
  pipeline_status?: UnderwritingLifecycleStatus | null;
  underwriting_status?: UnderwritingLifecycleStatus | null;
  approved_amount?: number | null;
  approved_dscr?: number | null;
  can_move_pipeline?: boolean;
  allowed_transitions?: UnderwritingLifecycleStatus[];
  working_stage?: UnifiedStage | null;
  funding_stage?: UnifiedStage | null;
  program_tags: string[];
  owner_name: string | null;
  rep_name: string | null;
  dealer_name: string | null;
  // The file's team, projected by the backend (optional until every row carries it).
  agent_name?: string | null;
  agent_names?: string[];
  underwriter_names?: string[];
  company_name?: string | null;
  case_ref?: string | null;
  linked_bucket_ids?: string[];
  linked_intake_ids?: string[];
  source_deal_id?: string | null;
  promoted_loan_id?: string | null;
  bucket_id: string | null;
  bucket_name: string | null;
  intake_id: string | null;
  loan_id: string | null;
  deal_id: string | null;
  dealer_id: string | null;
  source_url: string | null;
  updated_at: string | null;
  created_at: string | null;
  document_progress: UnifiedDocumentProgress;
};

export type UnifiedRollup = {
  total: number;
  promoted: number;
  working: number;
  needs_attention: number;
  real_estate: number;
  main_street: number;
  dealer: number;
  mca: number;
  pipeline_economics?: PipelineEconomicsRollup;
};

export type PipelineEconomicsStage = {
  count: number;
  value: number;
  forecast_earnings: number;
  forecasted_count: number;
  forecast_coverage_pct: number;
  projected_earnings?: number | null;
  projected_earnings_count?: number;
  projected_earnings_unknown_count?: number;
  projected_earnings_excluded_currency_count?: number;
  projected_earnings_currency?: "USD";
};

export type PipelineEconomicsRollup = {
  requested: PipelineEconomicsStage;
  underwriting: PipelineEconomicsStage;
  approved: PipelineEconomicsStage;
  funded: PipelineEconomicsStage;
};

export type OperatorFileForecastPatch = {
  forecast_fee_points?: number | null;
  accepted_amount?: number | null;
  forecast_consulting_fee?: number | null;
  estimated_close_date?: string | null;
  fee_pricing?: FeePricingPatch;
  funded_amount?: number | null;
};

export type OperatorFileForecastResult = OperatorFileForecastPatch & {
  source_kind: UnifiedSourceKind;
  source_id: string;
  profile_id: string;
  pipeline_status: UnderwritingLifecycleStatus;
  requested_amount: number | null;
  approved_amount: number | null;
  origination_fee_points: number | null;
  forecast_origination_earnings: number | null;
  forecast_consulting_earnings?: number | null;
  fee_economics?: FeeEconomics | null;
  forecast_amount: number | null;
  forecast_amount_basis: string | null;
  forecast_earnings: number | null;
  qc_fee_cap_percent: number | null;
  qc_fee_review_required: boolean;
  qc_fee_review_reason: string | null;
  fee_label: string;
};

export type UnifiedFilePage = {
  items: UnifiedFileRow[];
  rollup: UnifiedRollup;
  limit: number;
  filters: {
    vertical: UnifiedVertical | "all";
    origin: UnifiedOrigin | "all";
    q: string | null;
  };
};

export type UnifiedAuditItem = {
  id: string;
  action: string;
  detail: string | null;
  actor_name: string | null;
  actor_role: string | null;
  created_at: string;
};

export type UnifiedFileDetail = {
  file: UnifiedFileRow;
  audit: UnifiedAuditItem[];
  ladder: UnifiedStage[];
  gate: {
    key: string;
    label: string;
    state: "locked" | "ready" | "passed";
    ready: boolean;
    blockers: string[];
  };
  blockers: string[];
  document_pack: {
    vertical: UnifiedVertical;
    documents: UnifiedDocumentRequirement[];
    signatures: UnifiedDocumentRequirement[];
  };
  linked_sources: Array<{
    kind: UnifiedSourceKind;
    id: string;
    ref: string;
    label: string;
    relationship: string;
    route: string | null;
  }>;
  participants: Array<{ name: string; role: string; email: string | null; phone: string | null }>;
  profile: {
    shape: "person" | "business" | "person_and_business";
    person: Record<string, string | number | boolean | null>;
    business: Record<string, string | number | boolean | null>;
  };
  activities: UnifiedActivity[];
  actions: UnifiedActionDefinition[];
};

export type UnifiedDocumentRequirement = {
  key: string;
  label: string;
  kind: "document" | "signature";
  required: boolean;
  status: "missing" | "requested" | "received" | "complete";
};

export type UnifiedActivity = {
  id: string;
  source: "funding" | "client" | "bucket" | "intake" | "dealer";
  action: string;
  actor_name: string | null;
  actor_role: string | null;
  detail: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type UnifiedActionDefinition = {
  key: string;
  label: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  tone: "default" | "danger";
  effects: string[];
  reversible: boolean;
  external: boolean;
  confirmation_label: string;
};

export type BucketIntakeLinkPayload = {
  bucket_id: string;
  intake_id: string;
  relationship?: "primary" | "supporting" | "source";
  file_ids?: string[];
  note?: string;
};

export type BucketIntakeLinkResult = {
  ok: boolean;
  link_id: string;
  bucket_id: string;
  intake_id: string;
  relationship: "primary" | "supporting" | "source";
  linked_file_ids?: string[];
  audit_ids: string[];
  audit_action?: string;
  review_id: string | null;
  status: "active" | "unlinked";
};

export type BucketIntakeLinkRead = {
  link_id: string;
  bucket_id: string;
  intake_id: string;
  relationship: "primary" | "supporting" | "source";
  linked_file_ids: string[];
  note: string | null;
  status: "active" | "unlinked";
  created_at: string;
  updated_at: string;
};

export type BucketIntakeLinkOption = {
  id: string;
  label: string;
  subtitle: string | null;
  file_count: number;
  linked: boolean;
};

export type BucketIntakeLinkOptions = {
  buckets: BucketIntakeLinkOption[];
  intakes: BucketIntakeLinkOption[];
};

export type PipelineMoveRequest = {
  target_status: UnderwritingLifecycleStatus;
  expected_status?: UnderwritingLifecycleStatus | null;
  approved_amount?: number | null;
  approved_dscr?: number | null;
  note?: string | null;
};

export type PipelineMoveResult = {
  source_kind: UnifiedSourceKind;
  source_id: string;
  profile_id: string;
  underwriting_status: UnderwritingLifecycleStatus;
  loan_id: string | null;
  loan_stage: string | null;
  created_loan: boolean;
  audit_id: string | null;
};

export type OperatorBucketFile = {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: string;
  deleted_at: string | null;
};

export type ProgramBlueprint = {
  key: string;
  label: string;
  verticals: UnifiedVertical[];
  tags: string[];
};

export type DocumentPackBlueprint = {
  key: UnifiedVertical;
  label: string;
  required: string[];
  signatures: string[];
};

export type UnifiedActionKind =
  | "review_file"
  | "link_bucket_intake"
  | "promote_to_funding"
  | "request_docs"
  | "send_external"
  | "archive";

export type UnifiedAction = {
  key: UnifiedActionKind;
  label: string;
  tone: UnifiedTone;
  destructive?: boolean;
  external?: boolean;
  workflowChanging?: boolean;
};

export const VERTICAL_OPTIONS: Array<{ value: UnifiedVertical | "all"; label: string }> = [
  { value: "all", label: "All verticals" },
  { value: "real_estate", label: "Real estate" },
  { value: "main_street", label: "Main Street" },
  { value: "dealer", label: "Dealer" },
  { value: "mca", label: "MCA" },
];

export const ORIGIN_OPTIONS: Array<{ value: UnifiedOrigin | "all"; label: string }> = [
  { value: "all", label: "All origins" },
  { value: "console", label: "Console" },
  { value: "agent", label: "Agent" },
  { value: "rep", label: "Rep" },
  { value: "dealer", label: "Dealer" },
  { value: "ai_intake", label: "AI intake" },
];

export const PIPELINE_LIFECYCLE: Array<{ key: UnderwritingLifecycleStatus; label: string; sub: string; open: boolean }> = [
  { key: "screening", label: "Screening", sub: "Blueprint and financial preparation", open: true },
  { key: "submitted", label: "Submitted", sub: "Opened or awaiting first review", open: true },
  { key: "collecting_docs", label: "Collecting docs", sub: "Evidence and client items", open: true },
  { key: "in_underwriting", label: "In underwriting", sub: "Underwriter actively reviewing", open: true },
  { key: "term_sheet_provided", label: "Term sheet provided", sub: "Terms shared or ready", open: true },
  { key: "approved", label: "Approved", sub: "Clear to close", open: true },
  { key: "closed_won", label: "Closed / funded", sub: "Finished files", open: true },
  { key: "closed_lost", label: "Closed lost", sub: "Not moving forward", open: false },
  { key: "denied", label: "Denied", sub: "Declined by underwriting", open: false },
];

export const OPEN_PIPELINE_LIFECYCLE = PIPELINE_LIFECYCLE.filter((status) => status.open);

/** A file still being worked: not lost or denied. A status nobody set counts as open. */
export function isOpenFileRow(row: Pick<UnifiedFileRow, "pipeline_status" | "underwriting_status">): boolean {
  const status = row.pipeline_status ?? row.underwriting_status;
  return PIPELINE_LIFECYCLE.find((item) => item.key === status)?.open ?? true;
}

export function underwritingStatusLabel(status: UnderwritingLifecycleStatus | null | undefined): string {
  return PIPELINE_LIFECYCLE.find((item) => item.key === status)?.label ?? "Submitted";
}

export const WORKING_LADDERS: Record<UnifiedVertical, Array<{ key: string; label: string }>> = {
  real_estate: [
    { key: "lead", label: "Lead" },
    { key: "contacted", label: "Contacted" },
    { key: "verified", label: "Verified" },
    { key: "ready_for_lending", label: "Ready for lending" },
  ],
  main_street: [
    { key: "applicant_intake", label: "Applicant intake" },
    { key: "verification", label: "Verification" },
    { key: "financial_profile", label: "Financial profile" },
    { key: "credit_application", label: "Credit application" },
    { key: "contracts_execution", label: "Contracts and execution" },
  ],
  dealer: [
    { key: "applicant_intake", label: "Applicant intake" },
    { key: "verification", label: "Verification" },
    { key: "financial_profile", label: "Financial profile" },
    { key: "credit_application", label: "Credit application" },
    { key: "contracts_execution", label: "Contracts and execution" },
  ],
  mca: [
    { key: "applicant_intake", label: "Applicant intake" },
    { key: "verification", label: "Verification" },
    { key: "financial_profile", label: "Financial profile" },
    { key: "credit_application", label: "Credit application" },
    { key: "contracts_execution", label: "Contracts and execution" },
  ],
};

export const FUNDING_LADDER = [
  { key: "prequalified", label: "Prequalified" },
  { key: "collecting_docs", label: "Collecting docs" },
  { key: "lender_connected", label: "Lender connected" },
  { key: "processing", label: "Processing" },
  { key: "closing", label: "Closing" },
  { key: "funded", label: "Funded" },
];

export const PROGRAM_BLUEPRINTS: ProgramBlueprint[] = [
  {
    key: "dscr_bridge",
    label: "DSCR / bridge",
    verticals: ["real_estate"],
    tags: ["DSCR", "Fix & flip", "Bridge", "Investor rental"],
  },
  {
    key: "sba_main_street",
    label: "SBA / Main Street",
    verticals: ["main_street"],
    tags: ["SBA", "Working capital", "Equipment", "Expansion"],
  },
  {
    key: "dealer_floorplan",
    label: "Dealer funding",
    verticals: ["dealer"],
    tags: ["Floorplan", "Inventory", "Dealer OS", "UrChoice"],
  },
  {
    key: "mca_refi",
    label: "MCA refinance",
    verticals: ["mca"],
    tags: ["MCA refi", "Debt relief", "Cash flow"],
  },
];

export const DOCUMENT_PACKS: Record<UnifiedVertical, DocumentPackBlueprint> = {
  real_estate: {
    key: "real_estate",
    label: "Real estate underwriting",
    required: ["Purchase contract", "Rent roll", "Insurance", "Bank statements", "Entity docs"],
    signatures: ["Borrower authorization", "Broker package release"],
  },
  main_street: {
    key: "main_street",
    label: "Main Street capital",
    required: ["Business bank statements", "Tax returns", "Debt schedule", "P&L", "Entity docs"],
    signatures: ["Credit authorization", "Funding application", "Disclosure consent"],
  },
  dealer: {
    key: "dealer",
    label: "Dealer partner funding",
    required: ["Dealer license", "Inventory list", "Bank statements", "Owner ID", "Dealer agreement"],
    signatures: ["Dealer authorization", "Program agreement", "ACH authorization"],
  },
  mca: {
    key: "mca",
    label: "MCA refinance",
    required: ["Merchant statements", "Bank statements", "Advance contracts", "Payoff letters"],
    signatures: ["Debt review consent", "Funding application"],
  },
};

export function verticalTone(vertical: UnifiedVertical): UnifiedTone {
  if (vertical === "real_estate") return "acc";
  if (vertical === "main_street") return "ok";
  if (vertical === "dealer") return "gold";
  return "pet";
}

export function originTone(origin: UnifiedOrigin): UnifiedTone {
  if (origin === "ai_intake") return "acc";
  if (origin === "dealer") return "gold";
  if (origin === "rep") return "pet";
  if (origin === "agent") return "ok";
  return "mut";
}

export function stageTone(stage: UnifiedStage): UnifiedTone {
  if (stage.family === "funding") return stage.key === "funded" ? "ok" : "gold";
  if (stage.index >= stage.total - 1) return "ok";
  if (stage.index <= 1) return "mut";
  return "acc";
}

export function stageProgress(stage: UnifiedStage): number {
  if (!stage.total) return 0;
  return Math.min(100, Math.max(0, Math.round((stage.index / stage.total) * 100)));
}

export function formatUnifiedAmount(amount: number | null): string {
  if (amount == null || Number.isNaN(amount)) return "No amount";
  if (Math.abs(amount) >= 1_000_000) return `$${(amount / 1_000_000).toFixed(amount >= 10_000_000 ? 0 : 1)}M`;
  if (Math.abs(amount) >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${amount.toLocaleString("en-US")}`;
}

export function emptyPipelineEconomics(): PipelineEconomicsRollup {
  const stage = (): PipelineEconomicsStage => ({
    count: 0,
    value: 0,
    forecast_earnings: 0,
    forecasted_count: 0,
    forecast_coverage_pct: 0,
    projected_earnings: null,
    projected_earnings_count: 0,
    projected_earnings_unknown_count: 0,
    projected_earnings_excluded_currency_count: 0,
    projected_earnings_currency: "USD",
  });
  return { requested: stage(), underwriting: stage(), approved: stage(), funded: stage() };
}

/**
 * Client-side fallback used for filtered subsets. The API rollup remains the
 * authoritative aggregate for the full book.
 */
export function derivePipelineEconomics(rows: UnifiedFileRow[]): PipelineEconomicsRollup {
  const result = emptyPipelineEconomics();
  const seen = new Set<string>();
  for (const row of rows) {
    // The unified feed may project one logical profile through its intake,
    // promoted loan, bucket, and dealer rows. Count the economics once.
    const identity = row.profile_id
      ? `profile:${row.profile_id}`
      : row.loan_id
        ? `loan:${row.loan_id}`
        : row.intake_id
          ? `intake:${row.intake_id}`
          : row.deal_id
            ? `deal:${row.deal_id}`
            : row.dealer_id
              ? `dealer:${row.dealer_id}`
              : `${row.source_kind}:${row.source_id}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    const status = row.pipeline_status ?? row.underwriting_status ?? "submitted";
    const key = status === "submitted" || status === "collecting_docs"
      ? "requested"
      : status === "in_underwriting" || status === "term_sheet_provided"
        ? "underwriting"
        : status === "approved"
          ? "approved"
          : status === "closed_won"
            ? "funded"
            : null;
    if (!key) continue;
    const stage = result[key];
    const amount = row.forecast_amount ?? (
      key === "funded"
        ? row.funded_amount ?? row.approved_amount ?? row.requested_amount ?? row.amount
        : key === "approved"
          ? row.approved_amount ?? row.requested_amount ?? row.amount
          : row.requested_amount ?? row.amount
    );
    stage.count += 1;
    stage.value += Number(amount || 0);
    const earnings = expectedDealEarnings(row);
    if (earnings != null) {
      stage.forecasted_count += 1;
      stage.forecast_earnings += Number(earnings);
    }
    const projection = projectedFeeEconomics(row);
    if (projection.currency !== "USD") stage.projected_earnings_excluded_currency_count! += 1;
    else if (projection.complete && projection.total != null) {
      stage.projected_earnings = (stage.projected_earnings ?? 0) + projection.total;
      stage.projected_earnings_count! += 1;
    } else stage.projected_earnings_unknown_count! += 1;
  }
  for (const stage of Object.values(result)) {
    stage.forecast_coverage_pct = stage.count ? Math.round((stage.forecasted_count / stage.count) * 100) : 0;
  }
  return result;
}

export function forecastAmountBasisLabel(basis: string | null | undefined): string {
  if (basis === "accepted") return "accepted amount";
  if (basis === "approved") return "approved amount";
  if (basis === "funded") return "funded amount";
  return "requested amount";
}

export function operatorFileHref(row: UnifiedFileRow): string {
  if ((row.working_capital_review || row.playbook_lead) && row.intake_id) return fileHref(row.intake_id);
  if (row.loan_id) return `/loans/${row.loan_id}`;
  if (row.deal_id) return `/deals/${row.deal_id}`;
  if (row.intake_id) return fileHref(row.intake_id);
  if (row.bucket_id) return `/admin/buckets?bucket=${row.bucket_id}`;
  return row.source_url || "/pipeline";
}

export function programBlueprintFor(row: UnifiedFileRow): ProgramBlueprint | undefined {
  return PROGRAM_BLUEPRINTS.find((program) => program.verticals.includes(row.vertical));
}

export function documentPackFor(row: UnifiedFileRow): DocumentPackBlueprint {
  return DOCUMENT_PACKS[row.vertical];
}

export function rowMatchesStage(row: UnifiedFileRow, stageKey: string, family: UnifiedStageFamily): boolean {
  return row.stage.family === family && row.stage.key === stageKey;
}
