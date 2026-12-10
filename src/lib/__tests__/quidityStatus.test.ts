import { describe, expect, it } from "vitest";
import { quidityDeliveryAttempts, quidityDeliveryOutcome, quidityStatusPending, quidityStatusPresentation, quidityStatusReceivedDate, readQuidityStatus } from "../quidityStatus";
import { deliveryEvent, statusFixture } from "./fixtures/quidityStatusFixture";

describe("Quidity saved delivery status", () => {
  it("makes provider-listed receipt count distinct from unconfirmed matching", () => {
    const view = quidityStatusPresentation(statusFixture()); expect(view.label).toBe("6 received · matching pending"); expect(view.tone).toBe("warn"); expect(view.description).toContain("individual file receipt matching remains unconfirmed");
  });
  it("uses blue application acknowledgement independently of document receipt proof", () => {
    const summary = statusFixture({ status: "application_received", uncertain_upload_count: 0, provider_received_count: 0 });
    expect(quidityStatusPresentation(summary)).toMatchObject({ label: "Application received", tone: "acc" });
  });
  it("reserves green for recorded historical receipts and does not imply current file readiness", () => {
    const summary = statusFixture({ status: "documents_confirmed", confirmed_upload_count: 6, uncertain_upload_count: 0 });
    expect(quidityStatusPresentation(summary)).toMatchObject({ label: "6 confirmed receipts", tone: "ok" }); expect(quidityStatusPresentation(summary).description).toContain("historical");
    expect(quidityStatusPresentation({ ...summary, confirmed_upload_count: 0 }).tone).not.toBe("ok");
  });
  it("keeps confirmed counts and dates after a provider refresh or status read fails", () => {
    const summary = statusFixture({ status: "documents_confirmed", confirmed_upload_count: 6, uncertain_upload_count: 0, last_received_at: "2026-12-10T12:00:00Z", provider_error: true });
    expect(quidityStatusPresentation(summary)).toMatchObject({ label: "6 confirmed receipts", tone: "ok", warning: "Refresh failed" });
    expect(quidityStatusPresentation(summary, true)).toMatchObject({ label: "6 confirmed receipts", warning: "Status check failed" });
    expect(quidityStatusReceivedDate(summary)?.value).toBe("2026-12-10T12:00:00Z");
  });
  it("shows unknown status without cached evidence rather than not submitted or received", () => { expect(quidityStatusPresentation(null, true)).toMatchObject({ label: "Status unavailable", tone: "warn" }); });
  it("shows unconfigured and pending states without a receipt check", () => {
    expect(quidityStatusPresentation(statusFixture({ configured: false })).label).toBe("Not configured");
    const summary = statusFixture({ status: "sending", pending_upload_count: 2, uncertain_upload_count: 0 }); expect(quidityStatusPending(summary)).toBe(true); expect(quidityStatusPresentation(summary).tone).toBe("mut");
  });
  it("never borrows an application acknowledgement date as a document receipt date", () => { const summary = statusFixture({ provider_last_received_at: null }); expect(quidityStatusReceivedDate(summary)).toEqual({ label: "Provider receipt", value: null }); });
  it("does not substitute the application date when an uncertain document count has no provider observation", () => { expect(quidityStatusReceivedDate(statusFixture({ provider_received_count: null }))).toEqual({ label: "Provider receipt", value: null }); });
  it("uses the newer provider receipt date for an aggregate matching-pending label despite older ledger receipts", () => { const summary = statusFixture({ confirmed_upload_count: 4, last_received_at: "2026-12-09T10:00:00Z" }); expect(quidityStatusReceivedDate(summary)).toEqual({ label: "Provider receipt", value: summary.provider_last_received_at }); });
  it("rejects malformed or missing proof fields", () => { expect(() => readQuidityStatus({ status: "documents_confirmed" })).toThrow(); expect(quidityStatusPresentation({ status: "documents_confirmed" } as never).tone).not.toBe("ok"); });
  it("shows a real delivery failure as attention while retaining known records in detail", () => { expect(quidityStatusPresentation(statusFixture({ failed_upload_count: 1 }))).toMatchObject({ label: "Needs attention", tone: "bad" }); });
});
describe("safe append-only request log", () => {
  it("groups only explicit attempt UUIDs, retaining actual start/finish/code for that request", () => {
    const finish = deliveryEvent(), start = deliveryEvent({ id: "event-upload-started", event_type: "started", occurred_at: "2026-12-10T12:00:00Z", http_status: null, outcome: "started", request_finished_at: null, request_id: null });
    const another = deliveryEvent({ id: "event-second", attempt_id: "attempt-other", request_id: "req_other", request_started_at: "2026-12-10T11:00:00Z" });
    const attempts = quidityDeliveryAttempts([start, finish, another]); expect(attempts).toHaveLength(2); expect(attempts[0]).toMatchObject({ http_status: 201, request_id: "req_synthetic_upload", request_finished_at: "2026-12-10T12:00:02Z" });
  });
  it("does not treat GET200 as an upload acknowledgement or invent a refresh sequence", () => {
    const event = deliveryEvent({ operation: "get_application", outcome: "checked", http_status: 200, attempt_number: null }); expect(quidityDeliveryOutcome(event)).toBe("Provider status checked"); expect(event.attempt_number).toBeNull();
  });
  it("does not imply a started-only request remains active indefinitely", () => { const event = deliveryEvent({ event_type: "started", outcome: "started", http_status: null, request_finished_at: null }); expect(quidityDeliveryOutcome(event)).toBe("Started · result not recorded"); expect(event.http_status).toBeNull(); expect(event.request_finished_at).toBeNull(); });
  it("keeps an HTTP201 upload with uncertain receipt explicitly unconfirmed", () => { expect(quidityDeliveryOutcome(deliveryEvent())).toBe("Result not confirmed"); });
});
