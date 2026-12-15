"use client";

import { useEffect, useState } from "react";
import type { ReviewInput } from "@/lib/earningsPlan/api";
import { count } from "@/lib/earningsPlan/format";
import type { BaselineTreatment, PlanItemRow } from "@/lib/earningsPlan/types";
import type { ReviewRow } from "@/lib/earningsPlan/view";
import type { PlanBusy } from "./useEarningsPlan";
import { cx } from "./parts";
import styles from "./EarningsPlan.module.css";

export type RecordReview = (input: Omit<ReviewInput, "contextStamp" | "key">) => Promise<void>;
export type ReviewTools = {
  rows: ReviewRow[];
  busy: PlanBusy;
  baselineAvailable: boolean;
  record: RecordReview;
};

const TREATMENTS: Record<BaselineTreatment, string> = {
  unreconciled: "Not yet reconciled",
  included_in_baseline: "Included in the baseline",
  incremental_to_baseline: "Incremental to the baseline",
  outside_operating_earnings: "Outside operating earnings",
};

export function RecordedReview({ item }: { item: PlanItemRow }) {
  if (!item.review_reason && !item.baseline_reconciliation_note) return null;
  return (
    <div className={styles.recordedReview}>
      {item.review_reason ? <span><b>Recorded reason</b> {item.review_reason}</span> : null}
      {item.baseline_reconciliation_note ? (
        <span><b>{TREATMENTS[item.baseline_treatment ?? "unreconciled"]}</b> {item.baseline_reconciliation_note}</span>
      ) : null}
    </div>
  );
}

/** Keep unfinished decision notes local to this change when staff expand a different row. */
export function ChangeReview({ item, tools, active, disabled }: {
  item: PlanItemRow; tools: ReviewTools; active: boolean; disabled: boolean;
}) {
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [treatment, setTreatment] = useState<BaselineTreatment>("unreconciled");
  const [reconciliation, setReconciliation] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState<{ decision: ReviewInput["decision"]; text: string } | null>(null);
  const { rows, busy, baselineAvailable, record } = tools;
  // A removed or excluded item must not silently rejoin the decision if restored later.
  useEffect(() => {
    if (!extraIds.length) return;
    const kept = extraIds.filter(id => rows.some(row => row.id === id && row.reviewable));
    if (kept.length !== extraIds.length) setExtraIds(kept);
  }, [extraIds, rows]);
  if (!active) return null;

  const others = rows.filter(row => row.id !== item.id && row.reviewable);
  const extras = others.filter(row => extraIds.includes(row.id));
  const options = others.filter(row => !extraIds.includes(row.id));
  const current = rows.find(row => row.id === item.id);
  if (!current?.reviewable) return null;
  const selected = [current, ...extras];
  const unexplained = selected.find(row => row.why);
  const locked = disabled || Boolean(busy);
  const ready = !locked && Boolean(reason.trim());
  const reconciled = (treatment === "included_in_baseline" || treatment === "incremental_to_baseline") && Boolean(reconciliation.trim());
  const approvalHint = !baselineAvailable ? "Confirm an earnings source before approving."
    : unexplained ? `Explain the change to ${unexplained.label} before approving.`
    : !reconciled ? "To approve, choose how the change relates to the baseline and reconcile it to the source."
    : !reason.trim() ? "Add a review reason to record a decision." : "";
  const clearMessage = () => { setError(""); setRecorded(null); };

  const decide = async (decision: ReviewInput["decision"]) => {
    if (!ready || (decision === "approved" && approvalHint)) return;
    clearMessage();
    try {
      await record({ itemIds: selected.map(row => row.id), decision, reason: reason.trim(), treatment, reconciliation: reconciliation.trim() });
      const verb = decision === "approved" ? "Approved" : decision === "rejected" ? "Rejected" : "Reopened";
      setRecorded({ decision, text: `${verb} ${count(selected.length, "change")}. Reviewed projection updated.` });
      setExtraIds([]); setReason(""); setReconciliation(""); setTreatment("unreconciled");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The review could not be recorded.");
    }
  };

  return (
    <div className={styles.reviewArea} role="group" aria-label={`Review ${current.label}`} aria-busy={busy === "review"} onChange={clearMessage}>
      <div className={styles.reviewHeading}>
        <b>{extras.length ? `Review ${count(selected.length, "change")}` : `Review ${current.label}`}</b>
        {options.length ? (
          <select className={styles.input} value="" aria-label="Add another change to review" disabled={locked}
            onChange={event => setExtraIds([...extras.map(row => row.id), event.target.value])}>
            <option value="" disabled>+ Add another change</option>
            {options.map(row => <option value={row.id} key={row.id}>{row.label} · {row.status.label} · {row.effect} / yr</option>)}
          </select>
        ) : null}
      </div>
      {extras.length ? (
        <div className={styles.row}>
          <b>{current.label}</b>
          {extras.map(row => (
            <button key={row.id} type="button" className={styles.btn} aria-label={`Remove ${row.label} from review`} disabled={locked}
              onClick={() => { clearMessage(); setExtraIds(extraIds.filter(id => id !== row.id)); }}>
              {row.label} · {row.effect} / yr <span aria-hidden="true">×</span>
            </button>
          ))}
          <span className={styles.small}>The same decision and notes apply to every selected change.</span>
        </div>
      ) : null}
      <label className={styles.label}>Relation to earnings baseline
        <select className={styles.input} value={treatment} disabled={locked} onChange={event => setTreatment(event.target.value as BaselineTreatment)}>
          {Object.entries(TREATMENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={styles.label}>Reconciliation to source and period
        <textarea className={styles.input} value={reconciliation} maxLength={2000} disabled={locked} placeholder="Identify the source, period and any difference from the baseline"
          onChange={event => setReconciliation(event.target.value)} />
      </label>
      <label className={styles.label}>Review reason
        <textarea className={styles.input} value={reason} maxLength={2000} disabled={locked} placeholder="Explain the decision and supporting evidence" onChange={event => setReason(event.target.value)} />
      </label>
      <div className={styles.reviewActions}>
        <span className={cx(styles.small, error && styles.neg)} role={error ? "alert" : "status"}>
          {error || (recorded?.decision === item.status ? recorded.text : approvalHint)}
        </span>
        <div className={styles.row}>
          <button type="button" className={styles.ghost} disabled={!ready} onClick={() => void decide("proposed")}>Return to proposed</button>
          <button type="button" className={styles.btn} disabled={!ready} onClick={() => void decide("rejected")}>Reject</button>
          <button type="button" className={cx(styles.btn, styles.primary)} disabled={!ready || Boolean(approvalHint)} onClick={() => void decide("approved")}>
            {busy === "review" ? "Recording…" : "Approve"}
          </button>
        </div>
      </div>
    </div>
  );
}
