"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, CellChip, Input, Select, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { useDebtPayoffEditor } from "@/hooks/useDebtPayoffEditor";
import { ApiError } from "@/lib/api";
import { balanceEditStaff, canonicalBalanceRowId } from "@/lib/debtBalanceEdit";
import { checkedClosingPayoff, closingPayoffChanged, closingPayoffDraft, closingPayoffPath, closingPayoffProblem, closingPayoffWrite, type ClosingPayoffDraft, type ClosingPayoffReceipt } from "@/lib/debtPayoffEdit";
import { dayLabel } from "@/lib/debtToday";
import type { Obligation } from "@/lib/financialCockpit";
import { payoffRangeMoney } from "./CoveragePayoffRangeView";
import styles from "./BalanceEditDrawer.module.css";

type Props = { open: boolean; profileId: string; obligation: Obligation | null; onClose: () => void; onSaved?: (receipt: ClosingPayoffReceipt) => Promise<unknown> | void; onPending?: (pending: boolean) => void; onOpenSchedule?: () => void };
const EMPTY: ClosingPayoffDraft = { amount: "", quotedOn: "", goodThrough: "", sourceFileId: "", note: "", remove: false };
export function ClosingPayoffDrawer(props: Props) {
  const user = useCurrentUser();
  if (!props.open || !props.obligation || !user.authReady || !balanceEditStaff(user.data?.role)) return null;
  return <PayoffEditor key={`${user.authScope}:${props.profileId}:${props.obligation.id}`} {...props} obligation={props.obligation} />;
}
function PayoffEditor({ profileId, obligation, onClose, onSaved, onPending, onOpenSchedule }: Props & { obligation: Obligation }) {
  const rowId = canonicalBalanceRowId(obligation), formId = useId();
  const [revoked, setRevoked] = useState(false), query = useDebtPayoffEditor(profileId, rowId, !revoked);
  const [draft, setDraft] = useState<ClosingPayoffDraft>(EMPTY), [busy, setBusy] = useState(false), [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  const [receipt, setReceipt] = useState<ClosingPayoffReceipt | null>(null), [currency, setCurrency] = useState<string | null>(null), [refreshFailed, setRefreshFailed] = useState(false);
  const loaded = useRef(false), request = useRef<AbortController | null>(null), retry = useRef<{ signature: string; key: string } | null>(null);
  const mounted = useRef(true), live = useRef(query.scope); live.current = query.scope;
  const pendingCallback = useRef(onPending); pendingCallback.current = onPending;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current?.abort(); pendingCallback.current?.(false); }; }, []);
  useEffect(() => { if (!loaded.current && query.data) { loaded.current = true; setDraft(closingPayoffDraft(query.data)); } }, [query.data]);
  const denied = revoked || query.accessRevoked;
  useEffect(() => { if (!denied) return; setRevoked(true); setDraft(EMPTY); setCurrency(null); setError(""); setReceipt(null); request.current?.abort(); void query.client.cancelQueries({ queryKey: query.queryKey, exact: true }); query.client.removeQueries({ queryKey: query.queryKey, exact: true }); void query.client.invalidateQueries({ queryKey: ["auth-me"] }); }, [denied, query.client, query.queryKey]);
  function fail(reason: unknown) { if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) setRevoked(true); else setError(reason instanceof Error ? reason.message : "The payoff could not be saved. Try again."); }
  const current = (scope: string | null, controller: AbortController) => mounted.current && live.current === scope && !controller.signal.aborted;
  async function refreshSaved(value: ClosingPayoffReceipt, scope: string | null, controller: AbortController) {
    await Promise.all([query.client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), query.client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
    if (!current(scope, controller)) return;
    query.client.setQueriesData({ queryKey: ["financial-cockpit", profileId], type: "active" }, value.cockpit);
    const keys = ["financial-debt-review", "debt-schedule-review", "financial-workspace-summary", "financial-workspace", "debt-balance-dates", "advances", "application-evidence-workspace", "application-collection-tasks", "file-deal-budget-preview"];
    await Promise.all([...keys.map(key => query.client.invalidateQueries({ queryKey: [key, profileId] })), query.client.invalidateQueries({ queryKey: ["desk-debt-paydowns"] }), query.client.invalidateQueries({ queryKey: ["operator-files"] }), query.client.invalidateQueries({ queryKey: ["operator-file"] }), query.client.invalidateQueries({ predicate: item => ["funding-opportunity", "coverage-plan-packages", "debt-balance-editor"].includes(String(item.queryKey[0])) && item.queryKey.includes(profileId) })]);
    if (!current(scope, controller)) return;
    await onSaved?.(value);
    if (!current(scope, controller)) return;
    const read = await query.refetch(); if (!current(scope, controller)) return; if (read.error) throw read.error;
    setRefreshFailed(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); const read = query.data;
    if (!rowId || !read?.can_edit || request.current || busy || denied || closingPayoffProblem(draft, read)) return;
    const signature = JSON.stringify({ read, draft }); if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    const controller = new AbortController(), scope = query.scope; request.current = controller; setBusy(true); pendingCallback.current?.(true); setError("");
    let committed: ClosingPayoffReceipt | null = null;
    try {
      await Promise.all([query.client.cancelQueries({ queryKey: query.queryKey, exact: true }), query.client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), query.client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
      if (!current(scope, controller)) return;
      const result = checkedClosingPayoff(await query.api<ClosingPayoffReceipt>(closingPayoffPath(profileId, rowId), { method: "PATCH", signal: controller.signal, body: JSON.stringify(closingPayoffWrite(read, draft, retry.current.key)) }), profileId, rowId);
      if (!current(scope, controller)) return;
      committed = result; setCurrency(read.currency); setReceipt(result); setConflict(false); retry.current = null;
      await refreshSaved(result, scope, controller);
    } catch (reason) {
      if (!current(scope, controller)) return;
      if (committed) { if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) fail(reason); else { setRefreshFailed(true); setError("The payoff was saved, but the file’s figures could not be fully refreshed. Retry refresh before using the new totals."); } }
      else if (reason instanceof ApiError && reason.status === 409) { const latest = await query.refetch(); if (current(scope, controller)) { if (latest.error) fail(latest.error); else { setConflict(true); setError("The saved payoff or debt schedule changed. Review the latest saved figures before saving your edit against that version."); } } }
      else fail(reason);
    } finally { if (request.current === controller) { request.current = null; if (mounted.current) { setBusy(false); pendingCallback.current?.(false); } } }
  }
  async function retryRefresh() {
    if (!receipt || request.current || busy) return;
    const controller = new AbortController(), scope = query.scope; request.current = controller; setBusy(true); pendingCallback.current?.(true); setError("");
    try { await refreshSaved(receipt, scope, controller); } catch (reason) { if (current(scope, controller)) { setRefreshFailed(true); fail(reason); } }
    finally { if (request.current === controller) { request.current = null; if (mounted.current) { setBusy(false); pendingCallback.current?.(false); } } }
  }
  const read = denied ? undefined : query.data, problem = read && loaded.current ? closingPayoffProblem(draft, read) : null;
  const expired = read && draft.goodThrough && draft.goodThrough < read.today;
  const receiptNeedsReview = Boolean(read?.payoff_requires_review || receipt?.good_through && read?.today && receipt.good_through < read.today);
  const update = (patch: Partial<ClosingPayoffDraft>) => { setDraft(value => ({ ...value, ...patch })); setError(""); };
  return <Drawer open onClose={() => { if (!busy) onClose(); }} title="Closing payoff quote" sub={obligation.lender} ariaLabel={`Closing payoff — ${obligation.lender}`} width="md" closeOnBackdrop={false} footer={<><Btn disabled={busy} onClick={onClose}>{receipt ? "Close" : "Cancel"}</Btn><span className="sp" />{receipt ? refreshFailed ? <Btn variant="pri" disabled={busy} onClick={() => void retryRefresh()}>{busy ? "Refreshing…" : "Retry refresh"}</Btn> : null : <Btn form={formId} type="submit" variant="pri" disabled={busy || !read?.can_edit || !closingPayoffChanged(draft, read) || Boolean(problem) || denied}>{busy ? "Saving…" : conflict ? "Save with latest version" : draft.remove ? "Remove quote" : "Save payoff quote"}</Btn>}</>}>
    <div className={styles.content}>
      {!rowId ? <Callout tone="warn"><p>This line is read from a document or statement. Open the debt schedule and adopt its canonical loan row before entering a closing payoff.</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
      {(query.isLoading || query.isFetching) && rowId && !receipt ? <p role="status">Reading the saved payoff…</p> : null}
      {denied ? <Callout tone="bad">This loan is no longer available for payoff editing.</Callout> : query.isError ? <Callout tone="bad"><p>The payoff could not be loaded.</p><Btn size="sm" onClick={() => void query.refetch()}>Retry payoff</Btn></Callout> : null}
      {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
      {receipt && !denied ? <section className={styles.receipt} aria-label="Saved payoff confirmation"><CellChip tone={receiptNeedsReview ? "warn" : "ok"}>{receipt.payoff_amount == null ? "Quote removed" : receiptNeedsReview ? "Saved · needs review" : "Payoff saved"}</CellChip><h3>{receipt.payoff_amount == null ? "No closing payoff recorded" : payoffRangeMoney(receipt.payoff_amount, currency)}</h3><p>Debt schedule version {receipt.version_number} was saved. Earlier versions remain unchanged.</p>{receiptNeedsReview ? <Callout tone="warn">{read?.payoff_review_reason || "This recorded quote requires review and is not currently used as the closing payoff."}</Callout> : null}<p>The entered balance, payment terms and working plan selections were kept.</p>{!refreshFailed && !busy && read ? <Btn size="sm" onClick={() => { setReceipt(null); setDraft(closingPayoffDraft(read)); setError(""); }}>Edit again</Btn> : null}</section> : read ? <>
        <div className={styles.summary} aria-label="Current saved payoff"><div><small>Recorded payoff{read.payoff_requires_review ? " · needs review" : ""}</small><b>{payoffRangeMoney(read.payoff_amount, read.currency)}</b></div><div><small>Entered balance · separate</small><b>{payoffRangeMoney(read.balance, read.currency)}</b></div></div>
        {read.payoff_requires_review ? <Callout tone="warn">{read.payoff_review_reason || "Review this quote before using it for closing."}</Callout> : null}
        {!read.can_edit ? <Callout tone="warn"><p>{read.unavailable_reason || "Review and save the full debt schedule before changing this payoff."}</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
        <form id={formId} className={styles.form} onSubmit={event => void save(event)} noValidate>
          {read.payoff_amount != null ? <label className={styles.field}><span><input type="checkbox" checked={draft.remove} disabled={busy || !read.can_edit} onChange={event => update({ remove: event.target.checked })} /> Remove this payoff quote</span></label> : null}
          {draft.remove ? <Callout tone="warn">Save will remove this quote. The entered balance and calculated estimate stay separate and unchanged.</Callout> : <>
            <label className={styles.field}>Closing payoff amount<Input aria-label="Closing payoff amount" inputMode="decimal" value={draft.amount} disabled={busy || !read.can_edit} onChange={event => update({ amount: event.target.value })} aria-invalid={Boolean(problem)} /><small>Enter the lender’s closing figure. Zero is allowed. {read.currency ? `Currency: ${read.currency}.` : "Currency is not confirmed; use the amount from the source."}</small></label>
            <label className={styles.field}>Quote date (optional)<Input aria-label="Quote date" type="date" min={read.earliest} max={read.today} value={draft.quotedOn} disabled={busy || !read.can_edit} onChange={event => update({ quotedOn: event.target.value })} /></label>
            <label className={styles.field}>Good through (optional)<Input aria-label="Good through" type="date" min={draft.quotedOn || read.earliest} value={draft.goodThrough} disabled={busy || !read.can_edit} onChange={event => update({ goodThrough: event.target.value })} /><small>The end date is inclusive. An expired quote is recorded for review and is not used as a current closing figure.</small></label>
            <label className={styles.field}>Source PDF (optional)<Select aria-label="Source PDF" value={draft.sourceFileId} disabled={busy || !read.can_edit} onChange={event => update({ sourceFileId: event.target.value })}><option value="">No attached PDF</option>{draft.sourceFileId && !read.source_files.some(file => file.id === draft.sourceFileId) ? <option value={draft.sourceFileId} disabled>{read.source_file_name || "Previous PDF"} · unavailable</option> : null}{read.source_files.map(file => <option key={file.id} value={file.id}>{file.file_name}</option>)}</Select></label>
          </>}
          <label className={styles.field}>Internal note (optional)<Textarea aria-label="Payoff note" maxLength={1000} value={draft.note} disabled={busy || !read.can_edit} onChange={event => update({ note: event.target.value })} /></label>
          {problem && (draft.amount.trim() || draft.quotedOn || draft.goodThrough || draft.sourceFileId) ? <p role="alert" className={styles.problem}>{problem}</p> : null}
          {!draft.remove && draft.amount.trim() && Number(draft.amount) === 0 ? <Callout tone="warn">For a settled loan, remove its payoff selection before closing.</Callout> : null}
          {expired && !draft.remove ? <Callout tone="warn">The good-through date has passed. Saving this quote will leave it marked for review.</Callout> : null}
        </form>
        <p className={styles.note}>Saving records your review of this payoff. Only payoff fields change; the balance and estimated range stay distinct. The saved quote is used where the plan requires a current payoff figure.</p>
      </> : null}
    </div>
  </Drawer>;
}
