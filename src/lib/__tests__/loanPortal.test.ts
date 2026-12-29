import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api";
import { maxProofBytes, proofFormat, reportForm, uncertainResult } from "../loanPortal";

const pdf = new File(["%PDF-1.7\n%%EOF"], "report.PDF", { type: "application/pdf" });
const png = new File([new Uint8Array([137,80,78,71,13,10,26,10])], "scan.png", { type: "image/png" });

describe("wire proof screening", () => {
  it("accepts eligible customer proofs and restricts private staff attachments to PDF", async () => {
    await expect(proofFormat(pdf, true)).resolves.toBe("application/pdf");
    await expect(proofFormat(png, false)).resolves.toBe("image/png");
    await expect(proofFormat(png, true)).rejects.toThrow("PDF");
    await expect(proofFormat(new File(["RIFF1234WEBP"], "transfer.webp"), false)).resolves.toBe("image/webp");
    await expect(proofFormat(new File([new Uint8Array([255,216,255])], "receipt.jpg"), false)).resolves.toBe("image/jpeg");
  });

  it("rejects empty, oversized, disguised, mismatched and truncated uploads", async () => {
    const invalid = [
      new File([], "empty.png"),
      new File([new Uint8Array(maxProofBytes + 1)], "test.pdf"),
      new File(["bank transfer"], "scan.pdf", { type: "application/pdf" }),
      new File([pdf], "scan.jpeg", { type: "image/jpeg" }),
      new File([png], "scan.png", { type: "image/jpeg" }),
      new File(["%PDF-1.6"], "truncated.pdf"),
    ];
    for (const file of invalid) await expect(proofFormat(file, false)).rejects.toThrow();
  });
});

describe("wire transport", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preserves the browser multipart boundary and normal API auth and JSON headers", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetchMock);
    const body = reportForm({
      amount_cents: 12507, extra_to_principal: false, reference: "A-7", proof: pdf,
      sent_on: "2026-10-18", idempotency_key: "wire-id", transfer_method: "wire",
    });
    await api("/loan-portal/loans/id/reports", { method: "POST", body, authToken: "fixture" });
    const options: RequestInit = fetchMock.mock.calls[0][1];
    expect(options.headers).toEqual({ Authorization: "Bearer fixture" });
    expect(new Request("https://example.test", options).headers.get("Content-Type")).toContain("multipart/form-data; boundary=");
    expect(body.get("amount_cents")).toEqual("12507");
    expect(body.get("extra_to_principal")).toBe("false");
    expect(body.get("proof")).toBe(pdf);
    expect(body.get("idempotency_key")).toBe("wire-id");
    expect(body.get("transfer_method")).toBe("wire");
    await api("/loan-portal/loans/id/preview", { method: "POST", body: "{}" });
    expect(fetchMock.mock.calls[1][1].headers).toEqual({ "Content-Type": "application/json" });
  });

  it("does not post an absent admin PDF or stringify undefined values", () => {
    const body = reportForm({ action: "confirm", version: "v1", idempotency_key: "r1", note: undefined,
      staff_pdf: undefined, received_cents: 10000, bank_reference: "wire-9", received_on: "2026-10-18" });
    expect(body.has("staff_pdf")).toBe(false);
    expect(body.has("note")).toBe(false);
  });

  it("reuses the same command only when its result might already be committed", () => {
    for (const status of [408, 429, 500, 502]) expect(uncertainResult(new ApiError(status, ""))).toBe(true);
    for (const status of [400, 403, 409, 422]) expect(uncertainResult(new ApiError(status, ""))).toBe(false);
    expect(uncertainResult(new TypeError("network timeout"))).toBe(true);
  });
});
