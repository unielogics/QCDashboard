import type { PartnerPayout } from "./partnerWorkspace";
export type FileCompensationMethod = "percent" | "fixed" | "ratio";
export type FileCompensationBasis = "funded_principal" | "qc_collected_fees" | "flat" | "qc_origination_fee";
export type FileCompensationMode = "file_override" | "firm_default";
export type FileCompensationRead = {
  intake_id: string; company_id: string; program_keys: string[]; program_key: string | null;
  expected_version: number; expected_context: string; source: "firm_default" | "file_override" | "unconfigured";
  method: FileCompensationMethod | null; share_numerator?: number | null; share_denominator?: number | null; campaign_key?: string | null; value: number | null; basis: FileCompensationBasis | null; require_qc_collected: boolean; firm_requires_qc_collected?: boolean;
  projected_cents: number | null; currency: "USD"; amount_basis?: string | null; basis_amount_cents?: number | null;
  payout?: PartnerPayout; origination_basis_cents?: number | null; earned_origination_basis_cents?: number | null; earned_cents: number; paid_cents: number; outstanding_cents: number; earned_basis: Record<string, unknown> | null;
  requires_review: boolean; can_edit: boolean; earning_eligible: boolean; requires_amendment: boolean;
  deduplicated?: boolean; saved_version?: number; amendment_target_cents?: number | null; amendment_delta_cents?: number | null;
};
export type FileCompensationDraft = { mode: FileCompensationMode; program: string; method: FileCompensationMethod; value: string; basis: "funded_principal" | "qc_collected_fees"; requireCollected: boolean; reason: string; numerator?: string; denominator?: string; pin?: boolean };

export function fileCompensationValue(method: FileCompensationMethod, text: string): number | null {
  const value = text.trim();
  if (!(method === "percent" ? /^\d+(?:\.\d{1,4})?$/ : /^\d+(?:\.\d{1,2})?$/).test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= (method === "percent" ? 100 : 100000000) ? amount : null;
}
export function fileCompensationDraft(read: FileCompensationRead): FileCompensationDraft {
  return { mode: "file_override", program: read.program_key ?? "", method: read.method ?? "percent", value: read.value == null ? "" : String(read.value), basis: read.basis === "qc_collected_fees" ? "qc_collected_fees" : "funded_principal", requireCollected: read.require_qc_collected, reason: "", numerator: read.share_numerator == null ? "1" : String(read.share_numerator), denominator: read.share_denominator == null ? "3" : String(read.share_denominator) };
}
export function fileCompensationIntent(base: FileCompensationRead, draft: FileCompensationDraft) {
  if (!draft.program || !Number.isSafeInteger(base.expected_version) || base.expected_version < 0 || !/^[a-f0-9]{64}$/i.test(base.expected_context)) return null;
  const common = { expected_context: base.expected_context, mode: draft.mode, program_key: draft.program };
  if (draft.mode === "firm_default") return common;
  if (draft.method === "ratio") {
    const numerator = shareInteger(draft.numerator, 0), denominator = shareInteger(draft.denominator, 1);
    return numerator == null || denominator == null ? null : { ...common, method: "ratio", value: 0, basis: "qc_origination_fee", share_numerator: numerator, share_denominator: denominator, require_qc_collected: false };
  }
  const value = fileCompensationValue(draft.method, draft.value);
  return value == null ? null : { ...common, method: draft.method, value, basis: draft.method === "fixed" ? "flat" : draft.basis, require_qc_collected: draft.requireCollected };
}
export function fileCompensationDirty(base: FileCompensationRead, draft: FileCompensationDraft): boolean {
  if (draft.mode === "firm_default") return base.source === "file_override";
  if (draft.method === "ratio") return draft.pin === true || base.program_key !== draft.program || base.method !== "ratio" || base.share_numerator !== shareInteger(draft.numerator, 0) || base.share_denominator !== shareInteger(draft.denominator, 1);
  const value = fileCompensationValue(draft.method, draft.value);
  return draft.pin === true || base.program_key !== draft.program || base.method !== draft.method || base.value !== value || base.basis !== (draft.method === "fixed" ? "flat" : draft.basis) || base.require_qc_collected !== draft.requireCollected;
}
export function fileCompensationSource(source: string | null | undefined, version?: number | null): string | null {
  return source === "file_override" ? `Per-file terms${version != null && version > 0 ? ` · v${version}` : ""}` : source === "firm_default" ? "Firm defaults" : source === "unconfigured" ? "Terms not configured" : null;
}

function shareInteger(text: string | undefined, minimum: number) {
  if (!text || !/^\d+$/.test(text)) return null;
  const value = Number(text); return Number.isSafeInteger(value) && value >= minimum && value <= 1000000 ? value : null;
}
export function partnerTermsLabel(row: { method?: string | null; value?: number | null; basis?: string | null; share_numerator?: number | null; share_denominator?: number | null }) {
  if (row.method === "ratio") return Number.isSafeInteger(row.share_numerator) && Number.isSafeInteger(row.share_denominator) && row.share_numerator! >= 0 && row.share_denominator! > 0 ? `${row.share_numerator}/${row.share_denominator} of QC origination points` : "Origination share not confirmed";
  if (row.value == null) return "Terms not configured";
  if (row.method === "percent") return `${row.value}% of ${row.basis === "funded_principal" ? "funded principal" : row.basis === "qc_collected_fees" ? "QC collected fees" : "the configured basis"}`;
  return row.method === "fixed" ? `${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(row.value)} flat` : "Terms not configured";
}
