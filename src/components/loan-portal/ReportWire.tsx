"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { amount, calendarDate, dollarsToCents } from "@/lib/loanServicing";
import { loanPath, portalError, type LoanPreview, type PortalDetail, type PreviewRequest, type WireReport } from "@/lib/loanPortal";
import { WireProof } from "./WireFiles";
import { AchLocked, LoanSummary, useWireCommand } from "./PortalControls";
import s from "./portal.module.css";

function AllocationPreview({ loan, cents, principal, userId }: {
  loan: PortalDetail; cents: number | null; principal: boolean; userId: string;
}) {
  const [settled, setSettled] = useState(cents);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(cents), 350);
    return () => window.clearTimeout(timer);
  }, [cents]);
  const api = useAuthedApi();
  const preview = useQuery({
    queryKey: ["loan-portal-preview", userId, loan.id, cents, principal],
    queryFn: ({ signal }) => api<LoanPreview>(loanPath(loan.id) + "/preview", {
      method: "POST", signal,
      body: JSON.stringify({ amount_cents: cents!, extra_to_principal: principal } satisfies PreviewRequest),
    }),
    enabled: !!cents && settled === cents, gcTime: 0, retry: false,
  });
  if (!cents) return null;
  const data = preview.data;
  return <section aria-live="polite" className={s.notice}>
    <h3>Estimated after confirmation</h3>
    {preview.error ? <p>{portalError(preview.error, "Estimate unavailable. Staff will verify how the wire applies.")}</p>
      : !data || settled !== cents ? <p>Calculating…</p>
      : <>
        <dl className={s.pairs}>
          <dt>Applied to loan</dt><dd>{amount(data.applied_cents)}</dd>
          {data.extra_cents > 0 && <><dt>Extra to principal</dt><dd>{amount(data.extra_cents)}</dd></>}
          {data.applied_cents < cents && <><dt>Awaiting allocation</dt><dd>{amount(cents - data.applied_cents)}</dd></>}
          <dt>Next payment</dt><dd>{amount(data.next_due_cents)}{data.next_due_on && <small>{calendarDate(data.next_due_on)}</small>}</dd>
          {principal && <>
            <dt>Principal balance</dt><dd>{amount(data.outstanding_principal_cents)}</dd>
            <dt>Final payment</dt><dd>{amount(data.final_payment_cents)}</dd>
            <dt>Projected payoff</dt><dd>{calendarDate(data.projected_payoff_on)}</dd>
            <dt>Contract maturity</dt><dd>{calendarDate(data.maturity_date)}</dd>
          </>}
        </dl>
        {data.note && <p>{data.note}</p>}
      </>}
  </section>;
}

export function ReportWire({ loan, userId, onCancel, onSaved }: {
  loan: PortalDetail; userId: string; onCancel: () => void; onSaved: (report: WireReport) => void;
}) {
  const due = loan.amount_due_cents ?? (loan.past_due_cents || loan.next_due_cents || 0);
  const [value, setValue] = useState(due > 0 ? (due / 100).toFixed(2) : "");
  const [date, setDate] = useState(loan.as_of.slice(0, 10));
  const [reference, setReference] = useState("");
  const [principal, setPrincipal] = useState(false);
  const [file, setFile] = useState<File>();
  const cents = dollarsToCents(value);
  const extra = cents != null && cents > due;
  const directToPrincipal = extra && !loan.interest_only && principal;
  const firstDay = loan.closed_on.slice(0, 10);
  const today = loan.as_of.slice(0, 10);
  const command = useWireCommand(loanPath(loan.id) + "/reports", onSaved);
  const valid = loan.can_report && cents && file && reference.trim() && date >= firstDay && date <= today;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!cents || !file || (!valid && !command.uncertain)) return;
    void command.send({
      amount_cents: cents, sent_on: date, reference: reference.trim(), proof: file,
      extra_to_principal: directToPrincipal, idempotency_key: crypto.randomUUID(),
    });
  }
  return <div className={s.stack}>
    <div><button className={s.textButton} type="button" disabled={command.locked} onClick={onCancel}>
      <Icon name="arrowL" />Loan overview
    </button></div>
    <header className={s.heading}>
      <h1>Report a wire payment</h1>
      <p>Enter the details of a wire you’ve already sent. We’ll confirm receipt before applying it to your loan.</p>
    </header>
    <div className={s.split}>
      <form className={s.card} onSubmit={submit} onChange={command.clearError}>
        <fieldset disabled={command.locked} className={s.stack}>
          <h2 className={s.stepTitle}><span>1</span>Transfer details</h2>
          <div className={s.fields}>
            <label>Amount sent ($)
              <input type="text" aria-label="Amount sent" inputMode="decimal" required value={value}
                aria-invalid={!!value && !cents} onChange={e => setValue(e.target.value)} />
            </label>
            <label>Date sent
              <input type="date" required value={date} max={today} min={firstDay} onChange={e => setDate(e.target.value)} />
            </label>
          </div>
          {!!value && !cents && <p className={s.error}>Enter a positive amount with up to two decimal places.</p>}
          {extra && (loan.interest_only
            ? <p className={s.notice}>Extra funds go toward upcoming installments. Your principal stays the same.</p>
            : <label className={s.check}><input type="checkbox" checked={principal} onChange={e => setPrincipal(e.target.checked)} />
              Apply any extra to principal and recalculate future payments
            </label>)}
          <label>Bank wire reference
            <input required autoComplete="off" placeholder="Reference from your bank" value={reference}
              maxLength={200} onChange={e => setReference(e.target.value)} />
          </label>
          <div className={s.divider}>
            <div className={s.row}>
              <h2 className={s.stepTitle}><span>2</span>Proof of transfer</h2>
              <span className={s.tag} data-tone="info">Required</span>
            </div>
            <p className={s.caption}>Use a bank confirmation showing the amount, date and reference.</p>
          </div>
          <WireProof file={file} onChange={proof => { setFile(proof); command.clearError(); }} disabled={command.locked} />
        </fieldset>
        <AllocationPreview loan={loan} cents={cents} principal={directToPrincipal} userId={userId} />
        {!loan.can_report && <p role="alert" className={s.warning}>Reporting is unavailable for this loan. Contact support for assistance.</p>}
        {command.error && <p role="alert" className={s.error}>{command.error}</p>}
        <div className={s.row}>
          <button type="button" className={s.secondary} disabled={command.locked} onClick={onCancel}>Cancel</button>
          <button type="submit" className={s.primary} disabled={command.busy || (!valid && !command.uncertain)}>
            {command.busy ? "Sending report…" : command.uncertain ? "Retry same report" : "Submit payment report"}<Icon name="arrowR" />
          </button>
        </div>
        {!valid && !command.busy && <small aria-live="polite">Complete the transfer details and attach proof to submit.</small>}
      </form>
      <aside className={s.stack}>
        <LoanSummary loan={loan} />
        <AchLocked />
      </aside>
    </div>
  </div>;
}
