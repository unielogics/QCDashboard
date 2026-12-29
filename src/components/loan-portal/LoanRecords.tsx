"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { amount, calendarDate, stateLabel } from "@/lib/loanServicing";
import { loanPath, portalError, type PortalDetail, type Preferences } from "@/lib/loanPortal";
import { contactPhone, QC_SUPPORT_EMAIL } from "@/lib/qcContact";
import { PrivateFile } from "./WireFiles";
import { Status, WireDetails } from "./PortalControls";
import s from "./portal.module.css";

type LoanProps = { loan: PortalDetail };

export function Schedule({ loan }: LoanProps) {
  const size = 12;
  const rows = loan.installments;
  const [selected, setSelected] = useState<number>();
  const firstOpen = Math.max(0, rows.findIndex(item => item.remaining_cents > 0));
  const last = Math.max(Math.ceil(rows.length / size) - 1, 0);
  const page = Math.min(selected ?? Math.floor(firstOpen / size), last);
  return <section className={s.card}>
    <div className={s.row}><h2>Payment schedule</h2><small>{rows.length} installments</small></div>
    {!rows.length ? <p className={s.muted}>Your team hasn’t issued a payment schedule yet.</p> : <>
      <table className={s.schedule} aria-label="Payment schedule">
        <thead><tr><th>Due date</th><th>Scheduled</th><th>Received</th><th>Remaining</th><th>Status</th></tr></thead>
        <tbody>{rows.slice(page * size, (page + 1) * size).map(item =>
          <tr key={item.id} data-open={item.id === rows[firstOpen].id && item.remaining_cents > 0}>
            <th scope="row">{calendarDate(item.due_date)}<small>Payment {item.sequence}</small></th>
            <td data-label="Scheduled">{amount(item.amount_cents)}</td>
            <td data-label="Received">{amount(item.paid_cents)}</td>
            <td data-label="Remaining"><strong>{amount(item.remaining_cents)}</strong></td>
            <td><Status status={item.status} /></td>
          </tr>)}</tbody>
      </table>
      {last > 0 && <div className={s.row}>
        <button className={s.secondary} disabled={!page} onClick={() => setSelected(page - 1)}>Previous</button>
        <small>Page {page + 1} of {last + 1}</small>
        <button className={s.secondary} disabled={page >= last} onClick={() => setSelected(page + 1)}>Next</button>
      </div>}
    </>}
  </section>;
}

export function History({ loan }: LoanProps) {
  return <div className={s.stack}>
    <section className={s.card}>
      <h2>Payment history</h2>
      {!loan.history.length && <p className={s.muted}>Payments and receipts will appear here once recorded.</p>}
      {loan.history.map(item => <article key={item.id} className={s.entry}>
        <div className={s.row}>
          <strong>{amount(item.amount_cents)}</strong><Status status={item.status} />
        </div>
        <p className={s.caption}>{calendarDate(item.date)} · {item.method === "plaid_ach" ? "ACH" : stateLabel(item.method)}
          {item.reference && " · " + item.reference}</p>
        {!!item.unapplied_cents && <p className={s.warning}>{amount(item.credited_cents)} applied · {amount(item.unapplied_cents)} awaiting allocation</p>}
        {!!item.refunded_cents && <p className={s.caption}>{amount(item.refunded_cents)} refunded</p>}
        {item.status === "reversed" && <p className={s.warning}>This payment was reversed{item.reversed_on ? ` on ${calendarDate(item.reversed_on)}` : ""}. Original allocations are shown for reference.</p>}
        {item.allocations?.length ? <ul className={s.allocations}>
          {item.allocations.map((a, i) => <li className={s.row} key={i}>
            <span>{a.sequence ? "Payment " + a.sequence + " · " : ""}{stateLabel(a.component)}</span>
            <span>{amount(a.amount_cents)}</span>
          </li>)}
        </ul> : null}
        {item.receipt_path && <PrivateFile path={item.receipt_path} filename={"Receipt-" + item.id + ".pdf"} label="Get receipt" />}
      </article>)}
    </section>
    {loan.reports.length > 0 && <section className={s.card}>
      <h2>Wire reports</h2>
      {loan.reports.map(report => <details key={report.id} className={s.entry}>
        <summary><span>{calendarDate(report.sent_on)} · {amount(report.amount_cents)}</span> <Status status={report.status} /></summary>
        <WireDetails report={report} />
      </details>)}
    </section>}
  </div>;
}

export function Documents({ loan }: LoanProps) {
  const first = loan.closed_on.slice(0, 10);
  const today = loan.as_of.slice(0, 10);
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(today);
  const valid = first <= start && start <= end && end <= today;
  return <div className={s.stack}>
    <section className={s.card}>
      <h2>Loan statement</h2>
      <p className={s.muted}>Choose an activity period. The statement shows your balance as of {calendarDate(today)}.</p>
      <div className={s.fields}>
        <label>From<input type="date" min={first} max={today} value={start} onChange={e => setStart(e.target.value)} /></label>
        <label>Through<input type="date" min={start || first} max={today} value={end} onChange={e => setEnd(e.target.value)} /></label>
      </div>
      {!valid && <span className={s.error}>Select a valid date range between closing and today.</span>}
      <PrivateFile path={loanPath(loan.id) + "/statement?" + new URLSearchParams({ start, end })}
        label="Get statement" disabled={!valid} filename={"Statement-" + start + "-" + end + ".pdf"} />
    </section>
    <section className={s.card}>
      <h2>Loan documents</h2>
      {!loan.documents.length && <p className={s.muted}>Signed agreements and issued documents will appear here.</p>}
      {loan.documents.map(doc => <div key={doc.download_path} className={s.row}>
        <span className={s.withIcon}><Icon name="doc" />{doc.title}</span>
        <PrivateFile path={doc.download_path} filename={doc.title.replace(/\.pdf$/i, "") + ".pdf"} label="Get PDF" />
      </div>)}
    </section>
  </div>;
}

export function SupportLinks({ loan }: LoanProps) {
  const phone = contactPhone(loan.support.phone);
  const email = loan.support.email?.trim() || QC_SUPPORT_EMAIL;
  return <section className={s.card + " " + s.support} id="loan-support" tabIndex={-1}>
    <h2>Loan support</h2>
    <Link href={"/messages?loan=" + encodeURIComponent(loan.id)} prefetch={false} className={s.withIcon}>
      <Icon name="chat" />{loan.support.unread_count
        ? "Read " + loan.support.unread_count + (loan.support.unread_count === 1 ? " new reply" : " new replies")
        : "Message the servicing team"}
    </Link>
    {phone && <a className={s.withIcon} href={"tel:" + phone.replace(/[^+\d]/g, "")}>
      <Icon name="phone" />{phone}</a>}
    <a className={s.withIcon} href={"mailto:" + email}>
      <Icon name="mail" />{email}</a>
  </section>;
}

export function ReminderPreferences({ loan, onSaved }: LoanProps & { onSaved: (prefs: Preferences) => void }) {
  const api = useAuthedApi();
  const [prefs, setPrefs] = useState(loan.preferences);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function save() {
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      const result = await api<Preferences>(loanPath(loan.id) + "/preferences", {
        method: "PUT", body: JSON.stringify(prefs),
      });
      setPrefs(result);
      onSaved(result);
      setSaved(true);
    } catch (e) {
      setError(portalError(e, "Couldn’t update your preferences. Please try again."));
    } finally { setBusy(false); }
  }
  return <section className={s.card}>
    <h2>Payment reminders</h2>
    <p className={s.muted}>Choose which reminders the existing loan contact may receive. Delivery depends on the team’s reminder settings and consent already on file. Selecting a channel does not enroll anyone.</p>
    {(["email", "sms"] as const).map(channel => <label key={channel} className={s.check}>
      <input type="checkbox" disabled={busy} checked={prefs[channel]} onChange={e => {
        setPrefs({ ...prefs, [channel]: e.target.checked }); setSaved(false); setError("");
      }} />{channel === "email" ? "Email reminders" : "Text message reminders"}
    </label>)}
    <div className={s.actions}>
      <button type="button" className={s.primary} disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save preferences"}
      </button>
      {saved && <span role="status">Preferences saved.</span>}
      {error && <span role="alert" className={s.error}>{error}</span>}
    </div>
  </section>;
}
