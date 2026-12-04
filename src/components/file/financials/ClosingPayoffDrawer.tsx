"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, Input, Textarea } from "@/components/ds";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { useDocumentFilePreview } from "@/hooks/useDocumentFilePreview";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { useDebtPayoffEditor } from "@/hooks/useDebtPayoffEditor";
import { useBackgroundSaves } from "@/components/shell/BackgroundSaveProvider";
import { debtSaveEntityKey, startDebtBackgroundSave, type DebtSaveDraft } from "@/lib/debtBackgroundSave";
import { balanceEditStaff, canonicalBalanceRowId } from "@/lib/debtBalanceEdit";
import { checkedClosingPayoff, closingPayoffChanged, closingPayoffDraft, closingPayoffPath, closingPayoffProblem, closingPayoffWrite, type ClosingPayoffDraft, type ClosingPayoffRead, type ClosingPayoffReceipt } from "@/lib/debtPayoffEdit";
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
function PayoffEditor({ profileId, obligation, onClose, onSaved, onOpenSchedule }: Props & { obligation: Obligation }) {
  const rowId = canonicalBalanceRowId(obligation), formId = useId();
  const sourcePreview = useDocumentFilePreview({ profileId });
  const [revoked, setRevoked] = useState(false);
  const query = useDebtPayoffEditor(profileId, rowId, !revoked);
  const background = useBackgroundSaves(), entityKey = debtSaveEntityKey(profileId, rowId ?? obligation.id, "payoff");
  const latest = background.findLatest<ClosingPayoffReceipt, DebtSaveDraft<ClosingPayoffRead, ClosingPayoffDraft>>(entityKey);
  const [draft, setDraft] = useState<ClosingPayoffDraft>(EMPTY), [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  const loaded = useRef(false), submitted = useRef(false);
  const busy = background.isPendingProfile(profileId), denied = revoked || query.accessRevoked;
  useEffect(() => {
    if (loaded.current || !query.data) return;
    loaded.current = true;
    if (latest?.status === "save_error" && !latest.retryable) {
      setDraft(latest.context.draft); setConflict(true);
      setError("Your previous edit was not saved. Review the latest saved payoff below, then explicitly save against that version. " + (latest.error ?? ""));
    } else setDraft(closingPayoffDraft(query.data));
  }, [query.data, latest]);
  useEffect(() => { if (!denied) return; setRevoked(true); setDraft(EMPTY); setError(""); void query.client.cancelQueries({ queryKey: query.queryKey, exact: true }); query.client.removeQueries({ queryKey: query.queryKey, exact: true }); void query.client.invalidateQueries({ queryKey: ["auth-me"] }); }, [denied, query.client, query.queryKey]);
  function save(event: FormEvent) {
    event.preventDefault(); const read = query.data;
    if (!rowId || !read?.can_edit || submitted.current || busy || denied || closingPayoffProblem(draft, read)) return;
    const id = crypto.randomUUID(), body = JSON.stringify(closingPayoffWrite(read, draft, id));
    try {
      submitted.current = true;
      startDebtBackgroundSave(background, query.client, { id, entityKey, profileId, rowId,
        label: `${obligation.lender} · payoff quote`, context: { kind: "payoff", read, draft: { ...draft } },
        reviewHref: window.location.pathname + window.location.search,
        save: async signal => checkedClosingPayoff(await query.api<ClosingPayoffReceipt>(closingPayoffPath(profileId, rowId), { method: "PATCH", signal, body }), profileId, rowId),
        onAcknowledged: async value => { await onSaved?.(value); },
      });
      onClose();
    } catch (reason) { submitted.current = false; setError(reason instanceof Error ? reason.message : "The save could not be started."); }
  }
  const read = denied ? undefined : query.data, problem = read && loaded.current ? closingPayoffProblem(draft, read) : null;
  const expired = read && draft.goodThrough && draft.goodThrough < read.today;
  const update = (patch: Partial<ClosingPayoffDraft>) => { setDraft(value => ({ ...value, ...patch })); setError(""); };
  return <Drawer open onClose={onClose} title="Closing payoff quote" sub={obligation.lender} ariaLabel={`Closing payoff — ${obligation.lender}`} width="md" closeOnBackdrop={false} footer={<><Btn onClick={onClose}>Cancel</Btn><span className="sp" /><Btn form={formId} type="submit" variant="pri" disabled={busy || !read?.can_edit || !closingPayoffChanged(draft, read) || Boolean(problem) || denied}>{conflict ? "Save with latest version" : draft.remove ? "Remove quote" : "Save payoff quote"}</Btn></>}>
    <div className={styles.content}>
      {!rowId ? <Callout tone="warn"><p>This line is read from a document or statement. Open the debt schedule and adopt its canonical loan row before entering a closing payoff.</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
      {(query.isLoading || query.isFetching) && rowId ? <p role="status">Reading the saved payoff…</p> : null}
      {denied ? <Callout tone="bad">This loan is no longer available for payoff editing.</Callout> : query.isError ? <Callout tone="bad"><p>The payoff could not be loaded.</p><ActionIcon icon="refresh" label={"Retry payoff"} onClick={() => void query.refetch()} /></Callout> : null}
      {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
      {read ? <>
        <div className={styles.summary} aria-label="Current saved payoff"><div><small>Recorded payoff{read.payoff_requires_review ? " · needs review" : ""}</small><b>{payoffRangeMoney(read.payoff_amount, read.currency)}</b></div><div><small>Entered balance · separate</small><b>{payoffRangeMoney(read.balance, read.currency)}</b></div></div>
        {read.payoff_requires_review ? <Callout tone="warn">{read.payoff_review_reason || "Review this quote before using it for closing."}</Callout> : null}
        {!read.can_edit ? <Callout tone="warn"><p>{read.unavailable_reason || "Review and save the full debt schedule before changing this payoff."}</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
        <form id={formId} className={styles.form} onSubmit={event => void save(event)} noValidate>
          {read.payoff_amount != null ? <label className={styles.field}><span><input type="checkbox" checked={draft.remove} disabled={busy || !read.can_edit} onChange={event => update({ remove: event.target.checked })} /> Remove this payoff quote</span></label> : null}
          {draft.remove ? <Callout tone="warn">Save will remove this quote. The entered balance and calculated estimate stay separate and unchanged.</Callout> : <>
            <label className={styles.field}>Closing payoff amount<Input aria-label="Closing payoff amount" inputMode="decimal" value={draft.amount} disabled={busy || !read.can_edit} onChange={event => update({ amount: event.target.value })} aria-invalid={Boolean(problem)} /><small>Enter the lender’s closing figure. Zero is allowed. {read.currency ? `Currency: ${read.currency}.` : "Currency is not confirmed; use the amount from the source."}</small></label>
            <label className={styles.field}>Quote date (optional)<Input aria-label="Quote date" type="date" min={read.earliest} max={read.today} value={draft.quotedOn} disabled={busy || !read.can_edit} onChange={event => update({ quotedOn: event.target.value })} /></label>
            <label className={styles.field}>Good through (optional)<Input aria-label="Good through" type="date" min={draft.quotedOn || read.earliest} value={draft.goodThrough} disabled={busy || !read.can_edit} onChange={event => update({ goodThrough: event.target.value })} /><small>The end date is inclusive. An expired quote is recorded for review and is not used as a current closing figure.</small></label>
            <div className={styles.field}><span>Source PDF (optional)</span><DocumentFileSelect {...sourcePreview} ariaLabel="Source PDF" value={draft.sourceFileId} disabled={busy || !read.can_edit} clearLabel="No attached PDF" placeholder="Choose a source PDF" options={read.source_files.map(file => ({ id: file.id, fileName: file.file_name, uploadedAt: file.created_at, contentType: file.content_type }))} selectedOption={draft.sourceFileId && !read.source_files.some(file => file.id === draft.sourceFileId) ? { id: draft.sourceFileId, fileName: read.source_file_name || "Previous PDF", disabled: true } : undefined} onChange={sourceFileId => update({ sourceFileId })} /></div>
          </>}
          <label className={styles.field}>Internal note (optional)<Textarea aria-label="Payoff note" maxLength={1000} value={draft.note} disabled={busy || !read.can_edit} onChange={event => update({ note: event.target.value })} /></label>
          {problem && (draft.amount.trim() || draft.quotedOn || draft.goodThrough || draft.sourceFileId) ? <p role="alert" className={styles.problem}>{problem}</p> : null}
          {!draft.remove && draft.amount.trim() && Number(draft.amount) === 0 ? <Callout tone="warn">For a settled loan, remove its payoff selection before closing.</Callout> : null}
          {expired && !draft.remove ? <Callout tone="warn">The good-through date has passed. Saving this quote will leave it marked for review.</Callout> : null}
        </form>
        {busy ? <Callout tone="warn">A financial save is still being confirmed. You can close this editor and continue working.</Callout> : null}
        <p className={styles.note}>Saving records your review of this payoff. Only payoff fields change; the balance and estimated range stay distinct. The saved quote is used where the plan requires a current payoff figure. Saving continues in the background; the page shows when the figures are updated.</p>
      </> : null}
    </div>
  </Drawer>;
}
