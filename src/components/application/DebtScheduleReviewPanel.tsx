"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Callout, Sub } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { useDebtScheduleWorkspace } from "@/hooks/useDebtScheduleReview";
import { actOnFinancialDebt, isFinancialDraftConflict, type FinancialWorkspaceSnapshot } from "@/lib/financialWorkspaceApi";
import { notifyDebtDraftSaved } from "@/lib/debtDraftSync";
import type { ScheduleChange } from "./DebtScheduleStatusDialog";
import { FinancialWorkspace } from "./FinancialWorkspace";
import { DebtScheduleReadback } from "./DebtScheduleReadback";
import { DebtScheduleIntakeActions } from "./DebtScheduleIntakeActions";
import { canDraftDebtIntake, hasPendingDebtIntakeReview } from "@/lib/financialDebtIntake";

/** The requirement shows the draft directly; edits use the one shared workspace. */
export type DebtScheduleEditorTarget = { view: "form" | "pdf" | "history"; rowId?: string };
export function DebtScheduleReviewPanel({ profileId, compact = false, inDrawer = false, canEdit = true, onSaved, onClose, onOpenEditor }: {
  profileId: string; compact?: boolean; inDrawer?: boolean; canEdit?: boolean; onSaved?: () => void; onClose?: () => void;
  onOpenEditor?: (target: DebtScheduleEditorTarget) => void;
}) {
  const workspace = useDebtScheduleWorkspace(profileId, !inDrawer);
  const queryClient = useQueryClient();
  const api = useAuthedApi();
  const changeRow = useMutation({
    mutationKey: ["debt-schedule-action", profileId],
    mutationFn: ({ target, snapshot, change }: { target: string; snapshot: FinancialWorkspaceSnapshot; change: ScheduleChange }) =>
      actOnFinancialDebt(api, target, snapshot, { op: change.op, row_id: change.row.id }),
    onSuccess: (next, { target }) => {
      notifyDebtDraftSaved(queryClient, target, next);
      if (target === profileId) onSaved?.();
    },
    onError: (error, { target }) => { if (target === profileId && isFinancialDraftConflict(error)) void workspace.refetch(); },
  });
  const [editor, setEditor] = useState<DebtScheduleEditorTarget | null>(null);
  const openEditor = (target: DebtScheduleEditorTarget) => { if (!canEdit) return; if (onOpenEditor) onOpenEditor(target); else setEditor(target); };
  const closeEditor = () => { setEditor(null); void workspace.refetch(); onSaved?.(); };
  if (inDrawer && !canEdit) return <Sub>Financial source editing is temporarily unavailable.</Sub>;
  if (inDrawer) return <FinancialWorkspace open profileId={profileId} initialKind="debt_schedule" initialView="form" onClose={onClose ?? (() => undefined)} onPublished={onSaved} />;
  return <div className={compact ? "grid g8" : "grid g12"}>
    {changeRow.isPending ? <Sub>Updating the working debt schedule…</Sub> : null}
    {changeRow.error ? <Callout tone="warn">{isFinancialDraftConflict(changeRow.error)
      ? "This schedule changed while you were reviewing it. Review the latest figures before trying again."
      : changeRow.error.message || "Could not update the working schedule."}</Callout> : null}
    {workspace.isLoading ? <Sub>Loading the working debt schedule…</Sub> : workspace.error || !workspace.data ? <Callout tone="warn">The debt schedule could not be loaded. <ActionIcon icon="refresh" label={"Retry"} onClick={() => void workspace.refetch()} /></Callout> : <DebtScheduleReadback
      key={workspace.data.family_id + ":" + workspace.data.draft.revision}
      workspace={workspace.data} canEdit={canEdit && !changeRow.isPending}
      onStatusChange={(change) => {
        if (workspace.data && canEdit && !changeRow.isPending) changeRow.mutate({ target: profileId, snapshot: workspace.data, change });
      }}
      onEdit={(rowId) => openEditor({ view: "form", rowId })}
      onFiles={(rowId) => openEditor({ view: "pdf", rowId })}
      onHistory={() => openEditor({ view: "history" })}
    />}
    {canEdit && workspace.data && (canDraftDebtIntake(workspace.data) || hasPendingDebtIntakeReview(workspace.data)) ? <DebtScheduleIntakeActions profileId={profileId} workspace={workspace.data} onApplied={(next) => { notifyDebtDraftSaved(queryClient, profileId, next); onSaved?.(); }} onReload={() => workspace.refetch()} onEdit={() => openEditor({ view: "form" })} /> : null}
    {canEdit && editor ? <FinancialWorkspace open profileId={profileId} initialKind="debt_schedule" initialView={editor.view} initialDebtId={editor.rowId} onClose={closeEditor} onPublished={async () => { await workspace.refetch(); onSaved?.(); }} /> : null}
  </div>;
}
