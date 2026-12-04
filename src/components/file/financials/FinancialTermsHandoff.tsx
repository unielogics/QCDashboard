"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { Btn, Callout, CellChip } from "@/components/ds";
import { closingStatusLabel, useCoverageClosing, type CoverageClosing } from "@/hooks/useCoverageClosing";
import { money } from "@/lib/financialCockpit";
import { calendarDate, servicingHref } from "@/lib/loanServicing";
import { fileWorkspaceHref } from "@/lib/fileWorkspace";
import type { TermsOnFile } from "../UnderwritingFlow";
import styles from "./FinancialsOverview.module.css";

type Props = {
  profileId: string;
  intakeId: string;
  terms: TermsOnFile | null;
  termsLoading: boolean;
  termsError: boolean;
  onRetryTerms: () => void;
  dirty: boolean;
  onOpenStep: (step: "terms" | "close") => void;
};

export function FinancialTermsHandoff(props: Props) {
  const { terms, profileId } = props;
  const closing = useCoverageClosing(terms ? { profileId, kind: terms.kind, termSheetId: terms.id, version: terms.version } : null);
  if (!closing.canRead) return null;
  return <section className={styles.card} aria-label="Client terms and closing">
    <div className={styles.cardHead}>
      <h3>Client terms and closing</h3>
      {terms && <span className={styles.note}>Saved term sheet v{terms.version}</span>}
    </div>
    {props.termsError ? <Callout tone="bad">The saved client terms could not be loaded. <ActionIcon icon="refresh" label={"Retry"} onClick={props.onRetryTerms} /></Callout>
      : props.termsLoading ? <p className={styles.note} role="status">Loading the saved client terms.</p>
      : !terms ? <div className={styles.cardFoot}><p className={styles.note}>Set the loan amount, repayment terms, and debts to pay off before recording the client’s decision.</p>
        <Btn size="sm" onClick={() => props.onOpenStep("terms")}>Set client terms</Btn></div>
      : closing.isError ? <Callout tone="warn">The closing record for these terms could not be verified. <ActionIcon icon="refresh" label={"Retry"} onClick={() => void closing.refetch()} /></Callout>
      : !closing.data ? <p className={styles.note} role="status">Checking the saved decision and payoffs.</p>
      : <FinancialTermsReceipt terms={terms} record={closing.data} intakeId={props.intakeId} dirty={props.dirty} onOpenStep={props.onOpenStep} />}
  </section>;
}

export function FinancialTermsReceipt({ terms, record, intakeId, dirty, onOpenStep }: {
  terms: TermsOnFile; record: CoverageClosing; intakeId: string; dirty: boolean; onOpenStep: Props["onOpenStep"];
}) {
  const funded = record.status === "closed";
  const closingOpen = funded || record.status === "accepted" || record.status === "scheduled";
  const payment = terms.paymentAmount ?? terms.paymentMonthly;
  const principal = record.loan_principal != null ? Number(record.loan_principal) : terms.amount;
  const schedule = fileWorkspaceHref(intakeId, { tool: "forms", kind: "debt_schedule", view: "worksheet", debtId: funded ? record.debt_id ?? undefined : undefined });
  return <>
    <div className={styles.termsStatus}>
      <CellChip tone={closingOpen ? "ok" : record.status === "declined" ? "bad" : "mut"}>{closingStatusLabel[record.status]}</CellChip>
      {record.accepted_on && <span>Accepted {calendarDate(record.accepted_on)}</span>}
      {record.closing_date && <span>{funded ? "Funded" : "Closing"} {calendarDate(record.closing_date)}</span>}
    </div>
    <dl className={styles.termsFacts}>
      {principal != null && <div><dt>{funded ? "Funded principal" : "Loan principal"}</dt><dd>{money(principal, 2)}</dd></div>}
      {payment != null && <div><dt>{terms.paymentLabel || "Monthly debt service"}</dt><dd>{money(payment, 2)}</dd></div>}
      {terms.termMonths != null && <div><dt>Loan term</dt><dd>{terms.termMonths} months</dd></div>}
      {record.first_payment_date && <div><dt>First payment due</dt><dd>{calendarDate(record.first_payment_date)}</dd></div>}
    </dl>
    {record.payoffs.length > 0 && <details className={styles.termsPayoffs}>
      <summary>{funded ? "Debts paid at closing" : "Debts selected for payoff"} ({record.payoffs.length})</summary>
      <ul>{record.payoffs.map(row => <li key={row.debt_id}><span>{row.lender}</span><strong>{money(Number(row.amount), 2)}</strong></li>)}</ul>
    </details>}
    {dirty && <p className={styles.note}>The coverage plan has unsaved changes. This summary shows the saved term sheet.</p>}
    <div className={styles.cardFoot}>
      {funded && record.servicing_loan_id && <a className="btn btn-sm" href={servicingHref(record.servicing_loan_id)}>Open loan and payments</a>}
      <Btn size="sm" onClick={() => onOpenStep(closingOpen ? "close" : "terms")}>{closingOpen ? "Review closing" : record.status === "declined" ? "Review declined terms" : "Review client decision"}</Btn>
      <a className={styles.link} target="_blank" rel="noopener noreferrer" href={schedule}>{funded && record.debt_id ? "View funded debt entry" : "View business debt schedule"}</a>
    </div>
  </>;
}
