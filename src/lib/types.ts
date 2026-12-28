import type { InlineImage } from "@/lib/inlineImages";
import type { DocumentVersionMetadata } from "@/lib/documentVersions";

// Hand-typed mirror of backend response shapes.
// (When you scale, switch to OpenAPI codegen — for now the surface is small.)

import type { LoanStage, LoanType, LoanPurpose, PropertyType, Role, AITaskPriority, AITaskSource, AITaskStatus, BrokerTier, MessageFrom, DocStatus, CalendarEventKind, EntityType, ExperienceTier, CreditPullStatus, DealChatMode, DealChatRole, FeedbackOutputType, FeedbackRating, AmortizationStyle, ExitStrategy, PrepayPenalty } from "./enums.generated";

export interface User {
  id: string;
  clerk_id: string | null;
  email: string;
  name: string;
  role: Role;
  referral_partner_company_id?: string | null;
  referral_partner_company_admin?: boolean;
  partner_portal_type?: "accountant" | "broker" | null;
  account_types: Array<ProductAccountType | "field_desk">;
  account_status: "active" | "suspended";
  can_access_funding: boolean;
  can_access_audit: boolean;
  can_access_loans?: boolean;
  loan_portal_enabled?: boolean;
  // An operator's own contact details. Both production agreements name the
  // relationship manager and their phone.
  phone?: string | null;
  title?: string | null;
  // The one-time gate: a rep, underwriter or super admin with no mobile on file.
  needs_phone?: boolean;
  // The platform-document acknowledgment every console shows a team login once,
  // and once more after a version bump. Computed by the backend.
  needs_acknowledgment?: boolean;
  // The consoles this login may sign in to (Funding, Field Desk, Audit) with
  // their URLs. Absent on an older backend — then no switcher and no notice.
  consoles?: ConsoleLink[];
  // Dead: dropped by migration 0102 and never returned by /auth/me. Kept only
  // so older call sites type-check; do not read it.
  nda_signed_at?: string | null;
  /** Signed-in employee interface preference; never controls client communications. */
  ui_locale?: "en" | "es";
}

export interface ConsoleLink {
  key: OperatorAccountAccessType;
  label: string;
  url: string;
}

/** What the acknowledgment screen shows: GET /legal/acknowledgment. */
export interface AcknowledgmentRead {
  status: "current" | "out_of_date" | "missing" | "not_asked" | string;
  current: { terms_version: string; privacy_version: string; disclosure_version: string };
  documents: Array<{ key: string; title: string; version: string; url: string }>;
  latest: { created_at: string; terms_version: string; privacy_version: string; disclosure_version: string | null } | null;
  company_agreement: { company_name: string; title: string; contract_number: string; signed_at: string | null } | null;
}

export interface Loan {
  id: string;
  deal_id: string;
  client_id: string;
  broker_id: string | null;
  /** Display name of the agent who owns the loan, joined from the
   *  brokers table by the list endpoint. Used by operator pipelines
   *  to show the owner reference; null when the loan is unassigned. */
  broker_name?: string | null;
  /** Borrower display name joined from the clients table. */
  client_name?: string | null;
  /** Borrower FICO joined from clients.fico. Populated by list
   *  endpoints so the pipeline can render a Credit column. */
  client_fico?: number | null;
  lender_id?: string | null;
  address: string;
  city: string | null;
  state?: string | null;
  property_type: PropertyType;
  type: LoanType;
  purpose: LoanPurpose | null;
  stage: LoanStage;
  amount: number;
  /** Current application request; never replaces the recorded Loan.amount. */
  requested_amount?: number | null;
  requested_amount_source?: string | null;
  ltv: number | null;
  ltc: number | null;
  arv: number | null;
  base_rate: number | null;
  discount_points: number;
  final_rate: number | null;
  origination_pct: number;
  term_months: number | null;
  monthly_rent: number | null;
  annual_taxes: number;
  annual_insurance: number;
  monthly_hoa: number;
  dscr: number | null;
  risk_score: number | null;
  close_date: string | null;
  // Property details (writable via PropertyTab + AI intake tool)
  sqft?: number | null;
  beds?: number | null;
  baths?: number | null;
  year_built?: number | null;
  unit_count?: number | null;
  // Listing-style property fields (alembic 0043).
  description?: string | null;
  lot_size_sqft?: number | null;
  zoning?: string | null;
  parcel_id?: string | null;
  listing_status?: string | null;
  highlight_features?: string[] | null;
  street_view_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  // Underwriter fine-tuning fields (alembic 0044). All nullable.
  amortization_style?: AmortizationStyle | null;
  prepay_penalty?: PrepayPenalty | null;
  vacancy_pct?: number | null;
  expense_ratio_pct?: number | null;
  reserves_required?: number | null;
  lender_fees?: number | null;
  fico_override?: number | null;
  entity_type?: EntityType | null;
  // Borrowing entity display name (alembic 0045) — e.g. "Smith Properties LLC".
  entity_name?: string | null;
  experience_tier?: ExperienceTier | null;
  construction_holdback_pct?: number | null;
  draw_count?: number | null;
  exit_strategy?: ExitStrategy | null;
  cash_to_borrower?: number | null;
  seasoning_months?: number | null;
  property_count?: number | null;
  // Living Loan File
  status_summary?: string | null;
  deal_health?: "on_track" | "at_risk" | "stuck";
  living_profile?: LivingLoanProfile | null;
  // Funding file fields (alembic 0048). Loan IS the FundingFile in
  // this product — these are populated by promote_deal_to_loan at
  // handoff time.
  source_deal_id?: string | null;
  baseline_profile_snapshot?: Record<string, unknown> | null;
  handoff_summary?: string | null;
  funding_file_kind?: string | null;
  created_at: string;
  updated_at: string;
}

// Output of the "Elara" summarizer — see qcbackend/app/services/ai/summarizer.py
export type MarketWarning = "Rate Pressure" | "Rate Stability" | "Rate Easing";
export interface LivingLoanProfile {
  current_status: string;
  market_context: {
    narrative: string;
    warning: MarketWarning | null;
  };
  bottlenecks: string[];
  next_actions: {
    ai: string[];
    broker: string[];
  };
  deal_health: "on_track" | "at_risk" | "stuck";
}

export interface Client {
  id: string;
  user_id: string | null;
  broker_id: string | null;
  /** Display name of the agent owning this relationship, joined from
   *  brokers.display_name by the list endpoint. Used by operator
   *  pipelines to show the owner reference. */
  broker_name?: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  address?: string | null;
  city: string | null;
  since: string | null;
  tier: string;
  fico: number | null;
  avatar_color: string | null;
  funded_total: number;
  funded_count: number;
  // Investor profile (free-text, edited by the borrower in /profile)
  properties?: string | null;
  experience?: string | null;
  // Agent CRM fields — see ClientStage / ClientType. Optional on the
  // interface so existing rows without these populated still type-check;
  // backend will default new rows to stage="lead" and client_type=null.
  stage?: ClientStage | null;
  client_type?: ClientType | null;
  // Mobile-app experience mode. Optional so the front-end can ship before the
  // backend column lands — deriveExperienceMode() falls back to broker_id.
  client_experience_mode?: ClientExperienceMode | null;
  client_experience_mode_reason?: ClientExperienceModeReason | null;
  client_experience_mode_locked_by?: ClientExperienceModeLockedBy | null;
  // Lead routing / ownership / attribution (alembic 0029).
  lead_source?: LeadSource | null;
  lead_temperature?: LeadTemperature | null;
  financing_support_needed?: FinancingSupportNeeded | null;
  contact_permission?: ContactPermission | null;
  relationship_context?: RelationshipContext | null;
  lead_promotion_status?: LeadPromotionStatus;
  originating_agent_id?: string | null;
  current_agent_id?: string | null;
  source_channel?: string | null;
  // Preferred language (alembic 0066). The AI composer writes outbound
  // messages in this language when set. Free-form string; the client
  // edit form offers a dropdown of common values.
  language?: string | null;
  // Per-client AI cadence override (alembic 0025). Free-shape JSONB
  // the agent uses to dial nudge frequency, channel preferences, and
  // follow-up rhythm for this specific lead. Read by the cadence
  // engine when targeting client-level rules (no loan attached yet).
  //
  // Shape today:
  //   { follow_up: { stall_threshold_minutes, max_attempts_per_day,
  //                  max_days_without_reply, quiet_hours_start, quiet_hours_end }
  //   , channel_overrides: { ... }   // future
  //   }
  ai_cadence_override?: Record<string, unknown> | null;
  // Realtor Client Intelligence Profile (alembic 0030). Free-shape
  // JSONB written by the Realtor AI. Drives the Client Readiness Map
  // card on /clients/[id].
  realtor_profile?: RealtorClientProfile | null;
  // Presence (alembic 0046). Projected from the linked User row; null
  // if the client has never signed into the borrower app.
  last_seen_at?: string | null;
}

// Response from POST /clients/{id}/request-prequalification — the lead→
// funding handoff. Not a Client — a summary of the packet/thread just built.
export interface PrequalHandoffResponse {
  prequal_request_id: string;
  client_id: string;
  lead_promotion_status: string;
  handoff_packet_id?: string | null;
  lending_thread_id?: string | null;
  handoff_summary?: string | null;
  first_lending_question?: string | null;
  missing_lending_items: string[];
}

// Lead-routing enum values mirror app/schemas/client.py.
export type LeadSource =
  | "manual_entry"
  | "open_house"
  | "referral"
  | "listing_inquiry"
  | "buyer_consultation"
  | "existing_database"
  | "other";
export type LeadTemperature = "hot" | "warm" | "nurture";
export type FinancingSupportNeeded = "yes" | "maybe" | "no" | "unknown";
export type ContactPermission =
  | "send_invite_now"
  | "save_lead_only"
  | "agent_will_introduce_first";
export type RelationshipContext =
  | "new_lead"
  | "existing_client"
  | "past_client"
  | "referral_from_other"
  | "other";
export type LeadPromotionStatus =
  | "not_ready"
  | "agent_requested_review"
  | "funding_reviewing"
  | "promoted_to_intake"
  | "declined";

export type ClientExperienceMode = "guided" | "self_directed" | "hybrid";
export type ClientExperienceModeReason =
  | "agent_referred"
  | "self_signup"
  | "funding_team_required"
  | "underwriting_conditions"
  | "user_preference"
  | "super_admin_override";
export type ClientExperienceModeLockedBy =
  | "system"
  | "agent"
  | "funding_team"
  | "super_admin";

export interface AITask {
  id: string;
  loan_id: string | null;
  source: AITaskSource;
  priority: AITaskPriority;
  status: AITaskStatus;
  action: string;
  title: string;
  summary: string;
  confidence: number;
  agent: string;
  draft_payload: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface Document extends DocumentVersionMetadata {
  file_name?: string | null;
  uploaded_at?: string | null;
  content_type?: string | null;
  preview_path?: string | null;
  id: string;
  loan_id: string;
  name: string;
  category: string | null;
  s3_key: string | null;
  status: DocStatus;
  requested_on: string | null;
  received_on: string | null;
  verified_at: string | null;
  verified_by: string | null;
  // AI scan + checklist linkage (alembic 0017).
  checklist_key?: string | null;
  is_other?: boolean;
  ai_notes?: string | null;
  ai_scan_status?: "unscanned" | "queued" | "scanning" | "verified" | "flagged" | "failed" | string;
  ai_scan_confidence?: number | null;
  due_date?: string | null;
  document_latest_version_number?: number;
  document_has_pending_version?: boolean;
}

export type ProductAccountType = "funding" | "audit" | "loans";
export type ClientLoginState = "no_login" | "invited" | "active" | "suspended" | "invite_failed" | "passcode";

export interface ClientAccessDirectoryRow {
  subject_kind: "client" | "intake" | "user";
  subject_id: string;
  client_id: string | null;
  user_id: string | null;
  client_name: string;
  businesses: string[];
  email: string | null;
  phone: string | null;
  origin: string;
  login_state: ClientLoginState;
  account_types: ProductAccountType[];
  account_status: string | null;
  file_count: number;
  last_active_at: string | null;
  // Sign-ins that never involved a login account: this person's own room-PIN
  // entries plus emailed one-time codes. Clerk sessions are not recorded here.
  passcode_signin_count?: number;
  room_pin_signin_count?: number;
  email_code_signin_count?: number;
  last_passcode_signin_at?: string | null;
  status: string;
}

export interface ClientAccessDirectoryResponse {
  items: ClientAccessDirectoryRow[];
  total: number;
  page: number;
  page_size: number;
  sources: string[];
}

export interface ProductEntitlement {
  product: ProductAccountType;
  enabled: boolean;
  granted_at: string | null;
  revoked_at: string | null;
  reason: string | null;
}

export interface AuditBusinessScope {
  // A linked Capital OS business can predate its first funding application.
  // Only these standalone businesses use dealer_id in the grant request.
  profile_id: string | null;
  dealer_id: string | null;
  business_name: string;
  vertical: string;
  source_kind: string;
  source_id: string | null;
  bucket_id: string | null;
  enabled_for_user: boolean;
}

export interface ClientAccessHistoryItem {
  id: string;
  action: string;
  reason: string | null;
  actor_user_id: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  request_metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ClientAccessDetail {
  loan_facility_ids?: string[];
  available_loan_facilities?: Array<{ id: string; label: string; profile_id: string; status: string }>;
  loan_portal_enabled?: boolean;
  subject: ClientAccessDirectoryRow;
  entitlements: ProductEntitlement[];
  audit_scopes: AuditBusinessScope[];
  invitation_status: string | null;
  invitation_error: string | null;
  access_history: ClientAccessHistoryItem[];
}

export interface AccessMutationResult {
  loan_facility_ids?: string[];
  user_id: string;
  account_types: ProductAccountType[];
  account_status: string;
  login_state: ClientLoginState;
  invitation_sent: boolean;
  clerk_synced: boolean;
  sessions_revoked: boolean;
  audit_scope_ids: string[];
  audit_dealer_ids?: string[];
}

export interface VaultTotals {
  borrowers: number;
  loan_files: number;
  documents: number;
  need_attention: number;
}

export interface VaultLoanSummary {
  loan_id: string;
  deal_id: string;
  borrower_id: string;
  borrower_name: string;
  entity_name: string | null;
  address: string;
  city: string | null;
  state: string | null;
  stage: string;
  documents: number;
  requested: number;
  pending_review: number;
  verified: number;
  flagged: number;
  updated_at: string;
}

export interface VaultLoanPage {
  items: VaultLoanSummary[];
  totals: VaultTotals;
  total: number;
  limit: number;
  offset: number;
}

export interface VaultDocumentPage {
  items: Document[];
  total: number;
  limit: number;
  offset: number;
}

export interface Message {
  id: string;
  loan_id: string;
  from_role: MessageFrom;
  body: string;
  is_system: boolean;
  is_draft: boolean;
  sent_at: string;
}

// Mirror of backend app/enums.py CalendarEventStatus / Source / ExternalRefKind.
// Kept hand-typed (no codegen) — tiny surface, low churn.
export type CalendarEventStatus = "pending" | "done" | "cancelled";
export type CalendarEventSource = "manual" | "auto" | "ai";

export interface CalendarEvent {
  id: string;
  loan_id: string | null;
  kind: CalendarEventKind;
  title: string;
  description: string | null;
  who: string | null;
  starts_at: string;
  duration_min: number | null;
  priority: AITaskPriority | null;
  status: CalendarEventStatus;
  source: CalendarEventSource;
  owner_user_id: string | null;
  external_ref_kind: string | null;
  external_ref_id: string | null;
}

// Partial-update payload for PATCH /calendar/{id}.
export interface CalendarEventUpdate {
  kind?: CalendarEventKind;
  title?: string;
  description?: string | null;
  who?: string | null;
  starts_at?: string;
  duration_min?: number | null;
  priority?: AITaskPriority | null;
  owner_user_id?: string | null;
  status?: CalendarEventStatus;
}

export interface CalendarActivityItem {
  id: string;
  loan_id: string | null;
  client_id: string | null;
  kind: string;
  summary: string;
  actor_label: string | null;
  occurred_at: string;
  payload: Record<string, unknown> | null;
}

export interface Broker {
  id: string;
  user_id: string;
  display_name: string;
  tier: BrokerTier;
  joined: string | null;
  lifetime_points: number;
  redeemed_points: number;
  balance_points: number;
  funded_total: number;
  funded_count: number;
}

export interface RecalcResponse {
  final_rate: number;
  monthly_pi: number;
  dscr: number | null;
  cash_to_close_pricing: number;
  hud_total: number;
  warnings: { code: string; message: string; severity: string }[];
  loan_amount?: number | null;
  sizing?: {
    loan_amount: number;
    max_allowed: number;
    binding_constraint: string;
    clamped: boolean;
    ltv: number | null;
    ltc: number | null;
    arv_ltv: number | null;
    effective_ltv_cap: number | null;
    total_cost: number | null;
    cash_to_borrower: number | null;
    cash_to_close: number | null;
  } | null;
  // Underwriter calculator outputs (alembic 0044 fields).
  monthly_interest?: number | null;
  total_interest?: number | null;
  total_cash_to_close?: number | null;
  effective_pitia?: number | null;
  effective_rent?: number | null;
}

// ── SmartIntake ────────────────────────────────────────────────────────────
// Mirrors qcbackend/app/schemas/intake.py

export interface BorrowerStep {
  name: string;
  email: string;
  phone: string;
  entity_type: EntityType;
  entity_name?: string | null;
  experience: ExperienceTier;
}

export interface AssetStep {
  address: string;
  city?: string | null;
  // USPS 2-letter state code. Captured separately from city so the
  // backend's loans.state column (alembic 0028) is queryable.
  state?: string | null;
  property_type: PropertyType;
  sqft?: number | null;
  annual_taxes: number;
  annual_insurance: number;
  as_is_value?: number | null;
}

// Existing-portfolio assets a buyer already owns (collected on the new
// SmartIntake flow when side="buyer"). Each becomes a property on the
// Client's experience tab so the AI can reason about liquidity + experience.
// Sent alongside the primary AssetStep (which represents the subject
// property of THIS deal, or a placeholder for buyer-no-property-yet).
export interface OwnedAsset {
  address: string;
  // Optional city + state — the SmartIntakeModal's owned-property
  // collector now splits these out of the address string.
  city?: string | null;
  state?: string | null;
  ownership: "primary" | "investment";
  market_value: number | null;
  balance_owed: number | null;
}

export interface NumbersStep {
  type: LoanType;
  // Loan purpose set by Step 1 toggle. Persisted on Loan.purpose.
  // Wire format matches the backend LoanPurpose enum.
  purpose?: "purchase" | "rate_term_refi" | "cash_out_refi" | null;
  amount: number;
  ltv: number;
  ltc?: number | null;
  arv?: number | null;
  monthly_rent?: number | null;
  base_rate: number;
  // Deal-side specific. Buyer = future purchase context; Seller = listing
  // economics. Both populate `amount` above for the Loan row but enrich
  // downstream reporting + Lender packaging.
  cash_available?: number | null;        // buyer (legacy)
  max_purchase_price?: number | null;    // buyer (legacy)
  sales_price?: number | null;           // seller listing
  // Buyer cash on hand for closing — Phase 2 of the SmartIntakeModal
  // redesign captures this on every purchase flow.
  deposit_available?: number | null;
}

export interface AIRulesStep {
  // Original financial-tactical rules — kept for backward compat. The
  // SmartIntake UI no longer surfaces these directly; sane defaults are
  // sent until the backend stops requiring them.
  floor_rate: number;
  max_buy_down_points: number;
  require_soft_pull: boolean;
  auto_send_terms: boolean;
  doc_auto_verify: boolean;
  escalation_delta_bps: number;
  notify_channel: "push" | "email" | "sms" | "sms+email";
  intro_message?: string | null;
  // New communication-focused fields. The Agent fills these out in Step 4
  // of the new SmartIntake flow so the AI knows how to talk to this client.
  language?: string | null;              // "en" | "es" | etc. (free-text for now)
  backstory?: string | null;             // free-text context for the AI
  target_close_date?: string | null;     // ISO date
  ai_instructions?: string | null;       // freeform "how to speak with this client"
}

// Optional one-off custom doc the operator typed at Step 4. Mirrors
// backend IntakeCustomDoc — `due_date` is absolute (frontend converts
// the inline "+N days" input into today + N before submit).
export interface IntakeCustomDoc {
  name: string;
  due_date?: string | null;
  checklist_key?: string | null;
}

// Pre-loan checklist edits captured in Step 4. Mirrors backend
// IntakeDocumentOverrides — `skip_names` removes firm/agent defaults,
// `add_items` appends one-offs, `due_offset_overrides` retargets the
// due date for a default item without skipping it.
export interface IntakeDocumentOverrides {
  skip_names?: string[];
  add_items?: IntakeCustomDoc[];
  due_offset_overrides?: Record<string, number>;
  // Days to delay the start of document collection / AI outreach.
  // 0 / omitted = start immediately (default behavior).
  collection_start_delay_days?: number;
}

export interface SmartIntakePayload {
  borrower: BorrowerStep;
  asset: AssetStep;
  numbers: NumbersStep;
  ai_rules: AIRulesStep;
  // New top-level fields surfaced by the redesigned SmartIntake. Backend
  // can ignore until support lands; frontend captures regardless.
  deal_side?: "buyer" | "seller" | null;
  owned_assets?: OwnedAsset[] | null;
  document_overrides?: IntakeDocumentOverrides | null;
  // Source attribution + ownership + invite behavior (alembic 0029).
  // Captured by Step 1 + Step 4. Backend persists on Loan row.
  source_attribution?:
    | "direct_borrower"
    | "agent_referral"
    | "existing_client"
    | "website"
    | "phone_call"
    | "other"
    | null;
  referring_agent_id?: string | null;
  assigned_owner_id?: string | null;
  invite_behavior?: "send_immediately" | "save_draft" | "send_after_review";
}

export interface SmartIntakeResponse {
  loan_id: string;
  deal_id: string;
}

// ── AI Task decision ───────────────────────────────────────────────────────
export type AITaskDecisionValue = "approved" | "dismissed";
export interface AITaskDecisionRequest {
  decision: AITaskDecisionValue;
  edited_payload?: Record<string, unknown> | null;
}

// ── Document upload ────────────────────────────────────────────────────────
export interface DocumentUploadInitResponse {
  document_id: string;
  upload_url: string | null;
  s3_key: string;
  version_id?: string;
  already_uploaded?: boolean;
}

// ── Credit pull ────────────────────────────────────────────────────────────
export interface CreditPull {
  id: string;
  client_id: string;
  status: CreditPullStatus;
  fico: number | null;
  pulled_at: string | null;
  expires_at: string | null;
  // Operator-typed notes from the credit pull. iSoftpull captures
  // these; the client detail page renders them on an operator-only card.
  notes?: string | null;
  // Derived (computed in router) — UI uses these directly to render the
  // "expires in 12 days" pill without doing date math.
  is_expired?: boolean;
  days_until_expiry?: number | null;
  expiring_soon?: boolean;
}

// ── Credit summary (borrower-facing) ───────────────────────────────────────
export interface CreditSummaryBullet {
  kind: "positive" | "neutral" | "warn";
  label: string;
  detail: string | null;
}
export interface CreditSummaryProduct {
  id: string;
  label: string;
  loan_type: string;
  rate?: number;
  max_ltv?: number;
  term?: string;
  min_fico?: number;
  reason?: string; // populated for blocked products
}
export interface CreditSummaryAggregates {
  open_count: number;
  closed_count: number;
  derogatory_count: number;
  total_balance: number;
  total_credit_limit: number;
  total_monthly_payment: number;
  revolving_balance: number;
  revolving_credit_limit: number;
  revolving_utilization: number | null;
  has_mortgage: boolean;
  oldest_account_opened: string | null;
  by_type: Record<string, number>;
}
export interface CreditSummary {
  fico: number | null;
  fico_model: string | null;
  tier: string | null;
  tier_max_ltv: number | null;
  bullets: CreditSummaryBullet[];
  aggregates?: CreditSummaryAggregates;
  recent_inquiries_6mo?: number;
  available_products: CreditSummaryProduct[];
  blocked_products: CreditSummaryProduct[];
  fraud_flag: string | null;
  note?: string;
}

export interface BillingAddress {
  name: string;
  email?: string | null;
  phone?: string | null;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface ClientPaymentMethodRead {
  id: string;
  stripe_customer_id: string;
  stripe_payment_method_id: string;
  setup_intent_id: string | null;
  status: string;
  brand: string | null;
  last4: string | null;
  exp_month: number | null;
  exp_year: number | null;
  billing_name: string | null;
  billing_email: string | null;
  billing_line1: string | null;
  billing_line2: string | null;
  billing_city: string | null;
  billing_state: string | null;
  billing_postal_code: string | null;
  billing_country: string | null;
  verification_status: string | null;
  created_at: string;
}

export interface PaymentAuthorizationRead {
  id: string;
  status: string;
  document_version: string;
  document_hash: string;
  typed_name: string | null;
  stripe_customer_id: string | null;
  stripe_payment_method_id: string | null;
  setup_intent_id: string | null;
  setup_intent_status: string | null;
  certificate_s3_key: string | null;
  signed_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface PaymentAuthorizationDocumentRead {
  version: string;
  sha256: string;
  text: string;
}

export interface PaymentAuthorizationStatusRead {
  role: string;
  requires_authorization: boolean;
  authorized: boolean;
  client_id: string | null;
  latest_authorization: PaymentAuthorizationRead | null;
  payment_method: ClientPaymentMethodRead | null;
  certificate_url?: string | null;
  stripe_publishable_key?: string | null;
}

export interface PaymentAuthorizationClientSummaryRead {
  client_id: string;
  client_name: string;
  client_email: string | null;
  authorized: boolean;
  authorization_status: string | null;
  signed_at: string | null;
  completed_at: string | null;
  card_status: string | null;
  card_brand: string | null;
  card_last4: string | null;
  card_exp_month: number | null;
  card_exp_year: number | null;
}

export interface PaymentAuthorizationStartResponse {
  authorization: PaymentAuthorizationRead;
  document: PaymentAuthorizationDocumentRead;
}

export interface SetupIntentResponse {
  authorization_id: string;
  setup_intent_id: string;
  client_secret: string;
  stripe_customer_id: string;
  stripe_publishable_key: string;
}

export interface PaymentAuthorizationCompleteResponse {
  authorization: PaymentAuthorizationRead;
  payment_method: ClientPaymentMethodRead;
  certificate_url?: string | null;
}

export interface CreditPullAccessRead {
  role: string;
  requires_payment_authorization: boolean;
  payment_authorized: boolean;
  can_run_credit: boolean;
  reason_code?: string | null;
  message?: string | null;
}

// Admin-triggered credit authorization + soft pull on an AI Underwriter Lead.
// Same shape for dealer and real-estate leads — only the requested-document's
// template/text differs per vertical, which is admin-supplied data.
export interface LeadCreditStatusResponse {
  authorization_requested: boolean;
  authorization_signed: boolean;
  requested_document_id: string | null;
  pull_id: string | null;
  fico: number | null;
  pulled_at: string | null;
  expires_at: string | null;
  fico_source?: string | null;
  score_verified?: boolean;
  report_available?: boolean;
  attention?: string | null;
}

// Deterministic (non-AI) program-fit screen for a dealer AI Underwriter Lead
// — never shown to the borrower, admin-only. Each program key is null when
// computed=false (a real-estate lead) or absent from the compute pass.
export interface LeadProgramFitProgram {
  eligible: boolean;
  [key: string]: unknown;
}
export interface LeadProgramFitResponse {
  computed: boolean;
  programs: Record<string, LeadProgramFitProgram>;
}

// Deterministic DSCR-potential screen for a real-estate AI Underwriter Lead —
// admin-only, mirrors LeadProgramFitResponse's live-recompute pattern. The
// backend (_compute_dscr_potential) is the single source of the math; this
// shape indexes generically so new backend fields need no matching change.
export interface LeadDscrScenario {
  annual_rate: number;
  monthly_principal_interest: number;
  monthly_pitia: number;
  dscr: number | null;
}
export interface LeadDscrPotential {
  computed: boolean;
  missing?: string[];
  inputs?: Record<string, unknown>;
  assumptions?: { amortization_months?: number; rate_bands?: number[]; benchmark_rate?: number; note?: string };
  ltv?: number | null;
  dscr_at_requested?: number | null;
  scenarios?: LeadDscrScenario[];
  max_loan_at_target_dscr?: Record<string, { max_loan: number; implied_ltv: number | null; at_annual_rate: number }>;
  required_monthly_rent_at_requested?: Record<string, number>;
}
// Client/broker platform activity for the super-admin what's-new feed.
export interface WhatsNewItem {
  event_id: string;
  intake_id?: string | null;
  lead_name?: string | null;
  variant?: string | null;
  action: string;
  label: string;
  actor_name?: string | null;
  actor_role?: string | null;
  detail?: string | null;
  created_at: string;
}
export interface WhatsNewResponse {
  items: WhatsNewItem[];
  unseen_count: number;
  feed_seen_at?: string | null;
}

export interface LeadDscrPotentialResponse {
  computed: boolean;
  potential: LeadDscrPotential;
}

// Admin-only "prepare banker submission" payload — a normalized JSON document
// assembled server-side (app/services/banker_submission.py) for an admin to
// hand to the banker's own intake system. Dealer leads only. SSN / personal
// Tax ID are transient (collected once per generation, never persisted) and
// only ever live in this response — see BankerSubmissionModal.
export interface BankerSubmissionPayload {
  borrower: { full_name: string; email: string; phone: string | null; business_name: string | null };
  financing_request: { loan_purpose: string | null; requested_loan_amount: number | null };
  entity_structure: Record<string, unknown>;
  owners: Record<string, unknown>[];
  asset_rows: Record<string, unknown>[];
  key_metrics: Record<string, unknown>;
  program_fit: Record<string, unknown>;
  sensitive_identifiers: Record<string, unknown>;
}
export interface PrepareBankerSubmissionResponse {
  payload: BankerSubmissionPayload;
}

export interface BucketRequestedDocumentRead {
  id: string;
  bucket_id: string;
  template_id?: string | null;
  name: string;
  category?: string | null;
  description?: string | null;
  required: boolean;
  allow_multiple_files: boolean;
  status: string;
  is_custom: boolean;
  requires_signature: boolean;
  signature_kind?: string | null;
  template_file_id?: string | null;
  signature_document_text?: string | null;
}

export interface BucketFileUploadInitResponse {
  file_id: string;
  upload_url: string;
  s3_key: string;
  required_headers: Record<string, string>;
}

// ── Parsed report (operator-facing — full structured ScrapedReport) ────────
export interface ParsedCreditScore {
  model: string;
  score: number | null;
  reason_codes: string[];
}
export interface ParsedAddressOrEmployment {
  period: string;
  fields: Record<string, string>;
}
export interface ParsedTradeAccount {
  fields: Record<string, string>;
}
export interface ParsedInquiry {
  fields: Record<string, string>;
}
export interface ParsedIdentityRisk {
  ofac: Record<string, string>;
  mla: Record<string, string>;
  fraud_shield: Record<string, string>;
}
export type CreditRiskReview = {
  version: number; as_of: string; flag_count: number; high_count: number; level: string;
  flags: { id: string; code: string; title: string; severity: "high" | "warning"; source: string; evidence: Record<string, unknown>; detail: string }[];
  limitations: string[]; advisory: string;
};

export interface ParsedReport {
  intelligence?: CreditRiskReview;
  additional_sections?: Record<string, unknown>;
  personal_info: Record<string, string>;
  addresses: ParsedAddressOrEmployment[];
  employment: ParsedAddressOrEmployment[];
  scores: ParsedCreditScore[];
  identity_risk: ParsedIdentityRisk;
  inquiries: ParsedInquiry[];
  trade_accounts: ParsedTradeAccount[];
  public_records: Record<string, string>[];
  collections: Record<string, string>[];
  fico_8: number | null;
  fico_4?: number | null;
  fico_2: number | null;
  vantage_4: number | null;
  best_score: number | null;
  best_score_model: string | null;
  raw_html_length: number;
}

// ── Stage transition ───────────────────────────────────────────────────────
export interface StageTransitionRequest {
  new_stage: LoanStage;
  note?: string | null;
}

// ── Search response ────────────────────────────────────────────────────────
export interface SearchItem {
  kind: string;
  id: string;
  title: string;
  subtitle?: string;
  client_id?: string;
  loan_id?: string;
}
export interface GroupedResults {
  client_id: string;
  client_name: string;
  items: SearchItem[];
}

// ── Meta (enums + lending limits) ──────────────────────────────────────────
export interface MetaResponse {
  enums: { name: string; values: { value: string; label: string }[] }[];
  limits: Record<string, number>;
}

// ── Activity (loan timeline) ───────────────────────────────────────────────
export interface Activity {
  id: string;
  loan_id: string | null;
  actor_id: string | null;
  actor_label: string | null;
  kind: string;
  summary: string;
  payload: Record<string, unknown> | null;
  occurred_at: string;
}

// ── Rate sheet ─────────────────────────────────────────────────────────────
export interface RateSKU {
  id: string;
  label: string;
  loan_type: LoanType;
  rate: number;
  points: number;
  term: string;
  credit_tier: string;
  min_fico: number;
  max_fico: number | null;
  min_loan_amount: number;
  max_loan_amount: number | null;
  max_ltv: number;
  delta_bps: number;
}
export interface RateSKUInput {
  id: string;
  label: string;
  loan_type: LoanType;
  rate: number;
  points: number;
  term: string;
  credit_tier: string;
  min_fico: number;
  max_fico: number | null;
  min_loan_amount: number;
  max_loan_amount: number | null;
  max_ltv: number;
  delta_bps: number;
}
export type RateSKUUpdate = Partial<Omit<RateSKUInput, "id">>;

// ── Dashboard report ───────────────────────────────────────────────────────
export interface StageBreakdown {
  stage: LoanStage;
  count: number;
  value: number;
}
export interface TypeBreakdown {
  type: string;
  count: number;
  value: number;
}
export interface DashboardReport {
  funded_ytd: number;
  funded_ytd_delta: number | null;
  pipeline_value: number;
  pipeline_count: number;
  avg_close_days: number | null;
  avg_close_delta: number | null;
  pull_through: number | null;
  pull_through_delta: number | null;
  by_stage: StageBreakdown[];
  by_type: TypeBreakdown[];
}

// ── App settings ───────────────────────────────────────────────────────────
export interface DocChecklistItem {
  name: string;
  // Pretty label shown in UI; falls back to `name` when null.
  display_name?: string | null;
  // 'internal' = operator-ordered (Appraisal, Title, Insurance, PFS).
  // 'external' = borrower upload.
  type?: "internal" | "external";
  required: boolean;
  auto_request: boolean;
  due_offset_days?: number;
  // 'loan_created' or 'doc_received:<name>'.
  anchor?: string;
  // Fan out to N copies (one per Loan.unit_count).
  per_unit?: boolean;
  // Operator UI hint for internal items.
  internal_action?: string | null;
  // Which side of the transaction the item applies to (alembic 0023).
  side?: "buyer" | "seller" | "both";
}

// Per-broker overlay shape (alembic 0023). Stored on
// `brokers.settings_data` JSONB. Layered on top of the firm
// `AppSettingsData` for any loan owned by the broker. See
// app/schemas/broker_settings.py for full docs.
export type LoanSide = "buyer" | "seller";

export interface AgentChecklistOverlay {
  disabled_firm_items: string[];
  extra_items: DocChecklistItem[];
}

export interface AgentCadenceOverride {
  first_reminder_days: number | null;
  second_reminder_days: number | null;
  escalate_after_days: number | null;
}

export interface AgentLetterhead {
  // Identity (name/email/phone) lives on the User row — not duplicated.
  // Realtors don't sign loan docs, so no signature block. v2: move
  // logo + headshot from base64 data URL to S3 keys.
  title: string | null;
  license_number: string | null;
  brokerage_name: string | null;
  logo_data_url?: string | null;
  headshot_data_url?: string | null;
  // S3-backed headshot (preferred). When set, overrides
  // headshot_data_url for prequal PDF rendering.
  headshot_s3_key?: string | null;
  // Legacy shape (kept optional so existing form submissions still
  // compile). Backend strips them at parse time. Will be removed
  // once the agent-settings page rewrite lands across all envs.
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  signature_block?: string | null;
}

export interface AgentBookingSettings {
  enabled: boolean;
  slug: string | null;
  title: string | null;
  intro: string | null;
  primary_color: string;
  background_color: string;
  duration_min: number;
  timezone: string;
  available_days: number[];
  start_time: string;
  end_time: string;
}

export interface BookingBlockedInterval {
  weekday?: number | null;
  on_date?: string | null;
  start_time: string;
  end_time: string;
  label: string | null;
}

export interface BookingTimeRange {
  start_time: string;
  end_time: string;
}

export interface BookingDaySchedule {
  weekday: number;
  intervals: BookingTimeRange[];
}

/**
 * One video in the host's library.
 *
 * `key` is what a message points at, which is why it is a slug and not the
 * label: re-recording a video or renaming it must not break every template that
 * references it. Slug-only, 24 characters, unique within the list.
 */
export interface BookingVideo {
  key: string;
  label: string;
  url: string;
}

export interface PrecallStepSettings {
  after_hours?: number;
  before_hours?: number;
  fallback_before_hours?: number;
  channel?: "email" | "sms" | "both";
  email_subject?: string;
  email_body?: string;
  sms?: string;
}

export interface UserBookingSettings {
  id: string;
  user_id: string;
  enabled: boolean;
  slug: string | null;
  title: string | null;
  intro: string | null;
  primary_color: string;
  background_color: string;
  duration_min: number;
  buffer_before_min: number;
  buffer_after_min: number;
  confirmation_email_enabled: boolean;
  confirmation_sms_enabled: boolean;
  reminder_email_enabled: boolean;
  reminder_email_minutes_before: number;
  reminder_email_minutes: number[];
  reminder_sms_enabled: boolean;
  reminder_sms_minutes_before: number;
  reminder_sms_minutes: number[];
  /** What each SMS reminder says, keyed by minutes-before. Blank = default. */
  reminder_sms_messages: Record<string, string>;
  /** Email reminder text keyed by minutes-before: { subject, body }. */
  reminder_email_messages: Record<string, { subject: string; body: string }>;
  /** Confirmation wording: email_subject, email_body, sms, pin_email_subject, pin_email_body. */
  confirmation_messages: Record<string, string>;
  /** Pre-call prep: draft file + secure room on every booking, and the nudge sequence. */
  precall_enabled: boolean;
  precall_default_variant: "dealer" | "real_estate" | "main_street" | "mca_refinance";
  precall_allowed_variants: Array<"dealer" | "real_estate" | "main_street" | "mca_refinance">;
  precall_allow_vertical_choice: boolean;
  inherit_firm_policy: boolean;
  firm_policy_overrides: string[];
  precall_messages: {
    precall_block?: string;
    reminder_precall_line?: string;
    nudge_1?: PrecallStepSettings;
    nudge_2?: PrecallStepSettings;
  };
  /** The pre-library single video. Still read by the backend as the {video}
   *  fallback when the library is empty, so the UI mirrors the primary into it
   *  rather than letting it drift. */
  precall_video_url?: string | null;
  /** The video library, in order. {video} renders the FIRST entry; every entry
   *  also answers to {video_<key>}. Twelve at most. */
  precall_videos?: BookingVideo[];
  google_meet_enabled: boolean;
  timezone: string;
  available_days: number[];
  weekly_schedule: BookingDaySchedule[];
  advance_booking_window_enabled: boolean;
  minimum_notice_days: number;
  maximum_advance_days: number;
  blocked_intervals: BookingBlockedInterval[];
  booking_questions: Record<string, boolean>;
  no_show_follow_up_enabled: boolean;
  morning_digest_enabled: boolean;
  missing_outcome_reminder_hours: number;
  start_time: string;
  end_time: string;
  logo_s3_key: string | null;
  profile_photo_s3_key: string | null;
  logo_url: string | null;
  profile_photo_url: string | null;
  created_at: string | null;
  updated_at: string | null;
}

/** The placeholder contract, served by the backend so the UI stops keeping copies. */
export interface BookingPlaceholder {
  token: string;
  description: string;
  pin_only: boolean;
}

/** An insertable video token: {video} first, then one per library entry. */
export interface BookingVideoPlaceholder {
  token: string;
  label: string;
  url: string;
}

export interface BookingPlaceholdersResponse {
  placeholders: BookingPlaceholder[];
  pin_allowed_in: string[];
  /** kind -> { label, goal, channel } */
  kinds: Record<string, { label: string; goal: string; channel: string }>;
  /** The source of truth for what is insertable, rather than the UI deriving
   *  {video_<key>} itself and drifting from what the renderer accepts. */
  videos: BookingVideoPlaceholder[];
}

export interface BookingTemplateDraftRequest {
  kind: string;
  instruction?: string | null;
  current_subject?: string | null;
  current_body?: string | null;
  tone?: "direct" | "warm" | "formal";
}

export interface BookingTemplateDraft {
  kind: string;
  channel: string;
  subject?: string | null;
  body: string;
  /** True when the model was unavailable and this is the shipped default. */
  fallback: boolean;
}

export interface BookingSequenceDraftRequest {
  /** Empty means every message the host has not written themselves. */
  kinds?: string[];
  instruction?: string | null;
  tone?: "direct" | "warm" | "formal";
  /** Off by default, so a bulk draft cannot quietly replace authored copy. */
  overwrite_authored?: boolean;
}

export interface BookingSequenceDraftResponse {
  drafts: BookingTemplateDraft[];
  /** Kinds left alone because the host had already written them. */
  skipped: string[];
}

export interface BookingTestSendRequest {
  channel: "email" | "sms";
  subject?: string | null;
  body: string;
  to?: string | null;
}

export interface BookingTestSendResult {
  ok: boolean;
  to: string;
  detail: string;
  /** What the client would receive, placeholders resolved and notice appended. */
  rendered: string;
}

export interface TeamBookingSettings {
  user_id: string;
  name: string;
  email: string;
  role: string;
  is_firm_default: boolean;
  settings: UserBookingSettings;
  effective_settings: UserBookingSettings;
}

export interface BookingAssetUploadInitResponse {
  s3_key: string;
  upload_url: string | null;
}

// Response from POST /me/broker-settings/headshot/upload-init.
export interface HeadshotUploadInitResponse {
  s3_key: string;
  upload_url: string | null;
}

export interface AgentSettingsData {
  // Keyed by side ONLY: "buyer" | "seller". Loan-type axis dropped
  // post-codex-PR — realtors think transaction-side, not DSCR/F&F.
  checklists: Record<string, AgentChecklistOverlay>;
  // Single cadence override applied to ALL of this broker's loans.
  // Was Record<loan_type, AgentCadenceOverride> in v1.
  cadence: AgentCadenceOverride | null;
  letterhead: AgentLetterhead | null;
  booking: AgentBookingSettings | null;
}
export interface LoanTypeChecklist {
  docs: DocChecklistItem[];
  first_reminder_days: number;
  second_reminder_days: number;
  escalate_after_days: number;
  auto_approve_risk_score: number;
}
export interface AICadenceSettings {
  morning_digest: string;
  evening_summary: string;
  auto_nudge_borrower: boolean;
  auto_escalate_overdue: boolean;
  auto_draft_replies: boolean;
  anomaly_alerts: boolean;
  weekend_ops: boolean;
  confidence_floor_default: number;
}
export interface AISpendSettings {
  daily_warning_usd: number;
  daily_critical_usd: number;
  avg_client_file_warning_usd: number;
  avg_client_file_critical_usd: number;
  master_enabled: boolean;
  chat_enabled: boolean;
  automations_enabled: boolean;
  document_scanning_enabled: boolean;
  summaries_enabled: boolean;
  lender_ai_enabled: boolean;
}
export interface ReferralSettings {
  require_approval: boolean;
  auto_link_from_url: boolean;
  block_re_attribution: boolean;
  notify_broker_on_signup: boolean;
  points_per_dollar: number;
  refi_multiplier: number;
  expiry_days: number;
  dispute_sla_business_days: number;
}
export interface PricingSettings {
  daily_pull_time: string;
  auto_publish_threshold_bps: number;
  notify_clients_on_change: boolean;
  lock_window_business_days: number;
}
export interface SecuritySettings {
  sso_enabled: boolean;
  mfa_enforced: boolean;
  mfa_renewal_days: number;
  borrower_portal_mfa: boolean;
  session_timeout_minutes: number;
  ip_allowlist: string[];
}
export interface SimulatorSettings {
  points_min: number;
  points_max: number;
  points_step: number;
  amount_min: number;
  amount_max: number;
  amount_step: number;
  ltv_min: number;
  ltv_max: number;
  ltv_step: number;
  advanced_mode_enabled: boolean;
  show_taxes: boolean;
  show_insurance: boolean;
  show_hoa: boolean;
  show_ltv_toggle: boolean;
}
// Mirrors backend app/schemas/settings.py LetterheadSettings — the
// values rendered into every prequal PDF (header address, signing
// officer name + title, signature image S3 key).
export interface LetterheadSettings {
  officer_name: string;
  officer_title: string;
  office_address_line_1: string;
  office_address_line_2: string;
  office_address_line_3: string;
  signature_s3_key: string | null;
}
// Admin-editable rate assumptions for the deterministic DSCR-potential
// screen on real-estate AI Underwriter Leads (backend DscrPricingSettings).
export interface DscrRateTier {
  min_fico: number;
  annual_rate: number;
}
export interface DscrPricingSettings {
  rate_tiers: DscrRateTier[];
  band_spread: number;
  amortization_months: number;
  tax_insurance_annual_pct_of_value: number;
}

export interface BlueprintBrandingSettings {
  company_name: string;
  address_line1: string;
  address_line2: string;
  support_email: string;
  support_phone: string;
}

export interface AppSettingsData {
  checklists: Record<string, LoanTypeChecklist>;
  // Transaction-side defaults (alembic 0025 / realtor overhaul). Keyed
  // by "buyer" | "seller". The agent's lead-stage UI (and the
  // SmartIntakeModal Step 4 doc-preview when role=BROKER) reads from
  // here and overlays the per-broker checklist overrides on top.
  transaction_checklists?: Record<string, LoanTypeChecklist>;
  ai_cadence: AICadenceSettings;
  ai_spend: AISpendSettings;
  referrals: ReferralSettings;
  pricing: PricingSettings;
  security: SecuritySettings;
  simulator: SimulatorSettings;
  letterhead: LetterheadSettings;
  blueprint_branding?: BlueprintBrandingSettings;
  // The sign-off appended to email sent from a file's communications tab.
  // One firm template with the sender substituted in — {name} {title}
  // {email} {phone}. Optional: rows written before the block existed have
  // no key, and the settings page backfills the default.
  email_footer?: { enabled: boolean; text: string };
  dscr_pricing?: DscrPricingSettings;
  // Email switches for a file's timeline (services/file_events.py). Optional:
  // rows persisted before the block existed have no key, and the settings
  // page backfills the defaults.
  file_updates?: {
    client_email_enabled: boolean;
    team_email_enabled: boolean;
    company_email_enabled: boolean;
  };
  // Whether a file's AI review runs again by itself when the file changes, and
  // its limits (services/auto_review.py). Optional: rows persisted before the
  // block existed have no key, and the settings page backfills the defaults.
  auto_review?: {
    enabled: boolean;
    quiet_minutes: number;
    min_interval_minutes: number;
    daily_limit: number;
    daily_total_limit: number;
  };
}
export interface AppSettingsRead {
  data: AppSettingsData;
}
export type AppSettingsUpdate = Partial<{
  checklists: Record<string, LoanTypeChecklist>;
  dscr_pricing: DscrPricingSettings;
  ai_cadence: AICadenceSettings;
  ai_spend: AISpendSettings;
  referrals: ReferralSettings;
  pricing: PricingSettings;
  security: SecuritySettings;
  simulator: SimulatorSettings;
  letterhead: LetterheadSettings;
  blueprint_branding: BlueprintBrandingSettings;
}>;
// POST /settings/letterhead/signature/upload-init
export interface SignatureUploadInitResponse {
  s3_key: string;
  upload_url: string | null;
}

// ── Users (Team) ───────────────────────────────────────────────────────────
export type OperatorAccountAccessType = "funding" | "field_desk" | "audit" | "capital";

export type PartnerFirmPortalType = "accountant" | "broker";
export type PartnerFirmType = "cpa_firm" | "tax_preparer" | "enrolled_agent" | "bookkeeping_accounting" | "mortgage_brokerage" | "real_estate_brokerage";
export type TeamPartnerOnboarding =
  | { portal_type: PartnerFirmPortalType; seat: "owner"; firm_type: PartnerFirmType; approve_owner: true }
  | { portal_type: PartnerFirmPortalType; seat: "staff" };

export type TeamPartnerStaffAttachment = {
  portal_type: PartnerFirmPortalType;
  seat: "staff";
  confirm_match: true;
  expected_email: string;
};

export interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  referral_partner_company_id: string | null;
  referral_partner_company_name: string | null;
  /** "referral_partner" or "house"; null when there is no link. */
  company_kind?: string | null;
  partner_portal_type?: PartnerFirmPortalType | "partner" | null;
  partner_seat?: "owner" | "staff" | null;
  company_agreement_signed: boolean | null;
  /** The mobile on file; printed as the relationship manager's phone on production agreements. */
  phone?: string | null;
  /** The consoles this person may open, and the ones the role brings by itself (optional: older backends omit it). */
  account_types: OperatorAccountAccessType[];
  inherited_account_types?: OperatorAccountAccessType[];
  /** The person's own click-through acknowledgment of the platform documents — never the company's agreement. */
  acknowledgment_status?: "current" | "out_of_date" | "missing" | "not_asked" | null;
  acknowledged_at?: string | null;
  /** Dealer partners only: their own e-signed Platform Access Agreement. */
  platform_access_signed_at?: string | null;
  platform_access_contract_number?: string | null;
  created_at: string | null;
  account_status?: "active" | "suspended";
  login_state?: "active" | "suspended" | "invited" | "invite_failed" | "not_invited";
  last_seen_at?: string | null;
  last_invited_at?: string | null;
  last_invite_status?: string | null;
  last_invite_error?: string | null;
  /** Persisted assignment; effective outreach access also requires the live master switch and eligibility. */
  dealer_prospect_pipeline_enabled?: boolean;
}

/** Per-user access to the Field Desk dealer prospect/outreach package. */
export interface DealerProspectUserAccess {
  user_id: string;
  name: string;
  email: string;
  role: string;
  account_status: string;
  field_desk_access: boolean;
  eligible: boolean;
  enabled: boolean;
  effective_enabled: boolean;
  updated_at?: string | null;
}

export interface DealerProspectUserAccessList {
  global_enabled: boolean;
  items: DealerProspectUserAccess[];
}

export interface TeamAccessActionResult {
  user_id: string;
  account_status: "active" | "suspended";
  invitation_sent: boolean;
  sessions_revoked: boolean;
  reset_instructions_sent: boolean;
  message: string;
}

/** Every business relationship profile: the house first, each saying whether it signed. */
export interface ReferralCompany {
  id: string;
  name: string;
  kind: "referral_partner" | "house" | string;
  signed: boolean;
  portal_type?: PartnerFirmPortalType | "partner" | null;
  can_enroll_owner?: boolean;
}

export interface SignedReferralCompany {
  id: string;
  name: string;
}

export interface PortfolioMetrics {
  agent_count: number;
  client_count: number;
  active_loans: number;
  pipeline_value: number;
  funded_ytd: number;
  pull_through: number | null;
  high_priority_tasks: number;
  overdue_items: number;
}

export interface ManagedAgent {
  user_id: string;
  email: string;
  name: string;
  broker_id: string | null;
  display_name: string | null;
  linked_at: string;
  metrics: PortfolioMetrics;
}

export interface RegionalManagerSummary {
  id: string;
  email: string;
  name: string;
  created_at: string | null;
  metrics: PortfolioMetrics;
}

export interface RegionalManagerDetail extends RegionalManagerSummary {
  agents: ManagedAgent[];
}

// ── AI chat ────────────────────────────────────────────────────────────────
export interface AIChatTurn {
  role: "user" | "assistant";
  content: string;
}
export interface AIChatRequest {
  messages: AIChatTurn[];
  loan_id?: string | null;
}
export interface AIChatResponse {
  reply: string;
  model: string;
  used_stub: boolean;
}

// Persisted Underwriter chat threads (Phase 8). The legacy AIChat*
// types above remain for stateless per-loan AIRail usage; everything
// that goes through the topbar/FAB chat panel lives in threads.
export interface AIChatThread {
  id: string;
  title: string;
  last_message_preview: string | null;
  last_message_at: string | null;
  // alembic 0021 — bumped on /threads/{id}/seen. `unread` is
  // computed server-side: true iff last_message_at > last_seen_at.
  last_seen_at?: string | null;
  unread?: boolean;
  created_at: string;
  updated_at: string;
  // Loan-scoped thread when set; account-wide when null. Lightweight
  // loan ref (deal_id + address) is included so the thread list can
  // render rows without a second fetch.
  loan_id?: string | null;
  loan_deal_id?: string | null;
  loan_address?: string | null;
}

// /loans/{id}/required-documents response shape (alembic 0017).
// Drives the vault upload modal's checklist picker. The last item
// is always the "Other / not in checklist" sentinel (is_other=true,
// checklist_key=null).
export interface RequiredDocument {
  checklist_key: string | null;
  label: string;
  required: boolean;
  auto_request: boolean;
  is_other: boolean;
  current_document_id: string | null;
  current_status: DocStatus | null;
  received_on: string | null;
  verified_at: string | null;
  days_since_requested: number | null;
}

// CTAs the AI emits via tool-use. Frontend renders one button per
// action under the assistant bubble; tapping deep-links into the
// vault upload flow or hits a small confirm endpoint.
export interface ChatAction {
  kind:
    | "upload_document"
    | "confirm_document_routing"
    | "complete_property_intake"
    | "open_calendar_event"
    // Elara actions emitted by the Realtor AI. Each maps to
    // a backend confirm-endpoint; the agent's tap fires the side
    // effect. The AI never writes state without operator approval.
    | "request_prequalification"
    | "send_buyer_agreement"
    | "send_listing_agreement"
    | "create_buyer_intake"
    | "create_seller_intake"
    | "schedule_showing"
    | "schedule_picture_day"
    | "prepare_cma_task"
    | "create_listing_prep_checklist"
    | "send_property_matches"
    | "draft_follow_up_text"
    | "draft_follow_up_email"
    | "mark_client_finance_ready"
    | "update_realtor_pipeline_stage";
  label: string;
  document_id?: string | null;
  checklist_key?: string | null;
  calendar_event_id?: string | null;
  // Set on Realtor AI action cards — which client this targets.
  client_id?: string | null;
  // For draft_follow_up_text / draft_follow_up_email / send_property_matches —
  // the AI pre-drafts a message body the agent reviews + edits before sending.
  draft_body?: string | null;
  draft_subject?: string | null;
  confirm?: boolean;
}

// ── Realtor Client Intelligence Profile (alembic 0030) ─────────────────────
// Free-shape JSONB on Client.realtor_profile written by the Realtor AI on
// every conversational turn. Mirrors app/services/ai/realtor_profile.py.
export interface RealtorClientProfile {
  client_id: string;
  agent_id: string;
  client_type: "buyer" | "seller" | "buyer_and_seller" | "unknown";
  relationship_stage:
    | "new_lead"
    | "contacted"
    | "needs_discovery"
    | "agreement_pending"
    | "active_client"
    | "finance_ready"
    | "handoff_to_lending"
    | "under_contract"
    | "closed"
    | "lost";
  intent_summary: string;
  buyer_profile?: {
    target_property_type?: string | null;
    target_location?: string | null;
    target_budget?: number | null;
    target_budget_range?: { low: number; high: number } | null;
    purchase_timeline?: "asap" | "0_30" | "30_60" | "60_plus" | null;
    financing_needed?: boolean | null;
    prequalified?: boolean;
    buyer_agreement_status?: "not_sent" | "sent" | "signed" | "n/a";
    proof_of_funds_status?: "not_collected" | "verbal" | "received";
    urgency_level?: "high" | "medium" | "low";
    showing_activity?: { date: string; address: string; outcome: string }[];
  } | null;
  seller_profile?: {
    property_address?: string | null;
    property_type?: string | null;
    desired_list_price?: number | null;
    selling_timeline?: string | null;
    listing_agreement_status?: "not_sent" | "sent" | "signed";
    photos_status?: "not_scheduled" | "scheduled" | "complete";
    cma_status?: "not_started" | "in_progress" | "complete";
    showing_instructions?: string | null;
    occupancy_status?: "owner" | "tenant" | "vacant" | null;
    payoff_amount?: number | null;
  } | null;
  known_facts?: { field: string; value: string; source: string; captured_at: string }[];
  missing_facts?: string[];
  documents?: { name: string; status: string; document_id?: string }[];
  open_tasks?: { title: string; due_date?: string; reason: string }[];
  next_best_question?: string | null;
  next_best_action?: string | null;
  readiness_score?: number;
}

// Files riding on a chat message. Borrower attaches via the
// composer paperclip → backend creates an is_other Document, runs
// vision scan synchronously, persists chip metadata.
export interface ChatAttachment {
  document_id: string;
  name: string;
  content_type?: string | null;
  status?: string | null;
  suggested_checklist_key?: string | null;
}

export interface AIChatMessage {
  id: string;
  role: "user" | "assistant";
  body: string;
  created_at: string;
  actions?: ChatAction[] | null;
  attachments?: ChatAttachment[] | null;
}

export interface AIChatThreadDetail extends AIChatThread {
  messages: AIChatMessage[];
}

export interface AIChatSendResponse {
  user_message: AIChatMessage;
  assistant_message: AIChatMessage;
  thread: AIChatThread;
  used_stub: boolean;
}

// ── Account-wide living profile (Phase 8) ─────────────────────────────────
export interface ClientNextAction {
  title: string;
  owner: "client" | "broker" | "ai";
  priority: "low" | "medium" | "high";
  cta:
    | "upload_doc"
    | "run_credit"
    | "complete_profile"
    | "accept_prequal_offer"
    | "decline_prequal_offer"
    | "submit_prequal"
    | "respond_to_message"
    | "none";
  due_at: string | null;
}

export interface ClientLivingProfileBody {
  summary?: string;
  outstanding_documents?: { loan_id?: string; deal_id?: string; name: string; days_overdue?: number }[];
  blocking_credit_issues?: string[];
  next_actions?: ClientNextAction[];
  rate_pressure_notes?: string[];
  suggested_next_loan?: string | null;
}

export interface ClientLivingProfile {
  client_id: string;
  living_profile: ClientLivingProfileBody | null;
  living_summary: string | null;
  living_refreshed_at: string | null;
}

// ── Fintech Orchestrator ──────────────────────────────────────────────────
export type DealHealth = "on_track" | "at_risk" | "stuck";

export type ParticipantRole = "lender" | "broker" | "client" | "super_admin";

export interface LoanParticipant {
  id: string;
  loan_id: string;
  email: string;
  display_name: string | null;
  role: ParticipantRole;
  company: string | null;
  cc_outbound: boolean;
  bcc_outbound: boolean;
  hide_identity: boolean;
}

export interface LoanParticipantCreate {
  email: string;
  role: ParticipantRole;
  display_name?: string;
  company?: string;
  cc_outbound?: boolean;
  bcc_outbound?: boolean;
  hide_identity?: boolean;
  user_id?: string;
}

export type LoanParticipantUpdate = Partial<LoanParticipantCreate>;

export type EmailDraftStatus = "pending" | "approved" | "sent" | "dismissed";

export interface EmailDraft {
  id: string;
  loan_id: string;
  to_email: string;
  cc_emails: string[] | null;
  bcc_emails: string[] | null;
  subject: string;
  body: string;
  status: EmailDraftStatus;
  triggered_by_kind: string | null;
  actioned_by: string | null;
  sent_message_id: string | null;
}

export interface EmailDraftDecisionRequest {
  decision: "approved" | "dismissed";
  body_override?: string;
  subject_override?: string;
}

export interface SummaryRefreshResponse {
  summary: string;
  deal_health: DealHealth;
  used_stub: boolean;
}

export interface InboundEmailRequest {
  sender: string;
  subject: string;
  body: string;
}

export interface InboundEmailResponse {
  loan_id: string | null;
  sender_role: string;
  draft_id: string | null;
  task_id: string | null;
  note: string;
}


// ── Deal Workspace ─────────────────────────────────────────────────────
export interface LoanInstruction {
  id: string;
  loan_id: string;
  body: string;
  created_by: string | null;
  is_active: boolean;
  created_at: string;
  deactivated_at: string | null;
}

export interface ChatAttachment {
  document_id: string;
  name: string;
  mime?: string | null;
  url?: string | null;
}

export interface LoanChatMessage {
  id: string;
  loan_id: string | null;
  from_role: DealChatRole;
  from_user_id: string | null;
  from_name?: string | null;
  body: string;
  client_visible: boolean;
  created_at: string;
  attachment?: ChatAttachment | null;
}

export interface ChatSendResponse {
  kind: "message" | "instruction" | "ai_task";
  message: LoanChatMessage | null;
  ai_reply: LoanChatMessage | null;
  instruction: LoanInstruction | null;
  ai_task_id: string | null;
  paused_until: string | null;
}

export interface AIModifyCorrection {
  id: string;
  loan_id: string;
  target_message_id: string;
  correction: string;
  created_by: string | null;
  created_at: string;
}

export interface LoanScenario {
  id: string;
  loan_id: string;
  name: string;
  discount_points: number;
  loan_amount: number | null;
  base_rate: number | null;
  annual_taxes: number | null;
  annual_insurance: number | null;
  monthly_hoa: number | null;
  ltv: number | null;
  recalc_snapshot: {
    final_rate?: number;
    monthly_pi?: number;
    dscr?: number | null;
    cash_to_close_pricing?: number;
    total_cash_to_close?: number | null;
  } | null;
  created_by: string | null;
  created_at: string;
}

export interface ScenarioCreate {
  name: string;
  discount_points: number;
  loan_amount?: number | null;
  base_rate?: number | null;
  annual_taxes?: number | null;
  annual_insurance?: number | null;
  monthly_hoa?: number | null;
  ltv?: number | null;
}

export interface HudLine {
  id: string;
  loan_id: string;
  code: string;
  label: string;
  amount: number;
  category: string;
  editable: boolean;
  // Alembic 0042 — settlement-statement-style extras.
  payee?: string | null;
  note?: string | null;
  created_by_share_link_id?: string | null;
}

export interface HudShareLink {
  id: string;
  loan_id: string;
  token: string;
  label: string | null;
  invitee_email: string | null;
  invitee_role: string | null;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
}

export interface PublicHudView {
  loan_label: string;
  loan_address: string;
  invitee_label: string | null;
  invitee_role: string | null;
  revoked: boolean;
  expired: boolean;
  lines: HudLine[];
}

export interface WorkspaceState {
  instructions: LoanInstruction[];
  chat_messages: LoanChatMessage[];
  scenarios: LoanScenario[];
  hud_lines: HudLine[];
  ai_paused_until: string | null;
  feedback_summary: { up?: number; down?: number };
}

export interface AIFeedback {
  id: string;
  output_type: FeedbackOutputType;
  output_id: string;
  loan_id: string | null;
  rating: FeedbackRating;
  comment: string | null;
  created_by: string;
  created_at: string;
}

// ── FRED + Lender Spreads ──────────────────────────────────────────────
export interface FredObservation {
  date: string; // ISO date
  value: number | null;
}

export interface FredSeriesSummary {
  series_id: string;
  label: string;
  description: string;
  current_value: number | null;
  current_date: string | null;
  previous_value: number | null;
  delta_bps: number | null;
  spread_bps: number;
  estimated_rate: number | null;
  history_7d: FredObservation[];
  history_30d: FredObservation[];
  // `history` is the variable-window slice the caller asked for (1..90 days).
  // Older backends may omit it — frontend should fall back to history_30d.
  history?: FredObservation[];
  history_days?: number;
}

export interface LenderSpread {
  id: string;
  series_id: string;
  spread_bps: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

// ── Lender admin (Phase: lenders v2) ──────────────────────────────────────
export interface Lender {
  id: string;
  name: string;
  submission_email: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  contact_title: string | null;
  products: string[];
  email_domain: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LenderCreate {
  name: string;
  products: string[];
  submission_email?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  contact_title?: string | null;
  email_domain?: string | null;
  notes?: string | null;
  is_active?: boolean;
}

export interface LenderUpdate {
  name?: string;
  products?: string[];
  submission_email?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  contact_title?: string | null;
  email_domain?: string | null;
  notes?: string | null;
  is_active?: boolean;
}

export interface ConnectLenderNotifyToggle {
  participant_id: string;
  cc_outbound: boolean;
  bcc_outbound: boolean;
}

export interface ConnectLenderRequest {
  lender_id: string;
  notify: ConnectLenderNotifyToggle[];
}

export interface ConnectLenderResponse {
  loan: Loan;
  lender_id: string;
  lender_name: string;
  cc_count: number;
  bcc_count: number;
  stage_advanced: boolean;
}

export interface LenderSendRequest {
  document_ids: string[];
  delivery: "links" | "zip";
}

export interface LenderSendResponse {
  draft_id: string;
  lender_id: string;
  lender_name: string;
  delivery: "links" | "zip";
  document_count: number;
  zip_s3_key: string | null;
  to_email: string;
  subject: string;
}

export type LenderRecipientStatus =
  | "sent"
  | "viewed"
  | "downloaded"
  | "terms_submitted"
  | "no_quote"
  | "expired"
  | "revoked";

export type LenderTermSource = "portal" | "email" | "phone" | "manual";
export type LenderTermStatus =
  | "pending"
  | "received"
  | "selected"
  | "not_selected"
  | "declined"
  | "withdrawn";

export interface LenderTermFields {
  requested_amount?: number | null;
  approved_amount?: number | null;
  base_rate?: number | null;
  final_rate?: number | null;
  discount_points?: number | null;
  origination_pct?: number | null;
  lender_fees?: number | null;
  term_months?: number | null;
  amortization_style?: string | null;
  interest_only?: boolean | null;
  prepay_penalty?: string | null;
  ltv?: number | null;
  ltc?: number | null;
  dscr?: number | null;
  reserves_required?: number | null;
  estimated_close_days?: number | null;
  expires_at?: string | null;
  conditions?: string[] | null;
  missing_items?: string[] | null;
  construction_holdback_pct?: number | null;
  draw_count?: number | null;
  exit_strategy?: string | null;
  notes?: string | null;
}

export interface LenderTermManualCreate extends LenderTermFields {
  lender_id: string;
  package_recipient_id?: string | null;
  source: "email" | "phone" | "manual";
  status?: LenderTermStatus;
}

export interface LenderTermUpdate extends LenderTermFields {
  source?: LenderTermSource;
  status?: LenderTermStatus;
}

export interface LenderTermRead extends LenderTermFields {
  id: string;
  loan_id: string;
  lender_id: string;
  lender_name?: string | null;
  package_id?: string | null;
  package_recipient_id?: string | null;
  source: LenderTermSource;
  status: LenderTermStatus;
  selected_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LenderPackageCreate {
  lender_ids: string[];
  document_ids: string[];
  expires_in_days: 1 | 3 | 7 | 14;
  subject?: string | null;
  message?: string | null;
}

export interface LenderPackageDocumentRead {
  id: string;
  document_id: string;
  display_name: string;
  category?: string | null;
  status?: string | null;
  received_on?: string | null;
  verified_at?: string | null;
}

export interface LenderPackageRecipientRead {
  id: string;
  package_id: string;
  lender_id: string;
  lender_name?: string | null;
  email: string;
  status: LenderRecipientStatus;
  email_draft_id?: string | null;
  viewed_at?: string | null;
  downloaded_at?: string | null;
  terms_submitted_at?: string | null;
  no_quote_at?: string | null;
  last_event_at?: string | null;
  term?: LenderTermRead | null;
  created_at: string;
  updated_at: string;
}

export interface LenderPackageEventRead {
  id: string;
  package_id: string;
  recipient_id?: string | null;
  lender_id?: string | null;
  actor_user_id?: string | null;
  event: string;
  detail?: Record<string, unknown> | null;
  occurred_at: string;
}

export interface LenderPackageRead {
  id: string;
  loan_id: string;
  deal_id?: string | null;
  address?: string | null;
  subject: string;
  message?: string | null;
  status: string;
  expires_at: string;
  revoked_at?: string | null;
  documents: LenderPackageDocumentRead[];
  recipients: LenderPackageRecipientRead[];
  events: LenderPackageEventRead[];
  created_at: string;
  updated_at: string;
}

export interface LenderPortalPackageListItem {
  id: string;
  loan_id: string;
  deal_id: string;
  address: string;
  subject: string;
  status: string;
  recipient_status: LenderRecipientStatus;
  expires_at: string;
  viewed_at?: string | null;
  terms_submitted_at?: string | null;
  created_at: string;
}

export interface LenderDownloadResponse {
  download_url: string;
  expires_in_seconds: number;
}

// ─────────────────────────────────────────────────────────────────────────
// Connect-Lender diagnostics + per-lender loan drilldown
// (Super Admin → Lenders tab)
// ─────────────────────────────────────────────────────────────────────────

export type HealthStatus = "ok" | "warn" | "fail";

export interface ConnectLenderHealthCheck {
  name: string;
  status: HealthStatus;
  detail: string;
}

export interface ConnectLenderHealth {
  overall: HealthStatus;
  checks: ConnectLenderHealthCheck[];
  eligible_loan_count: number;
  active_lender_count: number;
  connected_loan_count: number;
  // Round-2: convenience flag — true iff GMAIL_SERVICE_ACCOUNT_PATH +
  // GMAIL_DELEGATED_USER are set and the SA file exists on disk.
  gmail_can_send: boolean;
}

export interface LenderLoanSummary {
  id: string;
  deal_id: string;
  address: string;
  stage: string;
  type: string;
  connected: boolean;
}

export interface LenderLoansResponse {
  lender_id: string;
  lender_name: string;
  connected: LenderLoanSummary[];
  connectable: LenderLoanSummary[];
}

// ─────────────────────────────────────────────────────────────────────────
// Lender Thread — per-loan timeline + AI summary + 3-mode reply composer
// ─────────────────────────────────────────────────────────────────────────

export type LenderThreadEntryKind =
  | "inbound"
  | "outbound"
  | "ai_outbound"
  | "pending_draft";

export type LenderThreadSendStatus = "sent" | "saved" | "failed" | "n/a";

export interface LenderThreadAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  source: "outbound_upload" | "system_doc_ref" | "inbound_lender" | string;
  direction: "outbound" | "inbound" | string;
  document_id?: string | null;
  download_url?: string | null;
}

export interface LenderThreadEntry {
  id: string;
  kind: LenderThreadEntryKind;
  sender_label: string;
  sender_role: "lender" | "broker" | "ai" | "system";
  sent_at: string; // ISO 8601
  body: string;
  subject?: string | null;
  is_ai_drafted?: boolean;
  sent_message_id?: string | null;
  draft_id?: string | null;
  // Round-2: actual delivery outcome per entry.
  send_status?: LenderThreadSendStatus;
  send_note?: string | null;
  to_email?: string | null;
  // Round-4: attachments tied to this message.
  attachments?: LenderThreadAttachment[];
}

export interface LenderAttachmentInitRequest {
  filename: string;
  mime_type: string;
  size_bytes: number;
}

export interface LenderAttachmentInitResponse {
  attachment_id: string;
  upload_url: string | null;
  s3_key: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
}

export interface LenderAttachmentRef {
  attachment_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  source: string;
}

export interface GmailPayloadView {
  from_email: string;
  to_email: string;
  subject: string;
  body: string;
  raw_base64: string | null;
  would_send_via: "service-account-DWD" | "(not configured)" | string;
}

export interface LenderThreadEntryAudit {
  entry_id: string;
  message: Record<string, unknown> | null;
  email_draft: Record<string, unknown> | null;
  activity: Record<string, unknown> | null;
  gmail_payload: GmailPayloadView | null;
  send_status: LenderThreadSendStatus;
  send_note: string | null;
}

export interface LenderActionItem {
  id: string;
  summary: string;
  owner: "broker" | "client" | "lender" | "super_admin" | string;
  sensitivity: "internal" | "external";
  priority: "high" | "med" | "low" | string;
  due_date?: string | null;
  requested_documents?: string[];
  named_people?: string[];
  amounts?: string[];
  confidence?: number;
}

export interface LenderStatusChange {
  summary: string;
  kind: string;
  sensitivity: "internal" | "external";
}

export interface LenderExtract {
  current_situation: string;
  action_items: LenderActionItem[];
  status_changes: LenderStatusChange[];
  generated_at?: string | null;
  message_count?: number;
  trigger?: string | null;
}

export interface LenderThreadResponse {
  loan_id: string;
  lender_name: string | null;
  entries: LenderThreadEntry[];
  // Round-3: server-filtered per viewer role.
  // super_admin / loan_exec → full extract (internal + external)
  // broker / client          → externals-only view
  lender_extract: LenderExtract | null;
}

export interface LenderThreadSummary {
  loan_id: string;
  headline: string;
  open_asks: string[];
  suggested_next_reply: string;
  message_count: number;
}

export type LenderThreadReplyMode = "send_now" | "instruct_ai" | "save_draft";

export interface LenderThreadReplyRequest {
  mode: LenderThreadReplyMode;
  text: string;
  // Round-4: attachment IDs (from upload-init or from-doc) to commit
  // with this reply and include as MIME parts in the Gmail send.
  attachment_ids?: string[];
}

export interface LenderThreadReplyResponse {
  mode: LenderThreadReplyMode;
  note: string;
  entry: LenderThreadEntry | null;
}

export interface LenderThreadPreviewRequest {
  mode: LenderThreadReplyMode;
  text: string;
}

export interface LenderThreadPreviewResponse {
  mode: LenderThreadReplyMode;
  to_email: string;
  subject: string;
  body: string;
  gmail_payload: GmailPayloadView;
  gmail_ready: boolean;
  gmail_status_note: string;
}

export interface GmailTestResult {
  ok: boolean;
  tier: "token" | "profile" | "labels" | "(not_configured)" | string;
  note: string;
  service_account_email: string | null;
  delegated_user: string | null;
}

export interface InjectLenderEmailRequest {
  loan_id: string;
  from_email: string;
  subject: string;
  body: string;
}

export interface InjectLenderEmailResponse {
  message_id: string;
  loan_id: string;
  sent_at: string;
  note: string;
}

export interface FredRefreshResult {
  series: Record<string, { rows: number; latest_date: string | null; latest_value: number | null }>;
  errors: Record<string, string>;
}

// ── Pre-qualification letter requests ──────────────────────────────────
// Backend: app/models/prequal_request.py + app/routers/prequal.py
//
// Status state machine (backend lifecycle 0011+):
//   pending → approved → offer_accepted (a Loan is spawned at THIS step)
//                        offer_declined (no loan ever created)
//             rejected
//
// loan_id is NULL until offer_accepted — submit creates a standalone
// request, not a Loan.
export type PrequalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "offer_accepted"
  | "offer_declined";
// Four products. DSCR splits into purchase vs refi (5pt LTV haircut on
// refi); Fix & Flip is a first-class option alongside Bridge. The
// underwriter-bound LTV ceilings live in PREQUAL_LTV_CAPS below — keep
// them in sync with the backend's LTV_CAPS in app/routers/prequal.py.
export type PrequalLoanType = "dscr_purchase" | "dscr_refi" | "fix_flip" | "bridge";

export const PREQUAL_LTV_CAPS: Record<PrequalLoanType, number> = {
  dscr_purchase: 0.80,
  dscr_refi: 0.75,
  fix_flip: 0.85,
  bridge: 0.85,
};

export const PREQUAL_LOAN_TYPE_LABELS: Record<PrequalLoanType, { title: string; sub: string }> = {
  dscr_purchase: { title: "DSCR Purchase", sub: "30-yr fixed · long-term hold" },
  dscr_refi:     { title: "DSCR Refinance", sub: "30-yr fixed · rate-and-term refi" },
  fix_flip:      { title: "Fix & Flip", sub: "Short-term · rehab financing" },
  bridge:        { title: "Bridge", sub: "Short-term · purchase / value-add" },
};

// Compact display labels for the canonical LoanType (loans.type column).
// These are short pill-friendly strings — DSCR / F&F / GU / Bridge / etc. —
// used on the pipeline table, kanban cards, and any other surface that
// shows the deal's product at a glance. Distinct from PREQUAL_LOAN_TYPE_LABELS
// which is keyed on the prequal-flow product picker (more granular: purchase
// vs refi, fix_flip vs bridge as the only short-term products).
export const LOAN_TYPE_LABELS: Record<LoanType, string> = {
  dscr:          "DSCR",
  fix_and_flip:  "F&F",
  ground_up:     "GU",
  bridge:        "Bridge",
  portfolio:     "Portfolio",
  cash_out_refi: "Cash-Out Refi",
};

export function loanTypeLabel(t: LoanType | string | null | undefined): string {
  if (!t) return "—";
  return (LOAN_TYPE_LABELS as Record<string, string>)[t] ?? String(t).replace(/_/g, " ");
}

// Fix & Flip scope-of-work line. Backend validates total_usd >= 0,
// category 1-80 chars, description 0-500 chars (alembic 0014).
export interface PrequalSowLineItem {
  category: string;
  description: string;
  total_usd: number;
}

export interface PrequalRequest {
  id: string;
  loan_id: string | null;
  requester_id: string;
  client_id?: string | null;
  client_name?: string | null;
  target_property_address: string;
  // For F&F: purchase_price is the BRV (Before Repair Value). For
  // DSCR / Bridge it's the property purchase / value. Same column,
  // different semantics by product.
  purchase_price: number;
  requested_loan_amount: number;
  // F&F-only (alembic 0014). Borrower's stated ARV + SOW breakdown.
  // Null on non-F&F products.
  arv_estimate: number | null;
  sow_items: PrequalSowLineItem[] | null;
  total_construction: number | null;
  approved_arv: number | null;
  approved_total_construction: number | null;
  approved_purchase_price: number | null;
  approved_loan_amount: number | null;
  // Calculator snapshot the underwriter saved on approve. Shape varies
  // by loan_type — JSON blob, not a fixed shape, since DSCR / Bridge /
  // F&F / GU each compute different fields.
  approved_scenario: Record<string, unknown> | null;
  loan_type: PrequalLoanType;
  expected_closing_date: string | null;
  borrower_notes: string | null;
  admin_notes: string | null;
  // LLC / entity name on the letter. NULL = TBD (borrower hasn't formed
  // the LLC yet — letter falls back to the individual client's name).
  borrower_entity: string | null;
  status: PrequalStatus;
  // Q-XXXX, generated on first approval and frozen across re-approvals.
  quote_number: string | null;
  // Presigned 24h GET URL — minted fresh on every API read so it's never
  // stale. Only present when status === "approved" or "offer_accepted".
  pdf_url: string | null;
  // Presigned attachment URL for a deterministic browser download. Older
  // backends may omit it; callers must open pdf_url in a new tab rather than
  // treating a cross-origin inline URL as a download.
  pdf_download_url?: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  // Revision chain (alembic 0037). parent_prequal_request_id points to
  // the predecessor in the chain; superseded_by_id is the next link
  // forward (NULL on the chain head). version_num is 1 for originals,
  // 2/3/... for each successive Updated Version.
  parent_prequal_request_id: string | null;
  superseded_by_id: string | null;
  source_analysis_run_id: string | null;
  version_num: number;
}

export interface PrequalRequestCreate {
  email_marketing_consent?: boolean;
  target_property_address: string;
  purchase_price: number;
  requested_loan_amount: number;
  loan_type: PrequalLoanType;
  expected_closing_date?: string | null;
  borrower_notes?: string | null;
  // null = TBD (borrower hasn't formed the LLC yet)
  borrower_entity?: string | null;
  // F&F-only. Borrower's stated ARV + SOW breakdown. Validated
  // server-side when loan_type='fix_flip'.
  arv_estimate?: number | null;
  sow_items?: PrequalSowLineItem[] | null;
}

export interface PrequalRequestApprove {
  approved_purchase_price: number;
  approved_loan_amount: number;
  // Per-issuance authorization to apply the acting user's saved signature
  // and account contact details to this exact prequalification letter.
  signature_consent: boolean;
  admin_notes?: string | null;
  // Calculator snapshot from the review panel. Shape varies by product.
  approved_scenario?: Record<string, unknown> | null;
  // Override the default 90-day validity window.
  expiration_days?: number | null;
  // Admin can correct or fill in the LLC name.
  borrower_entity?: string | null;
  // F&F-only — admin overrides for ARV + SOW + total construction.
  approved_arv?: number | null;
  approved_sow_items?: PrequalSowLineItem[] | null;
  approved_total_construction?: number | null;
}

export interface PrequalRequestReject {
  // Mandatory — borrower sees this verbatim.
  admin_notes: string;
}

export interface PrequalSellerOutcome {
  // Optional borrower note about the outcome (e.g. "seller countered to 410k").
  note?: string | null;
}

// ────────────────────────────────────────────────────────────────────────────
// Analysis runs + property intelligence. Backend: app/schemas/analysis.py.
// ────────────────────────────────────────────────────────────────────────────

export type AnalysisProduct = "dscr_purchase" | "dscr_refi" | "fix_flip";
export type AnalysisSource = "deal_analyzer" | "simulator" | "loan_recalc";
export type AddressProvider = "google" | "geoapify";

export interface ProviderSettingsRead {
  rentcast_configured: boolean;
  google_server_configured: boolean;
  geoapify_configured: boolean;
  address_provider: "google" | "geoapify";
  address_provider_ready: boolean;
  address_credentials_source: "environment";
  rentcast_api_key: string | null;
  property_analysis_ai_enabled: boolean;
  property_intelligence_cache_ttl_hours: number;
}

export interface ProviderSettingsUpdate {
  rentcast_api_key?: string | null;
  address_provider?: "google" | "geoapify" | null;
  property_analysis_ai_enabled?: boolean | null;
  property_intelligence_cache_ttl_hours?: number | null;
}

export interface AddressParts {
  street?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country_code?: string | null;
  full?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  provider?: AddressProvider | "manual" | null;
  provider_place?: Record<string, unknown> | null;
}

export interface AddressSuggestion {
  place_id: string;
  text: string;
  secondary_text: string | null;
  provider: AddressProvider;
}

export interface AddressResolveResponse {
  address: AddressParts;
  google_place: Record<string, unknown> | null;
  provider: AddressProvider;
  provider_place: Record<string, unknown> | null;
}

export interface PropertyIntelligenceSnapshot {
  id: string;
  created_by_id: string | null;
  client_id: string | null;
  deal_id: string | null;
  loan_id: string | null;
  normalized_address: string;
  address_hash: string;
  source_status: Record<string, unknown> | null;
  address: AddressParts & Record<string, unknown>;
  google_place: Record<string, unknown> | null;
  rentcast_property: Record<string, unknown> | null;
  rentcast_value: Record<string, unknown> | null;
  rentcast_rent: Record<string, unknown> | null;
  rentcast_market: Record<string, unknown> | null;
  fema_flood: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface PropertyIntelligenceLookupRequest {
  address: AddressParts;
  client_id?: string | null;
  deal_id?: string | null;
  loan_id?: string | null;
  property_type?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  square_footage?: number | null;
  force_refresh?: boolean;
}

export interface AnalysisRun {
  id: string;
  created_by_id: string | null;
  client_id: string | null;
  deal_id: string | null;
  loan_id: string | null;
  property_snapshot_id: string | null;
  prequal_request_id: string | null;
  product: AnalysisProduct;
  tool_source: AnalysisSource;
  status: string;
  title: string;
  target_property_address: string | null;
  inputs: Record<string, unknown>;
  calculator_output: Record<string, unknown> | null;
  ai_report: Record<string, unknown> | null;
  sanitized_client_report: Record<string, unknown> | null;
  report_version: number;
  shared_at: string | null;
  shared_by_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnalysisRunCreate {
  product: AnalysisProduct;
  tool_source?: AnalysisSource;
  title?: string | null;
  client_id?: string | null;
  deal_id?: string | null;
  loan_id?: string | null;
  property_snapshot_id?: string | null;
  target_property_address?: string | null;
  inputs?: Record<string, unknown>;
  calculator_output?: Record<string, unknown> | null;
}

export interface AnalysisRunUpdate {
  title?: string | null;
  client_id?: string | null;
  deal_id?: string | null;
  loan_id?: string | null;
  property_snapshot_id?: string | null;
  target_property_address?: string | null;
  inputs?: Record<string, unknown> | null;
  calculator_output?: Record<string, unknown> | null;
  status?: string | null;
}

export interface AnalysisRunPrequalRequest {
  expected_closing_date?: string | null;
  borrower_entity?: string | null;
  notes?: string | null;
  manual_credit_override?: {
    fico: number;
    property_count: number;
    has_year_of_ownership: boolean;
  } | null;
}

export interface AnalysisRunPrequalResponse {
  analysis_run: AnalysisRun;
  prequal_request: PrequalRequest;
}

export interface ShareAnalysisResponse {
  analysis_run: AnalysisRun;
  shared: boolean;
}

// ────────────────────────────────────────────────────────────────────────────
// Agent Funding Command Center — P0A types (frontend-first)
//
// Architecture rules:
//   1. Nullable ownership — agent_id may be null on existing/imported records.
//      Agent views (`scope: "mine"`) exclude unassigned; Super Admin / Funding
//      Team see all via `scope: "all"`.
//   2. visibility_scope is enforced at the server-projection layer — these
//      types describe internal/full shapes; borrower-facing endpoints must
//      return filtered projections, never raw event/task rows.
//   3. Reassignment: originating_agent_id never changes; current_agent_id
//      changes only via Super Admin and writes an AgentReassignmentAudit row.
//
// Single Client entity carries the full lifecycle via `stage`:
//   - lead → contacted → verified  (Agent-focused stages, "Leads view")
//   - ready_for_lending → processing → funded  (Funding Team owns; "Funding view")
//   - lost is terminal-loss
// "Start Funding" on a Pipeline card transitions stage to ready_for_lending,
// which kicks off Loan creation + handoff to Funding Team. Deals are not
// manually created — they emerge from this status transition.
// ────────────────────────────────────────────────────────────────────────────

export type ClientStage =
  | "lead"
  | "contacted"
  | "verified"
  | "ready_for_lending"
  | "processing"
  | "funded"
  | "lost";

export type ClientType = "buyer" | "seller";

// Stages that belong to the Agent's "Leads view" of the Pipeline. The Agent
// is heavily focused here — qualifying, collecting info, verifying. After
// verified the Agent clicks Start Funding and the Client enters the funding
// pipeline (ready_for_lending onward).
//
// `as const` narrows the array's element type to the literal union (not the
// full ClientStage) so consumers can build exhaustive Record<…> mappings.
export const LEAD_STAGES = ["lead", "contacted", "verified"] as const;

// Stages owned by the Funding Team / Super Admin. Agent retains read-only
// visibility on these for their own clients.
export const FUNDING_STAGES = ["ready_for_lending", "processing", "funded"] as const;

// Buyer-intent + funnel-progression signals. Captured from day one so the
// shared Deal Intelligence Core (P0B) has history to reason over.
export type EngagementSignalType =
  | "invite_opened"
  | "intake_started"
  | "intake_abandoned_step"
  | "doc_uploaded"
  | "document_viewed"
  | "message_viewed"
  | "login"
  | "last_action"
  | "simulator_used"
  | "profile_updated"
  | "credit_pull_started"
  | "credit_pull_completed"
  | "calendar_event_viewed";

export interface EngagementSignal {
  id: string;
  client_id: string;
  deal_id: string | null;
  signal_type: EngagementSignalType;
  metadata: Record<string, unknown> | null;     // e.g. { abandoned_at_step: "asset" }
  occurred_at: string;
}

// Origin stays historical; current_agent_id can change via Super Admin
// reassignment (Architecture Rule #3). Commission/reward status does NOT
// auto-change on reassignment — it stays "pending_review" until manual
// resolution.
export type AttributionCommissionStatus =
  | "pending_review"
  | "originator"
  | "current_only"
  | "split"
  | "waived";

export interface LoanAttribution {
  loan_id: string;
  lead_id: string | null;
  deal_id: string | null;
  originating_agent_id: string | null;
  current_agent_id: string | null;
  source_channel: string | null;
  referral_partner_id: string | null;
  commission_status: AttributionCommissionStatus;
  funded_amount: number | null;
  revenue: number | null;
}

export interface AgentReassignmentAudit {
  id: string;
  client_id: string;
  deal_id: string | null;
  from_agent_id: string | null;
  to_agent_id: string;
  changed_by_user_id: string;
  reason: string | null;
  created_at: string;
}

// Top-of-funnel work item for the Agent. P0A surface uses heuristic generation
// (no-response > N days, missing doc, closing soon, intake stalled). The full
// LLM-driven engine is P1.
export type NextBestActionType =
  | "call_borrower"
  | "request_doc"
  | "send_intake"
  | "submit_to_lender"
  | "review_dscr_risk"
  | "respond_to_borrower_question"
  | "revive_stale_lead"
  | "confirm_closing_logistics";

export type NextBestActionUrgency = "low" | "med" | "high";

export type NextBestActionScope = "agent" | "lead" | "deal" | "borrower";

export interface NextBestAction {
  id: string;
  scope: NextBestActionScope;
  scope_id: string;
  action_type: NextBestActionType;
  reason: string;                                // human-readable trigger
  urgency: NextBestActionUrgency;
  suggested_message: string | null;              // pre-drafted; respects ai_compliance_policy
  required_owner: "agent" | "borrower" | "funding_team" | "underwriter";
  due_date: string | null;
  generated_at: string;
  dismissed_at: string | null;
}

// Documented for future use by the shared core (P0B). Borrower-facing reads
// must be server-projection filtered to only borrower_visible content. P0A
// frontend does not consume raw event rows, so this lives here as a contract
// note for the eventual API integration.
export type VisibilityScope =
  | "internal_only"
  | "agent_visible"
  | "funding_visible"
  | "borrower_visible"
  | "underwriter_visible"
  | "all_internal";

// `scope` query param shared across list hooks (useClients, usePipeline,
// useLoans, useLeads, useDeals). Default is "mine" for Agent, "all" for
// Super Admin / Funding Team. `scope: "mine"` excludes unassigned records.
export type ListScope = "mine" | "all";

export type NotificationGroup = "sms" | "email" | "general";

export interface Notification {
  id: string;
  recipient_user_id: string;
  event_type: string;
  category: string;
  group: NotificationGroup;
  priority: string;
  title: string;
  body: string;
  target_type: string | null;
  target_id: string | null;
  deep_link: string | null;
  channels: string[];
  meta: Record<string, unknown>;
  batch_key: string | null;
  read_at: string | null;
  pushed_at: string | null;
  emailed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationList {
  unread_count: number;
  unread_counts: Record<NotificationGroup, number>;
  total: number;
  limit: number;
  offset: number;
  items: Notification[];
}

export interface IntakeCommunicationUnread {
  intake_id: string;
  profile_id?: string | null;
  sms: number;
  email: number;
  total: number;
  as_of: string;
}


// ────────────────────────────────────────────────────────────────────
// AI Deal Secretary — mirrors app/schemas/deal_secretary.py exactly.
// Drives the workbench picker, Step 4 wizard, pipeline badge strip.
// ────────────────────────────────────────────────────────────────────

export type DSTaskOwnerType = "human" | "ai" | "shared" | "funding_locked";

export type DSOutreachChannel = "portal" | "email" | "sms" | "voice";

export type DSOutreachMode =
  | "off"
  | "draft_first"
  | "portal_auto"
  | "portal_email"
  | "portal_email_sms";

export type DSApprovalMode =
  | "draft_first"
  | "auto_send_portal"
  | "require_per_message";

export type DSCompletionMode =
  | "ai_can_complete"
  | "requires_human_verify"
  | "borrower_self_attest";

export type DSLinkKind =
  | "docusign"
  | "esign"
  | "external_form"
  | "reference";

export type DSRequirementCategory =
  | "borrower_info"
  | "property_data"
  | "financials"
  | "credit"
  | "agreements"
  | "insurance"
  | "title_and_escrow"
  | "appraisal_and_inspection"
  | "scheduling"
  | "compliance"
  | "communication"
  | "ai_internal";

export interface DSCadencePolicy {
  hours_between_attempts: number;
  max_attempts: number;
  escalation_user_id?: string | null;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

export interface DSSmsConsent {
  state: "granted" | "not_granted" | "revoked";
  captured_at?: string | null;
  language?: string | null;
}

export interface DSEmailOptOut {
  opted_out_at?: string | null;
  reason?: string | null;
}

export interface DSConsentState {
  sms?: DSSmsConsent | null;
  email?: DSEmailOptOut | null;
  voice?: "disabled";
}

export interface DSFollowUpSettings {
  stall_threshold_minutes?: number | null;
  max_attempts_per_day?: number | null;
  max_days_without_reply?: number | null;
  quiet_hours_start?: number | null;
  quiet_hours_end?: number | null;
}

export interface DSFileSettings {
  outreach_mode: DSOutreachMode;
  complete_file_by?: string | null;
  sms_consent?: DSSmsConsent | null;
  email_opt_out?: DSEmailOptOut | null;
  default_cadence?: DSCadencePolicy | null;
  follow_up?: DSFollowUpSettings | null;
}

export interface DSTaskRow {
  client_requirement_status_id: string;
  requirement_key: string;
  label: string;
  category: DSRequirementCategory;
  required_level: "required" | "recommended" | "optional";
  status: string;
  owner_type: DSTaskOwnerType;
  source: string;
  objective_text: string;
  completion_criteria: string;
  completion_mode: DSCompletionMode;
  visibility: string[];
  can_agent_override: boolean;
  can_underwriter_waive: boolean;
  blocks_stage: string | null;
  display_order: number;
  link_url: string | null;
  link_label: string | null;
  link_kind: DSLinkKind | null;
  // Timeline + grouping (alembic 0040). Set by the resolver.
  depends_on?: string[];
  parent_key?: string | null;
  inferred_depends_on?: string[];
  deps_confirmed?: boolean;
  timeline_state?: DSTimelineState | null;
  blocked_by?: string[];
  due_at: string | null;
  last_requested_at: string | null;
  last_response_at: string | null;
  // Present only when owner_type='ai'.
  assignment_id: string | null;
  instructions: string | null;
  instructions_visibility: string | null;
  channels: DSOutreachChannel[] | null;
  cadence: DSCadencePolicy | null;
  approval_mode: DSApprovalMode | null;
  complete_file_by: string | null;
  consent_state: DSConsentState | null;
  attempts_made: number | null;
  next_run_at: string | null;
}

export type DSTimelineState = "next_up" | "in_progress" | "upcoming" | "done" | "waived";

export interface DSDealSecretaryView {
  // Nullable when the view is scoped to a client or deal rather than a
  // specific loan (Phase 5 — same picker mounts inside the unified
  // /clients/[id]/workspace AI Follow-Up panel).
  loan_id: string | null;
  client_id: string;
  left: DSTaskRow[];
  right: DSTaskRow[];
  file_settings: DSFileSettings;
  funding_locked_count: number;
  // Timeline sections — same TaskRow shapes, bucketed by timeline_state.
  next_up?: DSTaskRow[];
  in_progress?: DSTaskRow[];
  upcoming?: DSTaskRow[];
  done?: DSTaskRow[];
}

export interface DSAssignRequest {
  requirement_key: string;
  instructions?: string | null;
  instructions_visibility?: "internal" | "agent" | "borrower";
  channels?: DSOutreachChannel[] | null;
  cadence?: DSCadencePolicy | null;
  approval_mode?: DSApprovalMode | null;
  complete_file_by?: string | null;
  link_url?: string | null;
  link_label?: string | null;
  link_kind?: DSLinkKind | null;
  objective_text?: string | null;
  completion_criteria?: string | null;
  completion_mode?: DSCompletionMode | null;
}

export interface DSAssignmentUpdateRequest {
  instructions?: string | null;
  instructions_visibility?: "internal" | "agent" | "borrower";
  channels?: DSOutreachChannel[] | null;
  cadence?: DSCadencePolicy | null;
  approval_mode?: DSApprovalMode | null;
  complete_file_by?: string | null;
  link_url?: string | null;
  link_label?: string | null;
  link_kind?: DSLinkKind | null;
  objective_text?: string | null;
  completion_criteria?: string | null;
  completion_mode?: DSCompletionMode | null;
}

export interface DSFileSettingsUpdate {
  outreach_mode?: DSOutreachMode;
  complete_file_by?: string | null;
  sms_consent?: DSSmsConsent | null;
  email_opt_out?: DSEmailOptOut | null;
  default_cadence?: DSCadencePolicy | null;
  follow_up?: DSFollowUpSettings | null;
}

export interface DSWizardAssignmentIntent {
  requirement_key: string;
  instructions?: string | null;
  channels?: DSOutreachChannel[] | null;
  cadence?: DSCadencePolicy | null;
  approval_mode?: DSApprovalMode | null;
  complete_file_by?: string | null;
  link_url?: string | null;
  link_label?: string | null;
  link_kind?: DSLinkKind | null;
}

export interface DSWizardIntentRequest {
  assignments: DSWizardAssignmentIntent[];
  file_settings?: DSFileSettings | null;
}

export interface DSBootstrapResponse {
  crs_inserted: number;
  crs_skipped: number;
  plan_created: boolean;
}

export interface DSWizardIntentResponse {
  pending_count: number;
  file_settings: DSFileSettings;
}

// Display metadata for the closed category taxonomy. Single source of
// truth — picker filter chips, CategoryChip primitive, pipeline filters
// all read from this map.
export const DS_CATEGORY_META: Record<
  DSRequirementCategory,
  { label: string; short: string }
> = {
  borrower_info:            { label: "Borrower Info", short: "Borrower" },
  property_data:            { label: "Property",      short: "Property" },
  financials:               { label: "Financials",    short: "Financials" },
  credit:                   { label: "Credit",        short: "Credit" },
  agreements:               { label: "Agreements",    short: "Agreements" },
  insurance:                { label: "Insurance",     short: "Insurance" },
  title_and_escrow:         { label: "Title & Escrow", short: "Title" },
  appraisal_and_inspection: { label: "Appraisal",     short: "Appraisal" },
  scheduling:               { label: "Scheduling",    short: "Schedule" },
  compliance:               { label: "Compliance",    short: "Compliance" },
  communication:            { label: "Communication", short: "Comms" },
  ai_internal:              { label: "AI Internal",   short: "Internal" },
};

export const DS_OUTREACH_MODE_LABELS: Record<DSOutreachMode, { title: string; sub: string }> = {
  off:              { title: "Off",              sub: "Plan only — nothing sends" },
  draft_first:      { title: "Draft first",      sub: "Drafts land in Elara Inbox" },
  portal_auto:      { title: "Portal auto-send", sub: "Safest default" },
  portal_email:     { title: "Portal + Email",   sub: "Email also auto-sends" },
  portal_email_sms: { title: "Portal + Email + SMS", sub: "SMS only with consent" },
};


// ── Unified Client Workspace (Phase 2+) ─────────────────────────────


export type WorkspaceAiState = "deployed" | "paused" | "draft_first" | "human_only" | "idle";

export type WorkspaceTabId =
  | "overview"
  | "deals"
  | "funding"
  | "tasks"
  | "ai-follow-up"
  | "documents"
  | "activity"
  | "notes"
  | "properties";

export interface RolePermissions {
  can_mark_ready_for_lending: boolean;
  can_edit_underwriting: boolean;
  can_create_deals: boolean;
  can_create_funding_files: boolean;
  can_assign_ai: boolean;
  can_edit_client_fields: boolean;
  can_view_funding_tab: boolean;
}

export interface WorkspaceAISummary {
  state: WorkspaceAiState;
  outstanding_followups: number;
  current_blocker: string | null;
  next_follow_up_at: string | null;
  next_best_question: string | null;
  readiness_score: number | null;
}

export interface WorkspaceDocumentsSummary {
  total: number;
  missing: number;
  pending_review: number;
}

export interface WorkspaceActivityRow {
  at: string;
  kind: string;
  summary: string;
  actor: string | null;
}

export interface WorkspaceNoteRow {
  id: string;
  author: string;
  at: string;
  body: string;
}

export interface WorkspaceSelectedContext {
  tab: string | null;
  deal_id: string | null;
  funding_file_id: string | null;
  loan_id: string | null;
  recommended_tab: string | null;
}

export interface WorkspaceTabCounts {
  deals: number | null;
  funding: number | null;
  tasks: number | null;
  ai_follow_up: number | null;
  documents: number | null;
}

export type DealType = "buyer" | "seller" | "investor" | "borrower";
export type DealSide = "buyer" | "seller";
export type DealStatus = "open" | "active" | "paused" | "won" | "lost" | "promoted";
export type DealHandoffStatus = "none" | "requested" | "packet_built" | "promoted";
export type DealAiStatus = "idle" | "active" | "paused";

export interface Deal {
  id: string;
  client_id: string;
  deal_type: DealType;
  side: DealSide;
  status: DealStatus;
  handoff_status: DealHandoffStatus;
  ai_status: DealAiStatus;
  title: string;
  summary: string | null;
  property_id: string | null;
  promoted_loan_id: string | null;
  assigned_agent_id: string | null;
  living_profile: Record<string, unknown> | null;
  // Property snapshot (alembic 0052). Cross-syncs to the Loan at
  // promote_deal_to_loan time. Editable by the agent on the Property
  // tab of /deals/[id].
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  property_type: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  list_price: number | null;
  target_price: number | null;
  listing_status: string | null;
  mls_number: string | null;
  // Private agent notes.
  // notes_text (legacy single blob) + notes_entries (timestamped
  // entries the floating widget appends to).
  notes_text: string | null;
  notes_entries: DealNoteEntry[] | null;
  created_at: string;
  updated_at: string;
}

export interface DealNoteEntry {
  id: string;
  at: string;
  body: string;
  author_id?: string | null;
  /** Sent on the write; the server binds them to this entry id. */
  image_ids?: string[];
  /** Returned on the read, with signed urls. */
  images?: InlineImage[];
}

// FundingFile is rendered from existing Loan rows (Loan IS the
// FundingFile — see Phase 4 plan). The summary shape returned by
// GET /clients/{id}/workspace.
export interface FundingFileSummary {
  id: string;
  deal_id: string;
  client_id: string;
  side: string | null;
  stage: string;
  address: string | null;
  amount: number | null;
  funding_file_kind: string | null;
  source_deal_id: string | null;
  handoff_summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceData {
  client: Client;
  deals: Deal[];
  funding_files: FundingFileSummary[];
  documents_summary: WorkspaceDocumentsSummary;
  ai_summary: WorkspaceAISummary;
  activity_tail: WorkspaceActivityRow[];
  notes: WorkspaceNoteRow[];
  role_permissions: RolePermissions;
  selected_context: WorkspaceSelectedContext;
  tab_counts: WorkspaceTabCounts;
}

// AgentTask (Phase 7). Defined now so workspace components can
// reference it without churn when Phase 7 lands.
export type AgentTaskCategory =
  | "buyer_workflow"
  | "seller_workflow"
  | "funding_prep"
  | "showing"
  | "open_house"
  | "listing_prep"
  | "cma"
  | "photography"
  | "document_collection"
  | "other";

export type AgentTaskVisibility =
  | "agent_private"
  | "team_visible"
  | "funding_visible"
  | "client_visible";

export type AgentTaskOwnerType = "human" | "ai" | "shared" | "funding_locked";

export type AgentTaskStatus = "open" | "in_progress" | "waiting" | "done" | "cancelled";

export interface AgentTask {
  id: string;
  client_id: string;
  deal_id: string | null;
  loan_id: string | null;
  title: string;
  description: string | null;
  category: AgentTaskCategory;
  visibility: AgentTaskVisibility;
  owner_type: AgentTaskOwnerType;
  assigned_user_id: string | null;
  ai_assignment_id: string | null;
  due_at: string | null;
  reminder_at: string | null;
  status: AgentTaskStatus;
  priority: "low" | "medium" | "high";
  notes: string | null;
  created_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

// Pipeline batch summary (Phase 6) — returned by GET /pipeline/client-summary.
export interface PipelineClientSummary {
  client_id: string;
  ai_state: WorkspaceAiState;
  current_blocker: string | null;
  next_follow_up_at: string | null;
  human_needed: boolean;
  missing_items_count: number;
  handoff_status: DealHandoffStatus;
  funding_status: string | null;
  ready_for_lending_eligible: boolean;
  deals_count: number;
  loans_count: number;
  open_tasks_count: number;
  last_activity_at: string | null;
  // Primary deal id for routing — null when no deals yet; the
  // pipeline click opens a "Create file" modal in that case.
  primary_deal_id: string | null;
  primary_deal_title: string | null;
}

// --- Desk attention queue (GET /operator-files/attention) ---
export type AttentionItemKind = "intake_no_files" | "no_client_entry" | "request_overdue" | "action_items_stale";
export type AttentionQueueStatus = "active" | "archived" | "dismissed" | "duplicate";
export type AttentionQueueView = "active" | "hidden" | "all";
export type AttentionQueueAction = "archive" | "dismiss" | "duplicate" | "restore";

export interface AttentionItem {
  item_key: string;
  queue_status: AttentionQueueStatus;
  queue_revision: number;
  queue_updated_at: string | null;
  queue_actor_name: string | null;
  queue_reason: string | null;
  duplicate_of: { item_key: string; kind: AttentionItemKind; title: string; href: string; current_source_active: boolean } | null;
  current_source_active: boolean;
  kind: AttentionItemKind;
  severity: "warn" | "bad";
  title: string;
  detail: string;
  age_days: number;
  count: number;
  href: string;
  bucket_id: string | null;
  intake_id: string | null;
  profile_id: string | null;
  link_last_sent_at: string | null;
  actions: Array<"resend_link">;
}

export interface AttentionQueue {
  generated_at: string;
  items: AttentionItem[];
  counts: Partial<Record<AttentionItemKind, number>>;
  total: number;
  hidden_total: number;
  status_counts: Record<AttentionQueueStatus, number>;
  filtered_total: number;
  limit: number;
  offset: number;
}

export type AttentionQueueActionWrite = {
  item_key: string; action: AttentionQueueAction; expected_revision: number; idempotency_key: string;
  reason?: string; duplicate_of_key?: string;
};
export type AttentionQueueActionResult = {
  item: AttentionItem; event: unknown; replayed: boolean; current_source_active: boolean; message: string;
};

// --- AI action items seen from the desk (GET /buckets/admin/ai-action-items) ---
export interface BucketAIActionItemQueueItem {
  id: string;
  bucket_id: string;
  /** "closed": nobody answered it before its file was lost, denied, withdrawn or archived, or within 90 days. */
  status: "proposed" | "approved" | "rejected" | "completed" | "closed" | string;
  closed_at?: string | null;
  /** Why the system closed it. file_closed and room_archived reopen if the file comes back; expired does not. */
  closed_reason?: "file_closed" | "room_archived" | "expired" | string | null;
  route: "admin" | "uploader" | "share" | "vendor" | string;
  title: string;
  instructions: string;
  rationale: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  bucket_name: string;
  client_name: string | null;
  intake_id: string | null;
  href: string;
  approvable_here: boolean;
}
