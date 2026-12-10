"use client";

import { CellChip } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { quidityStatusPresentation, type QuidityStatusSummary } from "@/lib/quidityStatus";
import styles from "./QuidityStatus.module.css";
const date = (value: string | null) => { const parsed = value ? new Date(value) : null; return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not recorded"; };
export function QuidityStatusDetails({ summary }: { summary: QuidityStatusSummary }) {
  const view = quidityStatusPresentation(summary);
  return <section className={styles.details} aria-label="Quidity delivery overview">
    <div className={styles.overviewHeading}><CellChip tone={view.tone}><Icon name={view.icon} size={14} aria-hidden="true" />{view.label}</CellChip>{summary.app_acknowledged && <CellChip tone="acc"><Icon name="check" size={14} aria-hidden="true" />Application received</CellChip>}</div>
    <p className={styles.explanation}>{view.description}</p>{view.warning && <p className={styles.refreshWarning}><Icon name="alert" size={13} aria-hidden="true" />{view.warning}. The last acknowledged counts and dates remain above and below.</p>}
    <dl className={styles.counts}><div><dt>Provider-listed documents</dt><dd>{summary.provider_received_count ?? "Not confirmed"}</dd></div><div><dt>Confirmed historical receipts</dt><dd>{summary.confirmed_upload_count}</dd></div><div><dt>Queued / pending transfers</dt><dd>{summary.pending_upload_count}</dd></div><div><dt>Unconfirmed transfers</dt><dd>{summary.uncertain_upload_count}</dd></div><div><dt>Failed transfers</dt><dd>{summary.failed_upload_count}</dd></div></dl>
    <details><summary>Environment, reference and times</summary><dl className={styles.times}>
      <dt>Environment</dt><dd>{summary.environment === "sandbox" ? "Sandbox · metadata validation" : "Live"}</dd><dt>Application reference</dt><dd>{summary.reference_id ?? "Not recorded"}</dd>
      <dt>Application acknowledged</dt><dd>{date(summary.app_received_at)}</dd><dt>Last provider-listed document receipt</dt><dd>{date(summary.provider_last_received_at)}</dd><dt>Provider list checked</dt><dd>{date(summary.provider_checked_at)}</dd><dt>Last provider check attempt</dt><dd>{date(summary.provider_last_checked_at)}</dd>
      <dt>Last documents queued</dt><dd>{date(summary.last_queued_at)}</dd><dt>Last confirmed upload receipt</dt><dd>{date(summary.last_received_at)}</dd><dt>Latest API request/attempt</dt><dd>{date(summary.last_attempt_at)}</dd>
    </dl></details>
  </section>;
}
