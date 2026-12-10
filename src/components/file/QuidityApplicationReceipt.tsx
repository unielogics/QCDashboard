"use client";

import { CellChip } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { quidityReceiptDifferences, quidityReceiptFields, quidityReceiptLabel, type QuiditySubmittedApplication } from "@/lib/quidityReceipt";
import styles from "./QuiditySubmissionDrawer.module.css";

function date(value: string | null) { const parsed = value ? new Date(value) : null; return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not recorded"; }
export function QuidityApplicationReceipt({ receipt }: { receipt: QuiditySubmittedApplication | null | undefined }) {
  const fields = receipt ? quidityReceiptFields(receipt) : [], differences = receipt ? quidityReceiptDifferences(receipt) : [];
  return <section className={styles.applicationReceipt} aria-label="Submitted application snapshot">
    <div className={styles.receiptHeading}><div><h4>Last application submitted</h4><p>{receipt ? date(receipt.submitted_at) : "Not recorded"}</p></div>{differences.length > 0 && <CellChip tone="warn">Different from submitted</CellChip>}</div>
    {!receipt?.available || !receipt.values ? <p className="sub">The submitted summary is unavailable. No field receipt is inferred from the current internal file.</p> : <>
      <details><summary>What was included in the accepted application ({fields.length} fields)</summary>
        <p className="sub">Green checks confirm inclusion in this accepted application snapshot. They do not mean a later internal edit was sent to Quidity.</p>
        <dl className={styles.receiptFields}>{fields.map(field => <div key={field.path}><dt><span className={styles.included}><Icon name="check" size={14} aria-hidden="true" /><span className="sr-only">Included: </span>{field.label}</span></dt><dd>{field.value}</dd></div>)}</dl>
      </details>
      {differences.length > 0 && <details className={styles.receiptDifferences}><summary>Compare different internal values ({differences.length})</summary><ul>{differences.map(field => <li key={field.path}><strong>{field.label}</strong><span>Submitted: {field.submitted}</span><span>Internal: {field.current}</span></li>)}</ul><p className="sub">A difference can reflect an intentional submission override. It does not establish when either value changed.</p></details>}
      {receipt.review_fields.length > 0 && <p className={styles.receiptWarning}>Current information needs review before comparison: {receipt.review_fields.map(quidityReceiptLabel).join(", ")}.</p>}
      {receipt.comparison_unavailable_fields.length > 0 && <details><summary>Information not compared ({receipt.comparison_unavailable_fields.length})</summary><p className="sub">{receipt.comparison_unavailable_fields.map(quidityReceiptLabel).join(", ")}. Protected identity values and unknown or conflicting source values are not compared.</p></details>}
    </>}
  </section>;
}
