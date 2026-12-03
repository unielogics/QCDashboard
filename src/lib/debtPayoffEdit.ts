import type { FinancialCockpit } from "./financialCockpit";

export type ClosingPayoffRead = {
  profile_id: string; row_id: string; lender: string; currency: string | null; balance: number | null; balance_as_of: string | null;
  payoff_amount: number | null; usable_payoff_amount: number | null; quoted_on: string | null; good_through: string | null;
  source_file_id: string | null; source_file_name: string | null; note: string | null; payoff_requires_review: boolean; payoff_review_reason: string | null;
  payoff_source: "manual" | "pdf" | "existing" | null; reviewed_at: string | null; reviewed_by: string | null;
  can_edit: boolean; unavailable_reason: string | null; today: string; earliest: string; source_digest: string;
  family_id: string | null; current_version_id: string | null; draft_revision: number | null;
  source_files: Array<{ id: string; file_name: string; content_type: string; created_at: string | null }>;
};
export type ClosingPayoffDraft = { amount: string; quotedOn: string; goodThrough: string; sourceFileId: string; note: string; remove: boolean };
export type ClosingPayoffWrite = { payoff_amount: number | null; quoted_on: string | null; good_through: string | null; source_file_id: string | null; note: string | null; expected_payoff_amount: number | null; expected_source_digest: string; expected_version_id: string | null; expected_draft_revision: number | null; idempotency_key: string };
export type ClosingPayoffReceipt = { profile_id: string; row_id: string; payoff_amount: number | null; quoted_on: string | null; good_through: string | null; source_file_id: string | null; saved_version_id: string; version_number: number; replayed: boolean; cockpit: FinancialCockpit };
export const closingPayoffPath = (profileId: string, rowId: string) => `/application-profiles/${encodeURIComponent(profileId)}/debt-schedule/rows/${encodeURIComponent(rowId)}/payoff`;
export function checkedClosingPayoff<T extends ClosingPayoffRead | ClosingPayoffReceipt>(value: T, profileId: string, rowId: string): T {
  if (!value || value.profile_id !== profileId || value.row_id !== rowId || "cockpit" in value && value.cockpit.profile_id !== profileId) throw new Error("The payoff response does not match this file and loan. Reopen the payoff editor.");
  return value;
}
export const closingPayoffDraft = (read: ClosingPayoffRead): ClosingPayoffDraft => ({ amount: read.payoff_amount == null ? "" : String(read.payoff_amount), quotedOn: read.quoted_on ?? "", goodThrough: read.good_through ?? "", sourceFileId: read.source_file_id ?? "", note: read.note ?? "", remove: false });
const validDay = (value: string) => { const day = new Date(`${value}T00:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value; };
export function closingPayoffProblem(draft: ClosingPayoffDraft, read: ClosingPayoffRead): string | null {
  if (draft.note.length > 1000) return "Keep the internal note to 1,000 characters or fewer.";
  if (!draft.remove && (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(draft.amount.trim()) || !Number.isFinite(Number(draft.amount)) || Number(draft.amount) < 0 || Number(draft.amount) > 1e9)) return "Enter a payoff from 0 to 1,000,000,000 with at most two decimal places.";
  if (draft.remove) return null;
  if (draft.quotedOn && (!validDay(draft.quotedOn) || draft.quotedOn < read.earliest || draft.quotedOn > read.today)) return "The quote date must be within the allowed dates and no later than today in New York.";
  if (draft.goodThrough && (!validDay(draft.goodThrough) || draft.goodThrough < read.earliest || draft.quotedOn && draft.goodThrough < draft.quotedOn)) return "The good-through date must be a valid date on or after the quote date.";
  if (draft.sourceFileId && !read.source_files.some(file => file.id === draft.sourceFileId)) return "Choose a current PDF or remove the unavailable source link before saving.";
  return null;
}
export function closingPayoffWrite(read: ClosingPayoffRead, draft: ClosingPayoffDraft, key: string): ClosingPayoffWrite {
  const issue = closingPayoffProblem(draft, read); if (issue) throw new Error(issue);
  return { payoff_amount: draft.remove ? null : Number(draft.amount), quoted_on: draft.remove ? null : draft.quotedOn || null, good_through: draft.remove ? null : draft.goodThrough || null, source_file_id: draft.remove ? null : draft.sourceFileId || null, note: draft.note.trim() || null, expected_payoff_amount: read.payoff_amount, expected_source_digest: read.source_digest, expected_version_id: read.current_version_id, expected_draft_revision: read.draft_revision, idempotency_key: key };
}
export function closingPayoffChanged(draft: ClosingPayoffDraft, read: ClosingPayoffRead): boolean {
  return draft.remove ? read.payoff_amount != null : read.payoff_requires_review || (draft.amount.trim() ? Number(draft.amount) : null) !== read.payoff_amount || (draft.quotedOn || null) !== read.quoted_on || (draft.goodThrough || null) !== read.good_through || (draft.sourceFileId || null) !== read.source_file_id || (draft.note.trim() || null) !== read.note;
}
