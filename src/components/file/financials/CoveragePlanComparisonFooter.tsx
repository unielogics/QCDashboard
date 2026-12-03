"use client";

import { CellChip, cx } from "@/components/ds";
import type { CoveragePlanComparison, CoveragePlanComparisonTotal } from "@/lib/coveragePlanComparison";
import type { CoveragePayoffRange } from "@/lib/coveragePayoffRange";
import { CoveragePayoffRangeView } from "./CoveragePayoffRangeView";
import { SelectedPayoffFunding } from "./ClosingPayoffSlot";
import styles from "./CoveragePlanComparisonFooter.module.css";

/** Currency belongs to the total's source; an unconfirmed currency never becomes USD. */
export function coveragePlanComparisonMoney(value: number | null | undefined, currency: string | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: digits }).format(value); } catch { /* retain the number without inventing its denomination */ }
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

type Props = { comparison: CoveragePlanComparison; dirty?: boolean; waiting?: "calculating" | "unavailable" | null; payoffRange?: CoveragePayoffRange; payoffFunding?: number | null };
function Total({ value, currency, monthly = false, waiting }: { value: CoveragePlanComparisonTotal; currency: string | null; monthly?: boolean; waiting?: Props["waiting"] }) {
  const known = value.complete && value.amount != null && Number.isFinite(value.amount);
  const hint = waiting === "calculating" ? "Calculating…" : waiting === "unavailable" ? "Not available" : value.missingCount ? `${value.missingCount} ${value.missingCount === 1 ? "amount" : "amounts"} missing` : "Not confirmed";
  return <span className={styles.total} title={!known ? hint : undefined}><b>{known ? coveragePlanComparisonMoney(value.amount, currency) : "—"}</b>{known && monthly ? <small>/ mo</small> : !known ? <small>{hint}</small> : null}</span>;
}

function Change({ value, currency, monthly, saved, waiting }: { value: number | null; currency: string | null; monthly?: boolean; saved: boolean; waiting?: Props["waiting"] }) {
  const known = value != null && Number.isFinite(value);
  const tone = monthly && known ? value < 0 ? styles.lower : value > 0 ? styles.higher : undefined : undefined;
  return <span className={cx(styles.change, tone)}><b>{known ? value === 0 ? "No change" : `${value < 0 ? "−" : "+"}${coveragePlanComparisonMoney(Math.abs(value), currency)}${monthly ? " / mo" : ""}` : "—"}</b><small>{!saved ? "No saved plan" : !known ? waiting === "calculating" ? "Calculating…" : "Not confirmed" : value === 0 ? "vs saved" : `${value < 0 ? "Less" : "More"} ${monthly ? "to pay" : "balance / principal"} vs saved`}</small></span>;
}

export function CoveragePlanComparisonFooter({ comparison, dirty = false, waiting = null, payoffRange, payoffFunding }: Props) {
  const { currency, current, selected, retained, added, working, saved, vsSaved } = comparison;
  const savedDate = saved?.savedAt && Number.isFinite(Date.parse(saved.savedAt)) ? new Date(saved.savedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
  return <section className={styles.footer} aria-label="Debt table plan totals">
    <div className={styles.heading}><h3>Selection &amp; plan totals</h3><div>{dirty ? <CellChip tone="warn">Working changes</CellChip> : null}{comparison.needsReview ? <CellChip tone="warn">Details needed</CellChip> : null}</div></div>
    <table className={styles.matrix} aria-label="Before, saved and working plan totals"><thead><tr><th scope="col">Responsibility</th><th scope="col">Before plan</th><th scope="col">Last saved</th><th scope="col">Working plan</th><th scope="col">Change vs saved</th></tr></thead><tbody>
      <tr><th scope="row">Monthly payments</th><td data-label="Before"><Total value={current.monthly} currency={currency} monthly /></td><td data-label="Saved">{saved ? <Total value={saved.monthly} currency={currency} monthly /> : <span className={styles.unavailable}>Not saved</span>}</td><td data-label="Working"><Total value={working.monthly} currency={currency} monthly waiting={waiting} /></td><td data-label="Change vs saved"><Change value={vsSaved.monthly} currency={currency} monthly saved={Boolean(saved)} waiting={waiting} /></td></tr>
      <tr><th scope="row">Balance / principal</th><td data-label="Before"><Total value={current.balance} currency={currency} /></td><td data-label="Saved">{saved ? <Total value={saved.balance} currency={currency} /> : <span className={styles.unavailable}>Not saved</span>}</td><td data-label="Working"><Total value={working.balance} currency={currency} waiting={waiting} /></td><td data-label="Change vs saved"><Change value={vsSaved.balance} currency={currency} saved={Boolean(saved)} waiting={waiting} /></td></tr>
    </tbody></table>
    {payoffRange && payoffRange.selectedCount > 0 ? <div style={{ padding: "10px 12px 0", display: "grid", gap: 8 }}>{payoffFunding !== undefined ? <SelectedPayoffFunding amount={payoffFunding} currency={currency} /> : null}<CoveragePayoffRangeView range={payoffRange} /></div> : null}
    <div className={styles.bridge}>
      <div aria-label="Selected obligations totals"><h4>Selected to pay off <span>· {selected.count}</span></h4><p><span>Payments to stop</span><Total value={selected.monthly} currency={currency} monthly /></p><p><span>Reported balances</span><Total value={selected.balance} currency={currency} /></p>{!payoffRange ? <p><span>Recorded payoff quotes</span><Total value={selected.payoff} currency={currency} /></p> : null}</div>
      <div aria-label="Retained obligations totals"><h4>Retained obligations</h4><p><span>Monthly payments</span><Total value={retained.monthly} currency={currency} monthly /></p><p><span>Reported balances</span><Total value={retained.balance} currency={currency} /></p></div>
      <div aria-label="New loan totals"><h4>New loan</h4><p><span>Regular payment</span><Total value={added.monthly} currency={added.currency} monthly waiting={waiting} /></p><p><span>Principal</span><Total value={added.principal} currency={added.currency} /></p>{added.recurringMonthly.amount !== 0 || !added.recurringMonthly.complete ? <p><span>Other recurring costs</span><Total value={added.recurringMonthly} currency={added.currency} monthly waiting={waiting} /></p> : null}</div>
    </div>
    <p className={styles.basis}>Balances are as reported, not estimated payoffs. Plan balances combine retained reported balances and new principal. {saved ? `Saved selections${savedDate ? ` (${savedDate})` : ""} use the current debt schedule.` : "Save a plan to compare future changes."}{!currency ? " Currency is not confirmed." : ""}</p>
    {comparison.reasons.length ? <details className={styles.notes}><summary>Basis &amp; availability · {comparison.reasons.length}</summary><ul>{comparison.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></details> : null}
  </section>;
}
