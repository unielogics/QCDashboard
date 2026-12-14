"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { formatSize } from "@/components/file/leadFile";
import { partnerDate, partnerMoney } from "@/lib/partnerWorkspace";
import { PartnerFileStatusPill, type PartnerFileStatus } from "./PartnerFilesView";
import portal from "./PartnerPortal.module.css";
import styles from "./PartnerSubmittedFile.module.css";

export type PartnerSubmittedDocument = {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  received_at: string;
  preview_available?: boolean;
};

export type PartnerSubmittedFileNote = {
  id: string;
  body: string;
  author_name: string | null;
  created_at: string;
  author_kind?: "qc" | "partner";
};

export type PartnerSubmittedFile = {
  id: string;
  reference: string;
  business_name: string;
  company_name: string;
  status: PartnerFileStatus;
  submitted_at: string | null;
  approved_amount?: number | null;
  submission: {
    contact_name: string | null;
    email: string | null;
    phone: string | null;
    program_name: string | null;
    requested_amount: number | string | null;
    loan_purpose: string | null;
  };
  documents: PartnerSubmittedDocument[];
  qc_comments: PartnerSubmittedFileNote[];
  notes?: PartnerSubmittedFileNote[];
  can_upload_documents: boolean;
};

export function PartnerSubmittedFileFrame({
  title,
  data,
  onBack,
  children,
}: {
  title: string;
  data?: PartnerSubmittedFile;
  onBack: () => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <section className={styles.detail} aria-labelledby="submitted-file-title">
      <header className={styles.heading}>
        <div>
          <span className={portal.kicker}>Submitted file</span>
          <h1 ref={heading} tabIndex={-1} id="submitted-file-title">{title}</h1>
          {data && <p>{data.reference} <span aria-hidden="true">·</span> {data.company_name}</p>}
        </div>
        <div className={styles.headingActions}>
          {data && <PartnerFileStatusPill status={data.status} />}
          <ActionIcon icon="x" label="Close submitted file" className={styles.close} onClick={onBack} />
        </div>
      </header>
      {children}
    </section>
  );
}

export function PartnerSubmittedFileView({
  data,
  upload,
  onViewDocument,
  noteComposer,
}: {
  data: PartnerSubmittedFile;
  upload?: ReactNode;
  onViewDocument?: (document: PartnerSubmittedDocument) => void;
  noteComposer?: ReactNode;
}) {
  const details = data.submission;
  const notes = data.notes ?? data.qc_comments;
  const facts = [
    { label: "Submitted", value: partnerDate(data.submitted_at) },
    { label: "Funding program", value: details.program_name },
    { label: "Requested amount", value: partnerMoney(details.requested_amount === null ? null : Number(details.requested_amount)) },
    { label: "Approved amount", value: partnerMoney(data.approved_amount) },
    { label: "Funding purpose", value: details.loan_purpose },
    { label: "Client contact", value: details.contact_name },
    { label: "Email", value: details.email },
    { label: "Phone", value: details.phone },
  ];

  return (
    <div className={styles.columns}>
      <section className={styles.card + " " + styles.submission} aria-labelledby="submission-title">
        <h2 id="submission-title">Application summary</h2>
        <dl className={styles.facts}>
          {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
        </dl>
      </section>
      <section className={styles.card + " " + styles.qcComments} aria-labelledby="qc-comments-title">
        <h2 id="qc-comments-title">Partner channel</h2>
        {noteComposer}
        {notes.length ? (
          <ul className={styles.comments}>
            {notes.map(comment => (
              <li key={comment.id}>
                <div>
                  <strong>{comment.author_name || (comment.author_kind === "partner" ? data.company_name : "Qualified Commercial")}</strong>
                  <small>{comment.author_kind === "partner" ? "Partner firm" : "QC"} · {partnerDate(comment.created_at)}</small>
                </div>
                <p>{comment.body}</p>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>No notes in the Partner channel yet.</p>}
      </section>
      <section className={styles.card + " " + styles.documents} aria-labelledby="submission-documents-title">
        <h2 id="submission-documents-title">Documents</h2>
        {data.documents.length ? (
          <ul className={styles.entries} aria-label="Received documents">
            {data.documents.map(document => (
              <li key={document.id}>
                <Icon name="file" size={16} aria-hidden="true" />
                <div><strong>{document.file_name}</strong><small>{[formatSize(document.size_bytes), partnerDate(document.received_at)].filter(Boolean).join(" · ")}</small></div>
                {onViewDocument && document.preview_available && (
                  <button type="button" className={styles.viewDocument} aria-label={`View ${document.file_name}`} onClick={() => onViewDocument(document)}>View</button>
                )}
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>No documents received yet.</p>}
        {upload ?? <p className={styles.empty}>Uploads are unavailable for this file.</p>}
      </section>
    </div>
  );
}
