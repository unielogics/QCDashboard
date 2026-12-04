import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import type { DocumentFileOption } from "./documentFileSelect";
import { loadDocumentPickerPreview } from "./documentPickerPreview";

/** Resolve only the highlighted file through its existing authorized review route. */
export async function loadDocumentFilePreview(
  file: DocumentFileOption,
  context: { profileId?: string | null; bucketId?: string | null },
  api: <T>(path: string, options?: RequestInit) => Promise<T>,
  isCurrent: () => boolean,
  signal: AbortSignal,
): Promise<BucketFileReview> {
  const assertCurrent = () => { if (signal.aborted || !isCurrent()) throw new Error("The active file or signed-in account changed."); };
  assertCurrent();
  let review: BucketFileReview;
  if (file.previewPath) {
    review = await loadDocumentPickerPreview(api, file, signal);
  } else if (context.profileId) {
    const profileId = context.profileId;
    if (file.contentHash && !/^[a-f0-9]{64}$/i.test(file.contentHash)) throw new Error("Source reference needs review.");
    const hash = file.contentHash ? `?expected_content_hash=${encodeURIComponent(file.contentHash)}` : "";
    const result = await api<{ url: string; file?: BucketFileReview["file"] & { content_hash?: string | null }; sheets?: BucketFileReview["sheets"] }>(`/application-profiles/${encodeURIComponent(profileId)}/evidence/files/${encodeURIComponent(file.id)}/url${hash}`, { signal });
    assertCurrent();
    if (result.file && (result.file.id !== file.id || file.contentHash && result.file.content_hash && result.file.content_hash !== file.contentHash)) throw new Error("Source file changed. Review its current version.");
    const contentType = result.file?.content_type || file.contentType;
    if (!contentType) throw new Error("The source file type is unavailable. Refresh the file list before previewing it.");
    review = { file: result.file || { id: file.id, file_name: file.fileName, content_type: contentType }, preview_url: result.url, annotations: [], sheets: result.sheets ?? null };
  } else {
    const bucketId = context.bucketId || file.bucketId;
    if (!bucketId) throw new Error("Preview is unavailable for this file. Open its source to review it.");
    review = await api<BucketFileReview>(`/buckets/admin/${encodeURIComponent(bucketId)}/files/${encodeURIComponent(file.id)}/review`, { signal });
  }
  assertCurrent();
  if (review.file.id !== file.id) throw new Error("The preview does not match the selected file.");
  return { ...review, annotations: [] };
}
