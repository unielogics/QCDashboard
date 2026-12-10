"use client";



import { CellChip } from "@/components/ds";

import { Icon } from "@/components/design-system/Icon";

import { quidityDocumentAccount, quidityDocumentMonth, quidityDocumentType, type QuidityDocumentBatch, type QuidityDocumentsState } from "@/lib/quidityDocuments";

import styles from "./QuidityDocumentsPanel.module.css";



function date(value: string | null | undefined) {

  const parsed = value ? new Date(value) : null;

  return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not recorded";

}

function Batch({ batch, sandbox }: { batch: QuidityDocumentBatch; sandbox: boolean }) {

  return <div className={styles.batch}>

    <p><strong>{batch.source === "initial_application" ? "Initial application documents" : "Additional documents"}</strong> · Queued: {date(batch.queued_at)}</p>

    <ul>{batch.items.map(item => {

      const transfer = item.transfer, received = item.receipt_confirmed && item.matches_captured_source && transfer?.status === "received", uncertain = transfer?.status === "uncertain";

      const label = !item.matches_captured_source ? "Source changed · receipt unconfirmed" : received ? sandbox ? "Metadata receipt confirmed" : "Receipt confirmed" : uncertain ? "Receipt unconfirmed" : transfer?.status === "failed" ? "Failed" : "Pending";

      return <li key={item.transfer_id}>

        <div><strong>{item.file_name}</strong><span>{quidityDocumentType(item.document_type)}{item.statement_month ? ` · ${quidityDocumentMonth(item.statement_month)}` : ""}{item.account_last_four ? ` · ${quidityDocumentAccount(item.account_last_four)}` : ""}</span></div>

        <div className={styles.batchReceipt}><CellChip tone={received ? "ok" : uncertain || !item.matches_captured_source ? "warn" : transfer?.status === "failed" ? "bad" : "mut"}>{received && <Icon name="check" size={13} aria-hidden="true" />}{label}</CellChip>

          {received && transfer.received_at && <small>Receipt: {date(transfer.received_at)}</small>}{item.matches_captured_source && transfer?.error && <small>{transfer.error}</small>}</div>

      </li>;

    })}</ul>

  </div>;

}

export function QuidityDocumentBatches({ documents, environment }: { documents: QuidityDocumentsState; environment: "sandbox" | "live" }) {

  if (documents.batches === undefined) return null;

  const batches = [...documents.batches].sort((a, b) => (b.queued_at ?? b.authorized_at).localeCompare(a.queued_at ?? a.authorized_at));

  const latest = batches[0], earlier = batches.slice(1), legacy = documents.ungrouped_transfers ?? [];

  return <section className={styles.batchHistory} aria-label="Document send history">

    <div className={styles.deliveryDates}><div><span>Last documents queued</span><strong>{date(documents.last_queued_at)}</strong></div><div><span>Last confirmed document receipt</span><strong>{date(documents.last_received_at)}</strong></div></div>

    {latest ? <><h4>Latest document send ({latest.items.length})</h4><Batch batch={latest} sandbox={environment === "sandbox"} /></> : <p className={styles.note}>No document send batch has been recorded.</p>}

    {earlier.length > 0 && <details><summary>Earlier document sends ({earlier.length})</summary>{earlier.map(batch => <Batch key={batch.id} batch={batch} sandbox={environment === "sandbox"} />)}</details>}

    {legacy.length > 0 && <p className={styles.note}>{legacy.length} earlier transfer{legacy.length === 1 ? " has" : "s have"} no recorded send batch. Their individual receipts and attempts remain below.</p>}

    <p className={styles.note}>Each send preserves the selected files and recognized information at that time. Queued files have not yet been confirmed received.</p>

  </section>;

}
