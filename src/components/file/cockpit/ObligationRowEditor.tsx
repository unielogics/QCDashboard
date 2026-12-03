"use client";

import { CellChip } from "@/components/ds";
import { debtTypeLabel } from "@/lib/debtTypes";
import { money, type Obligation } from "@/lib/financialCockpit";
import { formatLoanOriginationDate, formatLoanPaidDown, formatLoanPaidDownPct, loanPaidDownDescription } from "@/lib/loanProgress";
import { finishLabel, standsOut, statedOnlyReason, todayLine } from "@/lib/debtToday";
import { coveragePayoffRange, type CoveragePayoffRange } from "@/lib/coveragePayoffRange";
import { canonicalBalanceRowId } from "@/lib/debtBalanceEdit";
import { CoveragePayoffRangeView, payoffRangeMoney } from "@/components/file/financials/CoveragePayoffRangeView";
import { ClosingPayoffSlot } from "@/components/file/financials/ClosingPayoffSlot";
import styles from "./FinancialReview.module.css";

/**
 * Financial values come from the saved schedule. Only the payoff plan is edited here.
 * Under each stated balance sits where it most likely stands today, carried forward by
 * the payments since the day it was stated; the stated figure is what the plan uses.
 */
export function ObligationPlanRow({ o, canEdit, on, onToggleRetire, onReviewEvidence, onEditBalance, onEditPayoff, payoffRange, closingPayoffAmount }: {
  o: Obligation; canEdit: boolean; on: boolean; onToggleRetire: () => void; onReviewEvidence?: () => void; onEditBalance?: (obligation: Obligation) => void; onEditPayoff?: (obligation: Obligation) => void; payoffRange?: CoveragePayoffRange; closingPayoffAmount?: number | null;
}) {
  const today = o.today ?? null;
  const range = payoffRange ?? coveragePayoffRange({ obligations: [o], retire: [o.id] });
  // "Paid down" keeps its own meaning here (the stated balance against the original amount), so today's
  // reading sits under the balance only: the day it was stated, where it stands now, and when it finishes.
  const carried = [todayLine(today) ? null : statedOnlyReason(today), finishLabel(today)].filter(Boolean).join(" · ");
  const flag = standsOut(today);
  return <tr className={[!o.in_debt_service ? "is-muted" : "", on ? "is-on" : ""].join(" ").trim() || undefined}>
    <td className={styles.payoffSelectionCell}><label className={styles.payoffSelectionTarget}><input type="checkbox" checked={on} disabled={!canEdit} aria-label={`Pay off ${o.lender} with the new loan`} onChange={onToggleRetire} /></label></td>
    <td><strong>{o.lender}</strong><div className="fc-chips" style={{ marginTop: 2 }}><CellChip tone="mut">{debtTypeLabel(o.is_mca ? "mca" : o.category) || "Type not stated"}</CellChip><CellChip tone="mut">{o.kind === "row" ? "Saved schedule" : o.kind === "document" ? "Advance terms" : o.kind === "schedule_document" ? "Read from uploaded schedule" : "Seen in statements"}</CellChip>{o.replay_requires_review ? <CellChip tone="warn">Bank payments need review</CellChip> : null}</div>{o.replay_requires_review ? <small className="sub" style={{ display: "block", whiteSpace: "normal" }} title={o.replay_review_reason || undefined}>Statement payments need loan-level links.{onReviewEvidence ? <button type="button" className={styles.textAction} onClick={onReviewEvidence}>Review bank evidence</button> : null}</small> : null}{flag ? <small className="sub" style={{ display: "block", whiteSpace: "normal" }}>{flag}</small> : null}</td>
    <td>{formatLoanOriginationDate(o.originated_on)}</td>
    <td className="r num">{money(o.monthly)}{o.cadence ? <small className="sub" style={{ display: "block" }}>{o.cadence}</small> : null}</td>
    <td className="r num"><ClosingPayoffSlot obligation={o} range={range} onEdit={onEditPayoff} recordedAmount={closingPayoffAmount} /><CoveragePayoffRangeView compact range={range} onEdit={onEditBalance ? () => onEditBalance(o) : undefined} editLabel={`${canonicalBalanceRowId(o) ? "Edit" : "Review"} ${o.lender} balance${canonicalBalanceRowId(o) ? "" : " source"} (${payoffRangeMoney(o.balance, range.currency)})`} />{carried ? <small className="sub" style={{ display: "block", whiteSpace: "normal" }} title={today?.note ?? undefined}>{carried}</small> : null}</td>
    <td className="r num" title={loanPaidDownDescription(Object.hasOwn(o, "paid_down_pct") && o.paid_down_pct == null ? null : o.original_amount, o.balance)}>{Object.hasOwn(o, "paid_down_pct") ? formatLoanPaidDownPct(o.paid_down_pct) : formatLoanPaidDown(o.original_amount, o.balance)}</td>
    <td>{o.in_debt_service ? <CellChip tone="ok">Yes</CellChip> : <CellChip tone="mut">No</CellChip>}</td>
  </tr>;
}
