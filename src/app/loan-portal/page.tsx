"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, Callout, Loading } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { loanLabel, loanOption, loanPath, needsReview, portalError, portalPath, type PortalDetail, type PortalLoan, type TransferMethod, type WireReport } from "@/lib/loanPortal";
import { AchLocked, LoanSummary, Status, WireDetails } from "@/components/loan-portal/PortalControls";
import { Documents, History, ReminderPreferences, Schedule, SupportLinks } from "@/components/loan-portal/LoanRecords";
import { ReportWire } from "@/components/loan-portal/ReportWire";
import { BankDirections } from "@/components/loan-portal/BankDirections";
import s from "@/components/loan-portal/portal.module.css";

export default function LoanPortalPage() {
  const account = useCurrentUser();
  const api = useAuthedApi();
  const user = account.data;
  const loans = useQuery({
    queryKey: ["loan-portal-loans", user?.id],
    queryFn: ({ signal }) => api<{ items: PortalLoan[] }>(portalPath + "/loans", { signal }),
    enabled: !!user, gcTime: 0, refetchInterval: 60_000, retry: false,
  });
  if (account.isLoading || loans.isLoading) return <Loading>Loading your loans…</Loading>;
  if (account.error || !user) return <Callout tone="bad">Sign in to see your loans.</Callout>;
  if (loans.error || !loans.data) return <Callout tone="bad">
    {portalError(loans.error, "Couldn’t load your loans.")} <Btn onClick={() => void loans.refetch()}>Retry</Btn>
  </Callout>;
  if (!loans.data.items.length) return <Callout>No serviced loans are assigned to this account.</Callout>;
  return <LoanWorkspace key={user.id} userId={user.id} loans={loans.data.items} />;
}

function LoanWorkspace({ userId, loans }: { userId: string; loans: PortalLoan[] }) {
  const [selected, setSelected] = useState(loans[0].id);
  const loan = loans.find(item => item.id === selected) ?? loans[0];
  return <main className={s.portal}>
    <header className={s.row}>
      <span className={s.eyebrow}>Loan servicing{loans.length > 1 && loan.closing_reference &&
        <span translate="no"> · {loan.closing_reference}</span>}</span>
      {loans.length > 1 ? <select className={s.selector} aria-label="Choose loan" value={loan.id}
        onChange={e => setSelected(e.target.value)}>
        {loans.map(item => <option key={item.id} value={item.id}>{loanOption(item)}</option>)}
      </select> : <strong>{loanLabel(loan)}</strong>}
    </header>
    <CustomerLoan key={loan.id} id={loan.id} userId={userId} />
  </main>;
}

const views = ["Schedule", "Payment history", "Documents", "Reminders"] as const;
type View = typeof views[number] | "report" | "submitted" | "instructions";

function CustomerLoan({ id, userId }: { id: string; userId: string }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const [view, setView] = useState<View>("Schedule");
  const [method, setMethod] = useState<TransferMethod>("wire");
  const [submitted, setSubmitted] = useState<WireReport>();
  const region = useRef<HTMLDivElement>(null);
  const queryKey = ["loan-portal-detail", userId, id];
  const detail = useQuery({
    queryKey, queryFn: ({ signal }) => api<PortalDetail>(loanPath(id), { signal }),
    retry: false, gcTime: 0, refetchInterval: 60_000,
  });
  const focusNext = useRef(false);
  function change(next: View) {
    focusNext.current = ["report", "instructions", "submitted"].includes(view) || ["report", "instructions"].includes(next);
    setView(next);
  }
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    region.current?.focus({ preventScroll: true });
    region.current?.scrollIntoView({ block: "start" });
  }, [view]);
  if (detail.isLoading) return <Loading>Loading your payment schedule…</Loading>;
  const loan = detail.data;
  if (detail.error || !loan || loan.id !== id) return <Callout tone="bad">
    {portalError(detail.error, "Couldn’t load this loan.")} <Btn onClick={() => void detail.refetch()}>Retry</Btn>
  </Callout>;
  const open = loan.reports.filter(needsReview);
  const report = loan.reports.find(item => item.id === submitted?.id) ?? submitted;
  return <div ref={region} tabIndex={-1} className={s.region}>
    {view === "instructions" ? <BankDirections loan={loan} userId={userId} onBack={() => change("Schedule")}
      onReport={value => { setMethod(value); change("report"); }} />
      : view === "report" ? <ReportWire loan={loan} userId={userId} initialMethod={method} onCancel={() => change("Schedule")}
      onSaved={result => {
        setSubmitted(result);
        change("submitted");
        void detail.refetch();
      }} />
      : view === "submitted" && report ? <>
        <header className={s.heading}>
          <div className={s.row}><h1>{report.transfer_method === "ach" ? "Bank ACH" : "Wire"} report submitted</h1><Status status={report.status} /></div>
          {report.status === "pending" && <p>Your report and attachment are with the servicing team. Your balance and schedule stay unchanged until the transfer is confirmed.</p>}
        </header>
        <div className={s.split}>
          <section className={s.card}>
            <h2>Reported transfer</h2>
            <WireDetails report={report} />
            <div className={s.actions}>
              <button className={s.primary} onClick={() => change("Schedule")}>Loan overview</button>
              <button className={s.secondary} onClick={() => change("Payment history")}>Payment history</button>
            </div>
          </section>
          <aside className={s.stack}><LoanSummary loan={loan} /><AchLocked /></aside>
        </div>
      </> : <>
        <header className={s.row}>
          <h1>Loan overview</h1>
          <div className={s.actions}>
            <a href="#loan-support" className={s.mobileSupport}>Support</a>
            <button type="button" className={s.textButton} onClick={() => void detail.refetch()} disabled={detail.isFetching}>
              <Icon name="refresh" size={15} />{detail.isFetching ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </header>
        <div className={s.split + " " + s.overview}>
          <div className={s.stack}>
            <section className={s.card}>
              <div className={s.row}>
                <h2 className={s.withIcon}><Icon name="dollar" size={19} />Bank transfer</h2>
                {loan.can_report ? <span className={s.tag} data-tone="ok">Manual reporting</span> : <span className={s.tag}>{loan.reporting_enabled === false ? "Reporting paused" : "Unavailable"}</span>}
              </div>
              <p className={s.muted}>{!loan.can_report
                ? "Reporting is unavailable on this loan. Contact servicing before sending a payment."
                : !loan.ach_available && !loan.wire_available
                ? "Contact servicing for bank details before you send money. Already sent a wire? Choose Pay now to report it with a PDF or image."
                : "Send " + (loan.ach_available ? (loan.wire_available ? "a wire or ACH transfer" : "an ACH transfer") : "a wire") + " through your bank. Choose Pay now to report a completed transfer with a PDF or image. We won’t debit your account."}</p>
              {loan.can_report && <div className={s.actions}>
                <button type="button" className={s.secondary} onClick={() => change("instructions")}>Transfer instructions</button>
                <button type="button" className={s.primary} onClick={() => { setMethod(loan.ach_available && !loan.wire_available ? "ach" : "wire"); change("report"); }}>Pay now <Icon name="arrowR" /></button>
              </div>}
              {!!open.length && <button className={s.reviewLink} onClick={() => change("Payment history")}>
                <Icon name="audit" /><span>{open.length === 1 ? <Status status={open[0].status} /> : open.length + " transfers in review"}</span>
                <strong>View reports</strong><Icon name="chevR" />
              </button>}
            </section>
            <nav className={s.tabs} aria-label="Loan views">
              {views.map(name => <button key={name} type="button" aria-pressed={view === name} onClick={() => change(name)}>{name}</button>)}
            </nav>
            {view === "Schedule" && <Schedule loan={loan} />}
            {view === "Payment history" && <History loan={loan} />}
            {view === "Documents" && <Documents loan={loan} />}
            {view === "Reminders" && <ReminderPreferences loan={loan}
              onSaved={preferences => cache.setQueryData<PortalDetail>(queryKey, old => old && ({ ...old, preferences }))} />}
          </div>
          <aside className={s.stack}>
            <LoanSummary loan={loan} />
            <AchLocked />
            <SupportLinks loan={loan} />
          </aside>
        </div>
      </>}
  </div>;
}
