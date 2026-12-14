export type PartnerMember = { id: string; name: string; email: string; active: boolean; is_admin: boolean };
export type PartnerWorkspace = { company: { id: string; name: string; portal_type?: "broker" | "accountant" | "partner" }; is_admin: boolean; can_manage_team: boolean; can_manage_compensation: boolean };
export type PartnerLead = {
  id: string; intake_id: string; client_id?: string | null; bucket_id: string; profile_id: string | null; company_id: string; origin_company_id: string;
  origin_user_id: string | null; assigned_user_id: string | null; assignee_name: string | null; collaborator_ids: string[];
  contact_name: string; full_name: string; business_name: string | null; email: string; phone: string | null;
  program_keys: string[]; status: string; follow_up_on: string | null; archived: boolean; expected_version: number; created_at: string; updated_at: string;
};
export type PartnerProspect = { id: string; company_id: string; origin_user_id: string; assigned_user_id: string; business_name: string; contact_name: string; email: string | null; phone: string | null; program_key: string | null; status: "prospect" | "contacted" | "ready" | "converted"; follow_up_on: string | null; archived: boolean; converted_intake_id: string | null; expected_version: number; created_at: string; updated_at: string };
export type PartnerPage<T> = { items: T[]; total: number; offset: number; limit: number };
export type PartnerAgreement = { id: string; company_id: string; program_key: string; method: "fixed" | "percent" | "ratio"; share_numerator?: number | null; share_denominator?: number | null; campaign_key?: string | null; value: number; basis: "flat" | "funded_principal" | "qc_collected_fees" | "qc_origination_fee"; status?: string; effective_from: string; effective_to?: string | null; signed_on?: string; signed_document_file_id?: string };
export type PartnerPayout = { status: "held" | "scheduled" | "due" | "paid"; due_on: string | null; verified_closing_on: string | null; hold_reasons: string[] };
export type PartnerEarning = { compensation_source?: "firm_default" | "file_override" | "unconfigured"; compensation_terms_version?: number; earned_basis?: Record<string, unknown> | null; requires_amendment?: boolean; id: string | null; intake_id: string; business_name: string; program_key: string | null; agreement_id: string | null; agreement_status: "pending_agreement" | "approved" | "needs_review"; method: "fixed" | "percent" | "ratio" | null; share_numerator?: number | null; share_denominator?: number | null; campaign_key?: string | null; origination_basis_cents?: number | null; payout?: PartnerPayout; earned_origination_basis_cents?: number | null; value: number | null; basis: string | null; projected_cents: number | null; earned_cents: number; paid_cents: number; outstanding_cents: number; requires_review: boolean; expected_version: number; beneficiary_company_id: string; origin_user_id: string | null; ledger: { id: string; kind: string; amount_cents: number; occurred_on: string; reference?: string | null; reason: string }[] };
export type PartnerEarnings = PartnerPage<PartnerEarning> & { summary: { projected_cents: number | null; known_projected_cents: number; unknown_count: number; earned_cents: number; paid_cents: number; outstanding_cents: number; currency: "USD" }; agreements: PartnerAgreement[] };
export function partnerFirstName(user?: { name?: string; email?: string } | null): string | undefined {
  const name = user?.name?.trim();
  return name && name !== user?.email && !name.includes("@") ? name.split(/\s+/)[0] : undefined;
}

export function partnerMoney(value: number | null | undefined, cents = false) { return value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(cents ? value / 100 : value); }
export function partnerDate(value: string | null | undefined) {
  if (!value) return "—";
  const match = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(value);
  if (!match) return "—";
  const day = new Date(`${match[1]}T12:00:00Z`);
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== match[1]) return "—";
  const date = value === match[1] ? day : new Date(value);
  return Number.isFinite(date.valueOf()) ? date.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }) : "—";
}
export function partnerListQuery(filters: { q: string; status: string; program: string; assignee: string; followUp: string; sort: string; offset: number }, prospects = false) {
  const params = new URLSearchParams({ q: filters.q.trim(), status: filters.status, sort: filters.sort, limit: "25", offset: String(filters.offset) });
  if (filters.program) params.set("program_key", filters.program);
  if (filters.assignee) params.set("assignee_id", filters.assignee);
  if (filters.followUp) params.set("follow_up", filters.followUp);
  return `/partner-workspace/${prospects ? "prospects" : "leads"}?${params}`;
}

/** Private state also belongs to the firm's membership and administrator capability. */
export function partnerViewerKey(viewer: { authReady?: boolean; authScope?: string | null; data?: { id?: string; role?: string; referral_partner_company_id?: string | null; referral_partner_company_admin?: boolean } | null }) {
  if (!viewer.authReady || !viewer.authScope || !viewer.data?.id) return "";
  return JSON.stringify([viewer.authScope, viewer.data.id, viewer.data.role, viewer.data.referral_partner_company_id ?? null, viewer.data.referral_partner_company_admin === true]);
}
