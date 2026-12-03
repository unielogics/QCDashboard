"use client";

import { Icon } from "@/components/design-system/Icon";
import { cx } from "@/components/ds";
import { canonicalBalanceRowId } from "@/lib/debtBalanceEdit";
import type { Obligation } from "@/lib/financialCockpit";
import type { CoveragePayoffRange } from "@/lib/coveragePayoffRange";
import { payoffRangeMoney } from "./CoveragePayoffRangeView";
import styles from "./ClosingPayoffSlot.module.css";

export function closingPayoffDisplay(obligation: Obligation, range: CoveragePayoffRange, recordedAmount?: number | null) {
  const value = recordedAmount !== undefined ? recordedAmount : obligation.payoff_requires_review ? obligation.published_payoff_amount ?? null : range.quoted.complete ? range.quoted.amount : null;
  const amount = value != null && Number.isFinite(value) && value >= 0 ? value : null;
  return { amount, requiresReview: Boolean(obligation.payoff_requires_review || amount != null && !range.quoted.complete) };
}
export function ClosingPayoffSlot({ obligation, range, onEdit, recordedAmount }: { obligation: Obligation; range: CoveragePayoffRange; onEdit?: (obligation: Obligation) => void; recordedAmount?: number | null }) {
  const { amount, requiresReview } = closingPayoffDisplay(obligation, range, recordedAmount);
  const canonical = Boolean(canonicalBalanceRowId(obligation));
  const action = !canonical ? "Review" : amount == null && !requiresReview ? "Add" : "Edit";
  const label = `${action} ${obligation.lender} closing payoff${!canonical ? " source" : ""} (entered balance ${payoffRangeMoney(obligation.balance, range.currency)})`;
  return <div className={cx(styles.slot, requiresReview && styles.review)} role="group" aria-label={`${obligation.lender} closing payoff`}>
    <span className={styles.label}>{requiresReview ? "Recorded payoff" : "Closing payoff"}</span>
    {onEdit ? <button type="button" className={styles.value} aria-label={label} title={label} onClick={() => onEdit(obligation)}>{amount == null ? requiresReview ? "Review quote" : "Add closing payoff" : payoffRangeMoney(amount, range.currency)}<Icon name="pencil" size={12} aria-hidden="true" /></button> : <b className={styles.readonly}>{amount == null ? "Not entered" : payoffRangeMoney(amount, range.currency)}</b>}
    {requiresReview ? <small className={styles.warning} title={obligation.payoff_review_reason || undefined}>{obligation.payoff_requires_review ? "Needs review · not used for closing" : "Confirm source / currency"}</small> : null}
    {requiresReview && amount != null && obligation.published_payoff_amount != null && obligation.published_payoff_amount !== amount ? <small className={styles.warning}>Previously published: {payoffRangeMoney(obligation.published_payoff_amount, range.currency)}</small> : null}
  </div>;
}

export function SelectedPayoffFunding({ amount, currency }: { amount: number | null; currency: string | null }) {
  return <div className={styles.funding} role="group" aria-label="Selected payoff funding"><small>Selected payoff funding</small><strong>{amount == null ? "Not confirmed" : payoffRangeMoney(amount, currency)}</strong><p>Saved closing payoffs where available; otherwise entered balances. Estimates are not used.</p></div>;
}
