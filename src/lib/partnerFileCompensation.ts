export type FileCompensationMethod = "percent" | "fixed";
export type FileCompensationBasis = "funded_principal" | "qc_collected_fees" | "flat";
export type FileCompensationMode = "file_override" | "firm_default";
export type FileCompensationRead = {
  intake_id: string; company_id: string; program_keys: string[]; program_key: string | null;
  expected_version: number; expected_context: string; source: "firm_default" | "file_override" | "unconfigured";
  method: FileCompensationMethod | null; value: number | null; basis: FileCompensationBasis | null; require_qc_collected: boolean; firm_requires_qc_collected?: boolean;
  projected_cents: number | null; currency: "USD"; amount_basis?: string | null; basis_amount_cents?: number | null;
  earned_cents: number; paid_cents: number; outstanding_cents: number; earned_basis: Record<string, unknown> | null;
  requires_review: boolean; can_edit: boolean; earning_eligible: boolean; requires_amendment: boolean;
  deduplicated?: boolean; saved_version?: number; amendment_target_cents?: number | null; amendment_delta_cents?: number | null;
};
export type FileCompensationDraft = { mode: FileCompensationMode; program: string; method: FileCompensationMethod; value: string; basis: "funded_principal" | "qc_collected_fees"; requireCollected: boolean; reason: string; pin?: boolean };

export function fileCompensationValue(method: FileCompensationMethod, text: string): number | null {
  const value = text.trim();
  if (!(method === "percent" ? /^\d+(?:\.\d{1,4})?$/ : /^\d+(?:\.\d{1,2})?$/).test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= (method === "percent" ? 100 : 100000000) ? amount : null;
}
export function fileCompensationDraft(read: FileCompensationRead): FileCompensationDraft {
  return { mode: "file_override", program: read.program_key ?? "", method: read.method ?? "percent", value: read.value == null ? "" : String(read.value), basis: read.basis === "qc_collected_fees" ? "qc_collected_fees" : "funded_principal", requireCollected: read.require_qc_collected, reason: "" };
}
export function fileCompensationIntent(base: FileCompensationRead, draft: FileCompensationDraft) {
  if (!draft.program || !Number.isSafeInteger(base.expected_version) || base.expected_version < 0 || !/^[a-f0-9]{64}$/i.test(base.expected_context)) return null;
  const common = { expected_context: base.expected_context, mode: draft.mode, program_key: draft.program };
  if (draft.mode === "firm_default") return common;
  const value = fileCompensationValue(draft.method, draft.value);
  return value == null ? null : { ...common, method: draft.method, value, basis: draft.method === "fixed" ? "flat" : draft.basis, require_qc_collected: draft.requireCollected };
}
export function fileCompensationDirty(base: FileCompensationRead, draft: FileCompensationDraft): boolean {
  if (draft.mode === "firm_default") return base.source === "file_override";
  const value = fileCompensationValue(draft.method, draft.value);
  return draft.pin === true || base.program_key !== draft.program || base.method !== draft.method || base.value !== value || base.basis !== (draft.method === "fixed" ? "flat" : draft.basis) || base.require_qc_collected !== draft.requireCollected;
}
export function fileCompensationSource(source: string | null | undefined, version?: number | null): string | null {
  return source === "file_override" ? `Per-file terms${version != null && version > 0 ? ` · v${version}` : ""}` : source === "firm_default" ? "Firm defaults" : source === "unconfigured" ? "Terms not configured" : null;
}
