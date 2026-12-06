"use client";
import { useCallback, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Btn, Callout } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { usePartnerApi } from "@/hooks/usePartnerApi";
import { loadDocumentFilePreview } from "@/lib/documentFilePreview";
import { partnerDate } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";
const Review = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(m => m.BucketFileReviewPanel));
type File = { id: string; file_name: string; content_type: string; size_bytes: number; created_at: string };
export function PartnerDocuments({ profileId, files, onAuthorization, children }: { profileId: string | null; files: File[]; onAuthorization: () => void; children: ReactNode | ((canSubmit: boolean) => ReactNode) }) {
  const authority = usePartnerRead<{ active_scopes: string[] }>(`/application-profiles/${encodeURIComponent(profileId ?? "none")}/partner-authority`, Boolean(profileId), profileId ?? "none"), { call, identity } = usePartnerApi(profileId ?? "none");
  const [preview, setPreview] = useState<File | null>(null), live = useRef(identity); live.current = identity;
  const canView = authority.data?.active_scopes.includes("view_financial_documents"), canUpload = authority.data?.active_scopes.includes("upload_financial_documents");
  const load = useCallback(() => {
    if (!profileId || !preview || !canView) throw new Error("Current document access is unavailable.");
    return loadDocumentFilePreview({ id: preview.id, fileName: preview.file_name, contentType: preview.content_type, sizeBytes: preview.size_bytes }, { profileId }, call, () => live.current === identity, new AbortController().signal);
  }, [call, canView, identity, preview, profileId]);
  if (!canView) return <section className={styles.section}><h3>Client documents</h3><p>{authority.isPending && profileId ? "Checking document access…" : "Current client authorization is required before viewing or uploading financial records."}</p>{authority.error ? <Callout tone="bad">Document access could not be confirmed.</Callout> : null}<div className={styles.actions}><Btn onClick={onAuthorization}>Review client authorization</Btn></div></section>;
  return <div className={styles.detail}>{canUpload ? typeof children === "function" ? children(Boolean(authority.data?.active_scopes.includes("submit_to_qc"))) : children : <><p className={styles.muted}>Your current authorization permits viewing. Upload permission has not been recorded.</p><div className={styles.list}>{files.map(file => <div className={styles.file} key={file.id}><div className={styles.fileMain}><strong>{file.file_name}</strong><small>{partnerDate(file.created_at)}</small></div><ActionIcon icon="eye" label={`Preview ${file.file_name}`} onClick={() => setPreview(file)} /></div>)}{!files.length ? <p>No documents uploaded yet.</p> : null}</div></>}{preview && canView ? <Review key={`${identity}:${preview.id}`} activeFileId={preview.id} reviewKey={`${identity}:${preview.id}`} title={preview.file_name} loadReview={load} annotationsEnabled={false} onClose={() => setPreview(null)} /> : null}</div>;
}
