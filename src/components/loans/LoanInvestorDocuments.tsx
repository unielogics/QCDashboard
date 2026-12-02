"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Callout, Input, Loading, Panel, Select, Sub } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { uploadFile, uploadErrorMessage } from "@/lib/fileUpload";
import { calendarDate } from "@/lib/loanServicing";
import { investorLoanAdminPath, type InvestorDocumentCandidate, type InvestorLoanDocument, type InvestorLoanDocuments } from "@/lib/investorLoanAccess";
import styles from "@/app/loans/servicing.module.css";

const PAGE_SIZE = 50;
const documentLabels: Record<InvestorLoanDocument["kind"], string> = {
  bucket: "Linked file", contract: "Executed contract", receipt: "Payment receipt", accepted_terms: "Accepted terms",
  collateral_schedule: "Collateral schedule", investment_closing_costs: "Investment and closing costs",
};

function DocumentDownload({ document }: { document: InvestorLoanDocument }) {
  const api = useAuthedApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function download() {
    if (busy) return;
    setBusy(true); setError("");
    let tab: Window | null = null;
    try {
      const resource = document.download_path.replace(/^\/api\/v1(?=\/)/, "");
      if (!resource.startsWith("/capital/") || resource.startsWith("//")) throw new Error("Document path unavailable.");
      if (document.download_kind === "signed_url") {
        tab = window.open("about:blank", "_blank");
        if (!tab) throw new Error("Allow this site to open a document tab, then try again.");
        tab.opener = null;
        const result = await api<{ url: string }>(resource, { method: "POST" });
        if (!mounted.current) { tab.close(); return; }
        if (new URL(result.url).protocol !== "https:") throw new Error("Document link unavailable.");
        tab.location.replace(result.url);
      } else {
        const file = await api<Blob>(resource, { responseType: "blob" });
        if (!mounted.current) return;
        const url = URL.createObjectURL(file);
        const anchor = window.document.createElement("a");
        anchor.href = url; anchor.download = document.file_name;
        window.document.body.appendChild(anchor); anchor.click(); anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (cause) {
      tab?.close();
      if (mounted.current) setError(cause instanceof Error ? cause.message : "The document could not be opened.");
    } finally { if (mounted.current) setBusy(false); }
  }
  return <span><Btn size="sm" disabled={busy} aria-label={`Open investor document ${document.title}`} onClick={() => void download()}>{busy ? "Preparing…" : "Open document"}</Btn>{error && <small role="alert">{error}</small>}</span>;
}

export function LoanInvestorDocuments({ loanId }: { loanId: string }) {
  const user = useCurrentUser();
  return user.authReady !== false && user.data?.role === Role.SUPER_ADMIN
    ? <DocumentEditor key={`${user.authScope ?? user.data.id}:${loanId}`} loanId={loanId} scope={user.authScope ?? user.data.id} /> : null;
}

function DocumentEditor({ loanId, scope }: { loanId: string; scope: string }) {
  const api = useAuthedApi();
  const base = investorLoanAdminPath(loanId);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [choice, setChoice] = useState("");
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<{ key: string; fileId?: string }>({ key: crypto.randomUUID() });
  const documents = useQuery({
    queryKey: ["loan-investor-documents", scope, loanId],
    queryFn: ({ signal }) => api<InvestorLoanDocuments>(base + "/documents", { signal }),
    retry: false,
  });
  const candidates = useQuery({
    queryKey: ["loan-investor-document-candidates", scope, loanId, search, offset],
    queryFn: ({ signal }) => api<{ items: InvestorDocumentCandidate[]; has_more: boolean }>(base + "/document-candidates?" + new URLSearchParams({ q: search, offset: String(offset), limit: String(PAGE_SIZE) }), { signal }),
    enabled: !!documents.data?.bucket,
    retry: false,
  });
  async function refresh() {
    const results = await Promise.all([documents.refetch(), candidates.refetch()]);
    if (results.some(result => result.isError)) setError("The document change was saved. Refresh the document list to check the latest files.");
  }
  async function link(fileId: string, active: boolean) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await api(`${base}/documents/${encodeURIComponent(fileId)}`, { method: "PUT", body: JSON.stringify({ active }) });
      setChoice("");
      setNotice(active ? "File shared with all investors assigned to this loan." : "File removed from this loan’s investor documents. The original stays in the bucket.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The shared document could not be updated."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function uploadNew(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !file) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await uploadFile({ initPath: base + "/documents/upload-init", completePath: base + "/documents/upload-complete", call: api }, file, {
        clientPdfCheck: false,
        extraInit: { idempotency_key: upload.current.key },
        storedFileId: upload.current.fileId,
        onStored: fileId => { upload.current.fileId = fileId; },
        onStage: phase => setStage(phase === "uploading" ? "Uploading file…" : phase === "confirming" ? "Verifying and sharing…" : "Preparing upload…"),
      });
      setNotice("File uploaded and shared with all investors assigned to this loan.");
      setFile(undefined); upload.current = { key: crypto.randomUUID() };
      if (input.current) input.current.value = "";
      await refresh();
    } catch (cause) { setError(uploadErrorMessage(cause, "The document could not be uploaded. Retry to finish this upload.")); }
    finally { lock.current = false; setBusy(false); setStage(""); }
  }

  return <div className={styles.stack}>
    <Panel title="Investor documents" sub="One shared document set for this funded loan">
      <p className="sub">Accepted terms, exact loan contracts and payment receipts appear automatically. Linked and newly uploaded files are shared with every investor assigned to this loan.</p>
      {documents.isPending ? <Loading>Loading investor documents.</Loading> : documents.isError ? <div role="alert"><Callout tone="bad">Investor documents could not be loaded. <Btn size="sm" onClick={() => void documents.refetch()}>Retry investor documents</Btn></Callout></div>
        : documents.data.items.length ? <div className={styles.resources}>{documents.data.items.map(item => <div className={styles.resource} key={item.id}>
          <span><b>{item.title || item.file_name}</b><small>{documentLabels[item.kind]}{item.created_at ? ` · ${calendarDate(item.created_at)}` : ""}{!item.can_unlink ? " · included automatically" : ""}</small></span>
          <div className={styles.actions}><DocumentDownload document={item} />{item.can_unlink && item.bucket_file_id && <Btn size="sm" disabled={busy} aria-label={`Unlink investor document ${item.title}`} onClick={() => void link(item.bucket_file_id!, false)}>Unlink file</Btn>}</div>
        </div>)}</div> : <Sub>No investor documents are available for this loan yet.</Sub>}
    </Panel>
    {documents.data && !documents.data.bucket ? <Callout>Attach a document bucket to this loan’s file before linking or uploading investor documents.</Callout> : null}
    {documents.data?.bucket && <div className={styles.layout}>
      <Panel title="Link a file" sub={documents.data.bucket.name}>
        <form className={styles.form} aria-label="Link a bucket file to investor documents" onSubmit={event => { event.preventDefault(); if (choice) void link(choice, true); }}>
          <label>Find a file in the attached bucket<Input value={search} maxLength={180} placeholder="Search file name" disabled={busy} onChange={event => { setSearch(event.target.value); setOffset(0); setChoice(""); }} /></label>
          {candidates.isError ? <div role="alert"><Callout tone="bad">Bucket files could not be loaded. <Btn type="button" size="sm" onClick={() => void candidates.refetch()}>Retry bucket files</Btn></Callout></div> : null}
          <label>Bucket file<Select aria-label="Bucket file" value={choice} disabled={busy || candidates.isPending || candidates.isError} onChange={event => setChoice(event.target.value)}><option value="">{candidates.isPending ? "Loading files…" : "Choose a file to share"}</option>{candidates.data?.items.map(item => <option key={item.id} value={item.id} disabled={item.linked}>{item.file_name}{item.linked ? " · already shared" : ""}</option>)}</Select></label>
          {candidates.data?.items.length === 0 && <Sub>{search ? "No matching files in this bucket." : "No completed files in the attached bucket."}</Sub>}
          {offset > 0 || candidates.data?.has_more ? <div className={styles.actions}><Btn type="button" size="sm" disabled={busy || !offset} onClick={() => { setOffset(offset - PAGE_SIZE); setChoice(""); }}>Previous files</Btn><Btn type="button" size="sm" disabled={busy || !candidates.data?.has_more} onClick={() => { setOffset(offset + PAGE_SIZE); setChoice(""); }}>Next files</Btn></div> : null}
          <div><Btn type="submit" disabled={busy || !choice || candidates.isPending || candidates.isError}>Link selected file</Btn></div>
        </form>
      </Panel>
      <Panel title="Upload a new document" sub="Uploads are linked to this loan automatically">
        <form className={styles.form} aria-label="Upload an investor document" onSubmit={uploadNew}>
          <label>New investor document<input ref={input} type="file" disabled={busy || !!upload.current.fileId} onChange={event => {
            const selected = event.target.files?.[0]; setError(""); setNotice("");
            upload.current = { key: crypto.randomUUID() };
            if (selected && (!selected.size || selected.size > 100 * 1024 * 1024 || /\.zip$/i.test(selected.name) || selected.type === "application/zip")) {
              event.target.value = ""; setFile(undefined); setError("Choose a nonempty file up to 100 MB. Extract ZIP archives and upload each document separately.");
            } else setFile(selected);
          }} /></label>
          <Sub>Up to 100 MB per file. Supported bucket file types apply.</Sub>
          <div className={styles.actions}><Btn type="submit" variant="pri" disabled={busy || !file}>{busy ? stage : upload.current.fileId ? "Retry sharing uploaded file" : "Upload and share file"}</Btn>{upload.current.fileId && !busy && <Btn type="button" onClick={() => { upload.current = { key: crypto.randomUUID() }; setFile(undefined); if (input.current) input.current.value = ""; setError(""); }}>Choose another file</Btn>}</div>
        </form>
      </Panel>
    </div>}
    {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
