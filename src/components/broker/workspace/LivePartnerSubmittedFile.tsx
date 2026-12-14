"use client";

import { useContext, useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Field, Textarea } from "@/components/ds";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import { Icon } from "@/components/design-system/Icon";
import { usePartnerApi, isPartnerAbort } from "@/hooks/usePartnerApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { ApiError } from "@/lib/api";
import { PartnerCockpitFirm } from "@/lib/partnerCockpit";
import { uploadErrorMessage, uploadFile, type UploadStage } from "@/lib/fileUpload";
import { PartnerSubmittedFileFrame, PartnerSubmittedFileView, type PartnerSubmittedDocument, type PartnerSubmittedFile, type PartnerSubmittedFileNote } from "./PartnerSubmittedFileView";
import portal from "./PartnerPortal.module.css";
import styles from "./PartnerSubmittedFile.module.css";

const Preview = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(module => module.BucketFileReviewPanel));

const allowedFiles = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.tsv,.xlsx,.xls,.txt,.docx";
const sizeLimit = 100 * 1024 * 1024;
const stages = {
  waiting: "Ready to upload",
  preparing: "Preparing…",
  uploading: "Uploading…",
  confirming: "Confirming receipt…",
  failed: "Could not upload",
};

type QueuedFile = {
  id: string;
  file: File;
  status: "waiting" | "failed" | UploadStage;
  error?: string;
  includesTaxInformation?: boolean;
  storedFileId?: string;
  storedVersionId?: string;
};

export function LivePartnerSubmittedFile({
  id,
  title,
  onBack,
}: {
  id: string;
  title: string;
  onBack: () => void;
}) {
  const filePath = `/partner-workspace/files/${encodeURIComponent(id)}`;
  const file = usePartnerRead<PartnerSubmittedFile>(filePath, true, id);
  const client = useQueryClient();
  const unavailable = file.error instanceof ApiError && [401, 403, 404].includes(file.error.status);
  const data = file.data;
  return (
    <PartnerSubmittedFileFrame title={data?.business_name ?? title} data={data} onBack={onBack}>
      {data ? <SubmittedFileActions key={file.identity} data={data} id={id} path={filePath} identity={file.identity}
        onDocumentReceived={() => { void client.invalidateQueries({ queryKey: ["partner-workspace"] }); }}
      /> : file.isError ? (
        <Callout tone={unavailable ? "warn" : "bad"}>
          {unavailable ? "This submitted file is no longer available to this account." : "The submitted file could not be loaded."}
          {!unavailable && <Btn onClick={() => void file.refetch()}>Try again</Btn>}
        </Callout>
      ) : <p role="status">Loading submitted file…</p>}
    </PartnerSubmittedFileFrame>
  );
}

function SubmittedFileActions({ data, id, path, identity, onDocumentReceived }: {
  data: PartnerSubmittedFile;
  id: string;
  path: string;
  identity: string;
  onDocumentReceived: () => void;
}) {
  const [selectedDocumentId, setSelectedDocumentId] = useState<string>();
  const client = useQueryClient();
  const fileQueryKey = ["partner-workspace", identity, path, "shared"] as const;
  const selectedDocument = data.documents.find(document => document.id === selectedDocumentId && document.preview_available);

  return (
    <>
      <PartnerSubmittedFileView
        data={data}
        onViewDocument={document => setSelectedDocumentId(document.id)}
        noteComposer={<SubmittedFileNoteComposer id={id} path={path} onPosted={note => {
          client.setQueryData<PartnerSubmittedFile>(fileQueryKey, previous => {
            if (!previous) return previous;
            const notes = previous.notes ?? previous.qc_comments;
            return { ...previous, notes: [note, ...notes.filter(item => item.id !== note.id)] };
          });
          void client.invalidateQueries({ queryKey: fileQueryKey, exact: true });
        }} onAccessChanged={() => { void client.invalidateQueries({ queryKey: fileQueryKey, exact: true }); }} />}
        upload={data.can_upload_documents ? <SubmittedDocumentUpload id={id} path={path} onReceived={onDocumentReceived} /> : undefined}
      />
      {selectedDocument && <SubmittedDocumentPreview key={selectedDocument.id} id={id} path={path} document={selectedDocument}
        onClose={() => setSelectedDocumentId(undefined)} />}
    </>
  );
}

function SubmittedDocumentPreview({ id, path, document, onClose }: {
  id: string;
  path: string;
  document: PartnerSubmittedDocument;
  onClose: () => void;
}) {
  const { call, identity } = usePartnerApi(id);
  async function loadReview(): Promise<BucketFileReview> {
    const previewPath = path + "/documents/" + encodeURIComponent(document.id) + "/preview";
    const result = await call<{ url: string }>(previewPath, { cache: "no-store" });
    return {
      file: {
        id: document.id,
        file_name: document.file_name,
        content_type: document.content_type,
        size_bytes: document.size_bytes,
        created_at: document.received_at,
      },
      preview_url: result.url,
      annotations: [],
    };
  }

  return <Preview title={document.file_name} activeFileId={document.id} reviewKey={identity + ":" + document.id}
    loadReview={loadReview} annotationsEnabled={false} onClose={onClose} />;
}

function SubmittedFileNoteComposer({ id, path, onPosted, onAccessChanged }: {
  id: string;
  path: string;
  onPosted: (note: PartnerSubmittedFileNote) => void;
  onAccessChanged: () => void;
}) {
  const { call } = usePartnerApi(id);
  const firmId = useContext(PartnerCockpitFirm);
  const audienceId = useId();
  const operation = useRef<AbortController | null>(null);
  const retryKey = useRef<{ body: string; key: string } | null>(null);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();

  useEffect(() => () => operation.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body || operation.current) return;
    const controller = new AbortController();
    const key = retryKey.current?.body === body ? retryKey.current.key : crypto.randomUUID();
    retryKey.current = { body, key };
    operation.current = controller;
    setPosting(true);
    setFeedback(undefined);
    try {
      const note = await call<PartnerSubmittedFileNote>(path + (firmId ? "/qc-comments" : "/notes"), {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({ body, idempotency_key: key, ...(firmId ? { expected_company_id: firmId } : {}) }),
      });
      if (controller.signal.aborted) return;
      onPosted(note);
      retryKey.current = null;
      setText("");
      setFeedback({ text: "Note posted to the Partner channel." });
    } catch (error) {
      if (controller.signal.aborted || isPartnerAbort(error)) return;
      const accessChanged = error instanceof ApiError && [401, 403, 404, 409].includes(error.status);
      setFeedback({
        error: true,
        text: accessChanged ? "File access changed. Reload this file before posting again." : "The note could not be posted. Try again.",
      });
      if (accessChanged) onAccessChanged();
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setPosting(false);
    }
  }

  return (
    <form className={styles.noteForm} onSubmit={submit}>
      <p className={styles.empty} id={audienceId}>Shared with the Qualified Commercial team and firm members who can access this file.</p>
      <Field label={<label htmlFor={audienceId + "-note"}>{firmId ? "Note to the firm" : "Note to Qualified Commercial"}</label>}>
        <Textarea id={audienceId + "-note"} aria-describedby={audienceId} maxLength={4000} rows={3} disabled={posting} value={text}
          onChange={event => { setText(event.target.value); setFeedback(undefined); }} />
      </Field>
      {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? styles.uploadError : styles.feedback}>{feedback.text}</p>}
      <div className={styles.actions}>
        <button type="submit" className={portal.primary} disabled={posting || !text.trim()}>
          {posting ? "Posting…" : "Post note"}
        </button>
      </div>
    </form>
  );
}

function SubmittedDocumentUpload({ id, path, onReceived }: { id: string; path: string; onReceived: () => void }) {
  const { call } = usePartnerApi(id);
  const life = useRef<AbortController | null>(null);
  const running = useRef(false);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("");
  const [sourceConfirmed, setSourceConfirmed] = useState(false);
  const [taxInformation, setTaxInformation] = useState("");
  const retrying = queue.some(item => item.includesTaxInformation !== undefined);

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    return () => controller.abort();
  }, []);

  function select(files: File[]) {
    setReceipt("");
    setError("");
    const additions: QueuedFile[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase();
      if (!extension || !allowedFiles.split(",").includes(extension) || !file.size || file.size > sizeLimit) {
        rejected.push(file.name);
        continue;
      }
      additions.push({ id: crypto.randomUUID(), file, status: "waiting" });
    }
    if (additions.length) {
      setSourceConfirmed(false);
      if (!retrying) setTaxInformation("");
    }
    if (rejected.length) setError("Choose a supported, nonempty file up to 100 MB. Skipped: " + rejected.join(", "));
    setQueue(current => [...current, ...additions]);
  }

  function update(id: string, patch: Partial<QueuedFile>) {
    setQueue(current => current.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  async function send() {
    const controller = life.current;
    if (running.current || !controller || controller.signal.aborted || !queue.length || !sourceConfirmed || !taxInformation) return;
    setReceipt("");
    setError("");
    setBusy(true);
    running.current = true;
    let received = 0;
    try {
      for (const item of queue) {
        const includesTaxInformation = item.includesTaxInformation ?? (taxInformation === "yes");
        update(item.id, { status: "preparing", error: undefined, includesTaxInformation });
        try {
          await uploadFile<PartnerSubmittedDocument>({
            initPath: path + "/files/upload-init",
            completePath: path + "/files/complete",
            call,
          }, item.file, {
            signal: controller.signal,
            extraInit: { idempotency_key: item.id, source_confirmed: true, includes_tax_information: includesTaxInformation },
            storedFileId: item.storedFileId,
            storedVersionId: item.storedVersionId,
            onStored: (storedFileId, storedVersionId) => update(item.id, { storedFileId, storedVersionId }),
            onStage: status => update(item.id, { status }),
            storageTimeoutMs: 90_000,
          });
          if (controller.signal.aborted) return;
          received += 1;
          setQueue(current => current.filter(row => row.id !== item.id));
        } catch (cause) {
          if (controller.signal.aborted || isPartnerAbort(cause)) return;
          update(item.id, { status: "failed", error: uploadErrorMessage(cause) });
          if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
            setError("Document access changed. Reload this file before trying again.");
            onReceived();
            break;
          }
        }
      }
      if (received) {
        setReceipt(received === 1 ? "One document received." : received + " documents received.");
        onReceived();
      }
    } finally {
      if (!controller.signal.aborted) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (!running.current) select(Array.from(event.dataTransfer.files));
  }

  return (
    <div className={styles.upload}>
      <label className={styles.drop} data-dragging={dragging}
        onDragOver={event => { event.preventDefault(); if (!running.current) setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={drop}>
        <Icon name="upload" size={18} aria-hidden="true" /> Drop additional documents here, or browse
        <input aria-label="Choose additional documents" type="file" accept={allowedFiles} multiple disabled={busy}
          onChange={event => { select(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
      </label>
      {queue.length ? <ul className={styles.queue} aria-label="Documents selected to upload">
        {queue.map(row => <li key={row.id}>
          <div><strong>{row.file.name}</strong><small>{stages[row.status]}</small>{row.error && <small role="alert">{row.error}</small>}</div>
          <button className={styles.textAction} type="button" disabled={busy} aria-label={`Remove ${row.file.name}`}
            onClick={() => setQueue(current => current.filter(item => item.id !== row.id))}>Remove</button>
        </li>)}
      </ul> : null}
      {error && <p role="alert" className={styles.uploadError}>{error}</p>}
      {receipt && <p role="status" className={styles.feedback}>{receipt}</p>}
      {queue.length ? <fieldset className={styles.uploadDeclaration} disabled={busy}>
        <label>
          <input type="checkbox" checked={sourceConfirmed} onChange={event => setSourceConfirmed(event.target.checked)} />
          These documents belong to this client.
        </label>
        <label>
          Do these documents include tax information?
          <select value={taxInformation} onChange={event => setTaxInformation(event.target.value)} disabled={retrying}>
            <option value="">Choose an answer</option>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </label>
      </fieldset> : null}
      {queue.length ? <div className={styles.actions}>
        <button className={portal.primary} type="button" onClick={() => void send()} disabled={busy || !sourceConfirmed || !taxInformation}>
          {busy ? "Adding documents…" : queue.some(item => item.status === "failed") ? "Retry upload" : "Upload to this file"}
        </button>
      </div> : null}
    </div>
  );
}
