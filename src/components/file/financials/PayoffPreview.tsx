"use client";

import { useState } from "react";
import { money, multiple, type Obligation } from "@/lib/financialCockpit";
import { payoffPreview, suggestedPayoff } from "@/lib/payoffPreview";
import { roundEbitdaMoney as cents } from "@/lib/ebitdaRefinance";
import s from "./Financing.module.css";
import styles from "./PayoffPreview.module.css";

type Props = {
  staged: Obligation[];
  replaced: number | null;
  baseline: number | null;
  annual: number | null;
  needsReview: boolean;
};

const numeric = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
const signed = (value: number | null) => (value != null && value > 0 ? "+" : "") + money(value, 2);
const tone = (value: number | null) => value == null || value === 0 ? undefined : value > 0 ? styles.gain : styles.loss;

/** These values never enter a FinancingPlan. Creating a loan uses its program's terms and the actual debt IDs. */
export function PayoffPreview({ staged, replaced, baseline, annual, needsReview }: Props) {
  const suggested = suggestedPayoff(staged);
  const selection = JSON.stringify([staged.map(row => row.id), suggested]);
  const [amount, setAmount] = useState<{ selection: string; text: string } | null>(null);
  const [rate, setRate] = useState("10");
  const [months, setMonths] = useState("60");
  const [earnings, setEarnings] = useState<string | null>(null);
  const principal = amount?.selection === selection ? amount.text : String(suggested ?? "");
  const income = earnings ?? String(annual ?? "");
  const value = numeric(principal);
  const result = payoffPreview({ principal: value, rate: numeric(rate), months: numeric(months), replaced, baseline, annual: numeric(income) });
  const { payment, freed, firstYearFreed, after, coverage, currentCoverage } = result;
  const remainder = value != null && suggested != null && payment != null ? cents(value - suggested) : null;
  const scale = Math.max(baseline ?? 0, after ?? 0, 1);
  const reset = () => {
    setAmount(null);
    setRate("10");
    setMonths("60");
    setEarnings(null);
  };

  return <section className={styles.preview} aria-label="What-if financing">
    <div className={s.heading}>
      <div className={s.row}><h3>What-if financing</h3><span className={styles.badge}>Preview only</span></div>
      <button type="button" className={s.link} onClick={reset}>Reset example</button>
    </div>
    <div className={styles.columns}>
      <div>
        <div className={styles.fields}>
          <label className={s.field}>Loan amount, $
            <input type="number" min="0.01" max="10000000000" step="0.01" inputMode="decimal" value={principal}
              onFocus={event => event.target.select()} onChange={event => setAmount({ selection, text: event.target.value })} />
          </label>
          <label className={s.field}>Annual EBITDA, $
            <input type="number" step="any" inputMode="decimal" value={income} placeholder="Optional"
              onFocus={event => event.target.select()} onChange={event => setEarnings(event.target.value)} />
          </label>
          <label className={s.field}>Annual rate, %
            <input type="number" min="0" max="100" step="any" inputMode="decimal" value={rate}
              onFocus={event => event.target.select()} onChange={event => setRate(event.target.value)} />
          </label>
          <label className={s.field}>Term, months
            <input type="number" min="1" max="480" step="1" inputMode="numeric" value={months}
              onFocus={event => event.target.select()} onChange={event => setMonths(event.target.value)} />
          </label>
        </div>
        <div className={styles.presets} role="group" aria-label="Try a term">
          {[12, 24, 36, 60, 120].map(term => <button key={term} type="button" aria-pressed={months === String(term)}
            onClick={() => setMonths(String(term))}>{term} mo</button>)}
        </div>
      </div>
      <div className={styles.comparison}>
        <strong>Monthly debt service</strong>
        {[{ label: "Today", amount: baseline }, { label: "With loan", amount: after }].map(row =>
          <div key={row.label} className={styles.bar}>
            <span>{row.label}</span>
            <span aria-hidden="true" className={styles.track}>
              {row.amount != null && <i style={{ width: (100 * row.amount / scale) + "%" }} />}
            </span>
            <b>{money(row.amount, 2)}</b>
          </div>)}
        <div className={styles.outcomes} aria-live="polite" aria-atomic="true">
          <div>New loan payment<strong>{money(payment, 2)}</strong></div>
          <div>Cash freed per month<strong className={tone(freed)}>{signed(freed)}</strong></div>
          <div>Cash freed in year 1<strong className={tone(firstYearFreed)}>{signed(firstYearFreed)}</strong></div>
          <div>Year 1 DSCR<strong>{multiple(currentCoverage)} → {multiple(coverage)}</strong></div>
        </div>
      </div>
    </div>
    <div className={styles.notes}>
      {result.error && <span role="status" className={s.bad}>{result.error}</span>}
      {needsReview && <span className={s.warn}>{suggested != null
        ? "The example uses outstanding balances for unconfirmed payoffs. Verify each payoff before saving a loan."
        : "Missing payoff information. Enter a trial amount or update the debt schedule."}</span>}
      {remainder != null && remainder !== 0 && <span className={remainder < 0 ? s.warn : undefined}>
        {remainder < 0 ? money(-remainder, 2) + " more is needed to cover the selected debts." : money(remainder, 2) + " remains after the selected payoffs, before fees."}
      </span>}
      <span>Compares the current schedule with one monthly amortizing loan, before fees and other proposals. Both coverage ratios use the EBITDA above.</span>
      <span>Trial numbers stay here. When you create a loan, it uses the selected debts and published program terms.</span>
    </div>
  </section>;
}
