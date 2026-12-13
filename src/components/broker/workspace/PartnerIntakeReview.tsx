"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { formatEin } from "@/lib/fileEin";
import { partnerMoney } from "@/lib/partnerWorkspace";
import styles from "./PartnerApplicationDraft.module.css";

type IntakeReviewDocument = {
  id: string;
  name: string;
  status: string;
  onPreview?: () => void;
};

export function PartnerIntakeReview({ businessName, ein, businessSource, amount, purpose, documents, onEditBusiness, onReviewDocuments }: {
  businessName?: string | null;
  ein?: string | null;
  businessSource?: string;
  amount?: number | null;
  purpose?: string | null;
  documents: IntakeReviewDocument[];
  onEditBusiness: () => void;
  onReviewDocuments: () => void;
}) {
  const displayedEin = formatEin(ein);
  const hasFundingAmount = amount != null && Number.isFinite(amount) && amount > 0;

  return (
    <section className={styles.panel} aria-labelledby="prepared-file-review">
      <div className={styles.toolbar}>
        <h2 id="prepared-file-review">Review the prepared file</h2>
        <button className={styles.reviewLink} type="button" onClick={onEditBusiness}>Edit business &amp; EIN</button>
      </div>
      <dl className={`${styles.summary} ${styles.reviewFacts}`}>
        <div>
          <dt>Legal business name</dt>
          <dd>{businessName?.trim() || "Business name needed"}</dd>
          {businessSource ? <dd className={styles.note}>{businessSource}</dd> : null}
        </div>
        <div data-private="true">
          <dt>Business EIN</dt>
          <dd>{displayedEin || "Not entered"}</dd>
        </div>
        <div>
          <dt>Funding request</dt>
          <dd>{hasFundingAmount ? partnerMoney(amount) : "Amount needed"}</dd>
          <dd className={styles.note}>{purpose?.trim() || "Enter the funding purpose below."}</dd>
        </div>
      </dl>
      <div className={styles.reviewDocuments}>
        <div className={styles.toolbar}>
          <h3>Document packet</h3>
          <button className={styles.reviewLink} type="button" onClick={onReviewDocuments}>Review documents</button>
        </div>
        {documents.length ? (
          <ul className={styles.reviewDocumentList}>
            {documents.map(document => (
              <li key={document.id}>
                <strong>{document.name}</strong>
                <span>{document.status}</span>
                {document.onPreview ? <ActionIcon icon="eye" label={`Preview ${document.name}`} onClick={document.onPreview} /> : null}
              </li>
            ))}
          </ul>
        ) : <p className={styles.note}>No documents have been added.</p>}
      </div>
    </section>
  );
}
