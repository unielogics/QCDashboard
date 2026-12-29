"use client";

import { useState, type FormEvent } from "react";
import { useAuthedApi } from "@/hooks/useApi";
import { amount, calendarDate, dollarsToCents } from "@/lib/loanServicing";
import { needsReview, portalError, reportForm, staffPath, type ReviewRequest, type StaffReport } from "@/lib/loanPortal";
import { Status, WireDetails, useWireCommand } from "./PortalControls";
import { PrivateFile, WireProof } from "./WireFiles";
import s from "./portal.module.css";

type ReviewProps = {
  report: StaffReport;
  path: string;
  onSaved: (report: StaffReport) => void;
};

function StaffAttachment({ report, path, onSaved }: ReviewProps) {
  const api = useAuthedApi();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function attach() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<StaffReport>(path + "/attachment", {
        method: "POST", body: reportForm({ staff_pdf: file }),
      });
      onSaved(result);
    } catch (problem) {
      setError(portalError(problem, "Couldn’t save this attachment. Refresh the report before trying again."));
    } finally { setBusy(false); }
  }
  if (report.staff_pdf_path) return <PrivateFile path={report.staff_pdf_path} filename="Staff-receipt.pdf" label="View staff PDF" preview />;
  return <div className={s.stack}>
    <p className={s.caption}>Attach a private staff PDF without changing the recorded payment.</p>
    <WireProof file={file} onChange={setFile} disabled={busy} pdfOnly />
    {error && <p className={s.error} role="alert">{error}</p>}
    <div><button className={s.secondary} disabled={!file || busy} onClick={() => void attach()}>
      {busy ? "Saving…" : "Attach staff PDF"}
    </button></div>
  </div>;
}

function ReviewDecision({ report, path, onSaved, asOf, reverse = false }: ReviewProps & { asOf: string; reverse?: boolean }) {
  const received = report.status === "unapplied";
  const processing = report.ach_status === "processing";
  const [action, setAction] = useState<ReviewRequest["action"]>(reverse ? "reverse" : "confirm");
  const [value, setValue] = useState(received && report.received_cents ? (report.received_cents / 100).toFixed(2) : "");
  const [date, setDate] = useState(received ? report.received_on ?? "" : "");
  const [bankId, setBankId] = useState(received ? report.bank_reference ?? "" : "");
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [invalidAttachment, setInvalidAttachment] = useState(false);
  const [file, setFile] = useState<File>();
  const command = useWireCommand<StaffReport>(path + "/review", onSaved);
  const cents = dollarsToCents(value);
  const confirm = action === "confirm";
  const mismatch = confirm && !!cents && (cents !== report.amount_cents || (!!date && date < report.sent_on));
  const needNote = !confirm || (mismatch && !received);
  const valid = (!needNote || !!note.trim()) && (!(confirm || reverse) || verified) &&
    (!confirm || (!processing && cents && bankId.trim() && date && date <= asOf && !invalidAttachment));
  const labels = {
    confirm: received ? "Apply received funds" : "Confirm and record payment",
    request_info: "Request more information", reject: "Decline report",
    duplicate: "Mark duplicate", reverse: "Reverse recorded payment",
  };
  function save(event: FormEvent) {
    event.preventDefault();
    if (!valid && !command.uncertain) return;
    void command.send({
      action, version: report.version, idempotency_key: crypto.randomUUID(), note: note.trim() || undefined,
      ...(confirm ? { received_cents: cents!, received_on: date, bank_reference: bankId.trim(), staff_pdf: file } : {}),
    });
  }
  return <form className={s.stack} onSubmit={save} onChange={command.clearError}>
    <fieldset className={s.stack} disabled={command.locked}>
      {!received && !reverse &&
        <label>Review decision
          <select value={action} onChange={e => {
            setAction(e.target.value as ReviewRequest["action"]); setVerified(false);
            setFile(undefined); setInvalidAttachment(false); setNote("");
          }}>
            <option value="confirm">Confirm funds received</option>
            <option value="request_info">Request more information</option>
            <option value="reject">Funds not received or proof declined</option>
            <option value="duplicate">Duplicate report</option>
          </select>
        </label>}
      {confirm && processing && <p className={s.warning}>Confirmation is blocked until the processing ACH is reconciled.</p>}
      {confirm && <>
        {received && <p className={s.notice}>The bank receipt is already recorded. Confirm the loan rules before applying these funds.</p>}
        <div className={s.fields}>
          <label>Amount received ($)<input type="text" inputMode="decimal" required readOnly={received}
            value={value} onChange={e => setValue(e.target.value)} placeholder="0.00" /></label>
          <label>Date received<input type="date" max={asOf} required readOnly={received} value={date}
            onChange={e => setDate(e.target.value)} /></label>
        </div>
        {value && !cents && <p className={s.error}>Enter an amount greater than zero with up to two decimal places.</p>}
        <label>Bank transaction ID<input value={bankId} required readOnly={received} maxLength={200} autoComplete="off"
          placeholder="Identifier from the receiving bank" onChange={e => setBankId(e.target.value)} /></label>
        {mismatch && !received && <p className={s.warning}>The amount or date differs from the report. Explain the difference to the customer.</p>}
        {!report.staff_pdf_path && !received && <>
          <div><strong>Staff PDF · optional</strong><small>Only visible to authorized staff.</small></div>
          <WireProof pdfOnly file={file} disabled={command.locked} onChange={(proof, invalid) => {
            command.clearError(); setInvalidAttachment(invalid); setFile(proof);
          }} />
        </>}
      </>}
      {reverse && <p className={s.warning}>Reverse the original credit of {amount(report.received_cents)}. This changes the loan balance and preserves the receipt history. It does not send funds.</p>}
      <label>Customer-facing note{needNote ? " · required" : " · optional"}
        <textarea required={needNote} rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      {(confirm || reverse) && <label className={s.check}>
        <input type="checkbox" required checked={verified} onChange={e => setVerified(e.target.checked)} />
        {reverse ? "I verified that this payment needs to be reversed." : received
          ? "I checked the receipt and updated allocation rules."
          : "I checked the customer’s proof and independently verified the funds in our bank account."}
      </label>}
    </fieldset>
    {command.error && <p className={s.error} role="alert">{command.error}</p>}
    <div><button className={reverse ? s.secondary : s.primary} type="submit"
      disabled={command.busy || (!valid && !command.uncertain)}>
      {command.busy ? "Saving…" : command.uncertain ? "Retry same decision" : labels[action]}
    </button></div>
  </form>;
}

export function ReviewWire({ id, report, asOf, onSaved }: Omit<ReviewProps, "path"> & { id: string; asOf: string }) {
  const props = { report, onSaved, path: staffPath(id) + "/reports/" + encodeURIComponent(report.id) };
  const open = needsReview(report);
  return <div className={s.split + " " + s.review}>
    <section className={s.card}>
      <div className={s.row}><h2>Customer report</h2><Status status={report.status} /></div>
      <p className={s.muted}>{report.customer_name} · Submitted {calendarDate(report.submitted_at)}</p>
      <WireDetails report={report} />
    </section>
    <section className={s.card}>
      {open ? <>
        <h2>{report.status === "unapplied" ? "Allocate received funds" : "Verify funds received"}</h2>
        <ReviewDecision {...props} asOf={asOf} />
        {(report.staff_pdf_path || report.status === "unapplied") && <StaffAttachment {...props} />}
      </> : <>
        <h2>Review outcome</h2>
        <p><Status status={report.status} /></p>
        {report.bank_reference && <p>Bank transaction ID · {report.bank_reference}</p>}
        {(report.status === "confirmed" || report.staff_pdf_path) && <StaffAttachment {...props} />}
      </>}
      {(report.status === "confirmed" || report.status === "unapplied") && <details className={s.entry}>
        <summary>Correct a recorded payment</summary>
        <ReviewDecision {...props} asOf={asOf} reverse />
      </details>}
    </section>
  </div>;
}
