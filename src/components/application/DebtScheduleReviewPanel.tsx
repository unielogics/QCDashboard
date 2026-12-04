"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Callout, Sub } from "@/components/ds";
import { useDebtScheduleWorkspace } from "@/hooks/useDebtScheduleReview";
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
  const [editor, setEditor] = useState<DebtScheduleEditorTarget | null>(null);
  const openEditor = (target: DebtScheduleEditorTarget) => { if (!canEdit) return; if (onOpenEditor) onOpenEditor(target); else setEditor(target); };
  const closeEditor = () => { setEditor(null); void workspace.refetch(); onSaved?.(); };
  if (inDrawer && !canEdit) return <Sub>Financial source editing is temporarily unavailable.</Sub>;
  if (inDrawer) return <FinancialWorkspace open profileId={profileId} initialKind="debt_schedule" initialView="form" onClose={onClose ?? (() => undefined)} onPublished={onSaved} />;
  return <div className={compact ? "grid g8" : "grid g12"}>
    {workspace.isLoading ? <Sub>Loading the working debt schedule…</Sub> : workspace.error || !workspace.data ? <Callout tone="warn">The debt schedule could not be loaded. <ActionIcon icon="refresh" label={"Retry"} onClick={() => void workspace.refetch()} /></Callout> : <DebtScheduleReadback
      workspace={workspace.data} canEdit={canEdit}
      onEdit={(rowId) => openEditor({ view: "form", rowId })}
      onFiles={(rowId) => openEditor({ view: "pdf", rowId })}
      onHistory={() => openEditor({ view: "history" })}
    />}
    {canEdit && workspace.data && (canDraftDebtIntake(workspace.data) || hasPendingDebtIntakeReview(workspace.data)) ? <DebtScheduleIntakeActions profileId={profileId} workspace={workspace.data} onApplied={(next) => { queryClient.setQueryData(["financial-workspace-summary", profileId], next); onSaved?.(); }} onReload={() => workspace.refetch()} onEdit={() => openEditor({ view: "form" })} /> : null}
    {canEdit && editor ? <FinancialWorkspace open profileId={profileId} initialKind="debt_schedule" initialView={editor.view} initialDebtId={editor.rowId} onClose={closeEditor} onPublished={async () => { await workspace.refetch(); onSaved?.(); }} /> : null}
  </div>;
}
