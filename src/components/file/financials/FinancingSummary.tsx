import { useState } from "react";
import { Btn } from "@/components/ds";
import { money, multiple, type Obligation } from "@/lib/financialCockpit";
import { loanName, plannedUccCount, updateFinancingLoan } from "@/lib/financingModel";
import type { FinancingPlan, FinancingRecord } from "@/lib/financingPlan";
import { projectFinancing, type FinancingProjection } from "@/lib/financingProjection";
import { NumberField } from "./FinancingTerms";
import s from "./Financing.module.css";

type Props = {
  plan: FinancingPlan;
  projection: FinancingProjection;
  debts: Obligation[];
  annual: number | null;
  onChange: (plan: FinancingPlan) => void;
};

export function FinancingSummary({ plan, projection, debts, annual, onChange, earnings, filingSettings, decisions }: Props & {
  decisions: FinancingRecord["decisions"];
  filingSettings: FinancingRecord["new_loan_ucc_by_program"];
  earnings: Record<FinancingPlan["basis"], number | null>;
}) {
  const included = plan.loans.filter(loan => loan.included);
  const { planned, unset, active } = plannedUccCount(plan.loans, filingSettings, decisions);
  const count = debts.filter(debt => included.some(loan => loan.debt_ids.includes(debt.id))).length;
  const last = projection.phases.at(-1) ?? projection.today;
  const reference = [projection.today, ...projection.phases.slice(0,-1)];
  const cells = [
    { label: "Debt service a month", key: "service" },
    { label: "Cash freed a month", key: "freed" },
    { label: "Coverage", key: "coverage" },
    { label: plan.income_override == null ? "Yearly shortfall on documented earnings" : "Yearly shortfall on staff override", key: "shortfall" },
  ] as const;
  return <section className={s.summary} aria-label="Plan at a glance">
    <div className={s.cells}>
      <div><span>Loans in the coverage plan</span>
        <strong>{included.map(item => loanName(plan,item)).join(" + ") || "No loans selected"}</strong>
        {active > 0 && <span>
          {unset === active ? "New UCC filings not set" : <>
            {planned} new UCC {planned === 1 ? "filing" : "filings"} planned{unset > 0 && " · " + unset + (unset === 1 ? " loan" : " loans") + " to review"}
          </>}
        </span>}
        <span>{count} of {debts.length} debts paid off · {projection.firstYear.freed == null ? "First-year cash flow pending" :
          money(Math.abs(projection.firstYear.freed)) + (projection.firstYear.freed < 0 ? " more paid in the first year" : " freed in the first year")}</span>
      </div>
      {cells.map(({label,key}) => {
        const format = key === "coverage" ? multiple : money;
        return <div key={key}><span>{label}{key !== "shortfall" && ", " + last.label.toLowerCase()}</span>
          <strong className={key === "shortfall" && (last.shortfall ?? 0) > 0 || key === "freed" && (last.freed ?? 0) < 0 ? s.bad : key === "coverage" && last.coverage != null && last.coverage < 1.1 ? s.warn : ""}>{format(last[key])}</strong>
          <span>{reference.map(row => row.label + " " + format(row[key])).join(" · ")}</span>
        </div>;
      })}
    </div>
    <div className={s.basis}>Coverage is measured on
      <div className={s.segment} role="group" aria-label="Earnings used for coverage">
        {(["documented","working","reviewed"] as const).map(key => <button key={key} type="button" disabled={key !== "documented" && earnings[key] == null && key !== plan.basis}
          aria-pressed={plan.basis === key} onClick={() => { if (key !== plan.basis) onChange({ ...plan, basis: key }); }}>
          {{ documented: "Documented", working: "Earnings plan", reviewed: "Reviewed" }[key]}
        </button>)}
      </div>
      <span>{annual == null ? "Confirm earnings and currency to calculate coverage" : money(annual) + " a year"}{plan.add_backs.length ? " · includes add-backs" : ""}{plan.income_override != null ? " · override in use" : ""}</span>
    </div>
  </section>;
}

export function Phases({ projection, annual, saved }: {
  projection: FinancingProjection; annual: number | null; saved?: FinancingProjection;
}) {
  const prior = saved?.firstYear.service;
  const first = projection.firstYear;
  return <>
    <p>{annual == null ? "Coverage needs a confirmed annual earnings figure." : "Coverage on " + money(annual) + " a year."} Monthly service uses regular payments. First-year totals include balloons.</p>
    <div className={s.scroll}><table aria-label="The plan by phase" className={s.table}>
      <thead><tr><th>Phase</th><th>Debt service a month</th><th>Cash freed a month</th><th>Coverage</th><th>Yearly shortfall</th></tr></thead>
      <tbody>{[projection.today,...projection.phases].map(row => <tr key={row.start}>
        <th scope="row">{row.label}</th><td>{money(row.service)}</td><td>{money(row.freed)}</td>
        <td className={row.coverage != null && row.coverage < 1 ? s.bad : ""}>{multiple(row.coverage)}</td>
        <td className={(row.shortfall ?? 0) > 0 ? s.bad : ""}>{money(row.shortfall)}</td>
      </tr>)}</tbody>
    </table></div>
    <div className={s.facts}>
      <div>Debt service, first year<strong>{money(first.service)}</strong></div>
      <div>Cash freed, first year<strong>{money(first.freed)}</strong></div>
      {prior != null && first.service != null && <div>First-year debt service vs saved<strong>{money(first.service - prior)}</strong></div>}
    </div>
  </>;
}

export function Adjustments({ plan, projection, annual, debts, onChange, onSpend }: Props & { onSpend: () => void }) {
  const [label,setLabel] = useState("");
  const [amount,setAmount] = useState(0);
  const suggestions = plan.loans.filter(loan => loan.included && loan.io_months < Math.min(12, loan.term_months - 1) && loan.structure !== "interest_only").map(loan => {
    const months = Math.min(12, loan.term_months - 1);
    const next = updateFinancingLoan(plan, loan.id, { io_months: months });
    const result = projectFinancing(next, debts, projection.today.service, annual, null);
    const current = projection.firstYear.coverage;
    const after = result.firstYear.coverage;
    const diff = after != null && current != null ? after - current : null;
    return { loan, months, next, diff };
  });
  return <div className={s.two}>
    <section className={s.card}><h3>Add-backs</h3><p>Include supported annual costs once. Leave out amounts already reflected in earnings.</p>
      <div className={s.facts}>
        {plan.add_backs.map((item,index) => <div key={index}>{item.label}<strong>{money(item.amount,2)}</strong>
          <button type="button" className={s.link} onClick={() => onChange({ ...plan, add_backs: plan.add_backs.filter((_,i) => index !== i) })}>Remove</button></div>)}
        <div>Annual add-backs<strong>{money(plan.add_backs.reduce((sum,row) => sum + row.amount, 0))}</strong></div>
      </div>
      <div className={s.fields}><label className={s.field}>Add-back<input value={label} placeholder="What it is" maxLength={600} onChange={e => setLabel(e.target.value)} /></label>
        <NumberField label="Amount a year, $" value={amount} onChange={setAmount} /></div>
      <div><Btn size="sm" disabled={!label.trim() || amount <= 0 || amount > 1e10 || plan.add_backs.length >= 20} onClick={() => {
        onChange({ ...plan, add_backs: [...plan.add_backs, { label: label.trim(), amount }] }); setLabel(""); setAmount(0);
      }}>Add</Btn></div>
    </section>
    <section className={s.card}><h3>Ways to raise coverage</h3><p>Compare an interest-only period against the current first year. Review the higher payments that follow with the lender.</p>
      {suggestions.map(({loan,months,next,diff}) => <div className={s.heading} key={loan.id}>
        <div>{loanName(plan,loan)} · {months} interest-only months<p>{diff == null ? "Coverage unavailable" : "First year " + (diff > 0 ? "+" : "") + multiple(diff)}</p></div>
        <Btn size="sm" onClick={() => onChange(next)}>Apply</Btn>
      </div>)}
      {!suggestions.length && <p>No eligible amortizing or simple interest loan is selected.</p>}
    </section>
    <section className={s.card}><h3>Not operating spend</h3><p>Review statement payments, transfers and owner distributions before changing the earnings basis.</p>
      <div><Btn size="sm" onClick={onSpend}>Review bank activity</Btn></div>
    </section>
    <section className={s.card}><h3>Overrides</h3><p>Use a supported annual EBITDA for this plan. This leaves the filed return unchanged.</p>
      <label className={s.field}>Documented EBITDA override, $ a year<input type="number" step="any" placeholder="No override" value={plan.income_override ?? ""}
        onChange={e => onChange({ ...plan, income_override: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      {plan.income_override != null && <><label className={s.field}>Reason and source<input value={plan.override_note} maxLength={2000} onChange={e => onChange({ ...plan, override_note: e.target.value })} /></label>
        <div><Btn size="sm" onClick={() => onChange({ ...plan, income_override: null, override_note: "" })}>Clear override</Btn></div></>}
    </section>
  </div>;
}
