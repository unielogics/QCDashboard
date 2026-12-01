"use client";

import { useRef, useState, type FormEvent } from "react";
import { Btn, Callout, Input, Panel } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { uploadFile, uploadErrorMessage } from "@/lib/fileUpload";
import { amount, calendarDate, dollarsToCents, servicingPath, type ServicingDetail, type ServicingInstallment, type ServicingPayments } from "@/lib/loanServicing";
import styles from "@/app/loans/servicing.module.css";

type Receipt = {amount_cents: number; received_on: string; reference: string; pdf_bucket_file_id: string; idempotency_key: string};

export function ManualReceipt({loan, installment, today, onClose, onSaved}: {
  loan: ServicingDetail; installment: ServicingInstallment; today: string;
  onClose: () => void; onSaved: (data: ServicingPayments) => void;
}) {
  const api = useAuthedApi();
  const [value, setValue] = useState((installment.remaining_cents / 100).toFixed(2));
  const [date, setDate] = useState(today.slice(0,10));
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [stage, setStage] = useState("");
  const lock = useRef(false);
  const stored = useRef<{id?:string; version?:string; confirmed?:boolean}>({});
  const command = useRef<Receipt | null>(null);
  const cents = dollarsToCents(value);
  const valid = cents != null && cents <= installment.remaining_cents && date >= loan.closed_on.slice(0,10) && date <= today.slice(0,10) && !!reference.trim() && !!file;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (lock.current || (!command.current && (!valid || !installment.can_record_manual)) || !loan.bucket || !file || cents == null) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!command.current) {
        const base = servicingPath + "/" + encodeURIComponent(loan.id) + "/receipt-files/";
        if (!stored.current.confirmed) {
          const result = await uploadFile({initPath:base + "upload-init", completePath:base + "complete", call:api}, file, {
            storedFileId:stored.current.id, storedVersionId:stored.current.version,
            onStored:(id, version) => {stored.current = {id, version};},
            onStage:(phase) => setStage(phase === "uploading" ? "Uploading proof…" : phase === "confirming" ? "Verifying proof…" : "Preparing PDF…"),
          });
          stored.current = {id:result.fileId, confirmed:true};
        }
        command.current = {amount_cents:cents, received_on:date, reference:reference.trim(), pdf_bucket_file_id:stored.current.id!, idempotency_key:crypto.randomUUID()};
      }
      setStage("Recording payment…");
      const data = await api<ServicingPayments>(servicingPath + "/" + encodeURIComponent(loan.id) + "/installments/" + encodeURIComponent(installment.id) + "/manual-payments", {
        method:"POST", body:JSON.stringify(command.current), headers:{"Idempotency-Key":command.current.idempotency_key},
      });
      onSaved(data);
    } catch (problem) {
      const inconclusive = !!command.current && !(problem instanceof ApiError && problem.status >= 400 && problem.status < 500 && ![408,429].includes(problem.status));
      setUncertain(inconclusive);
      if (!inconclusive) command.current = null;
      setError(inconclusive ? "Payment confirmation was interrupted. Retry this receipt to recover its result." : uploadErrorMessage(problem, "Could not record this payment."));
    } finally {lock.current = false; setBusy(false);}
  }
  const locked = busy || uncertain;
  return <Panel title={"Report payment · installment " + installment.sequence} sub={calendarDate(installment.due_date) + " · " + amount(installment.remaining_cents) + " outstanding"}>
    <form className={styles.form} onSubmit={save}>
      <div className={styles.inlineFields}><label>Amount received ($)<Input autoFocus type="text" inputMode="decimal" value={value} required disabled={locked} onChange={(e) => setValue(e.target.value)} /></label>
        <label>Received on<Input type="date" min={loan.closed_on.slice(0,10)} max={today.slice(0,10)} value={date} required disabled={locked} onChange={(e) => setDate(e.target.value)} /></label></div>
      <label>Payment reference<Input value={reference} maxLength={200} placeholder="Check number or transaction reference" required disabled={locked} onChange={(e) => setReference(e.target.value)} /></label>
      <label>Receipt or payment proof (PDF)<input type="file" accept="application/pdf,.pdf" required disabled={locked} onChange={(e) => {
        const choice = e.target.files?.[0];
        stored.current = {};
        if (choice && (!choice.name.toLowerCase().endsWith(".pdf") || !choice.size || choice.size > 100 * 1024 * 1024)) {
          e.target.value = ""; setFile(undefined); setError("Choose a nonempty PDF receipt or payment proof of 100 MB or less.");
        } else {setFile(choice); setError("");}
      }} /></label>
      {cents != null && cents > installment.remaining_cents && <Callout tone="warn">Amount exceeds the remaining installment balance.</Callout>}
      {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
      <div className={styles.actions}><Btn type="submit" variant="pri" disabled={busy || (!uncertain && (!valid || !installment.can_record_manual))}>{busy ? stage || "Preparing…" : uncertain ? "Retry same receipt" : "Record manual payment"}</Btn>
        <Btn disabled={locked} onClick={onClose}>Cancel</Btn></div>
    </form>
  </Panel>;
}
