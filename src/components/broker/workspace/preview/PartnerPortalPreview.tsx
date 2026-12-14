"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Modal } from "@/components/design-system/Modal";
import { Field, Textarea } from "@/components/ds";
import { useCopied } from "@/components/file/ContactActions";
import { partnerPreviewHref, type PartnerPreviewAccount, type PartnerPreviewPanel } from "@/lib/partnerPreview";
import { PartnerFilesView, partnerFileButtonId, type PartnerFileFilter, type PartnerFileStatus } from "../PartnerFilesView";
import { PartnerPortalMasthead } from "../PartnerPortalMasthead";
import { PartnerSubmittedFileFrame, PartnerSubmittedFileView, type PartnerSubmittedDocument, type PartnerSubmittedFile, type PartnerSubmittedFileNote } from "../PartnerSubmittedFileView";
import detailStyles from "../PartnerSubmittedFile.module.css";
import styles from "../PartnerPortal.module.css";

const accounts = {
  cpa: { portal: "Accountant portal", firm: "Whitfield & Lane CPAs" },
  broker: { portal: "Broker portal", firm: "Whitfield & Lane Brokers" },
};

const files = [
  { id: "FF-2417", business: "Harborline Supply Co., LLC", ein: "00-0006789", created: "Dec 11, 2026", documents: "6 of 6", status: "with_lender" },
  { id: "FF-2409", business: "Northgate Auto Group, Inc.", ein: "00-0004417", created: "Dec 9, 2026", documents: "6 of 6", status: "with_lender" },
  { id: "FF-2398", business: "Cedar & Pine Landscaping LLC", ein: "00-0002086", created: "Dec 4, 2026", documents: "6 of 6", status: "approved" },
  { id: "FF-2394", business: "Westfield Dental Partners PLLC", ein: "00-0009153", created: "Dec 2, 2026", documents: "5 of 6", status: "needs_info" },
  { id: "FF-2371", business: "Lakeshore Fabrication, Inc.", ein: "00-0007740", created: "Nov 24, 2026", documents: "6 of 6", status: "funded" },
  { id: "FF-2362", business: "Brightpath Logistics LLC", ein: "00-0003398", created: "Nov 19, 2026", documents: "6 of 6", status: "declined" },
  { id: "FF-2358", business: "Ridgeway Bakery Co.", ein: "00-0005521", created: "Nov 17, 2026", documents: "3 of 6", status: "draft" },
  { id: "FF-2350", business: "Summit Roofing Group, LLC", ein: "00-0001264", created: "Nov 12, 2026", documents: "6 of 6", status: "funded" },
] as const;

function PreviewEin({ value, business }: { value: string; business: string }) {
  const [state, copy] = useCopied();
  const copied = state === "copied";

  return (
    <>
      <div className={styles.einCell}>
        <span>{value}</span>
        <ActionIcon
          className={styles.copyEin}
          icon={copied ? "check" : "copy"}
          size={12}
          label={`${copied ? "EIN copied" : "Copy EIN"} for ${business}`}
          tone={copied ? "ok" : undefined}
          onClick={() => void copy(value)}
        />
      </div>
      {copied ? <span className="sr-only" role="status">EIN copied.</span> : null}
      {state === "failed" ? <span className={styles.copyError} role="alert">Could not copy. Select the EIN and copy it.</span> : null}
    </>
  );
}

const decidedStatuses: readonly PartnerFileStatus[] = ["approved", "funded", "declined"];

type PreviewFile = typeof files[number];

const sampleDocuments = [
  "Funding application.pdf", "November bank statement.pdf", "October bank statement.pdf",
  "September bank statement.pdf", "Profit and loss statement.pdf", "Business tax return.pdf",
];

function PreviewSubmittedFile({ file, firm, onBack }: { file: PreviewFile; firm: string; onBack: () => void }) {
  const [selected, setSelected] = useState(false);
  const [added, setAdded] = useState(false);
  const [openDocument, setOpenDocument] = useState<PartnerSubmittedDocument | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [sampleNotes, setSampleNotes] = useState<PartnerSubmittedFileNote[]>([]);
  const addedDocument = "Updated bank statement.pdf";
  const documents: PartnerSubmittedDocument[] = sampleDocuments.slice(0, Number.parseInt(file.documents, 10)).map((file_name, index) => ({
    id: "sample-document-" + index, file_name, content_type: "application/pdf", size_bytes: 480_000 + index * 20_000, received_at: "2026-12-09", preview_available: true,
  }));
  if (added) documents.push({
    id: "sample-additional-document", file_name: addedDocument, content_type: "application/pdf", size_bytes: 240_000, received_at: "2026-12-12", preview_available: true,
  });
  const data: PartnerSubmittedFile = {
    id: file.id, reference: file.id, business_name: file.business, company_name: firm, status: file.status,
    submitted_at: "2026-12-09", documents, can_upload_documents: true,
    approved_amount: file.status === "approved" || file.status === "funded" ? 125_000 : null,
    submission: {
      contact_name: "Sample Business Owner", email: "business@example.test", phone: "973-555-0148",
      program_name: "Working capital", requested_amount: 150_000, loan_purpose: "Inventory and operating expenses",
    },
    qc_comments: [{
      id: "sample-comment", body: "We received the application and started reviewing the funding request. Please add the latest bank statement when it is ready.",
      author_name: "Qualified Commercial", created_at: "2026-12-11",
    }, ...sampleNotes],
  };
  return <PartnerSubmittedFileFrame title={file.business} data={data} onBack={onBack}>
    <PartnerSubmittedFileView data={data} onViewDocument={setOpenDocument} noteComposer={
      <form className={detailStyles.noteForm} onSubmit={event => {
        event.preventDefault();
        const body = noteBody.trim();
        if (!body) return;
        setSampleNotes(notes => [...notes, {
          id: "sample-note-" + notes.length, body, author_name: "Avery", author_kind: "partner", created_at: "2026-12-12",
        }]);
        setNoteBody("");
      }}>
        <Field label="Add a sample note">
          <Textarea aria-label="Add a sample note" rows={2} maxLength={2000} value={noteBody} onChange={event => setNoteBody(event.target.value)} />
        </Field>
        <div className={detailStyles.actions}>
          <button type="submit" className={styles.primary} disabled={!noteBody.trim()}>Post sample note</button>
        </div>
      </form>
    } upload={
      <div className={detailStyles.upload}
        onDragOver={event => event.preventDefault()}
        onDrop={event => event.preventDefault()}>
        {added ? <p role="status" className={detailStyles.feedback}>One sample document received.</p>
          : selected ? <div className={detailStyles.actions}>
            <span>Selected sample: {addedDocument}</span>
            <button className={styles.primary} type="button" onClick={() => setAdded(true)}>Add sample document</button>
          </div>
          : <div className={detailStyles.actions}>
            <button className={styles.primary} type="button" onClick={() => setSelected(true)}>Choose sample document</button>
          </div>}
      </div>
    } />
    {openDocument && <Modal open title={openDocument.file_name} onClose={() => setOpenDocument(null)} size="md">
      <p>Sample document preview</p>
      <p>{file.business} · {file.id}</p>
    </Modal>}
  </PartnerSubmittedFileFrame>;
}

function MyFiles({ newFileHref, firm }: { newFileHref?: string; firm: string }) {
  const [status, setStatus] = useState<PartnerFileFilter>("all");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<PreviewFile | null>(null);
  const scrollBeforeOpen = useRef(0);
  function open(file: PreviewFile) {
    scrollBeforeOpen.current = window.scrollY;
    setSubmitted(file);
  }
  function close() {
    const id = submitted?.id;
    setSubmitted(null);
    window.requestAnimationFrame(() => {
      const row = id ? document.getElementById(partnerFileButtonId(id)) : null;
      (row ?? document.getElementById("partner-files-heading"))?.focus({ preventScroll: true });
      window.scrollTo({ top: scrollBeforeOpen.current, behavior: "instant" });
    });
  }
  const search = query.trim().toLowerCase();
  const all = files.filter(({ id, business }) => id.toLowerCase().includes(search) || business.toLowerCase().includes(search));
  const groups = {
    all,
    draft: all.filter(file => file.status === "draft"),
    with_lender: all.filter(file => file.status === "with_lender"),
    needs_info: all.filter(file => file.status === "needs_info"),
    decided: all.filter(file => decidedStatuses.includes(file.status)),
  };
  if (submitted) return <PreviewSubmittedFile key={submitted.id} file={submitted} firm={firm} onBack={close} />;
  return (
    <PartnerFilesView
      newFileHref={newFileHref}
      query={query}
      status={status}
      onQuery={setQuery}
      onStatus={setStatus}
      counts={{ all: all.length, draft: groups.draft.length, with_lender: groups.with_lender.length, needs_info: groups.needs_info.length, decided: groups.decided.length }}
      rows={groups[status].map(row => ({
        ...row,
        reference: row.id,
        business: row.status === "draft" ? row.business : <button id={partnerFileButtonId(row.id)} type="button"
          className={styles.fileLink} onClick={() => open(row)}>{row.business}</button>,
        onOpen: row.status === "draft" ? undefined : () => open(row),
        ein: <PreviewEin value={row.ein} business={row.business} />,
      }))}
    />
  );
}

export function PartnerPortalPreview({
  account,
  panel,
  firstName,
  children,
}: {
  account: PartnerPreviewAccount;
  panel: PartnerPreviewPanel;
  firstName?: string;
  children?: ReactNode;
}) {
  const accountant = account === "cpa";
  const newFileHref = partnerPreviewHref(account, "new");
  return (
    <div className={styles.theme + " " + styles.preview}>
      <PartnerPortalMasthead
        {...accounts[account]}
        filesHref={partnerPreviewHref(account, "files")}
        paymentsHref={partnerPreviewHref(account, "payments")}
        homeHref={accountant ? partnerPreviewHref(account) : undefined}
        newFileHref={accountant ? newFileHref : undefined}
        current={panel === "new" ? null : panel}
        showFiles={accountant || panel !== "new"}
        welcome={accountant ? { firstName } : undefined}
        utility={<>
          <span>Admin preview · Sample data</span>
          <Link href="/">Return to admin</Link>
        </>}
      />
      <main className={[styles.container, styles.content, panel === "new" && styles.intakeContent].filter(Boolean).join(" ")}>
        {panel === "files" ? <MyFiles newFileHref={accountant ? undefined : newFileHref} firm={accounts[account].firm} /> : children}
      </main>
    </div>
  );
}
