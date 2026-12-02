"use client";

import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Empty, Input, Loading, Panel, Select, Sub, Table, Td, Tr } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { amount, calendarDate, dollarsToCents, servicingPath, stateLabel, type ServicingDetail } from "@/lib/loanServicing";
import { collectionDays, localCollectionDate, type LoanCollectionActivity, type LoanCollectionPolicy as Policy } from "@/lib/loanCollections";
import type { User } from "@/lib/types";
import styles from "./LoanCollectionPolicy.module.css";

const message = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";
const editable = (policy: Policy): Policy => ({ ...policy, effective_from: policy.effective_from > localCollectionDate(policy.timezone) ? policy.effective_from : localCollectionDate(policy.timezone) });

export function LoanCollectionPolicy({ loan, user }: { loan: ServicingDetail; user: User }) {
  const api = useAuthedApi();
  const policyKey = ["loan-collection-policy", user.id, loan.id];
  const base = `${servicingPath}/${encodeURIComponent(loan.id)}`;
  const policy = useQuery({ queryKey: policyKey, queryFn: () => api<Policy>(`${base}/collection-policy`), retry: false });
  if (policy.isLoading) return <Loading>Loading payment reminder settings.</Loading>;
  if (policy.isError || !policy.data) return <Callout tone="bad">Could not load loan settings. <Btn onClick={() => void policy.refetch()}>Retry</Btn></Callout>;
  return <PolicyEditor key={`${user.id}:${loan.id}`} loan={loan} user={user} latest={policy.data} />;
}

function PolicyEditor({ loan, user, latest }: { loan: ServicingDetail; user: User; latest: Policy }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const base = `${servicingPath}/${encodeURIComponent(loan.id)}`;
  const [draft, setDraft] = useState(() => editable(latest));
  const [saved, setSaved] = useState(latest);
  const [beforeDays, setBeforeDays] = useState(latest.reminder_days_before.join(", "));
  const [overdueDays, setOverdueDays] = useState(latest.overdue_reminder_days.join(", "));
  const [flatFee, setFlatFee] = useState((latest.late_fee_flat_cents / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [waiving, setWaiving] = useState<string | null>(null);
  const [waiverReason, setWaiverReason] = useState("");
  const [feePage, setFeePage] = useState(0);
  const [noticePage, setNoticePage] = useState(0);
  const lock = useRef(false);
  const activityKey = ["loan-collection-activity", user.id, loan.id];
  const activity = useQuery({ queryKey: [...activityKey, feePage, noticePage], queryFn: () => api<LoanCollectionActivity>(`${base}/collection-activity?limit=25&fee_offset=${feePage * 25}&notification_offset=${noticePage * 25}`), retry: false, refetchInterval: 30_000 });
  const unavailable = Boolean(loan.refinanced_by_id) || ["refinanced", "paid_in_full", "cancelled", "closed"].includes(loan.status);
  const changedElsewhere = latest.revision !== saved.revision || conflict;
  const daysBefore = collectionDays(beforeDays);
  const daysAfter = collectionDays(overdueDays);
  const feeCents = flatFee.trim() === "0" || flatFee.trim() === "0.00" ? 0 : dollarsToCents(flatFee);
  const normalized = { ...draft, reminder_days_before: daysBefore ?? [], overdue_reminder_days: daysAfter ?? [], late_fee_flat_cents: feeCents ?? 0 };
  const dirty = JSON.stringify(normalized) !== JSON.stringify(editable(saved)) || daysBefore === null || daysAfter === null || (draft.late_fee_type === "flat" && feeCents === null);
  let issue = "";
  if (!draft.timezone.trim()) issue = "Choose a time zone.";
  else { try { new Intl.DateTimeFormat("en-US", { timeZone: draft.timezone }); } catch { issue = "Enter a valid IANA time zone, such as America/New_York."; } }
  if (!issue && (!draft.effective_from || draft.effective_from < localCollectionDate(draft.timezone))) issue = "Choose today or a future date for these settings.";
  if (!issue && (!Number.isInteger(draft.late_after_days) || draft.late_after_days < 1 || draft.late_after_days > 365)) issue = "Late status must begin 1–365 days after the due date.";
  if (!issue && draft.reminders_enabled) {
    if (!draft.email_enabled && !draft.sms_enabled) issue = "Enable email, SMS, or both for reminders.";
    else if (daysBefore === null || daysAfter === null) issue = "Enter reminder days as whole numbers from 1 to 365, separated by commas.";
    else if (!daysBefore.length && !daysAfter.length && !draft.due_day_reminder) issue = "Choose at least one reminder date.";
    else if (!Number.isInteger(draft.send_hour_local) || draft.send_hour_local < 8 || draft.send_hour_local > 20) issue = "Choose a send hour from 08:00 to 20:00.";
  }
  if (!issue && draft.late_fee_enabled) {
    if (!Number.isInteger(draft.late_fee_grace_days) || draft.late_fee_grace_days < draft.late_after_days || draft.late_fee_grace_days > 365) issue = "The fee grace period must be at least the late-status threshold and no more than 365 days.";
    else if (draft.late_fee_type === "flat" && (feeCents === null || feeCents <= 0 || feeCents > 100_000_000)) issue = "Enter a positive late fee of no more than $1,000,000 with no more than two decimal places.";
    else if (draft.late_fee_type === "percentage" && (!Number.isFinite(draft.late_fee_percent) || draft.late_fee_percent <= 0 || draft.late_fee_percent > 100)) issue = "Enter a late-fee percentage greater than 0 and no more than 100.";
  }
  function update(patch: Partial<Policy>) { setDraft(current => ({ ...current, ...patch })); setNotice(""); }
  function accept(policy: Policy) {
    setSaved(policy); setDraft(editable(policy)); setBeforeDays(policy.reminder_days_before.join(", ")); setOverdueDays(policy.overdue_reminder_days.join(", "));
    setFlatFee((policy.late_fee_flat_cents / 100).toFixed(2)); setConflict(false); setError("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current || unavailable || changedElsewhere || issue || !dirty) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    const { revision, updated_at: _at, updated_by_user_id: _by, ...payload } = normalized;
    try {
      const result = await api<Policy>(`${base}/collection-policy`, { method: "PUT", body: JSON.stringify({ ...payload, expected_revision: revision }) });
      accept(result); cache.setQueryData(["loan-collection-policy", user.id, loan.id], result);
      setNotice("Loan settings saved. These rules apply to installments due on or after " + calendarDate(result.effective_from) + ".");
      await Promise.all([cache.invalidateQueries({ queryKey: activityKey }), cache.invalidateQueries({ queryKey: ["servicing-payments", user.id, loan.id] }), cache.invalidateQueries({ queryKey: ["servicing-detail", user.id, loan.id] }), cache.invalidateQueries({ queryKey: ["servicing-portfolio"] })]);
    } catch (problem) { setError(message(problem)); if (problem instanceof ApiError && problem.status === 409) { setConflict(true); void cache.invalidateQueries({ queryKey: ["loan-collection-policy", user.id, loan.id] }); } }
    finally { setBusy(false); lock.current = false; }
  }
  async function waive(event: FormEvent) {
    event.preventDefault(); if (lock.current || !waiving || !waiverReason.trim()) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await api(`${base}/late-fees/${encodeURIComponent(waiving)}/waive`, { method: "POST", body: JSON.stringify({ reason: waiverReason.trim() }) });
      setWaiving(null); setWaiverReason(""); setNotice("Late fee waived. The reason is retained in this loan’s activity.");
      await cache.invalidateQueries({ queryKey: activityKey });
    } catch (problem) { setError(message(problem)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <section className={styles.stack} aria-label="Loan payment rules">
    <Panel title="Reminders & late fees" sub="Settings for this loan only" actions={<div className={styles.status}><CellChip tone={saved.reminders_enabled ? "ok" : "mut"}>Reminders {saved.reminders_enabled ? "on" : "off"}</CellChip><CellChip tone={saved.late_fee_enabled ? "warn" : "mut"}>Late fees {saved.late_fee_enabled ? "on" : "off"}</CellChip></div>}>
      <form className={styles.form} onSubmit={save}>
        <p className={styles.hint}>Changes apply to installments due on or after the effective date. Reminders use this file’s contact details and respect consent, opt-outs, and contact restrictions. Paid installments and payments still processing are excluded.</p>
        {unavailable && <Callout>This loan is {stateLabel(loan.status).toLowerCase()}. New collection rules are unavailable.</Callout>}
        {changedElsewhere && <Callout tone="warn">These settings changed since you opened them. Your edits are preserved. <Btn disabled={busy} onClick={() => { accept(latest); setNotice("Latest settings loaded. Review before saving."); }}>Load latest settings</Btn></Callout>}
        <div className={styles.fields}>
          <label>Effective from<Input type="date" required min={localCollectionDate(draft.timezone)} disabled={busy || unavailable} value={draft.effective_from} onChange={event => update({ effective_from: event.target.value })} /></label>
          <label>Time zone<Input required disabled={busy || unavailable} value={draft.timezone} placeholder="America/New_York" onChange={event => update({ timezone: event.target.value })} /></label>
        </div>
        <div className={styles.settings}>
          <fieldset className={styles.section} disabled={busy || unavailable}>
            <legend>Payment reminders</legend>
            <label className={styles.check}><input type="checkbox" checked={draft.reminders_enabled} onChange={event => update({ reminders_enabled: event.target.checked })} />Enable automatic reminders for this loan</label>
            <div className={styles.channels}><label className={styles.check}><input type="checkbox" disabled={!draft.reminders_enabled} checked={draft.email_enabled} onChange={event => update({ email_enabled: event.target.checked })} />Email</label><label className={styles.check}><input type="checkbox" disabled={!draft.reminders_enabled} checked={draft.sms_enabled} onChange={event => update({ sms_enabled: event.target.checked })} />SMS</label></div>
            <label>Days before due date<Input disabled={!draft.reminders_enabled} value={beforeDays} placeholder="3, 1" onChange={event => { setBeforeDays(event.target.value); setNotice(""); }} /><small className={styles.hint}>Separate days with commas. Leave blank to skip advance reminders.</small></label>
            <label className={styles.check}><input type="checkbox" disabled={!draft.reminders_enabled} checked={draft.due_day_reminder} onChange={event => update({ due_day_reminder: event.target.checked })} />Remind on the due date</label>
            <label>Days after due date<Input disabled={!draft.reminders_enabled} value={overdueDays} placeholder="1, 3, 7" onChange={event => { setOverdueDays(event.target.value); setNotice(""); }} /><small className={styles.hint}>Past-due reminders begin when this loan’s late-status threshold is reached.</small></label>
            <label>Send at (local hour)<Select disabled={!draft.reminders_enabled} value={draft.send_hour_local} onChange={event => update({ send_hour_local: Number(event.target.value) })}>{Array.from({ length: 13 }, (_, index) => index + 8).map(hour => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}</Select></label>
            <p className={styles.hint}>Email: {loan.contact?.email || "No email on file"}<br />SMS: {loan.contact?.phone || "No phone on file"}. SMS requires recorded consent and honors opt-outs.</p>
          </fieldset>
          <fieldset className={styles.section} disabled={busy || unavailable}>
            <legend>Late payment & fee rules</legend>
            <label>Mark late this many days after due date<Input type="number" min="1" max="365" step="1" required value={draft.late_after_days} onChange={event => update({ late_after_days: Number(event.target.value) })} /></label>
            <label className={styles.check}><input type="checkbox" checked={draft.late_fee_enabled} onChange={event => update({ late_fee_enabled: event.target.checked })} />Assess late fees for this loan</label>
            <label>Assess fee this many days after due date<Input type="number" min={draft.late_after_days} max="365" step="1" disabled={!draft.late_fee_enabled} value={draft.late_fee_grace_days} onChange={event => update({ late_fee_grace_days: Number(event.target.value) })} /></label>
            <label>Fee calculation<Select disabled={!draft.late_fee_enabled} value={draft.late_fee_type} onChange={event => update({ late_fee_type: event.target.value as Policy["late_fee_type"] })}><option value="flat">Fixed amount per installment</option><option value="percentage">Percentage of unpaid installment</option></Select></label>
            {draft.late_fee_type === "flat" ? <label>Late fee ($)<Input inputMode="decimal" disabled={!draft.late_fee_enabled} value={flatFee} onChange={event => { setFlatFee(event.target.value); setNotice(""); }} /></label> : <label>Late fee (%)<Input type="number" min="0.01" max="100" step="0.01" disabled={!draft.late_fee_enabled} value={draft.late_fee_percent} onChange={event => update({ late_fee_percent: Number(event.target.value) })} /></label>}
            <p className={styles.hint}>A fee is assessed once per unpaid installment. Fees appear in a separate ledger and do not initiate an ACH debit. Staff can waive a fee with a recorded reason.</p>
          </fieldset>
        </div>
        {issue && dirty && <Callout tone="warn">{issue}</Callout>}
        {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
        {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
        <div className={styles.actions}><Btn type="submit" variant="pri" disabled={busy || unavailable || changedElsewhere || !dirty || Boolean(issue)}>{busy ? "Saving…" : "Save loan settings"}</Btn><Btn disabled={busy || !dirty} onClick={() => accept(saved)}>Discard edits</Btn>{saved.revision > 0 && <span className={styles.hint}>Saved settings apply from {calendarDate(saved.effective_from)} · revision {saved.revision}</span>}</div>
      </form>
    </Panel>
    {activity.isLoading ? <Loading>Loading collection activity.</Loading> : activity.isError || !activity.data ? <Callout tone="bad">Could not load collection activity. <Btn onClick={() => void activity.refetch()}>Retry</Btn></Callout> : <>
      <Panel title="Late-fee balance"><dl className={styles.metrics}><div><dt>Assessed</dt><dd>{amount(activity.data.summary.assessed_fee_cents)}</dd></div><div><dt>Waived</dt><dd>{amount(activity.data.summary.waived_fee_cents)}</dd></div><div><dt>Outstanding fees</dt><dd>{amount(activity.data.summary.outstanding_fee_cents)}</dd></div></dl></Panel>
      <Panel title="Late fees" noPad>
        {activity.data.fees.length ? <Table keyboardScroll caption="Assessed late fees" cols={[{ label: "Installment" }, { label: "Assessed" }, { label: "Fee", align: "r" }, { label: "Status" }, { label: "Action" }]}>{activity.data.fees.map(fee => <Tr key={fee.id}><Td>Installment {fee.sequence}<Sub>Due {calendarDate(fee.due_date)}</Sub></Td><Td>{calendarDate(fee.assessed_on)}</Td><Td align="r">{amount(fee.amount_cents)}<Sub>Unpaid basis {amount(fee.basis_cents)}</Sub></Td><Td><CellChip tone={fee.status === "waived" ? "mut" : "warn"}>{stateLabel(fee.status)}</CellChip>{fee.waiver_reason && <Sub>{fee.waiver_reason}</Sub>}</Td><Td>{fee.status === "assessed" && <Btn size="sm" disabled={busy} onClick={() => { setWaiving(fee.id); setWaiverReason(""); }}>Waive fee</Btn>}</Td></Tr>)}</Table> : <Empty title="No late fees">Assessed fees and staff waivers will appear here.</Empty>}
        {waiving && <form className={styles.waiver} onSubmit={waive}><label>Reason for waiving this fee<Input required maxLength={500} disabled={busy} value={waiverReason} onChange={event => setWaiverReason(event.target.value)} /></label><Btn type="submit" disabled={busy || !waiverReason.trim()}>Confirm waiver</Btn><Btn disabled={busy} onClick={() => setWaiving(null)}>Cancel</Btn></form>}
        {(activity.data.fee_count ?? activity.data.fees.length) > 25 && <div className={styles.pager}><span>Page {feePage + 1} of {Math.ceil(activity.data.fee_count! / 25)}</span><Btn size="sm" disabled={busy || !feePage} onClick={() => setFeePage(page => page - 1)}>Previous fees</Btn><Btn size="sm" disabled={busy || (feePage + 1) * 25 >= activity.data.fee_count!} onClick={() => setFeePage(page => page + 1)}>Next fees</Btn></div>}
      </Panel>
      <Panel title="Reminder delivery activity" noPad>{activity.data.notifications.length ? <Table keyboardScroll caption="Payment reminder deliveries" cols={[{ label: "Scheduled" }, { label: "Installment" }, { label: "Channel" }, { label: "Status" }]}>{activity.data.notifications.map(entry => <Tr key={entry.id}><Td>{calendarDate(entry.scheduled_on)}</Td><Td>Installment {entry.sequence}<Sub>{stateLabel(entry.kind)}</Sub></Td><Td>{entry.channel === "sms" ? "SMS" : "Email"}</Td><Td><CellChip tone={entry.status === "sent" ? "ok" : entry.status === "failed" ? "bad" : "mut"}>{stateLabel(entry.status)}</CellChip>{entry.detail && <Sub>{entry.detail}</Sub>}</Td></Tr>)}</Table> : <Empty title="No reminders sent">Delivery results will appear after reminders are enabled and a scheduled date is reached.</Empty>}{(activity.data.notification_count ?? activity.data.notifications.length) > 25 && <div className={styles.pager}><span>Page {noticePage + 1} of {Math.ceil(activity.data.notification_count! / 25)}</span><Btn size="sm" disabled={!noticePage} onClick={() => setNoticePage(page => page - 1)}>Previous reminders</Btn><Btn size="sm" disabled={(noticePage + 1) * 25 >= activity.data.notification_count!} onClick={() => setNoticePage(page => page + 1)}>Next reminders</Btn></div>}</Panel>
    </>}
  </section>;
}
