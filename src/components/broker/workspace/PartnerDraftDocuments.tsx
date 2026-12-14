"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Btn, Callout, Field, Textarea } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Icon } from "@/components/design-system/Icon";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { draftFileProblem, draftPath, type DraftDocumentCategory, type DraftFile, type DraftUploadInit, type PartnerApplicationDraft } from "@/lib/partnerApplicationDraft";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import styles from "./PartnerApplicationDraft.module.css";
import documentStyles from "./PartnerDraftDocuments.module.css";
const Preview = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(module => module.BucketFileReviewPanel));
type Upload = { file: File; key: string; percent: number; status: "uploading" | "confirming" | "error"; error?: string };

const documentChecklist: ReadonlyArray<{ category: DraftDocumentCategory; title: string; guidance: string }> = [
  { category: "bank_statement", title: "Bank statements", guidance: "Latest 6 months" },
  { category: "business_tax_return", title: "Business tax returns", guidance: "2 returns" },
  { category: "debt_schedule", title: "Debt schedule", guidance: "1 schedule" },
  { category: "personal_financial_statement", title: "Personal financial statement", guidance: "1 statement" },
  { category: "personal_tax_return", title: "Personal tax return", guidance: "1 return" },
  { category: "other", title: "Other", guidance: "As relevant to this application" },
];

export function PartnerDocumentChecklist({ files, local = false }: { files: DraftFile[]; local?: boolean }) {
  const categories = new Map<DraftDocumentCategory, number>();
  for (const file of files) {
    if (file.document_category && file.analysis_status === "completed" && !file.excluded) {
      categories.set(file.document_category, (categories.get(file.document_category) ?? 0) + 1);
    }
  }

  return (
    <section className={styles.panel} aria-label="Funding document checklist">
      <h2>Funding document checklist</h2>
      <p className={styles.note}>{local ? "Categories will fill in after authorized uploads are processed." : "Review the suggested categories and included files in Source review."}</p>
      <ul className={documentStyles.checklist}>
        {documentChecklist.map(({ category, title, guidance }) => {
          const count = categories.get(category) ?? 0;
          return (
            <li key={category}>
              <div><strong>{title}</strong><span>{guidance}</span></div>
              <span>{count > 0 ? count + " detected" : "None detected"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function putFile(url: string, file: File, headers: Record<string, string>, signal: AbortSignal, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest(), abort = () => request.abort();
    request.open("PUT", url); Object.entries(headers).forEach(([key, value]) => request.setRequestHeader(key, value));
    request.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    const done = () => signal.removeEventListener("abort", abort);
    request.onload = () => { done(); if (request.status >= 200 && request.status < 300) resolve(); else reject(new Error("Document transfer failed. Retry the same file.")); };
    request.onerror = () => { done(); reject(new Error("Document transfer was interrupted. Retry the same file.")); };
    request.onabort = () => { done(); reject(new DOMException("Upload cancelled.", "AbortError")); };
    signal.addEventListener("abort", abort, { once: true }); if (signal.aborted) { request.abort(); reject(new DOMException("Upload cancelled.", "AbortError")); return; }
    request.send(file);
  });
}

export function PartnerDraftDocuments({ read, disabled, onChanged, onBusy, stagedFiles, onStagedFilesAccepted, onRemoveStagedFile }: {
  read: PartnerApplicationDraft;
  disabled: boolean;
  onChanged: (value: PartnerApplicationDraft) => void;
  onBusy?: (busy: boolean) => void;
  stagedFiles?: File[];
  onStagedFilesAccepted?: () => void;
  onRemoveStagedFile?: (file: File) => void;
}) {
  const { call, identity } = usePartnerApi(`application-draft:${read.id}`), [uploads, setUploads] = useState<Upload[]>([]), [error, setError] = useState(""), [working, setWorking] = useState(false), [dragging, setDragging] = useState(false), [preview, setPreview] = useState<DraftFile | null>(null);
  const [choices, setChoices] = useState<Record<string, "use" | "exclude">>({}), [confirmed, setConfirmed] = useState(false), [nonTax, setNonTax] = useState(false), [reason, setReason] = useState("");
  const latch = useRef(false), life = useRef<AbortController | null>(null), latest = useRef(read); latest.current = read;
  const live = useRef(identity); live.current = identity;
  useEffect(() => { const controller = new AbortController(); life.current = controller; return () => { controller.abort(); if (life.current === controller) life.current = null; }; }, []);
  const active = read.status === "draft" && Boolean(read.authority && !read.authority.revoked_at) && !disabled;
  const material = read.files.filter(file => file.upload_status === "received" && file.analysis_status !== "archive");
  useEffect(() => { setConfirmed(false); setNonTax(false); }, [read.source_revision]);
  const savedReview = read.review?.source_revision === read.source_revision && read.review?.business_name === read.fields.business_name;
  const choiceFor = (file: DraftFile) => choices[file.id] || (savedReview && read.review?.reviewed_file_ids.includes(file.id) ? "use" : savedReview && read.review?.excluded_file_ids.includes(file.id) ? "exclude" : "");
  function updateUpload(key: string, patch: Partial<Upload>) { setUploads(old => old.map(row => row.key === key ? { ...row, ...patch } : row)); }
  async function uploadFiles(files: File[], onAccepted?: () => void) {
    const controller = life.current, scope = identity;
    if (!scope || !controller || controller.signal.aborted || latch.current || !active || !files.length) return;
    latch.current = true; setWorking(true); onBusy?.(true); setError("");
    try {
      onAccepted?.();
      for (const file of files) {
        const issue = draftFileProblem(file); if (issue) { setError(`${file.name}: ${issue}`); continue; }
        const resumable = latest.current.files.find(row => row.upload_status === "uploading" && row.file_name === file.name && row.size_bytes === file.size);
        const previous = uploads.find(row => row.status === "error" && row.file === file);
        const key = resumable?.upload_idempotency_key || previous?.key || crypto.randomUUID();
        setUploads(old => [...old.filter(row => row.key !== key), { file, key, percent: 0, status: "uploading" }]);
        try {
          const init = await call<DraftUploadInit>(`${draftPath(read.id)}/files/upload-init`, { method: "POST", signal: controller.signal, body: JSON.stringify({ idempotency_key: key, file_name: file.name, content_type: resumable?.content_type || file.type || "application/octet-stream", size_bytes: file.size }) });
          if (!init.already_received) { if (!init.upload_url) throw new Error("This upload URL is unavailable. Refresh the draft and retry."); await putFile(init.upload_url, file, init.required_headers || {}, controller.signal, percent => { if (live.current === scope && !controller.signal.aborted) updateUpload(key, { percent }); }); }
          if (live.current !== scope || controller.signal.aborted) return;
          updateUpload(key, { status: "confirming", percent: 100 });
          const result = await call<PartnerApplicationDraft>(`${draftPath(read.id)}/files/${encodeURIComponent(init.file_id)}/complete`, { method: "POST", signal: controller.signal });
          if (live.current !== scope || controller.signal.aborted) return;
          latest.current = result; onChanged(result); setUploads(old => old.filter(row => row.key !== key));
        } catch (cause) { if (isPartnerAbort(cause) || controller.signal.aborted || live.current !== scope) return; updateUpload(key, { status: "error", error: partnerError(cause) }); }
      }
    } finally { if (live.current === scope && !controller.signal.aborted) { latch.current = false; setWorking(false); onBusy?.(false); } }
  }
  async function action(kind: "prefill" | "review" | "abandon", file?: DraftFile) {
    const controller = life.current, scope = identity;
    if (!controller || controller.signal.aborted || latch.current || !active) return;
    if (kind === "review" && (read.authority?.snapshot?.tax_information_included !== true && !nonTax || !confirmed || reason.trim().length < 10 || material.some(row => !choiceFor(row)))) return;
    latch.current = true; setWorking(true); onBusy?.(true); setError("");
    try {
      const result = await call<PartnerApplicationDraft>(kind === "abandon" ? `${draftPath(read.id)}/files/${encodeURIComponent(file!.id)}/abandon` : `${draftPath(read.id)}/${kind}`, { method: "POST", signal: controller.signal, ...(kind === "review" ? { body: JSON.stringify({ expected_revision: read.revision, reviewed_file_ids: material.filter(row => choiceFor(row) === "use").map(row => row.id), excluded_file_ids: material.filter(row => choiceFor(row) === "exclude").map(row => row.id), same_client_confirmed: true, non_tax_confirmed: nonTax, reason: reason.trim() }) } : {}) });
      if (scope === live.current && !controller.signal.aborted) { onChanged(result); if (kind === "review") setChoices({}); if (kind === "abandon") setUploads(old => old.filter(row => row.key !== file?.upload_idempotency_key)); }
    } catch (cause) { if (scope === live.current && !controller.signal.aborted && !isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { if (scope === live.current && !controller.signal.aborted) { latch.current = false; setWorking(false); onBusy?.(false); } }
  }
  async function loadPreview(): Promise<BucketFileReview> {
    if (!preview?.preview_path) throw new Error("Refresh this draft to check source access.");
    const result = await call<{ url: string; file: BucketFileReview["file"] }>(preview.preview_path);
    return { file: result.file, preview_url: result.url, annotations: [] };
  }
  return <div className={styles.stack}>
    <section className={styles.panel}><div className={styles.toolbar}><h2>Authorized documents</h2><ActionIcon icon="refresh" label="Run document prefill" busy={working || ["queued", "running"].includes(read.prefill.status)} disabled={!active || working || !read.files.some(file => file.upload_status === "received")} onClick={() => void action("prefill")} /></div><p className={styles.note}>Upload the intended client’s prepared packet. Files stay in this private draft until you submit a valid application. ZIP archives are expanded into separately reviewed documents.</p>
      <div className={styles.drop} data-drag={dragging} onDragOver={event => { event.preventDefault(); if (active && !working) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); if (active && !working) void uploadFiles(Array.from(event.dataTransfer.files)); }}><span className={styles.uploadMark}><Icon name="upload" size={24} aria-hidden="true" /></span><strong>Drop documents or a ZIP archive</strong><span className={styles.note}>One client per packet. Choose files to upload from your device.</span><input className={styles.uploadInput} type="file" aria-label="Upload authorized client documents" accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.tsv,.xlsx,.xls,.txt,.docx,.zip" multiple disabled={!active || working} onChange={event => { void uploadFiles(Array.from(event.target.files || [])); event.target.value = ""; }} /><small className={styles.note}>100 MB per upload · up to 120 files · ZIP archives can contain up to 60 entries and 80 MB expanded.</small></div>
      {stagedFiles?.length ? <div className={documentStyles.staged}>
        <div>
          <strong>Selected on your device</strong>
          <ul aria-label="Files selected on your device">
            {stagedFiles.map(file => <li key={`${file.name}:${file.size}:${file.lastModified}`}>
              <span>{file.name}</span>
              {onRemoveStagedFile ? <ActionIcon icon="x" label={`Remove selected ${file.name}`} disabled={working} onClick={() => onRemoveStagedFile(file)} /> : null}
            </li>)}
          </ul>
        </div>
        <Btn variant="pri" disabled={!active || working} onClick={() => void uploadFiles(stagedFiles, onStagedFilesAccepted)}>Upload selected files</Btn>
      </div> : null}
      {uploads.map(row => <div className={styles.file} key={row.key}><div><strong>{row.file.name}</strong><small>{row.status === "error" ? row.error : row.status === "confirming" ? "Transfer finished · confirming receipt" : `Uploading · ${row.percent}%`}</small>{row.status !== "error" ? <progress aria-label={`Upload progress for ${row.file.name}`} value={row.percent} max={100} /> : null}</div>{row.status === "error" ? <ActionIcon icon="refresh" label={`Retry upload ${row.file.name}`} disabled={working || !active} onClick={() => void uploadFiles([row.file])} /> : null}</div>)}
      <div className={styles.status} role="status"><b>Application: {read.status === "draft" ? "not submitted" : read.status}</b><span>AI prefill: {read.prefill.status.replaceAll("_", " ")}</span></div>{["queued", "running"].includes(read.prefill.status) ? <p className={styles.note}>Processing continues in the background. You can review sources and enter application answers manually now.</p> : null}{error ? <Callout tone="bad">{error}</Callout> : null}
    </section>
    <PartnerDocumentChecklist files={material} />
    {read.prefill.warnings.map((warning, index) => <Callout tone="warn" key={index}>{warning.message}</Callout>)}
    {read.files.length ? <section className={styles.panel}><div className={styles.toolbar}><h2>Source review</h2><span className={styles.note}>{savedReview ? "Current document set reviewed" : "Review or exclude each received document"}</span></div><div className={styles.files}>{read.files.map(file => <div className={styles.file} key={file.id}><div><strong>{file.file_name}</strong><small>{file.upload_status} · {file.analysis_status.replaceAll("_", " ")}{file.parent_file_id ? " · extracted from ZIP" : ""}</small>
      {file.document_category && !file.excluded ? <small>Suggested type · {documentChecklist.find(item => item.category === file.document_category)?.title}</small> : null}</div><div className={styles.actions}>{file.preview_path ? <ActionIcon icon="eye" label={`Preview draft source ${file.file_name}`} onClick={() => setPreview(file)} /> : null}{file.upload_status === "uploading" ? <ActionIcon icon="x" label={`Abandon unfinished upload ${file.file_name}`} disabled={working || !active} onClick={() => void action("abandon", file)} /> : file.upload_status === "received" && file.analysis_status !== "archive" ? <select aria-label={`Source review for ${file.file_name}`} value={choiceFor(file)} disabled={!active || working} onChange={event => { const value = event.target.value; setChoices(old => { const next = { ...old }; if (value) next[file.id] = value as "use" | "exclude"; else delete next[file.id]; return next; }); setConfirmed(false); setNonTax(false); }}><option value="">Not reviewed</option><option value="use">Reviewed · use</option><option value="exclude">Exclude</option></select> : null}</div></div>)}</div>{material.length && active ? <><Field label="Document review note"><Textarea aria-label="Draft document review note" rows={2} maxLength={2000} value={reason} disabled={working} onChange={event => setReason(event.target.value)} /></Field><label className={styles.note}><input type="checkbox" checked={confirmed} disabled={working} onChange={event => setConfirmed(event.target.checked)} /> I reviewed the included sources for this intended client and borrowing entity, and excluded unrelated records.</label>{read.authority?.snapshot?.tax_information_included !== true ? <label className={styles.note}><input type="checkbox" checked={nonTax} disabled={working} onChange={event => setNonTax(event.target.checked)} /> I reviewed every included source and confirm that it contains no tax information requiring separate use / disclosure consent.</label> : null}<div className={styles.actions}><Btn disabled={working || !confirmed || read.authority?.snapshot?.tax_information_included !== true && !nonTax || reason.trim().length < 10 || material.some(file => !choiceFor(file))} onClick={() => void action("review")}>Save source review</Btn></div></> : null}</section> : null}
    {preview ? <Preview key={`${identity}:${preview.id}:${preview.content_hash}`} activeFileId={preview.id} reviewKey={`${identity}:${preview.id}:${preview.content_hash}`} title={preview.file_name} loadReview={loadPreview} annotationsEnabled={false} onClose={() => setPreview(null)} /> : null}
  </div>;
}

export function PartnerDraftSourcePreview({ draftId, file, onClose }: { draftId: string; file: DraftFile; onClose: () => void }) {
  const { call, identity } = usePartnerApi(`application-draft:${draftId}`);
  const load = async (): Promise<BucketFileReview> => {
    const path = file.preview_path || `${draftPath(draftId)}/files/${encodeURIComponent(file.id)}/preview`;
    const result = await call<{ url: string; file: BucketFileReview["file"] }>(path);
    return { file: result.file, preview_url: result.url, annotations: [] };
  };
  return <Preview activeFileId={file.id} reviewKey={`${identity}:${file.id}:${file.content_hash}`} title={file.file_name} loadReview={load} annotationsEnabled={false} onClose={onClose} />;
}
