import { describe, expect, it } from "vitest";
import { documentFileOptions, documentFileTimestamp, documentFileUploadLabel, type DocumentFileOption } from "../documentFileSelect";
import { loadDocumentFilePreview } from "../documentFilePreview";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";

const files: DocumentFileOption[] = [
  { id: "unknown", fileName: "No date.pdf" },
  { id: "old", fileName: "BANK January.PDF", uploadedAt: "2026-01-02T10:00:00Z" },
  { id: "tie-a", fileName: "Loan balance.pdf", uploadedAt: "2026-12-03T15:00:00Z" },
  { id: "tie-b", fileName: "Other.pdf", uploadedAt: "2026-12-03T10:00:00-05:00" },
  { id: "invalid", fileName: "Invalid.pdf", uploadedAt: "not a date", meta: "BANK" },
];
describe("document filename filtering and uploaded date ordering", () => {
  it("defaults to newest first without mutating source options", () => { expect(documentFileOptions(files).map(file => file.id)).toEqual(["tie-a", "tie-b", "old", "unknown", "invalid"]); expect(files[0].id).toBe("unknown"); });
  it("keeps unknown dates last in oldest order and preserves equal timestamp ties", () => { expect(documentFileOptions(files, "", "oldest").map(file => file.id)).toEqual(["old", "tie-a", "tie-b", "unknown", "invalid"]); });
  it("searches filename case-insensitively and ignores descriptions", () => { expect(documentFileOptions(files, "  bank JAN  ").map(file => file.id)).toEqual(["old"]); expect(documentFileOptions(files, "zz")).toEqual([]); });
  it("does not turn missing or impossible upload dates into the current day", () => { for (const value of [undefined, null, "", "not a date", "2026-02-30", "2026-99-99", "2026-12-03T99:00:00Z"]) expect(documentFileTimestamp(value)).toBeNull(); expect(documentFileTimestamp("2026-12-03T15:00:00Z")).toBe(Date.parse("2026-12-03T15:00:00Z")); });
  it("labels an actual firm-time upload date and explicitly labels unknown dates", () => { expect(documentFileUploadLabel("2026-12-03T02:00:00Z")).toContain("Dec 2, 2026"); expect(documentFileUploadLabel(null)).toBe("Upload date unavailable"); });
  it("retains all caller eligibility and metadata rather than selecting or removing disabled rows", () => { const row = { ...files[1], disabled: true, bucketId: "scope" }; expect(documentFileOptions([row], "bank")[0]).toBe(row); });
});

const review: BucketFileReview = { file: { id: "old", file_name: "BANK January.PDF", content_type: "application/pdf" }, preview_url: "https://files.example.test/authorized", annotations: [] };
describe("authorized selected-file preview", () => {
  it("loads exactly the selected bucket file and passes the abort signal", async () => { const calls: Array<{ path: string; signal?: AbortSignal | null }> = [], controller = new AbortController(); const result = await loadDocumentFilePreview(files[1], { bucketId: "bucket/one" }, async <T>(path: string, options?: RequestInit) => { calls.push({ path, signal: options?.signal }); return review as T; }, () => true, controller.signal); expect(calls).toEqual([{ path: "/buckets/admin/bucket%2Fone/files/old/review", signal: controller.signal }]); expect(result).toEqual(review); });
  it("never starts a read after the file/account scope changed or the request was aborted", async () => { let reads = 0; const api = async <T>() => { reads++; return review as T; }, controller = new AbortController(); await expect(loadDocumentFilePreview(files[1], { bucketId: "b" }, api, () => false, controller.signal)).rejects.toThrow(/changed/); controller.abort(); await expect(loadDocumentFilePreview(files[1], { bucketId: "b" }, api, () => true, controller.signal)).rejects.toThrow(/changed/); expect(reads).toBe(0); });
  it("rejects a late response from a previous scope and mismatched file IDs", async () => { let current = true; await expect(loadDocumentFilePreview(files[1], { bucketId: "b" }, async <T>() => { current = false; return review as T; }, () => current, new AbortController().signal)).rejects.toThrow(/changed/); await expect(loadDocumentFilePreview(files[1], { bucketId: "b" }, async <T>() => ({ ...review, file: { ...review.file, id: "wrong" } }) as T, () => true, new AbortController().signal)).rejects.toThrow(/match/); });
  it("loads exact profile source metadata and a signed URL without fetching the full workspace", async () => { const paths: string[] = []; const result = await loadDocumentFilePreview(files[1], { profileId: "profile one" }, async <T>(path: string) => { paths.push(path); return { url: review.preview_url, file: { ...review.file, size_bytes: 10 } } as T; }, () => true, new AbortController().signal); expect(paths).toEqual(["/application-profiles/profile%20one/evidence/files/old/url"]); expect(result.file.id).toBe("old"); expect(result.file.content_type).toBe("application/pdf"); });
  it("uses a server-provided scoped preview path and strips write-only annotations", async () => { const paths: string[] = []; const result = await loadDocumentFilePreview({ ...files[1], previewPath: "/api/v1/operator-files/file-one/evidence/old/preview", contentType: "application/pdf" }, {}, async <T>(path: string) => { paths.push(path); return { url: review.preview_url } as T; }, () => true, new AbortController().signal); expect(paths).toEqual(["/operator-files/file-one/evidence/old/preview"]); expect(result.annotations).toEqual([]); });
  it("binds profile previews to the exact source hash and rejects changed metadata", async () => { const hash = "a".repeat(64), paths: string[] = []; await expect(loadDocumentFilePreview({ ...files[1], contentHash: hash }, { profileId: "profile" }, async <T>(path: string) => { paths.push(path); return { url: review.preview_url, file: { ...review.file, content_hash: "b".repeat(64) } } as T; }, () => true, new AbortController().signal)).rejects.toThrow(/changed/); expect(paths).toEqual([`/application-profiles/profile/evidence/files/old/url?expected_content_hash=${hash}`]); });
});
