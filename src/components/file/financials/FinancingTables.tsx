"use client";

import { useRef, useState, type ReactNode } from "react";
import { Btn, CellChip } from "@/components/ds";
import { useUccTracking } from "../UccTracking";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { money, multiple, type Obligation } from "@/lib/financialCockpit";
import { letter, loanName } from "@/lib/financingModel";
import type { FinancingLoan, FinancingPlan, FinancingRecord } from "@/lib/financingPlan";
import { payoffSelection, type FinancingProjection } from "@/lib/financingProjection";
import { initialDecision, nextDecisionLabel } from "@/lib/loanApprovals";
import { STRUCTURE_LABELS } from "@/lib/loanSchedule";
import { servicingHref } from "@/lib/loanServicing";
import { dayLabel } from "@/lib/debtToday";
import { formatLoanPaidDown, formatLoanPaidDownPct } from "@/lib/loanProgress";
import { PayoffPreview } from "./PayoffPreview";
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
  if (!rows.length) return <div className={s.empty}>Select debts to preview a new loan, or use Add loan to start with a published program.</div>;
  const loanButton = (loan: FinancingLoan) => <button type="button" className={s.link} onClick={() => onSelect(loan.id)}>{loanName(plan, loan)}</button>;
  return <>
    {overview && <h4>Terms</h4>}
    <div className={s.scroll + " " + s.loanScroll}><table aria-label="Loans on the file" className={s.table + " " + s.options}>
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

function PayoffBuilder({ staged, createLoan, baseline, usd, annual, alternative, onClear }: {
  staged: Obligation[]; createLoan: ReactNode; baseline: number | null; usd: boolean; annual: number | null; alternative: boolean; onClear: () => void;
}) {
  const { total, review, monthly } = payoffSelection(staged);
  const share = monthly != null && baseline != null && baseline > 0 && monthly <= baseline ? monthly / baseline * 100 : null;
  return <div id="payoff-builder" tabIndex={-1} className={s.payoffBuilder} role="group" aria-label="New loan from selected debts">
    <div className={s.selection} aria-live="polite" aria-atomic="true">
      <div><span>Payoff total</span><strong>{money(usd ? total : null, 2)}</strong>
        {review ? <small className={s.bad}>{review} {review === 1 ? "payoff needs" : "payoffs need"} review</small> : <small>Before funds and fees</small>}</div>
      <div><span>Payments to replace</span><strong>{money(usd ? monthly : null, 2)}<span> / mo</span></strong>
        <small>{!usd ? "Confirm a USD schedule" : share != null ? Math.round(share) + "% of debt service" : monthly == null ? "Confirm payments" : "Before the new payment"}</small></div>
    </div>
    {usd && <PayoffPreview staged={staged} baseline={baseline} replaced={monthly} annual={annual} needsReview={review > 0} />}
    <div className={s.builder}>
      {alternative && <p>A new loan will start as an alternative to the included loans.</p>}
      {createLoan}
      <Btn size="sm" onClick={onClear}>Clear payoffs</Btn>
    </div>
  </div>;
}

const NEW_LOAN = "new";

export function AssignmentTable({ plan, record, debts, working, profileId, onChange, onSchedule, onPrint, onRefresh,
  staged, onStage, createLoan, baseline, usd, annual, children }: {
  plan: FinancingPlan; record: FinancingRecord; annual: number | null; debts: Obligation[]; profileId: string;
  working?: boolean;
  children: ReactNode;
  staged: Obligation[]; onStage: (ids: string[]) => void; createLoan: ReactNode; baseline: number | null; usd: boolean;
  onChange: (plan: FinancingPlan) => void; onSchedule: () => void; onPrint: () => void; onRefresh: () => void;
}) {
  const tracking = useUccTracking(profileId, "plan:" + record.revision, debts.length > 0);
  const [balance, setBalance] = useState<Obligation | null>(null);
  const [payoff, setPayoff] = useState<Obligation | null>(null);
  const [dates, setDates] = useState(false);
  const [showLoans, setShowLoans] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const included = plan.loans.filter(loan => loan.included);
  const editableLoans = included.filter(loan => record.decisions[loan.id]?.closing !== "funded");
  // Opening another loan's terms must never redirect the next payoff.
  const [destination, setDestination] = useState(NEW_LOAN);
  const target = staged.length ? undefined : editableLoans.find(loan => loan.id === destination);
  const owner = (id: string) => included.find(loan => loan.debt_ids.includes(id));
  const pending = staged.map(row => row.id);
  const preview = pending.length > 0 && !showLoans;
  const available = debts.filter(row => !owner(row.id) && !pending.includes(row.id)).map(row => row.id);
  function showPreview(focus = false) {
    setShowLoans(false);
    if (panel.current) panel.current.scrollTop = 0;
    requestAnimationFrame(() => {
      if (focus) {
        document.getElementById("payoff-builder")?.focus({ preventScroll: true });
        panel.current?.scrollIntoView({ block: "start" });
        return;
      }
      // Reveal the figures only if they fell outside the visible area. Keep
      // keyboard focus and the schedule's own scroll position on the debt.
      const results = document.getElementById("payoff-outcomes")?.getBoundingClientRect();
      const schedule = document.getElementById("financing-debts");
      if (results && schedule && (results.top < 68 || (results.bottom > window.innerHeight - 110 && schedule.getBoundingClientRect().top > 100))) {
        schedule.scrollIntoView({ block: "start" });
      }
    });
  }
  function assign(ids: string[], next?: string) {
    showPreview();
    if (next === NEW_LOAN) {
      setDestination(NEW_LOAN);
      onStage([...pending, ...ids]);
      return;
    }
    if (!next && ids.every(id => pending.includes(id))) {
      onStage(pending.filter(id => !ids.includes(id)));
      return;
    }
    onChange({ ...plan, loans: plan.loans.map(loan => !editableLoans.includes(loan) ? loan : {
      ...loan, debt_ids: [...loan.debt_ids.filter(id => !ids.includes(id)), ...(loan.id === next ? ids : [])],
    }) });
  }
  return <section id="financing-debts" className={s.schedule} aria-label="Debts on the schedule">
    <div className={s.card + " " + s.scheduleList}>
      <div className={s.scheduleHeading}>
        <div><h3>Debts on the schedule</h3><p>{target ? "Select debts to assign them to " + loanName(plan, target) + "." : "Tick debts to pay off with a new loan."} <button type="button" className={s.link} onClick={onSchedule}>Edit schedule or mark already paid off</button></p></div>
        <PageActionMenu label="Debt schedule actions" items={[
          { label: "Tick all", disabled: !available.length, onSelect: () => assign(available, target?.id ?? NEW_LOAN) },
          { label: "Untick all", disabled: !pending.length && !editableLoans.some(row => row.debt_ids.length),
            onSelect: () => pending.length ? onStage([]) : assign(debts.map(row => row.id)) },
          { label: "Edit debt schedule", onSelect: onSchedule },
          { label: "Balance dates", disabled: working || !debts.some(row => row.kind === "row"), onSelect: () => setDates(true) },
          { label: "Print debt schedule", disabled: !debts.length, onSelect: onPrint },
        ]} />
      </div>
      {!!editableLoans.length && !!debts.length && <label className={s.destination}>Assign new ticks to
        <select value={target?.id ?? NEW_LOAN} onChange={e => {
          const choice = e.target.value;
          if (pending.length && choice !== NEW_LOAN) assign(pending, choice);
          setDestination(choice);
        }}>
          <option value={NEW_LOAN}>New loan</option>
          {editableLoans.map(loan => <option key={loan.id} value={loan.id}>{loanName(plan, loan)}</option>)}
        </select>
        {!!pending.length && <small>Choosing an existing loan assigns the selected debts to it.</small>}
      </label>}
      {debts.length ? <div className={s.scroll + " " + s.debtScroll}><table className={s.table + " " + s.debts} aria-label="Debt schedule">
        <thead><tr><th>Pay off</th><th>Lender</th><th>Per month</th><th>Balance</th><th>Payoff</th><th>Paid off by</th></tr></thead>
        <tbody>{debts.map(debt => {
          const assigned = owner(debt.id);
          const fixed = assigned && !editableLoans.includes(assigned);
          const editable = debt.kind === "row";
          const building = pending.includes(debt.id);
          const inputId = "financing-payoff-" + debt.id;
          return <tr key={debt.id} data-selected={building || !!assigned} onClick={event => {
            // Delegate to the native checkbox so funded and disabled rows stay locked.
            if ((event.target as Element).closest("button, a, input, label, select, option")) return;
            event.currentTarget.querySelector<HTMLInputElement>('input[type="checkbox"]:enabled')?.click();
          }}>
            <td><input id={inputId} type="checkbox" checked={!!assigned || building} aria-label={"Pay off " + debt.lender} disabled={fixed}
              onChange={e => assign([debt.id], e.target.checked ? target?.id ?? NEW_LOAN : undefined)} /></td>
            <th scope="row"><label htmlFor={inputId}>{debt.lender}
              <small>{debt.is_mca ? "Advance" : debt.category?.replaceAll("_", " ")} {debt.cadence}</small>
              <small>Orig. {dayLabel(debt.originated_on) || "—"}</small>
            </label>
            {tracking.debtButton(debt.id)}
            </th>
            <td>{money(debt.monthly)}<small>{debt.in_debt_service ? "In debt service" : "Excluded from debt service"}</small></td>
            <td>{editable ? <button type="button" className={s.link} onClick={working ? onSchedule : () => setBalance(debt)}>{money(debt.balance)}</button> : money(debt.balance)}
              <small>{dayLabel(debt.balance_as_of)}</small>
              <small>{debt.paid_down_pct === undefined ? formatLoanPaidDown(debt.original_amount,debt.balance) : formatLoanPaidDownPct(debt.paid_down_pct)} paid down</small></td>
            <td>{editable ? <button type="button" className={s.link} onClick={working ? onSchedule : () => setPayoff(debt)}>{debt.payoff == null ? "Set payoff" : money(debt.payoff)}</button> : money(debt.payoff)}
              {debt.payoff_requires_review && <small className={s.bad}>Review payoff</small>}</td>
            <td><select aria-label={"Paid off by for " + debt.lender} disabled={fixed} value={building ? NEW_LOAN : assigned?.id ?? ""} onChange={e => assign([debt.id], e.target.value)}>
              <option value="">Stays</option>
              {!assigned && <option value={NEW_LOAN}>New loan</option>}
              {included.map(item => <option disabled={!editableLoans.includes(item)} key={item.id} value={item.id}>{loanName(plan,item)} · month {item.start_month}</option>)}
            </select>
              {building && <button type="button" className={s.link} onClick={() => showPreview(true)}>Preview loan</button>}
            </td>
          </tr>;
        })}</tbody>
      </table></div> : <div className={s.empty}>No confirmed obligations. Open the debt schedule to enter or review debts.</div>}
    </div>
    <div ref={panel} className={s.card + " " + s.sidePanel}>
      {!!pending.length && <div className={s.panelHeading}>
        <CellChip tone="acc">{pending.length} {pending.length === 1 ? "debt" : "debts"} selected</CellChip>
        <button type="button" className={s.link} onClick={() => preview ? setShowLoans(true) : showPreview()}>
          {preview ? "View financing" : "Back to preview"}
        </button>
      </div>}
      {!preview && children}
      {!!pending.length && <div hidden={!preview}>
        <PayoffBuilder staged={staged} baseline={baseline} annual={annual} usd={usd} alternative={!!included.length}
          createLoan={createLoan} onClear={() => onStage([])} />
      </div>}
    </div>
    {tracking.editor}
    {!working && dates && <BalanceDatesDrawer open profileId={profileId} onClose={() => setDates(false)} onSaved={onRefresh} />}
    {!working && balance && <BalanceEditDrawer open profileId={profileId} obligation={balance} onClose={() => setBalance(null)} onSaved={onRefresh} onOpenSchedule={onSchedule} />}
    {!working && payoff && <ClosingPayoffDrawer open profileId={profileId} obligation={payoff} onClose={() => setPayoff(null)} onSaved={onRefresh} onOpenSchedule={onSchedule} />}
  </section>;
}
