import { describe, expect, it, vi } from "vitest";
import { loadDocumentPickerPreview } from "../documentPickerPreview";

const source = { id: "file-a", fileName: "Financials.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", uploadedAt: "2026-12-03T15:00:00Z", sizeBytes: 321, previewPath: "/application-profiles/profile-a/evidence/files/file-a/url" };

describe("authorized picker preview", () => {
  it("uses the exact authorized route and cancellation signal, preserving the highlighted file identity", async () => {
    const controller = new AbortController(), sheets = { sheet_names: ["Sheet1"], sheets: [] };
    const api = vi.fn(async () => ({ url: "https://storage.test/file-a", sheets }));
    const review = await loadDocumentPickerPreview(api, source, controller.signal);
    expect(api).toHaveBeenCalledWith(source.previewPath, { signal: controller.signal });
    expect(review).toEqual({ file: { id: source.id, file_name: source.fileName, content_type: source.contentType, created_at: source.uploadedAt, size_bytes: 321 }, preview_url: "https://storage.test/file-a", annotations: [], sheets });
  });
  it.each([undefined, "https://other.test/file", "//other.test/file", "/\\other.test/file", "/file\n/header"])('refuses a missing or non-local preview path: %s', async previewPath => {
    const api = vi.fn();
    await expect(loadDocumentPickerPreview(api, { ...source, previewPath }, new AbortController().signal)).rejects.toThrow(/preview is not available/);
    expect(api).not.toHaveBeenCalled();
  });
  it("does not accept a returned insecure or executable preview URL", async () => {
    for (const url of ["http://storage.test/file", "javascript:alert(1)"]) {
      await expect(loadDocumentPickerPreview(async () => ({ url }) as never, source, new AbortController().signal)).rejects.toThrow(/link is unavailable/);
    }
  });
  it("does not expose a response after cancellation", async () => {
    const controller = new AbortController();
    const api = async () => { controller.abort(); return { url: "https://storage.test/file" } as never; };
    await expect(loadDocumentPickerPreview(api, source, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
  it("normalizes an API prefix without inventing missing upload dates", async () => {
    const api = vi.fn(async (_path: string, _options?: RequestInit) => ({ url: "https://storage.test/file" }));
    const review = await loadDocumentPickerPreview(api, { id: "file", fileName: "Legacy.pdf", previewPath: "/api/v1/documents/file/preview" }, new AbortController().signal);
    expect(api.mock.calls[0][0]).toBe("/documents/file/preview");
    expect(review.file.created_at).toBeUndefined();
  });
  it("previews current replacement metadata from the exact server binary instead of stale candidate details", async () => {
    const review = await loadDocumentPickerPreview(async () => ({ url: "https://storage.test/replacement", file: { id: source.id, file_name: "Replacement.pdf", content_type: "application/pdf", uploaded_at: "2026-12-03T18:00:00Z", size_bytes: 456 } }), source, new AbortController().signal);
    expect(review.file).toEqual({ id: source.id, file_name: "Replacement.pdf", content_type: "application/pdf", created_at: "2026-12-03T18:00:00Z", size_bytes: 456 });
  });
  it("keeps authoritative unknown legacy dates unknown and rejects another file's metadata", async () => {
    const review = await loadDocumentPickerPreview(async () => ({ url: "https://storage.test/current", file: { id: source.id, file_name: "Legacy.pdf", uploaded_at: null } }), source, new AbortController().signal);
    expect(review.file.created_at).toBeUndefined();
    await expect(loadDocumentPickerPreview(async () => ({ url: "https://storage.test/other", file: { id: "other-file", file_name: "Other.pdf" } }), source, new AbortController().signal)).rejects.toThrow(/does not match/);
  });
});
