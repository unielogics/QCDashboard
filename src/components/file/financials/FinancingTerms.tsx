"use client";

import { useState } from "react";
import { Btn, CellChip } from "@/components/ds";
import { money, type Obligation } from "@/lib/financialCockpit";
import type { FinancingLoan, FinancingPlan } from "@/lib/financingPlan";
import type { FinancingProjection, ProjectedLoan } from "@/lib/financingProjection";
import { checkProgram, fundingDate, loanName, newLoanUccLabel, type ProgramOption } from "@/lib/financingModel";
import { addLoanBusinessDays, addLoanMonths } from "@/lib/loanDates";
import { STRUCTURE_LABELS } from "@/lib/loanSchedule";
import s from "./Financing.module.css";

type Props = {
  plan: FinancingPlan;
  loan: FinancingLoan;
  projection: FinancingProjection;
  programs: ProgramOption[];
  newUcc: boolean | null;
  debts: Obligation[];
  version?: number;
  details: boolean;
  locked: boolean;
  onEdit: (patch: Partial<FinancingLoan>) => void;
  onSelect: (id: string) => void;
  onInclude: (included: boolean) => void;
  onRemove: () => void;
  onReviewChanges?: () => void;
  onDetails: (details: boolean) => void;
  onStage?: () => void;
};

export function NumberField({ label, value, onChange, min = 0, max = 1e10, integer }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; integer?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  return <label className={s.field}>{label}
    <input type="number" inputMode={integer ? "numeric" : "decimal"} min={min} max={max} step={integer ? 1 : "any"}
      value={text ?? value} onFocus={e => e.target.select()} onBlur={() => setText(null)}
      onChange={e => { setText(e.target.value); onChange(Number(e.target.value)); }} />
  </label>;
}

function Options<T extends string>({ label, options, value, onChange }: {
  label: string; options: Record<T, string>; value: T; onChange: (value: T) => void;
}) {
  return <div className={s.field}>{label}<div className={s.segment} role="group" aria-label={label}>
    {(Object.keys(options) as T[]).map(key => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{options[key]}</button>)}
  </div></div>;
}

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter(key => key !== id) : [...list, id];
}

function Sources({ loan, result }: { loan: FinancingLoan; result: ProjectedLoan }) {
  return <div className={s.facts}>
    <div>Existing debt paid off ({loan.debt_ids.length})<strong>{money(result.payoffs)}</strong></div>
    {loan.takeout_id && <div>Earlier loan, net of reserve<strong>{money(result.takeout)}</strong></div>}
    <div>Origination fee<strong>{money(result.fee, 2)}</strong></div>
    <div>Closing costs<strong>{money(loan.closing_costs, 2)}</strong></div>
    <div>Reserve held<strong>{money(result.reserve, 2)}</strong></div>
    <div>Funds to the business<strong className={(result.funds ?? 0) < 0 ? s.bad : ""}>{money(result.funds, 2)}</strong></div>
    <div><b>Total loan amount</b><strong>{money(result.amount, 2)}</strong></div>
  </div>;
}

function Payments({ loan, result, plan }: { loan: FinancingLoan; result: ProjectedLoan; plan: FinancingPlan }) {
  const date = fundingDate(plan, loan);
  const first = loan.frequency === "monthly" ? addLoanMonths(date, 1) : addLoanBusinessDays(date, loan.frequency === "weekly" ? 5 : 1);
  const second = loan.io_months && loan.structure !== "interest_only" ? result.rows.find(row => row.month > loan.io_months) : null;
  return <div className={s.facts}>
    <div>First {loan.frequency} payment<strong>{money(result.rows[0]?.payment, 2)}</strong></div>
    {second && <div>From payment {second.period}<strong>{money(second.payment, 2)}</strong></div>}
    <div>Final payment<strong>{money(result.rows.at(-1)?.payment, 2)}</strong></div>
    <div>Funds<strong>{date || "Month " + loan.start_month}</strong></div>
    <div>Estimated first payment<strong>{first || "Date pending"}</strong></div>
    <div>Matures<strong>{addLoanMonths(date, loan.term_months) || "After " + loan.term_months + " mo"}</strong></div>
    <div>Total interest<strong>{money(result.interest, 2)}</strong></div>
    <div>Total repaid<strong>{money(result.total, 2)}</strong></div>
  </div>;
}

function Amortization({ result, date }: { result: ProjectedLoan; date: string }) {
  const [limit, setLimit] = useState(12);
  const rows = result.rows;
  const peak = rows.reduce((max, row) => Math.max(max, row.payment), 1);
  if (!rows.length) return <p>Complete the amount and repayment terms to calculate the schedule.</p>;
  const group = Math.max(1, Math.ceil(rows.length / 180));
  return <section className={s.card} aria-label="Amortization schedule">
    <div className={s.heading}><div><h3>Amortization schedule</h3><p>Principal in blue, interest in light blue. Includes principal due at maturity.</p></div>
      {rows.length > 12 && <Btn size="sm" onClick={() => setLimit(limit >= rows.length ? 12 : Math.min(rows.length, limit + 240))}>
        {limit >= rows.length ? "Show fewer" : limit + 240 >= rows.length ? "Show all " + rows.length + " payments" : "Show 240 more payments"}
      </Btn>}
    </div>
    <div className={s.chart} role="img" aria-label="Principal and interest by payment">
      {rows.filter((_, i) => (i + 1) % group === 0 || i === rows.length - 1).map(row =>
        <div key={row.period} title={"Payment " + row.period + " · " + money(row.payment, 2)} style={{ height: (row.payment / peak * 100) + "%" }}>
          <i style={{ height: (row.payment ? row.interest / row.payment * 100 : 0) + "%" }} />
        </div>)}
    </div>
    <div className={s.scroll}><table className={s.table} aria-label="Payment schedule">
      <thead><tr><th>No.</th><th>Month</th><th>Payment</th><th>Interest</th><th>Principal</th><th>Balance</th></tr></thead>
      <tbody>{rows.slice(0, limit).map(row => <tr key={row.period}>
        <th scope="row">{row.period}</th><td>{addLoanMonths(date, row.month).slice(0,7) || row.month}</td>
        <td>{money(row.payment,2)}</td><td>{money(row.interest,2)}</td><td>{money(row.principal,2)}</td><td>{money(row.balance,2)}</td>
      </tr>)}</tbody>
    </table></div>
    <p>Showing {Math.min(limit, rows.length)} of {rows.length} payments. This is the contractual schedule before any takeout.</p>
  </section>;
}

export function FinancingTerms(props: Props) {
  const { loan, plan, projection, debts, version, details, programs, onEdit } = props;
  const result = projection.loans[loan.id];
  const program = programs.find(p => p.key === loan.program_key);
  const fit = checkProgram(loan, projection, program);
  const other = plan.loans.filter(row => row.id !== loan.id);
  const peers = other.filter(row => row.stackable);
  const title = loanName(plan, loan);
  const field = (key: "amount" | "funds" | "fee_pct" | "reserve_pct" | "closing_costs" | "rate_pct" | "term_months" | "io_months" | "extra_monthly" | "start_month", label: string, max?: number) =>
    <NumberField label={label} value={loan[key]} min={key === "term_months" || key === "start_month" ? 1 : 0}
      integer={["term_months", "io_months", "start_month"].includes(key)} max={max} onChange={value => onEdit({ [key]: value })} />;
  const collateral = Array.from(new Set(["Blanket UCC lien", "Equipment", "Personal guarantee", "Real estate", ...loan.collateral]));
  return <>
    <section id="financing-terms" className={s.card} aria-label="Loan terms">
      <div className={s.heading}>
        <div><h3>Loan {title}</h3><p>{version ? "Saved terms v" + version : "Draft terms"} · {loan.included ? "In the plan, month " + loan.start_month : "Alternative on file"}</p></div>
        <div className={s.row}>
          <label className={s.check}><input type="checkbox" checked={loan.included} disabled={props.locked} onChange={e => props.onInclude(e.target.checked)} /> In the plan</label>
          <Btn size="sm" onClick={() => props.onDetails(!details)}>{details ? "Edit in refinance plan" : "Closing and schedule"}</Btn>
        </div>
      </div>
      <div className={s.segment} role="group" aria-label="Loan being edited">
        {plan.loans.map(item => <button key={item.id} type="button" aria-pressed={item.id === loan.id} onClick={() => props.onSelect(item.id)}>{loanName(plan, item)}</button>)}
      </div>
      <fieldset disabled={props.locked} className={s.editGrid}>
        <div className={s.stack}>
          {details ? <>
            <h4>Investment and closing costs</h4><Sources result={result} loan={loan} />
            <h4>Collateral</h4>
            {collateral.map(key => <label className={s.check} key={key}><input type="checkbox" checked={loan.collateral.includes(key)} onChange={() => onEdit({ collateral: toggle(loan.collateral, key) })} />{key}</label>)}
            <p>Saved with this loan’s terms. Confirm collateral in the underwriting file before closing.</p>
          </> : <>
            <div className={s.fields}>
              <label className={s.field}>Loan name<input maxLength={100} value={loan.name} onChange={e => onEdit({ name: e.target.value })} /></label>
              <label className={s.field}>Funder<input placeholder="Enter funder" maxLength={150} value={loan.funder} onChange={e => onEdit({ funder: e.target.value })} /></label>
              <label className={s.field}>Program<select value={loan.program_key ?? ""} disabled={!programs.length} onChange={e => onEdit({ program_key: e.target.value })}>
                {!loan.program_key && <option value="" disabled>Private terms · existing</option>}
                {loan.program_key && !program && <option disabled value={loan.program_key}>{loan.program_key} · unavailable</option>}
                {programs.map(row => <option key={row.key} value={row.key}>{row.name}</option>)}
              </select></label>
            </div>
            {!version && <p>Confirm the amount, rate and term with the lender. Starting values are estimates.</p>}
            <h4>Loan amount</h4>
            <Options label="How the amount is set" options={{ built: "Built from payoffs and funds", typed: "Typed amount" }} value={loan.amount_mode}
              onChange={amount_mode => onEdit({ amount_mode, ...(amount_mode === "typed" ? { amount: result.amount ?? loan.amount } : { funds: Math.max(0, result.funds ?? loan.funds) }) })} />
            <div className={s.fields}>
              {loan.amount_mode === "built" ? field("funds", "Funds to the business, $") : field("amount", "Loan amount, $")}
              {field("fee_pct", "Origination fee, %", 99)}{field("closing_costs", "Closing costs, $")}{field("reserve_pct", "Reserve held, % of payoffs", 100)}
            </div>
            <Options label="Fee basis" options={{ loan: "The loan amount", payoffs: "Payoffs and funds" }} value={loan.fee_basis} onChange={fee_basis => onEdit({ fee_basis })} />
          </>}
          <h4>{details ? "Amortization and principal payments" : "Rate, term and repayment"}</h4>
          <div className={s.fields}>
            {field("rate_pct", "Rate, % a year", 100)}{field("term_months", "Term, months", 480)}
            {loan.structure !== "interest_only" && field("io_months", "Interest-only months", loan.term_months)}
            {field("extra_monthly", "Extra principal a month, $")}
          </div>
          <Options label="Structure" options={STRUCTURE_LABELS} value={loan.structure} onChange={structure => onEdit({ structure, io_months: structure === "interest_only" ? 0 : loan.io_months })} />
          <Options label="Payment frequency" options={{ monthly: "Monthly", weekly: "Weekly", daily: "Daily" }} value={loan.frequency} onChange={frequency => onEdit({ frequency })} />
          {!details && <>
            <h4>Funding and takeout</h4>
            <div className={s.row}>
              {field("start_month", "Start month", 120)}
              <div className={s.segment} role="group" aria-label="Start month">
                {[1,4,7,13].map(month => <button key={month} type="button" aria-pressed={loan.start_month === month} onClick={() => onEdit({ start_month: month })}>Month {month}</button>)}
              </div>
            </div>
            <label className={s.field}>Takes out an earlier loan when it funds
              <select value={loan.takeout_id ?? ""} onChange={e => onEdit({ takeout_id: e.target.value || null })}>
                <option value="">None</option>
                {other.map(row => <option key={row.id} value={row.id} disabled={row.start_month >= loan.start_month || row.start_month + row.term_months <= loan.start_month}>{loanName(plan,row)} · month {row.start_month}</option>)}
              </select>
            </label>
            {other.length > 0 && <p>Choose a later start month to replace an earlier loan. Its remaining balance, less the reserve, is included in this loan.</p>}
            <h4>Stacking</h4>
            <Options label="Can run at the same time as another loan" value={loan.stackable ? "yes" : "no"} options={{ no: "No", yes: "Yes" }} onChange={choice => onEdit({ stackable: choice === "yes" })} />
            {loan.stackable && <>
              <p>{peers.length ? "Link compatible loans. Each link applies to both loans." : "Mark a second loan as stackable to link it here."}</p>
              {peers.map(row => <label className={s.check} key={row.id}><input type="checkbox" checked={loan.linked_ids.includes(row.id)} onChange={() => onEdit({ linked_ids: toggle(loan.linked_ids, row.id) })} />Link {loanName(plan,row)}</label>)}
            </>}
            <h4>Debts this loan pays off</h4>
            {!debts.length && <p>There are no confirmed debts on the schedule.</p>}
            {debts.map(row => {
              const owner = other.find(item => item.included && item.debt_ids.includes(row.id));
              return <label className={s.check} key={row.id}>
                <input type="checkbox" checked={loan.debt_ids.includes(row.id)} disabled={Boolean(owner && loan.included && !loan.debt_ids.includes(row.id))} onChange={() => onEdit({ debt_ids: toggle(loan.debt_ids, row.id) })} />
                {row.lender} {owner && <small>Assigned to {loanName(plan, owner)}</small>}<strong>{money(row.payoff ?? row.balance)}</strong>
              </label>;
            })}
            {loan.debt_ids.filter(id => !debts.some(row => row.id === id)).map(id => <label className={s.check} key={id}><input type="checkbox" checked onChange={() => onEdit({ debt_ids: toggle(loan.debt_ids, id) })} />Missing debt · untick to remove</label>)}
          </>}
        </div>
        <aside className={s.aside}>
          {!details && <><h4>Sources and uses</h4><Sources result={result} loan={loan} /></>}
          <h4>Scheduled payments</h4><Payments result={result} loan={loan} plan={plan} />
          <div className={s.heading}><h4>Against the program</h4><CellChip tone="mut">{fit.summary}</CellChip></div>
          <div className={s.row}>
            <CellChip tone={props.newUcc === null ? "mut" : "acc"}>{newLoanUccLabel(props.newUcc)}</CellChip>
            <span>Program setting</span>
          </div>
          {props.newUcc === false && loan.collateral.includes("Blanket UCC lien") &&
            <p className={s.warn}>The collateral includes a blanket UCC lien. Confirm whether a new filing is needed before closing.</p>}
          {fit.checks.map(row => <div key={row.label} className={s.row}><CellChip tone={row.met == null ? "mut" : row.met ? "ok" : "warn"}>{row.met == null ? "Review" : row.met ? "Met" : "Not met"}</CellChip>{row.label}</div>)}
          <p>{fit.checks.length ? "Illustrative terms check. Confirm pricing, eligibility and exceptions with the lender." : "Use the file’s program criteria to verify eligibility and any lender limits."}</p>
          {props.onStage && <><Btn size="sm" onClick={props.onStage}>Review in underwriting</Btn><p>Copy this loan’s principal, repayment terms and payoffs into the underwriting draft for review. Verify costs and collateral separately.</p></>}
        </aside>
      </fieldset>
      {!props.locked && <div className={s.heading}>
        <button type="button" className={s.remove} onClick={props.onRemove}>Remove loan from plan and alternatives</button>
        {props.onReviewChanges && <Btn size="sm" onClick={props.onReviewChanges}>Review plan changes</Btn>}
      </div>}
    </section>
    {details && <Amortization result={result} date={fundingDate(plan,loan)} />}
  </>;
}
