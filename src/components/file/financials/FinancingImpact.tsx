import { useId, useState, type ReactNode } from "react";
import {
  compactMoney, count, linePath, money, monthShort, multiple, niceTicks,
  type CockpitAccount, type CockpitMonth, type Obligation,
} from "@/lib/financialCockpit";
import { roundEbitdaMoney as cents } from "@/lib/ebitdaRefinance";
import { loanName } from "@/lib/financingModel";
import type { FinancingPlan } from "@/lib/financingPlan";
import type { FinancingProjection } from "@/lib/financingProjection";
import { buildStatementTrend } from "@/lib/statementTrends";
import styles from "./FinancingImpact.module.css";

type ComparisonProps = {
  plan: FinancingPlan;
  projection: FinancingProjection;
  saved: FinancingProjection;
  savedPlan: FinancingPlan;
  activeDebts?: Obligation[];
  documented: number | null;
  hasSaved?: boolean;
};
type ImpactProps = ComparisonProps & {
  earnings: Record<FinancingPlan["basis"], number | null>;
  debts: Obligation[];
  months: CockpitMonth[];
  accounts?: CockpitAccount[];
};
type Amount = number | null;
type Format = (value: Amount) => string;
const annual = (monthly: Amount) => monthly == null ? null : cents(monthly * 12);
const difference = (before: Amount, after: Amount) => before == null || after == null ? null : after - before;
const signed = (value: Amount, format: Format) => value == null ? "—" : (value > 0 ? "+" : "") + format(value);
const selected = (plan: FinancingPlan) => plan.loans.filter(loan => loan.included);
const assigned = (plan: FinancingPlan) => new Set(selected(plan).flatMap(loan => loan.debt_ids));

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className={styles.card} aria-label={title}>
    <h3>{title}</h3>
    {note ? <p>{note}</p> : null}
    {children}
  </section>;
}

function Table({ label, headings, children }: { label: string; headings: string[]; children: ReactNode }) {
  return <div className={styles.scroll} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function PlanComparison({ plan, projection, saved, savedPlan, documented, hasSaved = true, activeDebts }: ComparisonProps) {
  const [expanded, setExpanded] = useState(false);
  const comparisonId = useId();
  const { today, firstYear, phases } = projection;
  const last = phases[phases.length - 1];
  const prior = last.start <= saved.months.length ? saved.phases.findLast(row => row.start <= last.start) : null;
  const selectedIds = assigned(plan);
  const debts = activeDebts ? activeDebts.filter(debt => selectedIds.has(debt.id)).length : selectedIds.size;
  const rows: [string, Amount, Amount, Amount, Format][] = [
    ["Debt service, first year", annual(today.service), saved.firstYear.service, firstYear.service, money],
    ["Cash freed, first year", annual(today.freed), saved.firstYear.freed, firstYear.freed, money],
    ["Coverage, first year", originalCoverage(documented, today.service), saved.firstYear.coverage, firstYear.coverage, multiple],
    [`Monthly debt service · month ${last.start}`, today.service, prior?.service ?? null, last.service, money],
    [`Coverage · month ${last.start}`, originalCoverage(documented, today.service), prior?.coverage ?? null, last.coverage, multiple],
    ["Loans in the plan", 0, selected(savedPlan).length, selected(plan).length, count],
    ["Debts paid off", 0, assigned(savedPlan).size, debts, count],
  ];
  const loans = selected(plan).length;
  return <section className={styles.totals} aria-label="Selection and plan totals">
    <div className={styles.totalsBar}>
      <div><h3>Selection and plan totals</h3>
        <span>{loans} {loans === 1 ? "loan" : "loans"} · {debts} {debts === 1 ? "debt" : "debts"} in plan</span>
      </div>
      <div>Year 1 debt service<strong>{money(firstYear.service)}</strong></div>
      <div>Year 1 cash freed<strong className={firstYear.freed != null && firstYear.freed < 0 ? styles.loss : undefined}>{money(firstYear.freed)}</strong></div>
      <div>Year 1 DSCR<strong>{multiple(firstYear.coverage)}</strong></div>
      <button type="button" aria-expanded={expanded} aria-controls={comparisonId} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Hide comparison" : "Compare plans"}
      </button>
    </div>
    <div hidden={!expanded} id={comparisonId}>
      <p>{hasSaved
        ? "Both plans use today’s debt service. The saved plan keeps the payoff amounts recorded when it was saved."
        : "Save your first plan to compare it with later changes."}</p>
      <Table label="Plan comparison" headings={["Measure", "Before plan", "Last saved", "Working plan", "Change vs saved"]}>
        {rows.map(([label, before, previous, working, format]) => <tr key={label}>
          <th scope="row">{label}</th>
          <td>{format(before)}</td>
          <td>{format(hasSaved ? previous : null)}</td>
          <td><strong>{format(working)}</strong></td>
          <td>{hasSaved ? signed(difference(previous, working), format) : "—"}</td>
        </tr>)}
      </Table>
    </div>
  </section>;
}

type ReplayInput = Pick<ImpactProps, "months" | "accounts" | "plan" | "projection" | "debts">;
type ReplayRow = {
  month: string;
  net: Amount;
  netAfter: Amount;
  ending: Amount;
  endingAfter: Amount;
  freed: Amount;
  cumulative: Amount;
};

/** Apply monthly payment changes to a single uninterrupted run of accepted statements.
 * No transaction dates are assumed, so there is no synthetic monthly low. */
export function financingReplay({ months, accounts, plan, projection, debts }: ReplayInput): { rows: ReplayRow[]; blocked?: string } {
  if (!selected(plan).length) return { rows: [], blocked: "Select a loan to replay its payments against bank activity." };
  const payoffs = assigned(plan);
  const review = debts.some(debt => payoffs.has(debt.id) && (debt.replay_requires_review ||
    (debt.linked_payee_key && debts.some(other => other.id !== debt.id && other.linked_payee_key === debt.linked_payee_key))));
  if (review) return { rows: [], blocked: "Review the statement payments for selected debts before replaying this plan." };
  const trend = buildStatementTrend(months.filter(m => m.accepted), { accounts, maxMonths: 6, currency: "USD" });
  const accepted = trend.rows.slice(trend.rows.findLastIndex(row => !row.accepted) + 1);
  const latest = accepted.slice(Math.max(0, accepted.findLastIndex(row => row.breakBefore)));
  if (!latest.length) return { rows: [], blocked: "Accept bank statements for the same accounts to see the replay." };
  if (latest.every(row => row.net == null && row.endingBalance == null)) {
    return { rows: [], blocked: "Confirm statement balances, cash flow and currency before replaying this plan." };
  }
  let cumulative: Amount = 0;
  const rows = latest.map(({ month, net, endingBalance: ending }, index) => {
    const freed = projection.months[index]?.freed ?? null;
    cumulative = cumulative == null || freed == null ? null : cents(cumulative + freed);
    return {
      month, net, ending, freed, cumulative,
      netAfter: net == null || freed == null ? null : cents(net + freed),
      endingAfter: ending == null || cumulative == null ? null : cents(ending + cumulative),
    };
  });
  return { rows };
}

function EndingChart({ rows }: { rows: ReplayRow[] }) {
  const known = rows.flatMap(row => [row.ending, row.endingAfter]).filter((v): v is number => v != null);
  if (!known.length) return <p>Reported ending balances are unavailable for this account selection.</p>;
  const ticks = niceTicks(Math.min(...known), Math.max(...known));
  const min = ticks[0], span = (ticks.at(-1)! - min) || 1;
  const x = (index: number) => (index + 0.5) * 100 / rows.length;
  const y = (value: number) => 100 - (value - min) / span * 100;
  return <>
    <div className={styles.legend}><span>Ending balance, actual</span><span>With the plan</span></div>
    <div className={styles.chart} role="img" aria-label="Ending balance by month, actual and with the plan">
      {ticks.map(tick => <div key={tick} className={styles.tick} style={{ top: y(tick) + "%" }}><span>{compactMoney(tick)}</span></div>)}
      {rows.map((row, index) => <span key={row.month} className={styles.month} style={{ left: x(index) + "%" }}>{monthShort(row.month).split(" ")[0]}</span>)}
      {(["ending", "endingAfter"] as const).map(field => {
        const points = rows.map((row, index) => row[field] == null ? null : { x: x(index), y: y(row[field]) });
        return <div key={field} className={field === "ending" ? styles.actual : styles.modeled}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path vectorEffect="non-scaling-stroke" d={linePath(points)} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={field === "ending" ? "5 4" : undefined} />
          </svg>
          {points.map((point, i) => point && <i key={rows[i].month} style={{ top: point.y + "%", left: point.x + "%" }} />)}
        </div>;
      })}
    </div>
  </>;
}

function Replay(props: ReplayInput) {
  const { rows, blocked } = financingReplay(props);
  const last = rows.at(-1);
  if (!last) return <Card title="Six-month replay" note={blocked}>{null}</Card>;
  const countNegative = (field: "ending" | "endingAfter") =>
    rows.some(row => row[field] == null) ? "—" : count(rows.filter(row => row[field]! < 0).length);
  const average = (field: "net" | "netAfter") =>
    rows.some(row => row[field] == null) ? "—" : money(rows.reduce((sum, row) => sum + row[field]!, 0) / rows.length);
  const period = rows.length === 1 ? "the latest accepted statement" : `${rows.length} consecutive months of accepted statements`;
  return <Card title="Six-month replay" note={`This estimate applies the plan’s first payments to ${period}. Each ending balance includes any savings or added costs from earlier months.`}>
    <EndingChart rows={rows} />
    <Table label="Replay by month" headings={["Month", "Net, actual", "Net, with the plan", "Ending, actual", "Ending, with the plan", "Cash freed"]}>
      {rows.map(row => <tr key={row.month}>
        <th scope="row">{monthShort(row.month)}</th>
        <td>{money(row.net)}</td><td>{money(row.netAfter)}</td>
        <td>{money(row.ending)}</td><td>{money(row.endingAfter)}</td>
        <td>{money(row.freed)}</td>
      </tr>)}
    </Table>
    <dl className={styles.stats}>
      <div><dt>Net cash flow a month</dt><dd>{average("net")} → {average("netAfter")}</dd></div>
      <div><dt>Ending balance, {monthShort(last.month)}</dt><dd>{money(last.ending)} → {money(last.endingAfter)}</dd></div>
      <div><dt>Total cash freed</dt><dd>{money(last.cumulative)}</dd></div>
      <div><dt>Months ending below zero</dt><dd>{countNegative("ending")} → {countNegative("endingAfter")}</dd></div>
    </dl>
  </Card>;
}

const basisNames = { documented: "Documented", working: "Working earnings plan", reviewed: "Reviewed earnings plan" };

const monthlyAverage = (amount: Amount) => amount == null ? null : cents(amount / 12);
const cash = (amount: Amount) => money(amount, amount != null && !Number.isInteger(amount) ? 2 : 0);
const tone = (change: Amount) => !change ? undefined : change > 0 ? styles.gain : styles.loss;

// Phase comparisons hold earnings constant. The before/after charts also show
// the effect of selecting a different earnings basis or entering an override.
function originalCoverage(documented: Amount, service: Amount) {
  const debt = annual(service);
  return debt && documented != null ? documented / debt : null;
}

function earningsSource(plan: FinancingPlan) {
  const sources: string[] = [];
  if (plan.income_override != null) sources.push("staff override");
  if (plan.basis !== "documented" || !sources.length) sources.push(basisNames[plan.basis].toLowerCase());
  if (plan.add_backs.length) sources.push("add-backs");
  return sources.join(" + ");
}

function ComparisonBars({ label, before, after, format = cash, lowerIsBetter = false }: {
  label: string; before: Amount; after: Amount; format?: Format; lowerIsBetter?: boolean;
}) {
  const delta = difference(before, after);
  const min = Math.min(0, before ?? 0, after ?? 0);
  const max = Math.max(0, before ?? 0, after ?? 0);
  // With an operating loss, increasing payments can make the ratio look better.
  const change = delta == null || (format === multiple && min < 0) ? null : cents(delta);
  // Each pair shares a zero baseline, including when earnings cross zero.
  const span = max - min || 1;
  const zero = -min / span * 100;
  return <div className={styles.metric} role="group" aria-label={label}>
    <h4>{label}{change != null && <span className={tone(lowerIsBetter ? -change : change)}>
      {change === 0 ? "No change" : signed(change, format)}
    </span>}</h4>
    <dl>{[before, after].map((value, index) => <div key={index}>
      <dt>{index ? "Plan" : "Before"}</dt>
      <dd>
        <span className={styles.track} aria-hidden="true">
          {value != null && <i style={{ left: (Math.min(0, value) - min) / span * 100 + "%", width: Math.abs(value) / span * 100 + "%" }} />}
          {min < 0 && <b style={{ left: zero + "%" }} />}
        </span>
        <span>{format(value)}</span>
      </dd>
    </div>)}</dl>
  </div>;
}

export function WorkingPayments({ projection }: { projection: FinancingProjection }) {
  const { today, firstYear } = projection;
  const change = monthlyAverage(firstYear.freed);
  return <div className={styles.workingPayments}>
    <ComparisonBars label="Monthly debt service" before={today.service} after={monthlyAverage(firstYear.service)} lowerIsBetter />
    <div aria-live="polite">Year 1 cash freed per month <strong className={tone(change)}>{signed(change, cash)}</strong></div>
  </div>;
}

export function FinancingSnapshot({ plan, projection, earnings, documented, onDetails }: Pick<ImpactProps, "plan" | "projection" | "earnings" | "documented"> & { onDetails?: () => void }) {
  const { today, firstYear } = projection;
  const average = monthlyAverage(firstYear.freed);
  const income = earnings[plan.basis];
  const adjusted = plan.basis !== "documented" || plan.income_override != null || plan.add_backs.length > 0;
  const loss = (documented ?? 0) < 0 || (income ?? 0) < 0;
  return <section id="financing-impact" className={styles.snapshot} aria-label="First-year impact">
    <div className={styles.metrics}>
      <div className={styles.relief} aria-live="polite" aria-atomic="true">
        <h3>{firstYear.freed != null && firstYear.freed < 0 ? "Cash flow reduction" : "Cash flow freed"}</h3>
        <div><strong className={tone(firstYear.freed)}>{signed(average, cash)}</strong> / month</div>
        {firstYear.freed == null
          ? <span>{today.service == null ? "Confirm current debt payments." : "Review the loan terms and payoffs."}</span>
          : <span><b>{signed(firstYear.freed, cash)}</b> in year one</span>}
      </div>
      <ComparisonBars label="Monthly debt service" before={today.service} after={monthlyAverage(firstYear.service)} lowerIsBetter />
      <ComparisonBars label="Annual EBITDA" before={documented} after={income} />
      <ComparisonBars label="Coverage (DSCR)" before={originalCoverage(documented, today.service)} after={firstYear.coverage} format={multiple} />
    </div>
    <p>Monthly averages include any balloon payments in year one. {income == null
      ? "Confirm earnings and currency to see coverage."
      : adjusted ? <>Coverage compares documented EBITDA with the plan’s earnings ({earningsSource(plan)}).</>
        : "Both ratios use documented EBITDA. Refinancing alone leaves EBITDA unchanged."}
      {loss && " With negative earnings, use the yearly shortfall to compare plans."}
      {onDetails && selected(plan).length > 0 && <> <button type="button" onClick={onDetails}>View monthly cash flow</button></>}
    </p>
  </section>;
}

function MonthlyCashFlow({ projection, plan }: Pick<ImpactProps, "projection" | "plan">) {
  const [index, choose] = useState(0);
  const name = useId();
  const months = projection.months.slice(0, 12);
  const known = months.flatMap(month => month.freed == null ? [] : [month.freed]);
  const hasLoans = plan.loans.some(loan => loan.included);
  if (!hasLoans || !known.length) return <Card title="Monthly cash flow" note={!hasLoans
    ? "Include a loan to see the first twelve months of payments."
    : "Confirm current debt payments, loan terms and payoffs to compare cash flow."}>{null}</Card>;
  const ticks = [...new Set(niceTicks(Math.min(...known), Math.max(...known)).map(cents))];
  const min = ticks[0], span = (ticks.at(-1)! - min) || 1;
  const y = (value: number) => 100 - (value - min) / span * 100;
  const month = months[index];
  const removed = difference(projection.today.service, month.retained);
  return <Card title="Monthly cash flow" note="Select a month to compare payments. Bars above zero show cash freed. Bars below zero show higher payments.">
    <div className={styles.monthly}>
      <div className={styles.plot} role="radiogroup" aria-label="Cash flow by month">
        {ticks.map(tick => <div key={tick} aria-hidden="true" className={styles.tick} data-zero={tick === 0} style={{ top: y(tick) + "%" }}>
          <span>{Math.abs(tick) < 100 ? cash(tick) : compactMoney(tick)}</span>
        </div>)}
        {months.map(({ start, label, freed }, i) => <label key={start} data-current={index === i}>
          <input type="radio" name={name} aria-label={label} checked={index === i} onChange={() => choose(i)} />
          {freed == null ? <b aria-hidden="true">—</b> :
            <i className={tone(freed)} style={{ top: y(Math.max(0, freed)) + "%", height: Math.abs(freed) / span * 100 + "%" }} />}
          <span aria-hidden="true">{start}</span>
        </label>)}
      </div>
      <div role="group" aria-label={month.label + " payments"} className={styles.breakdown} aria-live="polite" aria-atomic="true">
        <h4>{month.label} · {month.freed != null && month.freed < 0 ? "Cash used" : "Cash freed"}</h4>
        <strong className={tone(month.freed)}>{signed(month.freed, cash)}</strong>
        <dl>
          <div><dt>Payments today</dt><dd>{cash(projection.today.service)}</dd></div>
          <div><dt>Payments removed</dt><dd>{signed(removed == null ? null : cents(removed), cash)}</dd></div>
          <div><dt>New payments</dt><dd>{signed(month.payments, cash)}</dd></div>
          <div><dt>With the plan</dt><dd>{cash(month.service)}</dd></div>
        </dl>
      </div>
    </div>
  </Card>;
}

function Changes({ plan, projection, debts }: Pick<ImpactProps, "plan" | "projection" | "debts">) {
  const loans = selected(plan);
  return <Card title="What the plan changes">
    {!loans.length ? <p>Choose financing in the refinance plan to see the changes.</p> :
      <ul className={styles.changes}>{loans.map(loan => {
        const projected = projection.loans[loan.id];
        const prior = plan.loans.find(row => row.id === loan.takeout_id);
        return <li key={loan.id}>
          <strong>{loanName(plan, loan)}</strong> · {money(projected.amount)} at {loan.rate_pct}% for {loan.term_months} months, from month {loan.start_month}.
          {prior ? <div>Takes out {loanName(plan, prior)} for {money(projected.takeout)} after reserve credit.</div> : null}
          {loan.debt_ids.map(id => {
            const debt = debts.find(row => row.id === id);
            return <div key={id}>{debt?.lender ?? "Missing debt"} · {money(debt?.payoff_requires_review ? null : debt?.payoff ?? debt?.balance)} payoff
              {debt?.in_debt_service && debt.monthly != null ? ` · ${money(debt.monthly)} a month ends` : ""}</div>;
          })}
        </li>;
      })}</ul>}
  </Card>;
}

export function FinancingImpact(props: ImpactProps) {
  const { projection, plan, earnings, documented } = props;
  const { today, phases, firstYear } = projection;
  const annualIncome = earnings[plan.basis];
  const source = annualIncome == null ? "Confirm earnings to calculate coverage." :
    `All phases use ${money(annualIncome)} a year for coverage (${earningsSource(plan)}).`;
  const shortfallBasis = plan.income_override == null ? "documented earnings" : "the staff override";
  const comparisons = [today, ...phases];
  const rows: [string, Amount, Amount, Format][] = [
    ["Debt service, first year", annual(today.service), firstYear.service, money],
    ["Cash freed, first year", annual(today.freed), firstYear.freed, money],
    ["Annual EBITDA", documented, annualIncome, money],
    ["Coverage, first year", originalCoverage(documented, today.service), firstYear.coverage, multiple],
    ["Earnings after debt, first year", difference(annual(today.service), documented), difference(firstYear.service, annualIncome), money],
    ["Shortfall on " + shortfallBasis, today.shortfall, firstYear.shortfall, money],
  ];
  return <div className={styles.impact}>
    <FinancingSnapshot {...props} />
    <MonthlyCashFlow {...props} />
    <Card title="Yearly shortfall and coverage" note={`Shortfalls use ${shortfallBasis}. ${source} A full bar represents 1.50x coverage.`}>
      <div className={styles.bars}>{comparisons.map(phase => <div key={phase.start}>
        <span>{phase.label}</span>
        <strong className={phase.shortfall ? styles.short : undefined}>{money(phase.shortfall)}</strong>
        <span>Debt service {money(annual(phase.service))} a year</span>
        <div className={styles.bar}>
          <div><i style={{ width: Math.max(0, Math.min(100, (phase.coverage ?? 0) * 100 / 1.5)) + "%" }} /></div>
          <b>{multiple(phase.coverage)}</b>
        </div>
      </div>)}</div>
    </Card>
    <div className={styles.split}>
      <Card title="Original, with the plan, and the difference" note="First-year totals include principal due at maturity. The phases below show regular payments at a monthly equivalent.">
        <Table label="Original and plan" headings={["Measure", "Original", "With the plan", "Difference"]}>
          {rows.map(([name, original, next, format]) => <tr key={name}>
            <th scope="row">{name}</th><td>{format(original)}</td><td>{format(next)}</td><td>{signed(difference(original, next), format)}</td>
          </tr>)}
        </Table>
        <Table label="Debt service by phase" headings={["Phase", "Payments that stay", "New loan payments", "Debt service a year", "Earnings after debt"]}>
          {phases.map(phase => <tr key={phase.start}>
            <th scope="row">{phase.label}</th><td>{money(phase.retained)}</td><td>{money(phase.payments)}</td>
            <td>{money(annual(phase.service))}</td><td>{money(difference(annual(phase.service), annualIncome))}</td>
          </tr>)}
        </Table>
      </Card>
      <Changes {...props} />
    </div>
    <Replay {...props} />
    <Card title="Coverage calculation bases" note="The same debt service measured against each available earnings figure.">
      <Table label="Coverage bases" headings={["Earnings", "EBITDA a year", ...comparisons.map(phase => phase.label)]}>
        {(Object.keys(basisNames) as FinancingPlan["basis"][]).map(key => {
          const amount = earnings[key];
          return <tr key={key} className={key === plan.basis ? styles.selected : undefined}>
            <th scope="row">{basisNames[key]}</th><td>{money(amount)}</td>
            {comparisons.map(phase => <td key={phase.start}>{multiple(amount == null || !phase.service ? null : amount / (phase.service * 12))}</td>)}
          </tr>;
        })}
      </Table>
    </Card>
  </div>;
}
