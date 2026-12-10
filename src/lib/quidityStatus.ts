export type QuidityStatusCode = "not_submitted" | "pending_completion" | "sending" | "application_received" | "documents_confirmed" | "receipt_unconfirmed" | "needs_attention";
export type QuidityStatusSummary = {
  configured: boolean; environment: "sandbox" | "live"; status: QuidityStatusCode;
  app_status: string | null; app_acknowledged: boolean; app_received_at: string | null; reference_id: string | null;
  provider_received_count: number | null; provider_last_received_at: string | null;
  provider_checked_at: string | null; provider_last_checked_at: string | null; provider_error: boolean;
  confirmed_upload_count: number; pending_upload_count: number; uncertain_upload_count: number; failed_upload_count: number;
  last_queued_at: string | null; last_received_at: string | null; last_attempt_at: string | null; last_activity_at: string | null;
};
export type QuidityDeliveryEvent = {
  id: string; attempt_id: string; attempt_number: number | null; operation: "create_application" | "get_application" | "upload_document";
  event_type: "started" | "finished" | "lease_expired"; occurred_at: string; environment: "sandbox" | "live";
  reference_id: string | null; request_id: string | null; http_status: number | null; outcome: "started" | "accepted" | "checked" | "rejected" | "retry_scheduled" | "uncertain" | "not_sent" | "superseded" | null; reason: string | null;
  request_started_at: string | null; request_finished_at: string | null; response_received: boolean; validation_stage: string | null;
  document_type?: string | null; statement_month?: string | null; account_last_four?: string | null; document_metadata?: unknown;
};
export type QuidityDeliveryLogPage = { events: QuidityDeliveryEvent[]; next_cursor: string | null };
export type QuidityStatusPresentation = { label: string; description: string; tone: "mut" | "acc" | "ok" | "warn" | "bad"; icon: string; warning: string | null };
const codes = new Set(["not_submitted", "pending_completion", "sending", "application_received", "documents_confirmed", "receipt_unconfirmed", "needs_attention"]);
export function readQuidityStatus(value: unknown): QuidityStatusSummary {
  if (!value || typeof value !== "object") throw new Error("Quidity status is unavailable.");
  const row = value as Record<string, unknown>;
  if (!codes.has(String(row.status)) || !["sandbox", "live"].includes(String(row.environment)) || typeof row.configured !== "boolean" || typeof row.app_acknowledged !== "boolean" || typeof row.provider_error !== "boolean" || ["confirmed_upload_count", "pending_upload_count", "uncertain_upload_count", "failed_upload_count"].some(key => !Number.isInteger(row[key]) || Number(row[key]) < 0) || row.provider_received_count !== null && (!Number.isInteger(row.provider_received_count) || Number(row.provider_received_count) < 0)) throw new Error("Quidity status is unavailable.");
  return value as QuidityStatusSummary;
}
export function quidityStatusPending(summary: QuidityStatusSummary | null | undefined) { return Boolean(summary && (summary.status === "sending" || summary.pending_upload_count > 0)); }
export function quidityStatusPresentation(summary: QuidityStatusSummary | null | undefined, error = false): QuidityStatusPresentation {
  if (summary) { try { readQuidityStatus(summary); } catch { summary = null; } }
  const warning = error ? "Status check failed" : summary?.provider_error ? "Refresh failed" : null;
  const view = (label: string, description: string, tone: QuidityStatusPresentation["tone"], icon: string): QuidityStatusPresentation => ({ label, description: description + (warning ? ` ${warning}; the last saved receipt information is kept.` : ""), tone, icon, warning });
  if (!summary) return view("Status unavailable", "The saved Quidity status could not be checked. Open details to review the last known information.", "warn", "alert");
  if (!summary.configured) return view("Not configured", "The server connection is not configured for this environment.", "warn", "alert");
  if (summary.status === "needs_attention" || summary.failed_upload_count > 0) return view("Needs attention", "An application or document delivery needs attention. Open the receipt history and delivery log.", "bad", "alert");
  if (summary.status === "receipt_unconfirmed" || summary.uncertain_upload_count > 0) return view(summary.provider_received_count !== null ? `${summary.provider_received_count} received · matching pending` : "Receipt matching pending", `${summary.provider_received_count === null ? "The provider list is not confirmed" : `Quidity lists ${summary.provider_received_count} documents as received`}; individual file receipt matching remains unconfirmed. These files cannot be blindly resent.`, "warn", "alert");
  if (quidityStatusPending(summary)) return view("Sending / pending", "Application or document delivery is queued or in progress. A queued request is not a confirmed receipt.", "mut", "clock");
  if (summary.status === "documents_confirmed" && summary.confirmed_upload_count > 0) return view(`${summary.confirmed_upload_count} confirmed receipt${summary.confirmed_upload_count === 1 ? "" : "s"}`, "These are confirmed historical upload receipts. Current selected files and source matches are reviewed in the document picker.", "ok", "check");
  if (summary.app_acknowledged) return view("Application received", "Quidity acknowledged the application. Document receipts and current file matching are separate.", "acc", "check");
  if (summary.status === "pending_completion") return view("Incomplete application", "The application is saved internally and still needs information before Quidity can receive it.", "warn", "doc");
  return view("Not submitted", "No acknowledged Quidity application has been recorded for this file.", "mut", "doc");
}
export function quidityStatusReceivedDate(summary: QuidityStatusSummary | null | undefined) {
  if (!summary) return null;
  if (quidityStatusPresentation(summary).label === "Application received") return { label: "Application", value: summary.app_received_at };
  if (summary.status === "receipt_unconfirmed" || summary.uncertain_upload_count > 0) return { label: "Provider receipt", value: summary.provider_received_count !== null && summary.provider_received_count > 0 ? summary.provider_last_received_at : null };
  if (summary.confirmed_upload_count > 0) return { label: "Receipt", value: summary.last_received_at };
  if (summary.provider_received_count !== null && summary.provider_received_count > 0) return { label: "Provider receipt", value: summary.provider_last_received_at };
  if (summary.pending_upload_count > 0) return null;
  return summary.app_acknowledged ? { label: "Application", value: summary.app_received_at } : null;
}
export function quidityStatusQueryKey(authScope: string | null, role: string | undefined, profileId: string) { return ["quidity-status", authScope, role, profileId] as const; }

export function quidityDeliveryAttempts(events: QuidityDeliveryEvent[]) {
  const groups = new Map<string, QuidityDeliveryEvent[]>();
  for (const event of events) groups.set(event.attempt_id, [...(groups.get(event.attempt_id) ?? []), event]);
  return [...groups.values()].map(rows => {
    rows.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id));
    const latest = rows[0];
    return { ...latest, request_started_at: latest.request_started_at ?? rows.find(row => row.request_started_at)?.request_started_at ?? null,
      request_finished_at: latest.request_finished_at ?? rows.find(row => row.request_finished_at)?.request_finished_at ?? null,
      request_id: latest.request_id ?? rows.find(row => row.request_id)?.request_id ?? null };
  }).sort((a, b) => (b.request_started_at ?? b.occurred_at).localeCompare(a.request_started_at ?? a.occurred_at) || b.attempt_id.localeCompare(a.attempt_id));
}
export function quidityDeliveryOperation(operation: QuidityDeliveryEvent["operation"]) { return operation === "create_application" ? "Submit application" : operation === "upload_document" ? "Upload document" : "Refresh provider status"; }
export function quidityDeliveryOutcome(event: QuidityDeliveryEvent) {
  if (event.event_type === "started") return "Started · result not recorded";
  if (event.event_type === "lease_expired") return "Result not confirmed";
  const labels: Record<string, string> = { accepted: event.operation === "create_application" ? "Application acknowledged" : "Upload accepted", checked: "Provider status checked", rejected: "Request rejected", retry_scheduled: "Retry scheduled", uncertain: "Result not confirmed", not_sent: "Not sent", superseded: "Response from an earlier attempt" };
  return labels[event.outcome ?? ""] ?? (event.response_received ? "Response recorded" : "Result not confirmed");
}
