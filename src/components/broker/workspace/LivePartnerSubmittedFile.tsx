"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { usePartnerApi, isPartnerAbort } from "@/hooks/usePartnerApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { ApiError } from "@/lib/api";
import { uploadErrorMessage, uploadFile, type UploadStage } from "@/lib/fileUpload";
import { PartnerSubmittedFileFrame, PartnerSubmittedFileView, type PartnerSubmittedDocument, type PartnerSubmittedFile } from "./PartnerSubmittedFileView";
import portal from "./PartnerPortal.module.css";
import styles from "./PartnerSubmittedFile.module.css";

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
  return (
    <PartnerSubmittedFileFrame title={file.data?.business_name ?? title} data={file.data} onBack={onBack}>
      {file.data ? <PartnerSubmittedFileView
        data={file.data}
        upload={file.data.can_upload_documents ? <SubmittedDocumentUpload key={file.identity} id={id} path={filePath} onReceived={() => {
          void client.invalidateQueries({ queryKey: ["partner-workspace"] });
        }} /> : undefined}
      /> : file.isError ? (
        <Callout tone={unavailable ? "warn" : "bad"}>
          {unavailable ? "This submitted file is no longer available to this account." : "The submitted file could not be loaded."}
          {!unavailable && <Btn onClick={() => void file.refetch()}>Try again</Btn>}
        </Callout>
      ) : <p role="status">Loading submitted file…</p>}
    </PartnerSubmittedFileFrame>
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
