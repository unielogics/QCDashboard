"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Btn, Callout, Loading, Panel, Sub } from "@/components/ds";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { loadDocumentPickerPreview } from "@/lib/documentPickerPreview";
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
  return <span><ActionIcon icon="eye" label={`Open investor document ${document.title}`} disabled={busy} busy={busy} tooltip={busy ? "Preparing document…" : "Open document"} onClick={() => void download()} />{error && <small role="alert">{error}</small>}</span>;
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
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [choice, setChoice] = useState("");
  const [selectedFile, setSelectedFile] = useState<InvestorDocumentCandidate | null>(null);
  const knownFiles = useRef(new Map<string, InvestorDocumentCandidate>());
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
  const candidates = useInfiniteQuery({
    queryKey: ["loan-investor-document-candidates", scope, loanId, search, order],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => api<{ items: InvestorDocumentCandidate[]; has_more: boolean }>(base + "/document-candidates?" + new URLSearchParams({ q: search, sort: order, offset: String(pageParam), limit: String(PAGE_SIZE) }), { signal }),
    getNextPageParam: (page, pages) => page.has_more ? pages.length * PAGE_SIZE : undefined,
    enabled: !!documents.data?.bucket,
    retry: false,
  });
  const availableFiles = candidates.data?.pages.flatMap(page => page.items) ?? [];
  availableFiles.forEach(file => knownFiles.current.set(file.id, file));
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
      setSelectedFile(null);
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
      {documents.isPending ? <Loading>Loading investor documents.</Loading> : documents.isError ? <div role="alert"><Callout tone="bad">Investor documents could not be loaded. <ActionIcon icon="refresh" label="Retry investor documents" onClick={() => void documents.refetch()} /></Callout></div>
        : documents.data.items.length ? <div className={styles.resources}>{documents.data.items.map(item => <div className={styles.resource} key={item.id}>
          <span><b>{item.title || item.file_name}</b><small>{documentLabels[item.kind]}{item.created_at ? ` · ${calendarDate(item.created_at)}` : ""}{!item.can_unlink ? " · included automatically" : ""}</small></span>
          <div className={styles.actions}><DocumentDownload document={item} />{item.can_unlink && item.bucket_file_id && <ActionIcon icon="x" label={`Unlink investor document ${item.title}`} disabled={busy} onClick={() => void link(item.bucket_file_id!, false)} />}</div>
        </div>)}</div> : <Sub>No investor documents are available for this loan yet.</Sub>}
    </Panel>
    {documents.data && !documents.data.bucket ? <Callout>Attach a document bucket to this loan’s file before linking or uploading investor documents.</Callout> : null}
    {documents.data?.bucket && <div className={styles.layout}>
      <Panel title="Link a file" sub={documents.data.bucket.name}>
        <form className={styles.form} aria-label="Link a bucket file to investor documents" onSubmit={event => { event.preventDefault(); if (choice) void link(choice, true); }}>
          {candidates.isError ? <div role="alert"><Callout tone="bad">Bucket files could not be loaded. <ActionIcon icon="refresh" label="Retry bucket files" onClick={() => void candidates.refetch()} /></Callout></div> : null}
          <label>Bucket file<DocumentFileSelect ariaLabel="Bucket file" value={choice} disabled={busy || candidates.isError} loading={candidates.isPending}
            scopeKey={`${scope}:${loanId}:${documents.data.bucket.id}`} placeholder="Choose a file to share"
            options={availableFiles.map(item => ({ id: item.id, fileName: item.file_name, uploadedAt: item.created_at, contentType: item.content_type, sizeBytes: item.size_bytes, previewPath: item.preview_path, disabled: item.linked, meta: item.linked ? "Already shared" : null }))}
            selectedOption={selectedFile ? { id: selectedFile.id, fileName: selectedFile.file_name, uploadedAt: selectedFile.created_at, contentType: selectedFile.content_type, sizeBytes: selectedFile.size_bytes, previewPath: selectedFile.preview_path, disabled: selectedFile.linked } : null}
            query={search} onQueryChange={setSearch} order={order} onOrderChange={setOrder} manualFiltering
            hasMore={candidates.hasNextPage} loadingMore={candidates.isFetchingNextPage} onLoadMore={() => { void candidates.fetchNextPage(); }}
            loadPreview={(option, signal) => loadDocumentPickerPreview(api, option, signal)}
            onChange={id => {
              const candidate = knownFiles.current.get(id);
              const selected = candidate?.linked ? undefined : candidate;
              setChoice(selected?.id ?? ""); setSelectedFile(selected ?? null);
            }} /></label>
          {!candidates.isPending && availableFiles.length === 0 && <Sub>{search ? "No matching files in this bucket." : "No completed files in the attached bucket."}</Sub>}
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
