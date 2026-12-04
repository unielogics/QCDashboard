import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";

type PreviewSource = {
  id: string;
  fileName: string;
  previewPath?: string | null;
  contentType?: string | null;
  uploadedAt?: string | null;
  sizeBytes?: number | null;
};
type PreviewResponse = {
  url: string;
  sheets?: BucketFileReview["sheets"];
  file?: { id: string; file_name: string; content_type?: string | null; size_bytes?: number | null; uploaded_at?: string | null; created_at?: string | null };
};

/** Fetch the caller's authorized file URL only when the picker previews it. */
export async function loadDocumentPickerPreview(
  api: (path: string, options?: RequestInit) => Promise<PreviewResponse>,
  source: PreviewSource,
  signal: AbortSignal,
): Promise<BucketFileReview> {
  if (signal.aborted) throw new DOMException("Preview cancelled", "AbortError");
  const resource = source.previewPath?.replace(/^\/api\/v1(?=\/)/, "");
  if (!resource?.startsWith("/") || resource.startsWith("//") || resource.includes("\\") || /[\r\n]/.test(resource)) {
    throw new Error("A preview is not available for this file.");
  }
  const result = await api(resource, { signal });
  if (signal.aborted) throw new DOMException("Preview cancelled", "AbortError");
  if (result.file && result.file.id !== source.id) throw new Error("The preview does not match the selected file.");
  if (new URL(result.url).protocol !== "https:") throw new Error("The file preview link is unavailable.");
  const file = result.file;
  const uploadedAt = file ? file.uploaded_at ?? file.created_at : source.uploadedAt;
  const sizeBytes = file ? file.size_bytes : source.sizeBytes;
  return {
    file: {
      id: source.id,
      file_name: file?.file_name || source.fileName,
      content_type: file?.content_type || source.contentType || "application/octet-stream",
      ...(uploadedAt ? { created_at: uploadedAt } : {}),
      ...(sizeBytes != null ? { size_bytes: sizeBytes } : {}),
    },
    preview_url: result.url,
    annotations: [],
    sheets: result.sheets ?? null,
  };
}
