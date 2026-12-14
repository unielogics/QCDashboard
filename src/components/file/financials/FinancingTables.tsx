"use client";

import { useState } from "react";
import { Btn, CellChip } from "@/components/ds";
import { money, multiple, type Obligation } from "@/lib/financialCockpit";
import { letter, loanName } from "@/lib/financingModel";
import type { FinancingLoan, FinancingPlan, FinancingRecord } from "@/lib/financingPlan";
import type { FinancingProjection } from "@/lib/financingProjection";
import { initialDecision, nextDecisionLabel } from "@/lib/loanApprovals";
import { STRUCTURE_LABELS } from "@/lib/loanSchedule";
import { servicingHref } from "@/lib/loanServicing";
import { dayLabel } from "@/lib/debtToday";
import { formatLoanPaidDown, formatLoanPaidDownPct } from "@/lib/loanProgress";
import { BalanceDatesDrawer } from "./BalanceDatesDrawer";
import { BalanceEditDrawer } from "./BalanceEditDrawer";
import { ClosingPayoffDrawer } from "./ClosingPayoffDrawer";
import s from "./Financing.module.css";

export function LoanTable({ plan, record, projection, selectedId, onSelect, onInclude, onDecision, fit, overview, dirty }: {
  plan: FinancingPlan; record: FinancingRecord; projection: FinancingProjection; selectedId: string;
  onSelect: (id: string) => void; onInclude: (id: string, included: boolean) => void;
  onDecision: (id: string) => void; fit: Record<string, string>; overview: boolean; dirty: boolean;
}) {
  const rows = plan.loans;
  if (!rows.length) return <div className={s.empty}>Add a loan to compare private terms or a funding program. You can keep several alternatives here.</div>;
  const loanButton = (loan: FinancingLoan) => <button type="button" className={s.link} onClick={() => onSelect(loan.id)}>{loanName(plan, loan)}</button>;
  return <>
    {overview && <h4>Terms</h4>}
    <div className={s.scroll}><table aria-label="Loans on the file" className={s.table + " " + s.options}>
      <thead><tr><th>In plan</th><th>Loan</th><th>Amount</th><th>Rate and term</th><th>Payment</th><th>Pays off</th><th>Stacking</th><th>Lender</th></tr></thead>
      <tbody>{rows.map(loan => {
        const p = projection.loans[loan.id];
        const v = record.versions[loan.id];
        const lender = record.decisions[loan.id]?.lender ?? "pending";
        const prior = rows.findIndex(row => row.id === loan.takeout_id);
        const later = loan.io_months && loan.structure !== "interest_only" ? p.rows.find(row => row.month > loan.io_months) : null;
        return <tr key={loan.id} data-selected={loan.id === selectedId && !overview}>
          <td>{overview ? loan.included ? <CellChip tone="acc">Yes</CellChip> : "No" :
            <input aria-label={"Include " + loanName(plan, loan)} type="checkbox" checked={loan.included}
              onChange={e => onInclude(loan.id, e.target.checked)} />}</td>
          <th scope="row">{loanButton(loan)}<small>{loan.funder || "Funder pending"} · {v ? "terms v" + v : "draft"}{record.decisions[loan.id]?.closing === "funded" ? " · Funded" : ""}</small></th>
          <td>{money(p.amount)}<small>Month {loan.start_month}</small></td>
          <td>{loan.rate_pct}% · {loan.term_months} mo<small>{STRUCTURE_LABELS[loan.structure]}{loan.io_months ? " · " + loan.io_months + " mo IO" : ""}</small></td>
          <td>{money(p.rows[0]?.payment,2)}<small>{loan.frequency}{later ? " then " + money(later.payment,2) + " from #" + later.period : ""}</small></td>
          <td>{loan.debt_ids.length} {loan.debt_ids.length === 1 ? "debt" : "debts"}{prior >= 0 && " + " + letter(prior)}
            <small>{money(p.payoffs == null || p.takeout == null ? null : p.payoffs + p.takeout)}</small></td>
          <td>{!loan.stackable ? "Not stackable" : loan.linked_ids.length ? "Linked to " + rows.flatMap((row,index) => loan.linked_ids.includes(row.id) ? [letter(index)] : []).join(", ") : "Stackable, not linked"}</td>
          <td><button className={s.link} type="button" onClick={() => onDecision(loan.id)}>
            <CellChip tone={lender === "declined" ? "bad" : lender === "conditional" ? "warn" : lender === "approved" ? "ok" : "mut"}>{lender === "prequalified" ? "Pre-qualified" : lender[0].toUpperCase() + lender.slice(1)}</CellChip>
          </button></td>
        </tr>;
      })}</tbody>
    </table></div>
    {overview && <>
      <h4>Coverage and approval</h4>
      <div className={s.scroll}><table aria-label="Coverage and approval by loan" className={s.table}>
        <thead><tr><th>Loan</th><th>Program fit</th><th>Plan coverage at funding</th><th>Desk</th><th>Lender</th><th>Client</th><th>Closing</th><th>Next step</th></tr></thead>
        <tbody>{rows.map(loan => {
          const d = record.decisions[loan.id] ?? initialDecision;
          return <tr key={loan.id}><th scope="row">{loanButton(loan)}</th><td>{fit[loan.id]}</td>
            <td>{loan.included ? multiple(projection.phases.findLast(p => p.start <= loan.start_month)?.coverage) : "Outside plan"}</td>
            {[d.desk,d.lender,d.client,d.closing].map((status,i) => <td className={s.status} key={i}>{status}</td>)}
            <td><button type="button" className={s.link} onClick={() => onDecision(loan.id)}>{dirty || !record.versions[loan.id] ? "Review draft" : nextDecisionLabel(d, loan.included)}</button></td></tr>;
        })}</tbody>
      </table></div>
    </>}
  </>;
}

export function ServicingTable({ record }: { record: FinancingRecord }) {
  return record.servicing?.length ? <section className={s.card}>
    <div><h3>Funded loans on this file</h3><p>Open a loan to review its balance, payments and servicing history.</p></div>
    <div className={s.scroll}><table className={s.table} aria-label="Funded loans">
      <thead><tr><th>Loan</th><th>Funded</th><th>Original principal</th><th>Status</th><th>Servicing</th></tr></thead>
      <tbody>{record.servicing.map(loan => <tr key={loan.id}>
        <th scope="row">{loan.name}<small>{loan.id.slice(-8)}</small></th><td>{dayLabel(loan.closed_on) || "—"}</td>
        <td>{money(loan.principal,2)}</td><td className={s.status}>{loan.status.replaceAll("_"," ")}</td>
        <td><a className={s.link} href={servicingHref(loan.id)}>Loan and payments</a></td></tr>)}</tbody>
    </table></div>
  </section> : null;
}

export function AssignmentTable({ plan, record, selected, debts, profileId, onChange, onSchedule, onPrint, onRefresh }: {
  plan: FinancingPlan; record: FinancingRecord; selected?: FinancingLoan; debts: Obligation[]; profileId: string;
  onChange: (plan: FinancingPlan) => void; onSchedule: () => void; onPrint: () => void; onRefresh: () => void;
}) {
  const [balance, setBalance] = useState<Obligation | null>(null);
  const [payoff, setPayoff] = useState<Obligation | null>(null);
  const [dates, setDates] = useState(false);
  const included = plan.loans.filter(loan => loan.included);
  const editableLoans = included.filter(loan => record.decisions[loan.id]?.closing !== "funded");
  const target = editableLoans.find(loan => loan.id === selected?.id) ?? editableLoans[0];
  const owner = (id: string) => included.find(loan => loan.debt_ids.includes(id));
  function assign(ids: string[], next?: string) {
    onChange({ ...plan, loans: plan.loans.map(loan => !editableLoans.includes(loan) ? loan : {
      ...loan, debt_ids: [...loan.debt_ids.filter(id => !ids.includes(id)), ...(loan.id === next ? ids : [])],
    }) });
  }
  return <section className={s.card} aria-label="Debts on the schedule">
    <div className={s.heading}>
      <div><h3>Debts on the schedule</h3><p>{target ? "New ticks go to " + loanName(plan, target) + ". Change the paying loan in the last column." : "Include a loan to assign payoffs."} Edit a balance or payoff to update the file’s debt schedule.</p></div>
      <div className={s.row}>
        <Btn size="sm" disabled={!target || !debts.some(row => !owner(row.id))} onClick={() => assign(debts.filter(row => !owner(row.id)).map(row => row.id), target?.id)}>Tick all</Btn>
        <Btn size="sm" disabled={!editableLoans.some(row => row.debt_ids.length)} onClick={() => assign(debts.map(row => row.id))}>Untick all</Btn>
        <Btn size="sm" onClick={onSchedule}>Edit debt schedule</Btn>
        {debts.some(row => row.kind === "row") && <Btn size="sm" onClick={() => setDates(true)}>Balance dates</Btn>}
        {!!debts.length && <Btn size="sm" onClick={onPrint}>Print debt schedule</Btn>}
      </div>
    </div>
    {debts.length ? <div className={s.scroll}><table className={s.table + " " + s.debts} aria-label="Debt schedule">
      <thead><tr><th>Pay off</th><th>Lender</th><th>Origination</th><th>Per month</th><th>Balance</th><th>Payoff</th><th>Paid down</th><th>In debt service</th><th>Paid off by</th></tr></thead>
      <tbody>{debts.map(debt => {
        const assigned = owner(debt.id);
        const fixed = assigned && !editableLoans.includes(assigned);
        const editable = debt.kind === "row";
        return <tr key={debt.id}>
          <td><input type="checkbox" checked={!!assigned} aria-label={"Pay off " + debt.lender} disabled={!target || fixed} onChange={e => assign([debt.id], e.target.checked ? target?.id : undefined)} /></td>
          <th scope="row">{debt.lender}<small>{debt.is_mca ? "Advance" : debt.category?.replaceAll("_", " ")} {debt.cadence}</small></th>
          <td>{dayLabel(debt.originated_on) || "—"}</td><td>{money(debt.monthly)}</td>
          <td>{editable ? <button type="button" className={s.link} onClick={() => setBalance(debt)}>{money(debt.balance)}</button> : money(debt.balance)}
            <small>{dayLabel(debt.balance_as_of)}</small></td>
          <td>{editable ? <button type="button" className={s.link} onClick={() => setPayoff(debt)}>{debt.payoff == null ? "Set payoff" : money(debt.payoff)}</button> : money(debt.payoff)}
            {debt.payoff_requires_review && <small className={s.bad}>Review payoff</small>}</td>
          <td>{debt.paid_down_pct === undefined ? formatLoanPaidDown(debt.original_amount,debt.balance) : formatLoanPaidDownPct(debt.paid_down_pct)}</td>
          <td>{debt.in_debt_service ? "Yes" : "No"}</td>
          <td><select aria-label={"Paid off by for " + debt.lender} disabled={!target || fixed} value={assigned?.id ?? ""} onChange={e => assign([debt.id], e.target.value)}>
            <option value="">Stays</option>
            {included.map(item => <option disabled={!editableLoans.includes(item)} key={item.id} value={item.id}>{loanName(plan,item)} · month {item.start_month}</option>)}
          </select></td>
        </tr>;
      })}</tbody>
    </table></div> : <div className={s.empty}>No confirmed obligations. Open the debt schedule to enter or review debts.</div>}
    {dates && <BalanceDatesDrawer open profileId={profileId} onClose={() => setDates(false)} onSaved={onRefresh} />}
    {balance && <BalanceEditDrawer open profileId={profileId} obligation={balance} onClose={() => setBalance(null)} onSaved={onRefresh} onOpenSchedule={onSchedule} />}
    {payoff && <ClosingPayoffDrawer open profileId={profileId} obligation={payoff} onClose={() => setPayoff(null)} onSaved={onRefresh} onOpenSchedule={onSchedule} />}
  </section>;
}
