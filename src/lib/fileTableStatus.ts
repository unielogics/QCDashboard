import type { LeadRow } from "@/components/file/leadFile";
import { normalizeIntakeLifecycleStatus, resolveIntakeDisplayStatus, resolveIntakeWorkspaceState } from "./intakeWorkspace";
import type { PipelineMoveVariables } from "./pipelineMove";
import type { UnderwritingLifecycleStatus } from "./unifiedOperator";

export type FileTableWorkingStatus = "collecting_docs" | "in_underwriting";
export type FileTableStatusCandidate = {
  fileId: string;
  fileName: string;
  fromStatus: FileTableWorkingStatus;
  expectedStatus: FileTableWorkingStatus | null;
  hadProfile: boolean;
};
export type FileTableStatusAction = {
  id?: "collecting_docs" | "in_underwriting" | "unresponsive" | "lost";
  label: string;
  targetStatus: FileTableWorkingStatus | "closed_lost";
  note: string;
};

export type FileTableStatusSource = FileTableStatusCandidate;

const workingStatus = (status: string): status is FileTableWorkingStatus => status === "collecting_docs" || status === "in_underwriting";

/** Eligibility follows the same canonical workspace/badge rules as the Files table. */
export function fileTableStatusCandidate(row: LeadRow, role: string | null | undefined, fallbackStatus?: string | null): FileTableStatusCandidate | null {
  if (role !== "super_admin" && role !== "loan_exec") return null;
  const canonical = normalizeIntakeLifecycleStatus(row.underwriting_status);
  const record = {
    archivedAt: row.archived_at,
    workspaceState: row.workspace_state,
    workspaceStateReason: row.workspace_state_reason,
    underwritingStatus: canonical || fallbackStatus,
    outcomeStatus: row.outcome_status,
    intakeStatus: row.status,
  };
  if (resolveIntakeWorkspaceState(record) !== "active") return null;
  const display = resolveIntakeDisplayStatus(record);
  if (!workingStatus(display) || canonical && !workingStatus(canonical)) return null;
  return {
    fileId: row.id,
    fileName: row.business_name || row.full_name,
    fromStatus: display,
    expectedStatus: workingStatus(canonical) ? canonical : null,
    hadProfile: Boolean(row.profile_id),
  };
}

export function fileTableStatusActions(fromStatus: FileTableWorkingStatus): FileTableStatusAction[] {
  const next = fromStatus === "collecting_docs" ? "in_underwriting" : "collecting_docs";
  return [
    { id: next, label: next === "in_underwriting" ? "Move to In underwriting" : "Move to Collecting docs", targetStatus: next, note: "Status changed from Files table" },
    { id: "unresponsive", label: "Close: client unresponsive", targetStatus: "closed_lost", note: "Client unresponsive" },
    { id: "lost", label: "Mark as lost", targetStatus: "closed_lost", note: "Marked as lost from Files table" },
  ];
}

/** Build only after the undo window. A derived badge is never a write precondition. */
export function fileTableStatusMove(candidate: FileTableStatusCandidate, action: FileTableStatusAction, resolvedStatus?: UnderwritingLifecycleStatus | null): PipelineMoveVariables {
  const allowed = fileTableStatusActions(candidate.fromStatus).find(item => item.targetStatus === action.targetStatus && item.note === action.note && (!action.id || item.id === action.id));
  if (!allowed || allowed.targetStatus !== action.targetStatus || allowed.note !== action.note) {
    throw new Error("This status change is not available from the Files table.");
  }
  const expected = candidate.expectedStatus ?? resolvedStatus;
  if (expected == null) throw new Error("The current file status could not be confirmed. Refresh and try again.");
  // Resolving a previously unmaterialized file defaults to collecting_docs.
  // Never adopt a different status just because it was read after the delay.
  if (expected !== candidate.fromStatus) {
    throw new Error("The file status changed. Refresh the table and try again.");
  }
  if (candidate.expectedStatus && resolvedStatus != null && resolvedStatus !== candidate.expectedStatus) {
    throw new Error("The file status changed. Refresh the table and try again.");
  }
  return {
    sourceKind: "intake",
    sourceId: candidate.fileId,
    body: { target_status: action.targetStatus, expected_status: expected, note: action.note },
  };
}
