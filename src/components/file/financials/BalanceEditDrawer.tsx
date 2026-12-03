"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, CellChip, Input } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { useDebtBalanceEditor } from "@/hooks/useDebtBalanceEditor";
import { ApiError } from "@/lib/api";
import { balanceEditMinimum, balanceEditProblem, balanceEditStaff, balanceEditWrite, canonicalBalanceRowId, checkedDebtBalance, debtBalancePath, type DebtBalanceReceipt } from "@/lib/debtBalanceEdit";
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
function BalanceEditor({ profileId, obligation, onClose, onSaved, onPending, onOpenSchedule }: Props & { obligation: Obligation }) {
  const rowId = canonicalBalanceRowId(obligation);
  const formId = useId();
  const [revoked, setRevoked] = useState(false), query = useDebtBalanceEditor(profileId, rowId, !revoked);
  const [amount, setAmount] = useState(""), [date, setDate] = useState("");
  const [currency, setCurrency] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [conflict, setConflict] = useState(false);
  const [receipt, setReceipt] = useState<DebtBalanceReceipt | null>(null), [refreshFailed, setRefreshFailed] = useState(false);
  const loaded = useRef(false), request = useRef<AbortController | null>(null), retry = useRef<{ signature: string; key: string } | null>(null);
  const mounted = useRef(true), live = useRef(query.scope); live.current = query.scope;
  const pendingCallback = useRef(onPending); pendingCallback.current = onPending;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; request.current?.abort(); pendingCallback.current?.(false); }; }, []);
  useEffect(() => { if (!loaded.current && query.data) { loaded.current = true; setAmount(query.data.balance == null ? "" : String(query.data.balance)); setDate(query.data.balance_as_of ?? ""); setCurrency(query.data.currency ?? null); } }, [query.data]);
  const denied = revoked || query.accessRevoked;
  useEffect(() => { if (!denied) return; setRevoked(true); setAmount(""); setDate(""); setCurrency(null); setError(""); setReceipt(null); request.current?.abort(); void query.client.cancelQueries({ queryKey: query.queryKey, exact: true }); query.client.removeQueries({ queryKey: query.queryKey, exact: true }); void query.client.invalidateQueries({ queryKey: ["auth-me"] }); }, [denied, query.client, query.queryKey]);
  function fail(reason: unknown) { if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) setRevoked(true); else setError(reason instanceof Error ? reason.message : "The balance could not be saved. Try again."); }
  function current(scope: string | null, controller: AbortController) { return mounted.current && live.current === scope && !controller.signal.aborted; }
  async function refreshSaved(value: DebtBalanceReceipt, scope: string | null, controller: AbortController) {
    await Promise.all([query.client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), query.client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
    if (!current(scope, controller)) return;
    query.client.setQueriesData({ queryKey: ["financial-cockpit", profileId], type: "active" }, value.cockpit);
    const keys = ["financial-debt-review", "debt-schedule-review", "financial-workspace-summary", "financial-workspace", "debt-balance-dates", "advances", "application-evidence-workspace", "application-collection-tasks", "file-deal-budget-preview"];
    await Promise.all([...keys.map(key => query.client.invalidateQueries({ queryKey: [key, profileId] })), query.client.invalidateQueries({ queryKey: ["desk-debt-paydowns"] }), query.client.invalidateQueries({ queryKey: ["operator-files"] }), query.client.invalidateQueries({ queryKey: ["operator-file"] }), query.client.invalidateQueries({ predicate: item => ["funding-opportunity", "coverage-plan-packages"].includes(String(item.queryKey[0])) && item.queryKey.includes(profileId) })]);
    if (!current(scope, controller)) return;
    await onSaved?.(value);
    if (!current(scope, controller)) return;
    const read = await query.refetch();
    if (!current(scope, controller)) return;
    if (read.error) throw read.error;
    setRefreshFailed(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); const read = query.data;
    if (!rowId || !read?.can_edit || request.current || busy || denied || balanceEditProblem(amount, date, read)) return;
    const signature = JSON.stringify({ read, amount, date }); if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    const controller = new AbortController(), scope = query.scope; request.current = controller; setBusy(true); pendingCallback.current?.(true); setError("");
    let committed: DebtBalanceReceipt | null = null;
    try {
      await Promise.all([query.client.cancelQueries({ queryKey: query.queryKey, exact: true }), query.client.cancelQueries({ queryKey: ["financial-cockpit", profileId] }), query.client.cancelQueries({ queryKey: ["file-deal-budget-preview", profileId] })]);
      if (!current(scope, controller)) return;
      const result = checkedDebtBalance(await query.api<DebtBalanceReceipt>(debtBalancePath(profileId, rowId), { method: "PATCH", signal: controller.signal, body: JSON.stringify(balanceEditWrite(read, amount, date, retry.current.key)) }), profileId, rowId);
      if (!current(scope, controller)) return;
      committed = result; setCurrency(read.currency ?? null); setReceipt(result); setConflict(false); retry.current = null;
      await refreshSaved(result, scope, controller);
    } catch (reason) {
      if (!current(scope, controller)) return;
      if (committed) { if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) fail(reason); else { setRefreshFailed(true); setError("The balance was saved, but the file’s figures could not be fully refreshed. Retry refresh before using the new totals."); } }
      else if (reason instanceof ApiError && reason.status === 409) { const latest = await query.refetch(); if (current(scope, controller)) { if (latest.error) fail(latest.error); else { setConflict(true); setError("The saved balance or debt schedule changed. Review the latest saved figures below before saving your edit against that version."); } } }
      else fail(reason);
    } finally { if (request.current === controller) { request.current = null; if (mounted.current) { setBusy(false); pendingCallback.current?.(false); } } }
  }
  async function retryRefresh() {
    if (!receipt || request.current || busy) return;
    const controller = new AbortController(), scope = query.scope; request.current = controller; setBusy(true); pendingCallback.current?.(true); setError("");
    try { await refreshSaved(receipt, scope, controller); } catch (reason) { if (current(scope, controller)) { setRefreshFailed(true); fail(reason); } }
    finally { if (request.current === controller) { request.current = null; if (mounted.current) { setBusy(false); pendingCallback.current?.(false); } } }
  }
  const read = denied ? undefined : query.data, problem = read && loaded.current ? balanceEditProblem(amount, date, read) : null;
  const changed = read && (read.balance !== (amount.trim() ? Number(amount) : null) || read.balance_as_of !== date);
  return <Drawer open onClose={() => { if (!busy) onClose(); }} title="Edit loan balance" sub={obligation.lender} ariaLabel={`Edit balance — ${obligation.lender}`} width="md" closeOnBackdrop={false} footer={<><Btn disabled={busy} onClick={onClose}>{receipt ? "Close" : "Cancel"}</Btn><span className="sp" />{receipt ? refreshFailed ? <Btn variant="pri" disabled={busy} onClick={() => void retryRefresh()}>{busy ? "Refreshing…" : "Retry refresh"}</Btn> : null : <Btn form={formId} type="submit" variant="pri" disabled={busy || !read?.can_edit || !changed || Boolean(problem) || denied}>{busy ? "Saving…" : conflict ? "Save with latest version" : "Save balance"}</Btn>}</>}>
    <div className={styles.content}>
      {!rowId ? <Callout tone="warn"><p>This line is read from a document or statement. Open the debt schedule and adopt or correct its canonical loan row before changing the balance.</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
      {(query.isLoading || query.isFetching) && rowId && !receipt ? <p role="status">Reading the saved balance…</p> : null}
      {denied ? <Callout tone="bad">This loan is no longer available for balance editing.</Callout> : query.isError ? <Callout tone="bad"><p>The balance could not be loaded.</p><Btn size="sm" onClick={() => void query.refetch()}>Retry balance</Btn></Callout> : null}
      {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
      {receipt && !denied ? <section className={styles.receipt} aria-label="Saved balance confirmation"><CellChip tone="ok">Balance saved</CellChip><h3>{payoffRangeMoney(receipt.balance, currency)} · {dayLabel(receipt.balance_as_of)}</h3><p>{receipt.version_number != null ? `Debt schedule version ${receipt.version_number} was saved. Earlier accepted versions remain unchanged.` : "The saved debt balance was updated."}</p><p>Your working coverage-plan selections and other debt fields were kept.</p>{!refreshFailed && !busy ? <Btn size="sm" onClick={() => { setReceipt(null); setAmount(read?.balance == null ? "" : String(read.balance)); setDate(read?.balance_as_of ?? ""); setError(""); }}>Edit again</Btn> : null}</section> : read ? <>
        <div className={styles.summary} aria-label="Current saved balance"><div><small>Entered balance</small><b>{payoffRangeMoney(read.balance, read.currency)}</b></div><div><small>Balance as of</small><b>{dayLabel(read.balance_as_of) || "Not recorded"}</b></div></div>
        {!read.can_edit ? <Callout tone="warn"><p>{read.unavailable_reason || "Review and save the full debt schedule before changing this balance."}</p>{onOpenSchedule ? <Btn size="sm" onClick={() => { onClose(); onOpenSchedule(); }}>Open debt schedule</Btn> : null}</Callout> : null}
        <form id={formId} className={styles.form} onSubmit={event => void save(event)} noValidate><label className={styles.field}>Entered balance<Input inputMode="decimal" value={amount} disabled={busy || !read.can_edit} onChange={event => { setAmount(event.target.value); setError(""); }} aria-invalid={Boolean(problem)} /><small>Use the recorded balance, not an estimated payoff. Zero is allowed. {read.currency ? `Balance currency: ${read.currency}.` : "Currency is not confirmed; use the number from the recorded source."}</small></label><label className={styles.field}>Balance as-of date<Input type="date" min={balanceEditMinimum(read)} max={read.today} value={date} disabled={busy || !read.can_edit} onChange={event => { setDate(event.target.value); setError(""); }} aria-invalid={Boolean(problem)} /><small>The date must be today or earlier in New York{read.originated_on && read.originated_on <= read.today ? `, and no earlier than the loan’s start date (${dayLabel(read.originated_on)})` : ""}.</small></label>{problem ? <p role="alert" className={styles.problem}>{problem}</p> : null}</form>
        <p className={styles.note}>Only this loan’s balance and as-of date are saved. An accepted schedule is retained as a new version; earlier source files and payoff quotes remain unchanged.</p>
      </> : null}
    </div>
  </Drawer>;
}
