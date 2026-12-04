"use client";

// Compact attachment UI for the LenderThread composer.
//
// Two ways to add an attachment:
//   1. Browser file picker → presigned S3 PUT → upload-complete
//      (useUploadLenderAttachment handles all three calls).
//   2. Modal listing the loan's existing Documents → /from-doc
//      creates a system_doc_ref attachment row (no S3 copy).
//
// Selected attachments render as chips above the composer textarea
// with an "x" to remove. On submit, the parent passes the chip IDs
// into the reply payload so the backend can MIME-attach them.
//
// Restyled onto the plain-CSS design system; the document picker moved onto
// `Drawer`, which brings Escape-to-close, focus return and a scroll lock.

import { useEffect, useRef, useState } from "react";
import { CellChip, StatusLine, Sub } from "@/components/ds";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { loadDocumentPickerPreview } from "@/lib/documentPickerPreview";
import { Icon } from "@/components/design-system/Icon";
import {
  useDocuments,
  useLenderAttachmentFromDoc,
  useUploadLenderAttachment,
  useAuthedApi,
  useCurrentUser,
} from "@/hooks/useApi";
import type { LenderAttachmentRef } from "@/lib/types";

interface Props {
  loanId: string;
  attachments: LenderAttachmentRef[];
  onChange: (next: LenderAttachmentRef[]) => void;
}

export function LenderThreadAttachmentBar({ loanId, attachments, onChange }: Props) {
  const upload = useUploadLenderAttachment(loanId);
  const fromDoc = useLenderAttachmentFromDoc();
  const api = useAuthedApi();
  const user = useCurrentUser();
  const scopeKey = `${user.authScope ?? user.data?.id ?? ""}:${loanId}`;
  const live = useRef({ scopeKey, attachments, onChange }); live.current = { scopeKey, attachments, onChange };
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { data: docs = [], isLoading } = useDocuments(loanId);
  const usable = docs.filter(document => !!document.s3_key);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const next: LenderAttachmentRef[] = [...attachments];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        // Hard cap mirrors backend (18 MB). Catch in the UI so the
        // operator gets a clean error rather than an S3 PUT failure.
        if (file.size > 18 * 1024 * 1024) {
          throw new Error(`${file.name} exceeds the 18 MB limit.`);
        }
        const ref = await upload(file);
        next.push(ref);
      }
      onChange(next);
    } catch (err) {
      setError((err as Error).message ?? "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const removeAt = (id: string) => {
    onChange(attachments.filter((a) => a.attachment_id !== id));
  };

  return (
    <div className="grid g8">
      <div className="row">
        {/* A <label> wrapping a hidden file input, wearing `.btn`. Kept as a
            label rather than promoted to a button because the click path is
            the browser's own; see the note in `problems` about the fact that
            neither the label nor the display:none input is reachable by
            keyboard — that is pre-existing and untouched here. */}
        <label
          className="btn sm"
          // State-derived: an upload is in flight, so `.btn`'s pointer is wrong.
          style={uploading ? { cursor: "wait", opacity: 0.6 } : undefined}
        >
          <Icon name="paperclip" size={11} stroke={2.5} />
          {uploading ? "Uploading…" : "Upload from computer"}
          <input
            type="file"
            multiple
            disabled={uploading}
            onChange={(e) => {
              handleFiles(e.target.files).then(() => {
                e.target.value = "";
              });
            }}
            style={{ display: "none" }}
          />
        </label>
        <DocumentFileSelect value="" ariaLabel="Pick from loan files" placeholder="Pick from loan files" allowClear={false}
          scopeKey={scopeKey} loading={isLoading} disabled={uploading || fromDoc.isPending}
          options={usable.map(document => ({ id: document.id, fileName: document.file_name || document.name, uploadedAt: document.uploaded_at, contentType: document.content_type, previewPath: document.preview_path, meta: document.category }))}
          loadPreview={(option, signal) => loadDocumentPickerPreview(api, option, signal)}
          onChange={documentId => {
            if (!usable.some(document => document.id === documentId)) return;
            setError(null);
            void fromDoc.mutateAsync({ loanId, documentId }).then(ref => {
              if (mounted.current && live.current.scopeKey === scopeKey) live.current.onChange([...live.current.attachments, ref]);
            }).catch(err => { if (mounted.current && live.current.scopeKey === scopeKey) setError(err instanceof Error ? err.message : "Failed to attach loan document."); });
          }} />
        {attachments.length > 0 && (
          <Sub>
            {attachments.length} attachment{attachments.length === 1 ? "" : "s"}
          </Sub>
        )}
      </div>
      {error && <StatusLine tone="bad">{error}</StatusLine>}
      {attachments.length > 0 && (
        <div className="row">
          {attachments.map((a) => (
            <AttachmentChip
              key={a.attachment_id}
              attachment={a}
              onRemove={() => removeAt(a.attachment_id)}
            />
          ))}
        </div>
      )}

    </div>
  );
}

function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: LenderAttachmentRef;
  onRemove: () => void;
}) {
  const isFromDoc = attachment.source === "system_doc_ref";
  return (
    <CellChip
      // Tone says where the file came from: a loan document, or an upload.
      tone={isFromDoc ? "acc" : "mut"}
      title={attachment.filename}
    >
      <Icon name={isFromDoc ? "doc" : "paperclip"} size={10} stroke={2.5} />
      {/* Bespoke measure — a filename chip must not push the composer wide. */}
      <span className="trunc" style={{ maxWidth: 220 }}>{attachment.filename}</span>
      {attachment.size_bytes > 0 && <span>{formatBytes(attachment.size_bytes)}</span>}
      <button
        type="button"
        className="linky"
        aria-label={`Remove ${attachment.filename}`}
        onClick={onRemove}
      >
        <Icon name="close" size={9} stroke={3} />
      </button>
    </CellChip>
  );
}

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}
