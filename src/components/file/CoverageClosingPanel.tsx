"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, IconBtn, Input } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { OfferDeliveryHistory } from "@/components/communications/OfferDeliveryHistory";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { money } from "@/lib/financialCockpit";
import { calendarDate, servicingHref } from "@/lib/loanServicing";
import { Role } from "@/lib/enums.generated";
import { useFileWorkspace } from "./FileWorkspaceContext";
import styles from "./CoverageClosingPanel.module.css";

type TermsKind = "application_term_sheet" | "production_term_sheet";
type ClosingStatus = "awaiting_decision" | "accepted" | "declined" | "scheduled" | "closed" | "superseded";
type Closing = {
  profile_id: string;
  kind: TermsKind;
  term_sheet_id: string;
  term_sheet_version: number;
  status: ClosingStatus;
  revision: number;
  as_of: string;
  accepted_on: string | null;
  closing_date: string | null;
  first_payment_date: string | null;
  contracted_first_payment_date?: string | null;
  creditor_name: string | null;
  loan_principal: string | null;
  servicing_loan_id: string | null;
  payoffs: { debt_id: string; lender: string; amount: string | number }[];
  blockers: string[];
  funding_blockers: string[];
};
type Identity = { profileId: string; kind: TermsKind; termSheetId: string; version: number };
type Props = Identity & { canEdit: boolean; disabled?: boolean; showDecision?: boolean; active?: boolean; onSaved?: () => Promise<unknown> | void };
type Write = { action: "schedule"; closing_date: string; first_payment_date: string }
  | { action: "close"; confirm_funding: true; reference: string; creditor_name: string };
const statusLabels: Record<ClosingStatus, string> = {
  awaiting_decision: "Awaiting client response", accepted: "Accepted", declined: "Declined",
  scheduled: "Closing scheduled", closed: "Funded", superseded: "Superseded",
};

function requireSameTerms(data: Closing, ref: Identity) {
  if (data?.profile_id !== ref.profileId || data.kind !== ref.kind || data.term_sheet_id !== ref.termSheetId || data.term_sheet_version !== ref.version) {
    throw new Error("The saved terms version changed. Reopen the current term sheet.");
  }
  return data;
}

function ClosingActions({ record, write, disabled }: {
  record: Closing; write: (body: Write) => void; disabled: boolean;
}) {
  const [closingDate, setClosingDate] = useState(record.closing_date ?? "");
  const [firstPayment, setFirstPayment] = useState(record.contracted_first_payment_date ?? record.first_payment_date ?? "");
  const [creditor, setCreditor] = useState(record.creditor_name ?? "");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const scheduled = record.status === "scheduled";
  const datesChanged = closingDate !== record.closing_date || firstPayment !== record.first_payment_date;
  const beforeAcceptance = Boolean(closingDate && record.accepted_on && closingDate < record.accepted_on);
  const datesValid = Boolean(closingDate && firstPayment && firstPayment > closingDate && !beforeAcceptance);
  const hasArrived = Boolean(record.closing_date && record.closing_date <= record.as_of);
  const locked = disabled || record.blockers.length > 0;
  const fundingLocked = locked || !hasArrived || datesChanged || record.funding_blockers.length > 0;
  return <>
    <fieldset className={styles.fieldset} disabled={locked}>
      <legend>Closing and repayment dates</legend>
      <div className={styles.fields}>
        <label>Closing date<Input type="date" min={record.accepted_on ?? undefined} value={closingDate} onChange={event => setClosingDate(event.target.value)} /></label>
        <label>First payment due<Input type="date" value={firstPayment} readOnly={Boolean(record.contracted_first_payment_date)} onChange={event => setFirstPayment(event.target.value)} /></label>
      </div>
      {record.contracted_first_payment_date && <p>The accepted term sheet sets the first payment date.</p>}
      {beforeAcceptance && <p role="alert">Closing must be on or after acceptance on {calendarDate(record.accepted_on)}.</p>}
      {closingDate && firstPayment && firstPayment <= closingDate && <p role="alert">The first payment must fall after closing.</p>}
      <Btn type="button" size="sm" disabled={!datesChanged || !datesValid || locked} onClick={() => write({ action: "schedule", closing_date: closingDate, first_payment_date: firstPayment })}>{scheduled ? "Update closing dates" : "Schedule closing"}</Btn>
    </fieldset>
    {scheduled ? <fieldset className={styles.fieldset} disabled={fundingLocked}>
      <legend>Record funded closing</legend>
      {record.funding_blockers.length > 0 && <Callout tone="warn"><ul className={styles.blockers}>{record.funding_blockers.map(message => <li key={message}>{message}</li>)}</ul></Callout>}
      {!hasArrived ? <p>Funding can be recorded on {calendarDate(record.closing_date)}.</p> : datesChanged ? <p>Save the revised dates before recording funding.</p> : null}
      <div className={styles.fields}>
        <label>Creditor for the new loan<Input value={creditor} maxLength={180} readOnly={Boolean(record.creditor_name)} onChange={event => setCreditor(event.target.value)} /></label>
        <label>Funding or settlement reference<Input value={reference} maxLength={160} onChange={event => setReference(event.target.value)} /></label>
      </div>
      <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>{record.payoffs.length ? "I verified the loan was funded and every payoff listed above was paid at closing." : "I verified the loan was funded."}</span></label>
      <Btn type="button" variant="pri" disabled={fundingLocked || !creditor.trim() || !confirmed || !reference.trim()} onClick={() => write({ action: "close", confirm_funding: true, creditor_name: creditor.trim(), reference: reference.trim() })}>Record funding and activate loan</Btn>
    </fieldset> : null}
  </>;
}

export function CoverageClosingPanel(props: Props) {
  const staff = useCurrentUser();
  const role = staff.data?.role;
  if (!staff.authScope || (role !== Role.SUPER_ADMIN && role !== Role.LOAN_EXEC)) return null;
  return <ClosingRecord key={staff.authScope} {...props} scope={staff.authScope} />;
}

function ClosingRecord(props: Props & { scope: string }) {
  const { profileId, kind, termSheetId, version, canEdit, disabled, showDecision = true } = props;
  const api = useAuthedApi();
  const client = useQueryClient();
  const workspace = useFileWorkspace();
  const key = ["coverage-closing", profileId, kind, termSheetId, version, props.scope];
  const path = `/application-profiles/${encodeURIComponent(profileId)}/coverage-closing`;
  const [showHistory, setShowHistory] = useState(false);
  const query = useQuery({
    queryKey: key, retry: false, enabled: props.active !== false,
    queryFn: async ({ signal }) => requireSameTerms(await api<Closing>(path + "?" + new URLSearchParams({ kind, term_sheet_id: termSheetId }), { signal }), props),
  });
  const mutation = useMutation({
    mutationFn: async ({ revision, input }: { revision: number; input: Write }) => {
      const { action, ...data } = input;
      return requireSameTerms(await api<Closing>(path + "/" + action, {
        method: action === "schedule" ? "PUT" : "POST",
        body: JSON.stringify({ kind, term_sheet_id: termSheetId, expected_revision: revision, ...data }),
      }), props);
    },
    onSuccess: async record => {
      client.setQueryData(key, record);
      workspace?.saved();
      await Promise.allSettled([
        ...["coverage-closing", "application-underwriting", "financial-cockpit", "financial-workspace-summary", "debt-schedule-review", "closing-stipulations", "application-profile"].map(name => client.invalidateQueries({ queryKey: [name, profileId] })),
        client.invalidateQueries({ queryKey: ["servicing-portfolio"] }),
        Promise.resolve().then(() => props.onSaved?.()),
      ]);
    },
    onError: () => { void client.invalidateQueries({ queryKey: key }); },
  });
  const record = query.data;
  const writable = canEdit && !disabled && !query.isError;
  const open = record?.status === "accepted" || record?.status === "scheduled";
  const locked = !writable || query.isFetching || mutation.isPending;
  const write = (input: Write) => {
    if (!record || locked || !open || record.blockers.length) return;
    if (input.action === "close" && record.funding_blockers.length) return;
    mutation.mutate({ revision: record.revision, input });
  };
  return <section className={styles.panel} aria-label="Coverage plan and closing">
    <header className={styles.heading}><div><span className="lbl">Term sheet v{version}</span><h3>Coverage plan and closing</h3></div>
      {record && <div className={styles.status}><CellChip tone={record.status === "closed" || open ? "ok" : record.status === "declined" ? "bad" : "mut"}>{statusLabels[record.status]}</CellChip>
        <IconBtn type="button" aria-label="Refresh closing status" disabled={query.isFetching || mutation.isPending} onClick={() => void query.refetch()}><Icon name="refresh" size={15} /></IconBtn></div>}
    </header>
    {query.isLoading ? <p role="status">Loading closing details…</p> : null}
    {query.isError ? <Callout tone="bad"><span role="alert">{query.error.message}</span> <Btn size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh closing details</Btn></Callout> : null}
    {mutation.isError && record?.status !== "closed" ? <Callout tone="bad"><span role="alert">{mutation.error.message}</span></Callout> : null}
    {record && <>
      {record.status === "awaiting_decision" ? <p>Acceptance opens closing scheduling. The client can answer the delivered terms, or you can decide on the saved version yourself without sending it.</p> : null}
      {record.status === "declined" ? <p>This term sheet was declined. Save revised terms for a new decision.</p> : null}
      {record.status === "superseded" ? <p>A newer version replaced this term sheet. Open the current terms to continue.</p> : null}
      {(open || record.status === "closed") && record.loan_principal != null && <div>
        <h4>{record.status === "closed" ? "Funded principal" : "New loan principal"}</h4>
        <strong>{money(Number(record.loan_principal), 2)}</strong>{record.creditor_name && <span> · {record.creditor_name}</span>}
      </div>}
      {record.payoffs.length ? <div><h4>{record.status === "closed" ? "Debts paid at closing" : "Debts selected for payoff"}</h4>
        <ul className={styles.payoffs}>{record.payoffs.map(row => <li key={row.debt_id}><span>{row.lender}</span><strong>{money(Number(row.amount), 2)}</strong></li>)}</ul>
      </div> : open || record.status === "closed" ? <p>This coverage plan has no selected payoffs.</p> : null}
      {record.blockers.length > 0 && record.status !== "closed" ? <Callout tone="warn"><ul className={styles.blockers}>{record.blockers.map(message => <li key={message}>{message}</li>)}</ul></Callout> : null}
      {showDecision && record.status === "awaiting_decision" ? <div><Btn size="sm" onClick={() => setShowHistory(value => !value)}>{showHistory ? "Hide delivery and decision" : "Review delivery or record the decision"}</Btn>
        {showHistory ? <OfferDeliveryHistory profileId={profileId} terms={{ kind, id: termSheetId, version }} expanded responseActions deskDecision canRecordResponse={writable} /> : null}</div> : null}
      {record.closing_date && (!open || !canEdit) ? <p>Closing {calendarDate(record.closing_date)} · First payment {calendarDate(record.first_payment_date)}</p> : null}
      {open && canEdit ? <>
        {disabled ? <p>Finish reviewing or saving the working terms before changing the closing record.</p> : null}
        <ClosingActions key={`${termSheetId}-${record.status}-${record.revision}`} record={record} write={write} disabled={locked} />
      </> : null}
      {record.status === "closed" && <div><p>The business debt schedule now includes the funded loan.</p>
        {record.servicing_loan_id && <a className="btn pri" href={servicingHref(record.servicing_loan_id)}>Open active loan</a>}</div>}
    </>}
  </section>;
}
