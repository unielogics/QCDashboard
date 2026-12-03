"use client";

import { Icon } from "@/components/design-system/Icon";
import { cx } from "@/components/ds";
import { dayLabel } from "@/lib/debtToday";
import type { CoveragePayoffRange } from "@/lib/coveragePayoffRange";
import styles from "./CoveragePayoffRangeView.module.css";

export function payoffRangeMoney(value: number | null | undefined, currency: string | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (currency && /^[A-Z]{3}$/.test(currency)) { try { return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value); } catch { /* no invented currency */ } }
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}
type Props = { range: CoveragePayoffRange; compact?: boolean; onEdit?: () => void; editLabel?: string; title?: string };
export function CoveragePayoffRangeView({ range, compact = false, onEdit, editLabel = "Edit entered balance", title }: Props) {
  const entered = range.entered.complete ? range.entered.amount : null;
  const estimate = range.range?.estimate ?? null;
  const canEstimate = range.range != null;
  const amount = (value: number | null) => payoffRangeMoney(value, range.currency);
  const start = dayLabel(range.statedAsOf.earliest), end = dayLabel(range.statedAsOf.latest);
  const enteredDate = start ? start === end || !end ? start : `${start} – ${end}` : "Date not recorded";
  const label = title || (compact ? "Estimate → entered" : "Selected payoff estimate → entered");
  return <div className={cx(styles.range, compact && styles.compact, range.order === "estimate_above_input" && styles.review)} role="group" aria-label={label} title={compact ? [range.basis, ...range.reasons].join(" ") : undefined}>
    <div className={styles.title}>{label}</div>
    {range.selectedCount === 0 ? <p className={styles.note}>Select debts to see their payoff range.</p> : <>
      {!compact ? <div className={cx(styles.quote, range.quoted.complete && styles.quoteCurrent)}><span>Recorded closing payoff quotes</span><b>{range.quoted.complete ? amount(range.quoted.amount) : "Not confirmed"}</b></div> : null}
      <div className={styles.values}>
        {canEstimate ? <><span className={styles.endpoint}><b>{amount(estimate)}</b><small>{range.enteredFallbackCount ? "Calculated + entered" : "Estimated"}</small></span><span className={styles.arrow} aria-hidden="true">→</span></> : null}
        <span className={styles.endpoint}>{onEdit ? <button type="button" className={styles.edit} aria-label={editLabel} title={editLabel} onClick={onEdit}>{amount(entered)}<Icon name="pencil" size={12} aria-hidden="true" /></button> : <b>{amount(entered)}</b>}<small>Entered balance{!range.entered.complete && range.entered.missingCount ? ` · ${range.entered.missingCount} missing` : ""}</small></span>
      </div>
      {!canEstimate ? <p className={styles.note}>Estimate unavailable{range.estimate.knownSubtotal != null && range.estimatedCount > 0 ? ` · ${range.estimatedCount} ${range.estimatedCount === 1 ? "loan" : "loans"} estimated, total incomplete` : ""}.</p> : null}
      {range.enteredFallbackCount && canEstimate ? <p className={styles.note}>Entered amount retained for {range.enteredFallbackCount} {range.enteredFallbackCount === 1 ? "loan" : "loans"}.</p> : null}
      {range.order === "estimate_above_input" ? <p className={styles.caution}>Estimate exceeds the entered balance; review the source.</p> : null}
      <p className={styles.dates}>{compact ? `Entered ${enteredDate}${canEstimate && range.estimatedOn ? ` · est. ${dayLabel(range.estimatedOn, false)}` : ""}` : `${canEstimate && range.estimatedOn ? `Estimated ${dayLabel(range.estimatedOn)} · ` : ""}Entered as of ${enteredDate}.`}</p>
      {!compact ? <><p className={styles.note}>Balance estimates do not replace entered balances. Saved closing payoffs are used separately for funding. The estimated range is an illustration, not a lender payoff quote.</p>{range.reasons.length ? <details className={styles.details}><summary>Range basis &amp; availability</summary><p>{range.basis}</p><ul>{range.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul></details> : null}</> : null}
    </>}
  </div>;
}
