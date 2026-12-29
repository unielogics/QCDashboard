"use client";

import { useRef, useState, type ReactNode } from "react";
import { useAuthedApi } from "@/hooks/useApi";
import { Icon } from "@/components/design-system/Icon";
import { amount, calendarDate, stateLabel } from "@/lib/loanServicing";
import {
  portalError, reportForm, uncertainResult, wireLabels,
  type PortalDetail, type ReportRequest, type ReviewRequest, type WireReport,
} from "@/lib/loanPortal";
import { PrivateFile } from "./WireFiles";
import s from "./portal.module.css";

// A timeout after the last byte was uploaded can mean the operation already committed.
// Preserve the exact command including the file and request key until a definite reply.
export function useWireCommand<T extends WireReport>(endpoint: string, onSaved: (result: T) => void) {
  const api = useAuthedApi();
  const submitting = useRef(false);
  const command = useRef<FormData>();
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  async function send(values: ReportRequest | ReviewRequest) {
    if (submitting.current) return;
    submitting.current = true;
    command.current ??= reportForm(values);
    setBusy(true);
    setError("");
    try {
      const result = await api<T>(endpoint, { method: "POST", body: command.current });
      command.current = undefined;
      setUncertain(false);
      onSaved(result);
    } catch (problem) {
      const ambiguous = uncertainResult(problem);
      setUncertain(ambiguous);
      if (!ambiguous) command.current = undefined;
      setError(ambiguous
        ? "Confirmation was interrupted. Retry the same request to check its result."
        : portalError(problem, "We couldn’t save this request. Please try again."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function clearError() {
    if (!uncertain) setError("");
  }
  return { send, busy, uncertain, locked: busy || uncertain, error, clearError };
}

export function Status({ status }: { status: string }) {
  const tone = ["confirmed", "settled", "posted", "received", "paid", "completed", "funds_available"].includes(status) ? "ok"
    : ["failed", "returned", "overdue", "past_due", "reversed", "declined"].includes(status) ? "bad"
    : ["pending", "processing", "partial", "needs_info", "unapplied", "due_today"].includes(status) ? "warn" : "neutral";
  return <span className={s.tag} data-tone={tone}>
    {Object.hasOwn(wireLabels, status) ? wireLabels[status as WireReport["status"]] : stateLabel(status)}
  </span>;
}

export function WireDetails({ report }: { report: WireReport }) {
  return <div className={s.stack}>
    <dl className={s.pairs}>
      <dt>Method</dt><dd>{report.transfer_method === "ach" ? "Bank ACH" : "Wire"}</dd>
      <dt>Amount reported</dt><dd>{amount(report.amount_cents)}</dd>
      <dt>Date sent</dt><dd>{calendarDate(report.sent_on)}</dd>
      <dt>Reference</dt><dd>{report.reference}</dd>
      {report.extra_to_principal && <><dt>Extra funds</dt><dd>Apply to principal</dd></>}
      {report.received_cents != null && <><dt>Amount received</dt><dd>{amount(report.received_cents)}</dd>
        <dt>Date received</dt><dd>{calendarDate(report.received_on)}</dd></>}
    </dl>
    {report.note && <p className={s.notice}>{report.note}</p>}
    {report.ach_status === "processing" && <p className={s.warning}>An ACH debit is already processing. The servicing team will review both transactions.</p>}
    {report.ach_status === "held" && <p className={s.notice}>The affected scheduled debit is on hold during review.</p>}
    <div className={s.tight}>
      <strong>{report.proof_name}</strong>
      <PrivateFile path={report.proof_path} filename={report.proof_name} label="View transfer proof" preview />
    </div>
  </div>;
}

export function AchLocked() {
  return <button className={s.locked} disabled type="button">
    <span className={s.iconBox}><Icon name="lock" size={19} /></span>
    <span className={s.flex}><strong>In-app ACH payment</strong><small>Currently unavailable</small></span>
    <span className={s.tag}>Locked</span>
  </button>;
}

export function LoanSummary({ loan, children }: { loan: PortalDetail; children?: ReactNode }) {
  const fees = loan.outstanding_fee_cents ?? 0;
  const due = loan.amount_due_cents ?? (loan.past_due_cents || loan.next_due_cents || 0);
  const regular = Math.max(0, due - fees - loan.past_due_cents);
  const itemized = !!fees || (!!loan.past_due_cents && !!regular);
  return <section className={s.card + " " + s.summary} aria-label="Loan summary">
    <div className={s.row}>
      <strong>{itemized ? "Amount due" : loan.past_due_cents > 0 ? "Past due" : "Next payment"}</strong>
      <span className={s.tag} data-tone="info">{loan.interest_only ? "Interest only" : "Principal & interest"}</span>
    </div>
    <div className={s.figure} data-past-due={loan.past_due_cents > 0}>
      {amount(due)}
    </div>
    <p className={s.muted}>{loan.next_due_on
      ? (loan.past_due_cents ? "Oldest due · " + amount(loan.next_due_cents) + " on "
        : !regular ? "Next installment · " + amount(loan.next_due_cents) + " on " : "Due ") + calendarDate(loan.next_due_on)
      : loan.past_due_cents ? "Overdue installments" : "No upcoming installment"}</p>
    <dl className={s.pairs}>
      {itemized && loan.past_due_cents > 0 && <><dt>Past due</dt><dd>{amount(loan.past_due_cents)}</dd></>}
      {itemized && regular > 0 && <><dt>Scheduled payment</dt><dd>{amount(regular)}</dd></>}
      {fees > 0 && <><dt>Unpaid fees</dt><dd>{amount(fees)}</dd></>}
      <dt>Principal balance</dt><dd>{loan.outstanding_principal_cents == null ? "Awaiting allocation" : amount(loan.outstanding_principal_cents)}</dd>
      <dt>Scheduled payments left</dt><dd>{amount(loan.remaining_scheduled_cents)}</dd>
      <dt>Maturity</dt><dd>{calendarDate(loan.maturity_date)}</dd>
    </dl>
    <small>Balances as of {calendarDate(loan.as_of)}</small>
    {children}
  </section>;
}
