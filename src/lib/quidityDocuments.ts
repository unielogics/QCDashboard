export type QuidityDocumentTransferStatus = "queued" | "sending" | "retry_pending" | "received" | "uncertain" | "failed";
export type QuidityDocumentTransfer = { id: string; receipt_confirmed?: boolean; status: QuidityDocumentTransferStatus; attempts: number; error: string | null; request_id: string | null; first_queued_at?: string | null; received_at: string | null; document_type: string; statement_month: string | null; account_key: string | null; account_last_four: string | null };
export type QuidityDocumentItem = {
  item_id: string; file_id: string; file_name: string; content_version: string;
  document_type: string | null; statement_month: string | null; recognized_months: string[];
  complete: boolean; account_key: string | null; account_last_four: string | null;
  eligible: boolean; selected: boolean; locked: boolean; issues: string[]; issue_messages: string[];
  preview_url: string; matches_captured_source?: boolean; receipt_confirmed?: boolean; duplicate_of?: string | null; transfer: QuidityDocumentTransfer | null;
};
export type QuidityDocumentLedgerTransfer = QuidityDocumentTransfer & { file_id: string; receipt_confirmed?: boolean };
export type QuidityDocumentBatch = {
  id: string; authorized_at: string; queued_at: string | null; actor_id: string | null;
  source: "staff_documents" | "initial_application"; selection_revision: number;
  items: Array<{ transfer_id: string; file_id: string; file_name: string; content_version: string; size_bytes: number; matches_captured_source: boolean; receipt_confirmed: boolean;
    document_type: string; statement_month: string | null; account_key: string | null; account_last_four: string | null;
    transfer: QuidityDocumentTransfer | null }>;
};
export type QuidityAccountCoverage = { account_key: string; account_last_four: string | null; expected_months: string[]; available_complete_months: string[]; selected_months: string[]; missing_months: string[]; stale: boolean };
export type QuidityDocumentsState = {
  revision: number; mode: "automatic" | "manual"; items: QuidityDocumentItem[];
  batches?: QuidityDocumentBatch[]; last_queued_at?: string | null; last_received_at?: string | null;
  transfers?: QuidityDocumentLedgerTransfer[]; ungrouped_transfers?: QuidityDocumentLedgerTransfer[];
  history: Array<QuidityDocumentTransfer & { file_id: string; document_type: string; statement_month: string | null }>;
  coverage: { expected_months: string[]; accounts: QuidityAccountCoverage[]; stale: boolean; default_month_count: number };
  internal_unique_files_count: number; provider_received_count: number | null;
  provider_documents_received: unknown[]; provider_documents_outstanding: unknown[];
  provider_refreshed_at: string | null; provider_last_checked_at: string | null; provider_refresh_error: string | null; can_send: boolean; target_matches: boolean; target_identity_issue: string | null; selection_issue: string | null;
};
export type QuidityDocumentSelection = { selected: string[]; versions: Record<string, string>; dirty: boolean; hasIntent: boolean; changed: boolean };
export type QuidityDocumentSelectionInput = { expected_revision: number; items: Array<{ item_id: string; document_type: string; statement_month: string | null }> };

const lockedStatuses = new Set<QuidityDocumentTransferStatus>(["queued", "sending", "retry_pending", "received", "uncertain"]);
/** New source flags take precedence over a receipt for an earlier classification. */
export const quidityDocumentReceiptConfirmed = (item: QuidityDocumentItem) => item.transfer?.status === "received" && item.matches_captured_source === true && (item.receipt_confirmed ?? item.transfer.receipt_confirmed) === true;
export const quidityDocumentLocked = (item: QuidityDocumentItem) => item.locked || Boolean(item.transfer && lockedStatuses.has(item.transfer.status));
export const quidityDocumentSelectable = (item: QuidityDocumentItem) => item.eligible && Boolean(item.document_type) && !quidityDocumentLocked(item)
  && (!quidityDocumentIsStatement(item) || quidityDocumentMonthKnown(item.statement_month) && Boolean(item.account_key) && /^\d{4}$/.test(item.account_last_four ?? ""));
export const quidityDocumentIsStatement = (item: QuidityDocumentItem) => item.document_type === "bank_statement" || item.document_type === "bank_statement_mtd";
export const quidityDocumentTransferPending = (transfer: Pick<QuidityDocumentTransfer, "status"> | null) => Boolean(transfer && ["queued", "sending", "retry_pending"].includes(transfer.status));
export const quidityDocumentPending = (item: QuidityDocumentItem) => quidityDocumentTransferPending(item.transfer);
export const quidityDocumentMonthKnown = (month: string | null) => Boolean(month && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month));

/** Month-only metadata is a calendar label, never a date in the browser's time zone. */
export function quidityDocumentMonth(month: string | null, short = false): string {
  if (!quidityDocumentMonthKnown(month)) return "Month needs review";
  const [year, number] = month!.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: short ? "short" : "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, number - 1, 1, 12)));
}
export function quidityDocumentAccount(lastFour: string | null): string {
  return lastFour && /^\d{4}$/.test(lastFour) ? `Bank account ••${lastFour}` : "Bank account needs review";
}
export function quidityDocumentType(type: string | null): string {
  return ({ bank_statement: "Bank statement", bank_statement_mtd: "Bank statement · month to date", drivers_license: "Driver’s license", voided_check: "Voided business check", tax_return: "Tax return", financial_statement: "Financial statement", business_license: "Business license", lease_agreement: "Lease agreement", mortgage_statement: "Mortgage statement", landlord_reference: "Landlord reference", payoff_letter: "Payoff letter", signed_application: "Signed application" } as Record<string, string>)[type ?? ""] ?? "Document type needs review";
}
export function sortQuidityDocuments(items: readonly QuidityDocumentItem[]): QuidityDocumentItem[] {
  return [...items].sort((a, b) => Number(quidityDocumentIsStatement(b)) - Number(quidityDocumentIsStatement(a))
    || (quidityDocumentMonthKnown(b.statement_month) ? b.statement_month! : "").localeCompare(quidityDocumentMonthKnown(a.statement_month) ? a.statement_month! : "")
    || (a.account_key ?? "").localeCompare(b.account_key ?? "") || a.file_name.localeCompare(b.file_name) || a.item_id.localeCompare(b.item_id));
}
const choiceVersion = (item: QuidityDocumentItem) => JSON.stringify([item.content_version, item.document_type, item.statement_month, item.account_key, item.account_last_four]);
const versions = (items: readonly QuidityDocumentItem[]) => Object.fromEntries(items.map(item => [item.item_id, choiceVersion(item)]));
const serverSelected = (items: readonly QuidityDocumentItem[]) => items.filter(item => quidityDocumentLocked(item) || item.selected && quidityDocumentSelectable(item)).map(item => item.item_id);
const sameIds = (a: readonly string[], b: readonly string[]) => { const left = [...a].sort(), right = [...b].sort(); return left.length === right.length && left.every((id, index) => id === right[index]); };
export function initialQuidityDocumentSelection(documents: QuidityDocumentsState): QuidityDocumentSelection {
  return { selected: serverSelected(documents.items), versions: versions(documents.items), dirty: false, hasIntent: false, changed: false };
}
/** Keep explicit choices (including an empty choice) across refresh, retries and new defaults. */
export function mergeQuidityDocumentSelection(current: QuidityDocumentSelection | null, documents: QuidityDocumentsState, acknowledge = false): QuidityDocumentSelection {
  if (!current || !current.hasIntent) return { ...initialQuidityDocumentSelection(documents), hasIntent: acknowledge || Boolean(current?.hasIntent) };
  const chosen = new Set(current.selected);
  const selected = documents.items.filter(item => quidityDocumentLocked(item)
    || chosen.has(item.item_id) && choiceVersion(item) === current.versions[item.item_id] && item.eligible).map(item => item.item_id);
  const changed = current.selected.some(id => !selected.includes(id)) || current.changed;
  const matchesServer = sameIds(selected, serverSelected(documents.items));
  return { selected, versions: versions(documents.items), hasIntent: true, dirty: acknowledge ? !matchesServer : current.dirty || !matchesServer, changed: acknowledge && matchesServer ? false : changed || !matchesServer };
}
export function chooseQuidityDocuments(current: QuidityDocumentSelection, documents: QuidityDocumentsState, ids: readonly string[]): QuidityDocumentSelection {
  const chosen = new Set(ids);
  return { selected: documents.items.filter(item => quidityDocumentLocked(item) || chosen.has(item.item_id) && quidityDocumentSelectable(item)).map(item => item.item_id),
    versions: versions(documents.items), dirty: true, hasIntent: true, changed: false };
}
export function quiditySelectedToSend(documents: QuidityDocumentsState, selection: QuidityDocumentSelection): QuidityDocumentItem[] {
  const chosen = new Set(selection.selected);
  return documents.items.filter(item => chosen.has(item.item_id) && quidityDocumentSelectable(item));
}
export function quidityDocumentSelectionInput(documents: QuidityDocumentsState, selection: QuidityDocumentSelection): QuidityDocumentSelectionInput {
  return { expected_revision: documents.revision, items: quiditySelectedToSend(documents, selection).map(item => ({ item_id: item.item_id, document_type: item.document_type!, statement_month: item.statement_month })) };
}
/** Latest available complete statement periods per known account; missing months are never invented. */
export function latestQuidityStatementIds(items: readonly QuidityDocumentItem[], count: number): string[] {
  const groups = new Map<string, Set<string>>(), selected: string[] = [];
  for (const item of sortQuidityDocuments(items)) {
    if (!item.eligible || item.document_type !== "bank_statement" || !item.complete || !item.account_key || !/^\d{4}$/.test(item.account_last_four ?? "") || !quidityDocumentMonthKnown(item.statement_month) || item.duplicate_of) continue;
    const months = groups.get(item.account_key) ?? new Set<string>();
    if (months.has(item.statement_month!) || months.size >= count) continue;
    months.add(item.statement_month!); groups.set(item.account_key, months); if (quidityDocumentSelectable(item)) selected.push(item.item_id);
  }
  return selected;
}
