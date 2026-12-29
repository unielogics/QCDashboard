"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { ApplicationEvidenceCollection } from "@/lib/applicationProfile";
import { TermsDocumentDownload } from "@/components/file/TermsDocumentDownload";
import { termsDocumentTitles } from "@/lib/termsDocuments";
import { ExecutedContractPicker } from "@/components/servicing/ExecutedContractPicker";
import { Btn, BtnLink, Callout, Loading, Panel, Sub } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { amount, calendarDate, type ServicingDetail } from "@/lib/loanServicing";
import { contactPhone } from "@/lib/qcContact";
import styles from "@/app/loans/servicing.module.css";

export function LoanDocument({ path, kind = "pdf", title, format = "PDF" }: { path: string; kind?: "signed_url" | "pdf"; title: string; format?: "PDF" | "file" }) {
  const api = useAuthedApi();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    try {
      if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Document path unavailable.");
      const resource = path.replace(/^\/api\/v1(?=\/)/, "");
      if (kind === "signed_url") {
        const response = await api<{url: string}>(resource);
        if (new URL(response.url).protocol !== "https:") throw new Error("Document link unavailable.");
        setLink(response.url);
      } else {
        const pdf = await api<Blob>(resource, {responseType:"blob"});
        const url = URL.createObjectURL(pdf);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = title.replace(/[^\w .-]/g, "").slice(0, 120) + ".pdf";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {setError(e instanceof Error ? e.message : "Could not retrieve this PDF.");}
    finally {setBusy(false);}
  }
  return <span>
    {link ? <BtnLink size="sm" href={link} target="_blank" rel="noopener noreferrer" onClick={() => window.setTimeout(() => setLink(""), 0)}>Open {format}</BtnLink>
      : <Btn size="sm" disabled={busy} aria-label={"Get " + title + " " + format} onClick={() => void download()}>{busy ? "Preparing…" : "Get " + format}</Btn>}
    {error && <small role="alert">{error}</small>}
  </span>;
}

function LinkedBucket({profileId, bucket}: {profileId:string; bucket:NonNullable<ServicingDetail["bucket"]>}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const api = useAuthedApi();
  const user = useCurrentUser();
  const base = "/application-profiles/" + encodeURIComponent(profileId) + "/evidence";
  const evidence = useQuery({
    queryKey:["servicing-bucket", user.data?.id, profileId, bucket.id], enabled:open, retry:false,
    queryFn:() => api<ApplicationEvidenceCollection>(base),
  });
  const files = evidence.data?.files.filter((file) => file.bucket_id === bucket.id) || [];
  return <div className={styles.resource}>
    <span>Document bucket<small>{bucket.name}</small></span>
    <Btn size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide files" : "Browse files"}</Btn>
    {open && <div className={styles.bucketFiles}>
      {evidence.isLoading ? <Loading>Loading bucket files.</Loading>
        : evidence.isError ? <Callout tone="bad">Could not load the bucket. <Btn onClick={() => void evidence.refetch()}>Retry</Btn></Callout>
        : !files.length ? <Sub>No uploaded files in this bucket.</Sub>
        : files.slice(page * 10, page * 10 + 10).map((file) => <div className={styles.resource} key={file.id}>
          <span>{file.file_name}</span><LoanDocument kind="signed_url" format={file.content_type === "application/pdf" ? "PDF" : "file"} title={file.file_name}
            path={base + "/files/" + encodeURIComponent(file.id) + "/url?download=true"} />
        </div>)}
      {files.length > 10 && <div className={styles.actions}>
        <Btn size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Previous files</Btn>
        <Btn size="sm" disabled={(page + 1) * 10 >= files.length} onClick={() => setPage(page + 1)}>Next files</Btn>
      </div>}
    </div>}
  </div>;
}

function ResourceLink({href, label}: {href?: string | null; label: string}) {
  return href?.startsWith("/") && !href.startsWith("//") ? <Link href={href} className={styles.primaryLink}>{label}</Link> : <span>{label}</span>;
}

export function LoanReferences({loan, onFiled}: {loan: ServicingDetail; onFiled:()=>Promise<void>}) {
  const contact = loan.contact;
  const phone = contactPhone(contact?.phone);
  return <aside className={styles.stack} aria-label="Loan records">
    <Panel title="Loan records">
      <div className={styles.resources}>
        {contact && <div className={styles.resource}><div><small>Contact</small>
          <ResourceLink href={contact.href} label={contact.name || loan.borrower_name || "View contact"} />
          {contact.email && <Sub><a href={"mailto:" + contact.email}>{contact.email}</a></Sub>}
          {phone && <Sub><a href={"tel:" + phone}>{phone}</a></Sub>}</div></div>}
        {loan.file && <div className={styles.resource}><span>Application file</span><ResourceLink href={loan.file.href} label={loan.file.href ? "Open file" : loan.file.id} /></div>}
        {loan.bucket && (loan.bucket.href ? <div className={styles.resource}><span>Document bucket</span><ResourceLink href={loan.bucket.href} label={loan.bucket.name || "Open bucket"} /></div> : <LinkedBucket profileId={loan.profile_id} bucket={loan.bucket} />)}
        {loan.listings.map((item) => <div key={item.id} className={styles.resource}><div><small>Listing{item.ref ? " · " + item.ref : ""}</small><ResourceLink href={item.href} label={item.name || "View listing"} /></div></div>)}
      </div>
    </Panel>
    <Panel title="Signed agreements and file documents">
      {loan.term_sheet && <div className={styles.resource}><span>Accepted term sheet <small>Version {loan.term_sheet.version}</small></span>
        {loan.term_sheet.download_path && <LoanDocument path={loan.term_sheet.download_path} title={"Accepted term sheet v" + loan.term_sheet.version} />}</div>}
      {loan.terms_documents?.map(item => <div className={styles.resource} key={item.kind}>
        <span>{termsDocumentTitles[item.kind]}<small>Closing terms · v{item.version}</small></span>
        <TermsDocumentDownload document={item} />
      </div>)}
      {loan.executed_contracts.map((item) => <div className={styles.resource} key={item.id}>
        <span>{item.title}<small>{item.scope === "file" ? "Client file · " : "Loan · "}{item.signed_at ? "Executed " + calendarDate(item.signed_at) : "Executed"}</small></span>
        {item.download_path && <LoanDocument path={item.download_path} kind={item.download_kind} title={item.title} />}
      </div>)}
      {!loan.executed_contracts.length && <Sub>No executed contracts linked.</Sub>}
      {loan.bucket && <ExecutedContractPicker loanId={loan.id} onFiled={onFiled} />}
    </Panel>
    <Panel title="Refinance review">
      <dl className={styles.pairs}>{loan.creditor_name && <><dt>Creditor</dt><dd>{loan.creditor_name}</dd></>}
        {loan.closing_reference && <><dt>Closing reference</dt><dd>{loan.closing_reference}</dd></>}
        <dt>Closed</dt><dd>{calendarDate(loan.closed_on)}</dd>
        <dt>Maturity</dt><dd>{calendarDate(loan.maturity_date)}</dd>
        {loan.refinance.days_to_maturity != null && <><dt>Days to maturity</dt><dd>{loan.refinance.days_to_maturity}</dd></>}
        <dt>Original principal</dt><dd>{amount(loan.original_principal_cents)}</dd>
        <dt>Interest rate</dt><dd>{loan.rate_pct == null ? "—" : loan.rate_pct + "%"}</dd>
      </dl>
      {loan.refinance.notes.length > 0 && <ul>{loan.refinance.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      <div className={styles.actions}>
        {loan.refinance.coverage_plan_href && <ResourceLink href={loan.refinance.coverage_plan_href} label="Review coverage plan" />}
        {loan.refinance.debt_schedule_href && <ResourceLink href={loan.refinance.debt_schedule_href} label="View debt schedule" />}
      </div>
    </Panel>
    {loan.paid_off_debts.length > 0 && <Panel title="Debts paid at closing">
      {loan.paid_off_debts.map((debt, i) => <div key={i} className={styles.resource}><span>{debt.label}</span><b>{amount(debt.amount_cents)}</b></div>)}
    </Panel>}
  </aside>;
}
