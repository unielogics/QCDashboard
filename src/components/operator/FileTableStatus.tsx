"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/design-system/Icon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import type { DelayedFileStatusChange, DelayedFileStatusState } from "@/hooks/useDelayedFileStatus";
import { fileTableStatusActions, type FileTableStatusAction, type FileTableWorkingStatus } from "@/lib/fileTableStatus";
import styles from "./FileTableStatus.module.css";

export type { FileTableStatusAction, FileTableWorkingStatus } from "@/lib/fileTableStatus";

export function FileTableStatus({ fileName, status, disabled = false, onSelect }: {
  fileName: string;
  status: FileTableWorkingStatus;
  disabled?: boolean;
  onSelect: (action: FileTableStatusAction) => void;
}) {
  const label = status === "collecting_docs" ? "Collecting docs" : "In underwriting";
  const actions = fileTableStatusActions(status);
  return <span className={styles.status} role="group" aria-label={`Status for ${fileName}`} onClick={event => event.stopPropagation()}>
    <PageActionMenu
      label={`Change status for ${fileName}`}
      triggerLabel={label}
      showLabel
      disabled={disabled}
      items={actions.map(action => ({ label: action.label, tone: action.targetStatus === "closed_lost" ? "danger" : "default", onSelect: () => onSelect(action) }))}
    />
  </span>;
}

export function FileStatusUndoBar<T extends DelayedFileStatusChange>({ state, onUndo, onDismiss, onRetry, portalHost }: {
  state: DelayedFileStatusState<T> | null;
  onUndo: () => void;
  onDismiss: () => void;
  onRetry: () => void;
  portalHost?: HTMLElement | null;
}) {
  const undoButton = useRef<HTMLButtonElement>(null);
  const phase = state?.phase;
  const change = state?.change;
  const host = typeof document === "undefined" ? null : portalHost ?? document.querySelector<HTMLElement>('.table-workspace[data-focused="true"]') ?? document.body;
  useEffect(() => {
    if (phase !== "waiting") return;
    const frame = requestAnimationFrame(() => undoButton.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [phase, change, host]);
  if (!state || !host || !change) return null;
  const restoreFocus = () => {
    const target = state.focusReturnTarget;
    requestAnimationFrame(() => {
      if (target?.isConnected && !target.matches(":disabled")) target.focus({ preventScroll: true });
    });
  };
  const undo = () => { onUndo(); restoreFocus(); };
  const dismiss = () => { onDismiss(); restoreFocus(); };
  const reason = change.note === "Client unresponsive" ? " · Client unresponsive" : "";
  const icon = phase === "success" ? "check" : phase === "error" ? "alert" : phase === "saving" ? "refresh" : "history";
  const title = phase === "waiting" ? `Saving in ${state.secondsLeft}s` : phase === "saving" ? "Saving status…" : phase === "error" ? "Status was not saved" : "Status updated";
  return createPortal(<section className={styles.undoBar} data-phase={phase} role="region" aria-label="File status change" onKeyDown={event => { if (event.key === "Escape" && phase === "waiting") { event.preventDefault(); event.stopPropagation(); undo(); } }}>
    <div className={styles.barContent}>
      <span className={styles.barIcon} aria-hidden="true"><Icon name={icon} size={19} /></span>
      <div className={styles.barCopy}>
        <strong>{title}</strong>
        <p role={phase === "error" ? "alert" : "status"}>{phase === "success" ? `${change.fileName} is now ${change.targetLabel}${reason}.` : phase === "error" ? state.error : <><b>{change.fileName}</b><span aria-hidden="true"> → </span><span className={styles.target}>{change.targetLabel}{reason}</span></>}</p>
      </div>
      <div className={styles.barActions}>
        {phase === "waiting" ? <button ref={undoButton} type="button" className={styles.undoButton} onClick={undo}><Icon name="history" size={15} aria-hidden="true" />Undo</button> : null}
        {phase === "error" ? <button type="button" className={styles.undoButton} onClick={onRetry}>Try again</button> : null}
        {phase === "error" || phase === "success" ? <button type="button" className={styles.dismissButton} aria-label="Dismiss status notification" onClick={dismiss}><Icon name="x" size={17} aria-hidden="true" /></button> : null}
        {phase === "saving" ? <span className={styles.saving}>Please wait</span> : null}
      </div>
    </div>
    {phase === "waiting" ? <div className={styles.progress} role="progressbar" aria-label="Time before status change" aria-valuemin={0} aria-valuemax={5} aria-valuenow={state.secondsLeft}><span style={{ transform: `scaleX(${state.remainingRatio})` }} /></div> : null}
  </section>, host);
}
