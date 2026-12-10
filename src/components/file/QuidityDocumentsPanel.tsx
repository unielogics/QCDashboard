"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Btn, Callout, CellChip, Select } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import type { QuidityState } from "@/lib/quiditySubmission";
import { loadFinancialSourcePreview, restoreFinancialSourceFocus } from "@/lib/financialSourcePreview";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import { useFileWorkspace } from "./FileWorkspaceContext";
import { fileHref } from "@/lib/fileRoutes";
import {
  chooseQuidityDocuments, initialQuidityDocumentSelection, latestQuidityStatementIds, mergeQuidityDocumentSelection,
  quidityDocumentAccount, quidityDocumentIsStatement, quidityDocumentMonth, quidityDocumentPending,
  quidityDocumentSelectable, quidityDocumentReceiptConfirmed, quidityDocumentSelectionInput, quidityDocumentType, quiditySelectedToSend, sortQuidityDocuments,
  type QuidityDocumentItem, type QuidityDocumentSelection, type QuidityDocumentsState,
} from "@/lib/quidityDocuments";
import { QuidityDocumentBatches } from "./QuidityDocumentBatches";
import styles from "./QuidityDocumentsPanel.module.css";

const BucketFileReviewPanel = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(module => module.BucketFileReviewPanel));
export type QuidityDocumentsControls = { saveSelection: () => Promise<QuidityState | null> };
type Props = { profileId: string; documents: QuidityDocumentsState; environment: "sandbox" | "live"; referenceId: string | null;
  intakeId?: string; disabled: boolean; reconciliation: number; onState: (state: QuidityState) => void; onBusyChange: (busy: boolean) => void; onRefresh: () => void; onDenied: () => void };

function timestamp(value: string | null) { const parsed = value ? new Date(value) : null; return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not yet confirmed"; }
function months(values: readonly string[]) { return values.length ? values.map(value => quidityDocumentMonth(value, true)).join(", ") : "None recognized"; }
function status(item: QuidityDocumentItem, sandbox: boolean): { text: string; tone: "ok" | "warn" | "bad" | "mut" } {
  const transfer = item.transfer;
  if (transfer?.status === "received" && !quidityDocumentReceiptConfirmed(item)) return { text: "Current source receipt unconfirmed", tone: "warn" };
  if (transfer?.status === "received") return { text: sandbox ? "Sent · metadata receipt" : "Sent · receipt confirmed", tone: "ok" };
  if (transfer?.status === "uncertain") return { text: "Receipt unconfirmed", tone: "warn" };
  if (transfer?.status === "failed") return { text: "Failed", tone: "bad" };
  if (quidityDocumentPending(item)) return { text: "Pending", tone: "mut" };
  return { text: quidityDocumentSelectable(item) ? "Not sent" : "Needs review", tone: quidityDocumentSelectable(item) ? "mut" : "warn" };
}

export const QuidityDocumentsPanel = forwardRef<QuidityDocumentsControls, Props>(function QuidityDocumentsPanel({ profileId, documents, environment, referenceId, intakeId, disabled, reconciliation, onState, onBusyChange, onRefresh, onDenied }, ref) {
  const call = useAuthedApi(), workspace = useFileWorkspace();
  const [selection, setSelection] = useState(() => initialQuidityDocumentSelection(documents));
  const selectionRef = useRef(selection), documentRef = useRef(documents);
  const [recentCount, setRecentCount] = useState(documents.coverage.default_month_count || 3);
  const [operation, setOperation] = useState<"save" | "send" | null>(null);
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [staleRevision, setStaleRevision] = useState<number | null>(null);
  const [preview, setPreview] = useState<QuidityDocumentItem | null>(null);
  const previewTrigger = useRef<HTMLElement | null>(null);
  const active = useRef(true), lock = useRef(false), request = useRef<AbortController | null>(null), currentProfile = useRef(profileId);
  currentProfile.current = profileId;
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); onBusyChange(false); }; }, [onBusyChange]);
  useEffect(() => {
    documentRef.current = documents;
    const next = mergeQuidityDocumentSelection(selectionRef.current, documents);
    selectionRef.current = next; setSelection(next);
    if (staleRevision !== null && documents.revision !== staleRevision) setStaleRevision(null);
  }, [documents, staleRevision]);
  useEffect(() => { if (reconciliation > 0 && !documents.provider_refresh_error) { setUnconfirmed(false); setError(""); } }, [reconciliation, documents.provider_refresh_error]);
  function choose(ids: string[]) { const next = chooseQuidityDocuments(selectionRef.current, documentRef.current, ids); selectionRef.current = next; setSelection(next); setError(""); }
  function accept(next: QuidityState, acknowledge: boolean) {
    if (!next.documents) throw new Error("The document manifest could not be confirmed. Refresh status before sending.");
    documentRef.current = next.documents;
    const chosen = mergeQuidityDocumentSelection(selectionRef.current, next.documents, acknowledge);
    selectionRef.current = chosen; setSelection(chosen); onState(next);
    if (acknowledge && chosen.dirty) throw new Error("The saved selection differs from these choices. Review the refreshed list before sending.");
    return next;
  }
  async function persist(controller: AbortController) {
    const input = quidityDocumentSelectionInput(documentRef.current, selectionRef.current);
    const next = await call<QuidityState>(`/application-profiles/${profileId}/quidity/documents/selection`, { method: "PUT", signal: controller.signal, body: JSON.stringify(input) });
    if (!active.current || controller.signal.aborted) throw new Error("The document selection was closed.");
    return accept(next, true);
  }
  async function perform(kind: "save" | "send"): Promise<QuidityState | null> {
    if (lock.current) throw new Error("A document request is already in progress.");
    lock.current = true; setOperation(kind); setError(""); onBusyChange(true);
    const controller = new AbortController(); request.current = controller;
    let sent = false;
    try {
      const saved = await persist(controller);
      if (kind === "save") return saved;
      if (!saved.submission?.reference_id || !saved.documents?.can_send) throw new Error("An accepted Quidity reference and eligible documents are required before sending.");
      if (!quiditySelectedToSend(documentRef.current, selectionRef.current).length) throw new Error("No eligible unsent documents are selected.");
      sent = true;
      const next = await call<QuidityState>(`/application-profiles/${profileId}/quidity/documents/send`, { method: "POST", signal: controller.signal, body: JSON.stringify({ expected_revision: documentRef.current.revision }) });
      if (!active.current || controller.signal.aborted) return null;
      return accept(next, false);
    } catch (reason) {
      if (active.current && !controller.signal.aborted) {
        if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) onDenied();
        if (reason instanceof ApiError && reason.status === 409) setStaleRevision(documentRef.current.revision);
        if (sent && !(reason instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(reason.status))) setUnconfirmed(true);
        setError(reason instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(reason.status) ? reason.message : sent
          ? "Document delivery could not be confirmed. Refresh Quidity status before sending again; the existing application will be kept."
          : reason instanceof Error ? reason.message : "The selection could not be saved. Your checkbox choices are kept.");
      }
      throw reason;
    } finally { if (active.current) { lock.current = false; setOperation(null); onBusyChange(false); } }
  }
  useImperativeHandle(ref, () => ({ saveSelection: () => perform("save") }));
  const loadReview = useCallback(async (): Promise<BucketFileReview> => {
    if (!preview) throw new Error("Choose a document to preview.");
    const loaded = await loadFinancialSourcePreview({ profileId, fileId: preview.file_id }, call, () => currentProfile.current);
    return loaded.review;
  }, [call, profileId, preview]);
  const selected = new Set(selection.selected), toSend = quiditySelectedToSend(documents, selection);
  const busy = disabled || operation !== null;
  const canSend = Boolean(referenceId && documents.can_send && toSend.length && !busy && !unconfirmed && staleRevision === null);
  const unknown = documents.items.filter(item => quidityDocumentIsStatement(item) && (!item.statement_month || !item.account_last_four)).length;
  const uncertain = documents.items.some(item => item.transfer?.status === "uncertain") || documents.history.some(transfer => transfer.status === "uncertain") || Boolean(documents.transfers?.some(transfer => transfer.status === "uncertain"));
  const rows = sortQuidityDocuments(documents.items);
  const internalIntakeId = intakeId ?? (workspace && (!workspace.profileId || workspace.profileId === profileId) ? workspace.intakeId : null);
  const internalHref = internalIntakeId ? fileHref(internalIntakeId, "documents") : null;
  return <section className={styles.panel} aria-label="Quidity supporting documents">
    <header className={styles.heading}><div><h3>Documents</h3><p>Review the files and checkbox choices before sending to {referenceId ? <strong>{referenceId}</strong> : "the Quidity application"}.</p></div>
      {internalHref && <a className="btn sm" href={internalHref} target="_blank" rel="noopener noreferrer">Add statements</a>}
    </header>
    {internalHref && <p className={styles.note}>Add statements in the internal Documents workspace, then return and refresh status to review the recognized files before sending.</p>}
    <dl className={styles.counts}>
      <div><dt>Unique internal supporting files</dt><dd>{documents.internal_unique_files_count}</dd></div>
      <div><dt>Documents listed by Quidity</dt><dd>{documents.provider_received_count === null ? "Not yet confirmed" : documents.provider_received_count}</dd><small>Provider list checked: {timestamp(documents.provider_refreshed_at)}</small></div>
      <div><dt>Selected to send</dt><dd>{toSend.length}</dd><small>Previously sent and pending files are excluded.</small></div>
    </dl>
    <QuidityDocumentBatches documents={documents} environment={environment} />
    {documents.provider_refresh_error && <Callout tone="warn"><strong>Quidity status could not be refreshed.</strong><p>{documents.provider_refresh_error}</p><p>Last check: {timestamp(documents.provider_last_checked_at)}. The last successful provider count is kept above.</p></Callout>}
    {documents.target_identity_issue && <Callout tone="warn"><span role="alert">{documents.target_identity_issue}</span><p>Review the business association in the internal file before sending documents.</p></Callout>}
    {documents.coverage.accounts.length > 0 && <div className={styles.coverage} aria-label="Internal statement coverage">{documents.coverage.accounts.map(account => <div key={account.account_key}>
      <strong>{quidityDocumentAccount(account.account_last_four)}</strong><p>{account.available_complete_months.length} complete months available: {months(account.available_complete_months)}</p>
      <p>Selected complete months: {months(documents.items.filter(item => item.account_key === account.account_key && selected.has(item.item_id) && item.complete && item.statement_month).map(item => item.statement_month!))}</p>
      {account.stale && <p className={styles.warning}>Missing expected months: {months(account.missing_months)}. Expected period: {months(account.expected_months)}. Older available statements do not fill these gaps.</p>}
    </div>)}</div>}
    {unknown > 0 && <p className={styles.warning}>{unknown} statement file{unknown === 1 ? " needs" : "s need"} month or bank account review. Unknown values are not guessed.</p>}
    {(uncertain || unconfirmed) && <Callout tone="warn"><strong>Individual file receipts remain unconfirmed.</strong><p>Quidity’s document list does not confirm a receipt for each internal file. Refresh checks for new receipt information. Unconfirmed transfers stay locked to prevent duplicate uploads.</p><Btn onClick={onRefresh} disabled={busy}>Refresh Quidity status</Btn></Callout>}
    {documents.selection_issue && <Callout tone="warn"><span role="alert">{documents.selection_issue}</span><p>Review these current choices and save the selection before sending.</p></Callout>}
    {selection.changed && !documents.selection_issue && <Callout tone="warn"><p>Files, content versions, or saved choices changed during refresh. Your choices are kept where the same eligible file is available; review the list before sending.</p></Callout>}
    <div className={styles.toolbar} aria-label="Document selection controls">
      <label>Recent available months<Select aria-label="Recent available statement months" value={recentCount} disabled={busy} onChange={event => setRecentCount(Number(event.target.value))}>{[...new Set([3, 6, 12, documents.coverage.default_month_count])].sort((a, b) => a - b).map(count => <option key={count} value={count}>{count} complete months per account</option>)}</Select></label>
      <Btn disabled={busy} onClick={() => choose([...selection.selected.filter(id => !documents.items.some(item => item.item_id === id && quidityDocumentIsStatement(item))), ...latestQuidityStatementIds(documents.items, recentCount)])}>Select recent months</Btn>
      <Btn disabled={busy} onClick={() => choose(documents.items.filter(quidityDocumentSelectable).map(item => item.item_id))}>Select all eligible</Btn>
      <Btn disabled={busy} onClick={() => choose([])}>Clear unsent selection</Btn>
      <span className={styles.spacer} />
      <Btn disabled={busy || !selection.dirty && !documents.selection_issue} onClick={() => { void perform("save").catch(() => {}); }}>{operation === "save" ? "Saving…" : "Save selection"}</Btn>
      <Btn variant="pri" disabled={!canSend} onClick={() => { void perform("send").catch(() => {}); }}>{operation === "send" ? "Sending…" : `Send selected (${toSend.length})`}</Btn>
    </div>
    {selection.dirty && <p className={styles.note} role="status">Unsaved selection. Sending saves these choices first; an empty selection can also be saved.</p>}
    {!referenceId && <p className={styles.note}>Application submission queues the selected eligible initial files. Later additions require Send selected. Your current choices, including an empty choice, are saved before application submission.</p>}
    {error && <Callout tone="bad"><span role="alert">{error}</span></Callout>}
    {!rows.length ? <div className={styles.empty}><strong>No supporting files are available in this internal file.</strong><p>Upload files to the internal documents workspace, then refresh status to review their recognized information.</p></div>
      : <ul className={styles.files} aria-label="Available supporting files">{rows.map(item => {
        const receipt = status(item, environment === "sandbox"), statement = quidityDocumentIsStatement(item);
        return <li key={item.item_id} className={styles.file}>
          <input type="checkbox" aria-label={`Select ${item.file_name}${statement ? ` · ${quidityDocumentMonth(item.statement_month)} · ${quidityDocumentAccount(item.account_last_four)}` : ""}`} checked={selected.has(item.item_id)} disabled={busy || !quidityDocumentSelectable(item)} onChange={event => choose(event.target.checked ? [...selection.selected, item.item_id] : selection.selected.filter(id => id !== item.item_id))} />
          <div className={styles.fileInfo}>
            <button type="button" className={styles.fileName} onClick={event => { previewTrigger.current = event.currentTarget; setPreview(item); }}>{item.file_name}</button>
            <div className={styles.fileMeta}>{statement ? <><strong>{quidityDocumentMonth(item.statement_month)}</strong><span>{quidityDocumentAccount(item.account_last_four)}</span></> : <span>{quidityDocumentType(item.document_type)}</span>}</div>
            {statement && !item.complete && <small>{item.recognized_months.length > 1 ? `Multiple months recognized: ${months(item.recognized_months)} · Needs review` : quidityDocumentType(item.document_type)}</small>}
            {item.issue_messages.length > 0 && <ul className={styles.issues}>{item.issue_messages.map(message => <li key={message}>{message}</li>)}</ul>}
            {item.transfer?.error && <p className={styles.warning}>{item.transfer.error}</p>}
          </div>
          <div className={styles.receipt}><CellChip tone={receipt.tone}>{receipt.text}</CellChip>
            {item.transfer?.first_queued_at && <small>First queued: {timestamp(item.transfer.first_queued_at)}</small>}
            {item.transfer?.received_at && <small>Receipt: {timestamp(item.transfer.received_at)}</small>}
            {item.transfer?.status === "received" && <small>Sent as {quidityDocumentType(item.transfer.document_type)}{item.transfer.statement_month ? ` · ${quidityDocumentMonth(item.transfer.statement_month)}` : ""}{item.transfer.account_last_four ? ` · ${quidityDocumentAccount(item.transfer.account_last_four)}` : ""}</small>}
          </div>
        </li>;
      })}</ul>}
    <p className={styles.note}>Received documents stay on Quidity and cannot be unsent by clearing a checkbox. Pending and unconfirmed transfers are locked to prevent duplicate uploads.</p>
    {documents.history.length > 0 && <details className={styles.history}><summary>Earlier document receipts and attempts ({documents.history.length})</summary><ul>{documents.history.map(receipt => <li key={receipt.id}><strong>{quidityDocumentType(receipt.document_type)}</strong>{receipt.statement_month && ` · ${quidityDocumentMonth(receipt.statement_month)}`}{receipt.account_last_four && ` · ${quidityDocumentAccount(receipt.account_last_four)}`}<span>{receipt.status === "received" ? receipt.receipt_confirmed === true ? "Receipt confirmed" : "Receipt unverified" : receipt.status.replace(/_/g, " ")}{receipt.received_at ? ` · ${timestamp(receipt.received_at)}` : ""}</span>{receipt.first_queued_at && <small>First queued: {timestamp(receipt.first_queued_at)}</small>}{receipt.error && <small>{receipt.error}</small>}</li>)}</ul></details>}
    {preview && <BucketFileReviewPanel title="Internal supporting document" activeFileId={preview.file_id} reviewKey={`${profileId}:${preview.item_id}:${preview.content_version}`} loadReview={loadReview} annotationsEnabled={false} onClose={() => { setPreview(null); restoreFinancialSourceFocus(previewTrigger.current); }} />}
  </section>;
});
