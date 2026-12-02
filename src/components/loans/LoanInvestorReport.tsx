"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Btn, Callout, Input } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { localCollectionDate } from "@/lib/loanCollections";
import { servicingPath, type ServicingDetail } from "@/lib/loanServicing";
import styles from "@/app/loans/servicing.module.css";

type ReportLoan = Pick<ServicingDetail, "id" | "closing_reference">;
type ReportProps = { loan: ReportLoan; renderTrigger?: (openReport: () => void) => ReactNode };

export function LoanInvestorReport({ loan, renderTrigger }: ReportProps) {
  const user = useCurrentUser();
  const allowed = user.authReady !== false && (user.data?.role === Role.SUPER_ADMIN || user.data?.role === Role.LOAN_EXEC);
  return allowed ? <ReportAction key={`${user.authScope ?? user.data?.id}:${loan.id}`} loan={loan} renderTrigger={renderTrigger} /> : null;
}

function ReportAction({ loan, renderTrigger }: ReportProps) {
  const api = useAuthedApi();
  const helpId = useId();
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const downloads = useRef(new Map<string, number>());
  const today = localCollectionDate();
  const rangeError = (fromDate && fromDate > today) || (toDate && toDate > today)
    ? "Activity dates must be today or earlier in New York."
    : fromDate && toDate && fromDate > toDate ? "Activity start date must be on or before the end date." : "";

  useEffect(() => {
    const resources = downloads.current;
    return () => {
      pending.current?.abort();
      for (const [url, timer] of resources) { window.clearTimeout(timer); URL.revokeObjectURL(url); }
      resources.clear();
    };
  }, []);

  function close() {
    pending.current?.abort(); pending.current = null;
    setBusy(false); setOpen(false);
  }
  function changed() { setError(""); setNotice(""); }
  async function download(event: FormEvent) {
    event.preventDefault();
    if (pending.current || rangeError) return;
    const controller = new AbortController();
    pending.current = controller; setBusy(true); setError(""); setNotice("");
    try {
      const parameters = new URLSearchParams();
      if (fromDate) parameters.set("from_date", fromDate);
      if (toDate) parameters.set("to_date", toDate);
      const query = parameters.toString();
      const pdf = await api<Blob>(`${servicingPath}/${encodeURIComponent(loan.id)}/investor-report.pdf${query ? "?" + query : ""}`, {
        responseType: "blob", headers: { Accept: "application/pdf" }, signal: controller.signal,
      });
      if ((await pdf.slice(0, 5).text()) !== "%PDF-") throw new Error("The report PDF could not be read. Try downloading again.");
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(pdf);
      const timer = window.setTimeout(() => { URL.revokeObjectURL(url); downloads.current.delete(url); }, 60_000);
      downloads.current.set(url, timer);
      const reference = (loan.closing_reference || loan.id).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().slice(0, 100);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `Investor-report-${reference}-${localCollectionDate()}.pdf`;
      document.body.appendChild(anchor);
      try { anchor.click(); } finally { anchor.remove(); }
      setNotice("PDF download started. You can share the downloaded file with investors.");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The investor report could not be downloaded. Try again.");
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <>
    {renderTrigger ? renderTrigger(() => setOpen(true)) : <Btn aria-expanded={open} onClick={() => setOpen(true)}><Icon name="download" size={14} aria-hidden="true" />Investor report</Btn>}
    <Drawer open={open} onClose={close} title="Investor report" sub="Download a PDF to share with investors" width="md" ariaLabel="Download investor report">
      <form className={styles.form} onSubmit={download} noValidate aria-describedby={helpId}>
        <p id={helpId} className="sub">Balances and loan status are current when the report is generated. Optional activity dates filter payments, credits and late fees. Leave both dates blank for the full history.</p>
        <div className={styles.inlineFields}>
          <label>Activity start date<Input type="date" max={today} value={fromDate} disabled={busy} aria-invalid={!!rangeError} onChange={event => { setFromDate(event.target.value); changed(); }} /></label>
          <label>Activity end date<Input type="date" max={today} value={toDate} disabled={busy} aria-invalid={!!rangeError} onChange={event => { setToDate(event.target.value); changed(); }} /></label>
        </div>
        {rangeError && <div role="alert"><Callout tone="warn">{rangeError}</Callout></div>}
        {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
        <div className={styles.actions}>
          <Btn type="submit" variant="pri" disabled={busy || !!rangeError} aria-label={error ? "Retry investor report PDF" : "Download investor report PDF"}>{busy ? "Generating PDF…" : error ? "Retry PDF download" : "Download PDF"}</Btn>
          <Btn type="button" disabled={busy || (!fromDate && !toDate)} onClick={() => { setFromDate(""); setToDate(""); changed(); }}>Use full history</Btn>
        </div>
        {notice && <p role="status">{notice}</p>}
      </form>
    </Drawer>
  </>;
}
