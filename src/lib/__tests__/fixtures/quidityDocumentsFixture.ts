import type { QuidityDocumentsState, QuidityDocumentItem, QuidityDocumentTransfer } from "../../quidityDocuments";

export function documentTransfer(changes: Partial<QuidityDocumentTransfer> = {}): QuidityDocumentTransfer {
  return { id: "transfer-fixture", status: "received", attempts: 1, error: null, request_id: "request-fixture", received_at: "2026-12-10T14:05:00Z",
    document_type: "bank_statement", statement_month: "2026-09", account_key: "account-a", account_last_four: "1111", ...changes };
}
export function documentsFixture(changes: Partial<QuidityDocumentsState> = {}): QuidityDocumentsState {
  const items: QuidityDocumentItem[] = ["a", "b"].flatMap((account, index) => ["04", "05", "06", "07", "08", "09"].map(month => ({
    item_id: `item-${account}-${month}`, file_id: `file-${account}-${month}`, file_name: `Statement ${account}-${month}.pdf`, content_version: `content-${account}-${month}`,
    document_type: "bank_statement", statement_month: `2026-${month}`, recognized_months: [`2026-${month}`], complete: true,
    account_key: `account-${account}`, account_last_four: index ? "2222" : "1111", eligible: true, selected: Number(month) >= 7, locked: false,
    issues: [], issue_messages: [], preview_url: `/application-profiles/synthetic-profile-a/evidence/files/file-${account}-${month}/url`, transfer: null,
  })));
  return { revision: 1, mode: "automatic", items, history: [], coverage: { expected_months: ["2026-09", "2026-10", "2026-11"], stale: true, default_month_count: 3,
    accounts: ["a", "b"].map((account, index) => ({ account_key: `account-${account}`, account_last_four: index ? "2222" : "1111", expected_months: ["2026-09", "2026-10", "2026-11"],
      available_complete_months: ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"], selected_months: ["2026-07", "2026-08", "2026-09"], missing_months: ["2026-10", "2026-11"], stale: true })) },
    internal_unique_files_count: 12, provider_received_count: 0, provider_documents_received: [], provider_documents_outstanding: [],
    provider_refreshed_at: "2026-12-10T14:00:00Z", provider_last_checked_at: "2026-12-10T14:00:00Z", provider_refresh_error: null, can_send: true, target_matches: true, target_identity_issue: null, selection_issue: null, ...changes };
}
