import { asksBusinessProfile, newBusinessProfileProblem, type NewBusinessProfile } from "./businessProfile";
import { validPhone } from "./formCoerce";
import { propertyAddressProblem } from "./subjectProperty";

export const PARTNER_DRAFT_CONSENT_VERSION = "tax-migration-evidence-v1";
export const PARTNER_DRAFT_SCOPES = ["view_financial_documents", "upload_financial_documents", "prepare_financial_forms", "submit_to_qc"] as const;
export type PartnerDraftFields = Partial<NewBusinessProfile> & { business_ein?: string | null; variant?: "dealer" | "main_street" | "mca_refinance" | "real_estate"; program_key?: string | null; full_name?: string; email?: string; phone?: string; business_name?: string | null; loan_purpose?: string | null; requested_amount?: number | null; intent?: string | null; years_in_business?: number | null; target_property_address?: string | null; transaction_type?: string | null; estimated_value_or_purchase_price?: number | null; monthly_rent?: number | null };
export type DraftClient = { full_name: string; email: string; phone: string; business_name?: string | null };
export type DraftAuthorityInput = { consent_version: typeof PARTNER_DRAFT_CONSENT_VERSION; purpose: string; recipient: string; scopes: readonly string[]; source_reference: string; consent_obtained_at: string; expires_at: string | null; data_categories: string[]; tax_information_included: boolean; tax_consent_reference?: string | null; use_authorized: true; disclosure_authorized: true; attested: true; jurisdiction: string };
export type DraftDocumentCategory = "bank_statement" | "business_tax_return" | "debt_schedule" | "personal_financial_statement" | "personal_tax_return" | "other";
export type DraftFile = { id: string; document_category?: DraftDocumentCategory | null; file_name: string; content_type?: string; size_bytes?: number; received_at?: string | null; upload_status: string; analysis_status: string; upload_idempotency_key?: string; parent_file_id?: string | null; entry_path?: string | null; content_hash?: string | null; excluded?: boolean; preview_path?: string | null };
export type PartnerApplicationDraft = { id: string; company_id?: string; source_revision: number; revision: number; status: "draft" | "submitted" | "cancelled" | "expired"; client: DraftClient; fields: PartnerDraftFields; field_sources: Record<string, unknown>; files: DraftFile[]; prefill: { status: "idle" | "queued" | "running" | "completed" | "needs_review" | "error"; suggestions: Record<string, { value: unknown; file_id: string; content_hash: string; page: number | null; quote: string; status: "suggested"; conflict: boolean }>; warnings: Array<{ code: string; file_id?: string; message: string }>; mixed_entities: boolean | string[] }; authority: { source: "partner_recorded"; revoked_at?: string | null; disclosure?: string; snapshot?: DraftAuthorityInput; [key: string]: unknown } | null; review: { source_revision: number; business_name: string | null; reviewed_file_ids: string[]; excluded_file_ids: string[]; reviewed_at: string; non_tax_confirmed?: boolean } | null; expires_at: string; submission: { intake_id: string; profile_id: string; submitted_at: string; prepared_by_user_id: string; prepared_by_role?: string; client_signed?: false; analysis_pending?: boolean; document_count?: number } | null };
export type DraftUploadInit = { file_id: string; upload_url: string | null; required_headers?: Record<string, string>; headers?: Record<string, string>; already_received?: boolean };
export const draftPath = (id?: string) => `/partner-workspace/application-drafts${id ? `/${encodeURIComponent(id)}` : ""}`;

export function draftClientProblem(client: DraftClient): string | null {
  if (client.full_name.trim().length < 2) return "Enter the intended client’s full name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email.trim())) return "Enter a valid client email.";
  if (!validPhone(client.phone)) return "Enter a complete client phone number.";
  return null;
}
export function draftApplicationProblem(fields: PartnerDraftFields): string | null {
  if (!fields.program_key || !fields.variant) return "Choose an active program and application type.";
  if (!fields.business_name?.trim()) return "Enter the business or borrowing entity name.";
  if (!fields.loan_purpose?.trim()) return "Describe the purpose of this application.";
  if (fields.intent !== "merchant_services" && fields.intent !== "business_systems" && (fields.requested_amount == null || !Number.isFinite(fields.requested_amount) || fields.requested_amount <= 0)) return "Enter the requested financing amount.";
  if (asksBusinessProfile(fields.variant)) {
    const problem = newBusinessProfileProblem({ business_street: "", business_city: "", business_state: "", business_zip: "", industry: "", business_website: "", business_description: "", ...fields } as NewBusinessProfile);
    if (problem) return problem;
    if (!validPhone(fields.business_phone ?? "")) return "Enter the business phone number.";
    if (fields.employee_count == null || String(fields.employee_count).trim() === "" || !Number.isSafeInteger(Number(fields.employee_count)) || Number(fields.employee_count) < 0) return "Enter the number of employees, including zero when appropriate.";
  } else { const problem = propertyAddressProblem(fields.target_property_address ?? ""); if (problem) return problem; }
  return null;
}

/** PATCH only deliberate edits, preserving unrelated answers saved by another member. */
export function changedDraftFields(base: PartnerDraftFields, working: PartnerDraftFields): PartnerDraftFields {
  return Object.fromEntries(Object.entries(working).filter(([key, value]) => !["full_name", "email", "phone"].includes(key) && JSON.stringify(value) !== JSON.stringify(base[key as keyof PartnerDraftFields])));
}
export function rebaseDraftFields(base: PartnerDraftFields, working: PartnerDraftFields, latest: PartnerDraftFields) {
  const edits = changedDraftFields(base, working);
  const conflicts = Object.keys(edits).filter(key => JSON.stringify(base[key as keyof PartnerDraftFields]) !== JSON.stringify(latest[key as keyof PartnerDraftFields]) && JSON.stringify(edits[key as keyof PartnerDraftFields]) !== JSON.stringify(latest[key as keyof PartnerDraftFields]));
  return { fields: { ...latest, ...edits }, conflicts };
}

export function draftFileProblem(file: Pick<File, "name" | "size" | "type">): string | null {
  if (!file.size || file.size > 100 * 1024 * 1024) return "Choose a file greater than zero and no larger than 100 MB.";
  if (file.name.length > 255) return "Use a filename no longer than 255 characters.";
  return null;
}
