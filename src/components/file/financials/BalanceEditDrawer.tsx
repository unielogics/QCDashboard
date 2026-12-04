"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, Input } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { useDebtBalanceEditor } from "@/hooks/useDebtBalanceEditor";
import { useBackgroundSaves } from "@/components/shell/BackgroundSaveProvider";
import { debtSaveEntityKey, startDebtBackgroundSave, type DebtSaveDraft } from "@/lib/debtBackgroundSave";
import { balanceEditMinimum, balanceEditProblem, balanceEditStaff, balanceEditWrite, canonicalBalanceRowId, checkedDebtBalance, debtBalancePath, type DebtBalanceRead, type DebtBalanceReceipt } from "@/lib/debtBalanceEdit";
import type { Obligation } from "@/lib/financialCockpit";
import { payoffRangeMoney } from "./CoveragePayoffRangeView";
import { dayLabel } from "@/lib/debtToday";
import styles from "./BalanceEditDrawer.module.css";

type Props = { open: boolean; profileId: string; obligation: Obligation | null; onClose: () => void; onSaved?: (receipt: DebtBalanceReceipt) => Promise<unknown> | void; onPending?: (pending: boolean) => void; onOpenSchedule?: () => void };
export function BalanceEditDrawer(props: Props) {
  const user = useCurrentUser();
  if (!props.open || !props.obligation || !user.authReady || !balanceEditStaff(user.data?.role)) return null;
  return <BalanceEditor key={`${user.authScope}:${props.profileId}:${props.obligation.id}`} {...props} obligation={props.obligation} />;
}
function BalanceEditor({ profileId, obligation, onClose, onSaved, onOpenSchedule }: Props & { obligation: Obligation }) {
  const rowId = canonicalBalanceRowId(obligation), formId = useId();
  const [revoked, setRevoked] = useState(false);
  const query = useDebtBalanceEditor(profileId, rowId, !revoked);
  const background = useBackgroundSaves(), entityKey = debtSaveEntityKey(profileId, rowId ?? obligation.id, "balance");
  const latest = background.findLatest<DebtBalanceReceipt, DebtSaveDraft<DebtBalanceRead, { amount: string; date: string }>>(entityKey);
  const [amount, setAmount] = useState(""), [date, setDate] = useState("");
  const [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  const loaded = useRef(false), submitted = useRef(false);
  const busy = background.isPendingProfile(profileId), denied = revoked || query.accessRevoked;
  useEffect(() => {
    if (loaded.current || !query.data) return;
    loaded.current = true;
    if (latest?.status === "save_error" && !latest.retryable) {
      setAmount(latest.context.draft.amount); setDate(latest.context.draft.date);
      setConflict(true); setError("Your previous edit was not saved. Review the latest saved balance below, then explicitly save against that version. " + (latest.error ?? ""));
    } else { setAmount(query.data.balance == null ? "" : String(query.data.balance)); setDate(query.data.balance_as_of ?? ""); }
  }, [query.data, latest]);
  useEffect(() => { if (!denied) return; setRevoked(true); setAmount(""); setDate(""); setError(""); void query.client.cancelQueries({ queryKey: query.queryKey, exact: true }); query.client.removeQueries({ queryKey: query.queryKey, exact: true }); void query.client.invalidateQueries({ queryKey: ["auth-me"] }); }, [denied, query.client, query.queryKey]);
  function save(event: FormEvent) {
    event.preventDefault(); const read = query.data;
    if (!rowId || !read?.can_edit || submitted.current || busy || denied || balanceEditProblem(amount, date, read)) return;
    const id = crypto.randomUUID(), body = JSON.stringify(balanceEditWrite(read, amount, date, id));
    try {
      submitted.current = true;
      startDebtBackgroundSave(background, query.client, { id, entityKey, profileId, rowId,
        label: `${obligation.lender} · balance`, context: { kind: "balance", read, draft: { amount, date } },
        reviewHref: window.location.pathname + window.location.search,
        save: async signal => checkedDebtBalance(await query.api<DebtBalanceReceipt>(debtBalancePath(profileId, rowId), { method: "PATCH", signal, body }), profileId, rowId),
        onAcknowledged: async value => { await onSaved?.(value); },
      });
      onClose();
    } catch (reason) { submitted.current = false; setError(reason instanceof Error ? reason.message : "The save could not be started."); }
  }
  const read = denied ? undefined : query.data, problem = read && loaded.current ? balanceEditProblem(amount, date, read) : null;
  const changed = read && (read.balance !== (amount.trim() ? Number(amount) : null) || read.balance_as_of !== date);
  return <Drawer open onClose={onClose} title="Edit loan balance" sub={obligation.lender} ariaLabel={`Edit balance — ${obligation.lender}`} width="md" closeOnBackdrop={false} footer={<><Btn onClick={onClose}>Cancel</Btn><span className="sp" /><Btn form={formId} type="submit" variant="pri" disabled={busy || !read?.can_edit || !changed || Boolean(problem) || denied}>{conflict ? "Save with latest version" : "Save balance"}</Btn></>}>
    <div className={styles.content}>
      {!rowId ? <Callout tone="warn"><p>This line is read from a document or statement. Open the debt schedule and adopt or correct its canonical loan row before changing the balance.</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
      {(query.isLoading || query.isFetching) && rowId ? <p role="status">Reading the saved balance…</p> : null}
      {denied ? <Callout tone="bad">This loan is no longer available for balance editing.</Callout> : query.isError ? <Callout tone="bad"><p>The balance could not be loaded.</p><ActionIcon icon="refresh" label={"Retry balance"} onClick={() => void query.refetch()} /></Callout> : null}
      {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
      {read ? <>
        <div className={styles.summary} aria-label="Current saved balance"><div><small>Entered balance</small><b>{payoffRangeMoney(read.balance, read.currency)}</b></div><div><small>Balance as of</small><b>{dayLabel(read.balance_as_of) || "Not recorded"}</b></div></div>
        {!read.can_edit ? <Callout tone="warn"><p>{read.unavailable_reason || "Review and save the full debt schedule before changing this balance."}</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
        <form id={formId} className={styles.form} onSubmit={event => void save(event)} noValidate><label className={styles.field}>Entered balance<Input inputMode="decimal" value={amount} disabled={busy || !read.can_edit} onChange={event => { setAmount(event.target.value); setError(""); }} aria-invalid={Boolean(problem)} /><small>Use the recorded balance, not an estimated payoff. Zero is allowed. {read.currency ? `Balance currency: ${read.currency}.` : "Currency is not confirmed; use the number from the recorded source."}</small></label><label className={styles.field}>Balance as-of date<Input type="date" min={balanceEditMinimum(read)} max={read.today} value={date} disabled={busy || !read.can_edit} onChange={event => { setDate(event.target.value); setError(""); }} aria-invalid={Boolean(problem)} /><small>The date must be today or earlier in New York{read.originated_on && read.originated_on <= read.today ? `, and no earlier than the loan’s start date (${dayLabel(read.originated_on)})` : ""}.</small></label>{problem ? <p role="alert" className={styles.problem}>{problem}</p> : null}</form>
        {busy ? <Callout tone="warn">A financial save is still being confirmed. You can close this editor and continue working.</Callout> : null}
        <p className={styles.note}>Only this loan’s balance and as-of date are saved. An accepted schedule is retained as a new version; earlier source files and payoff quotes remain unchanged. Saving continues in the background; the page shows when the figures are updated.</p>
      </> : null}
    </div>
  </Drawer>;
}
