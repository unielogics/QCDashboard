import { describe, expect, it } from "vitest";
import { currentTermsDelivery, deliveredToClient, isDeskRecord, termsReferenceMatches, type OfferDelivery } from "../offerDeliveryState";

const terms = { kind: "application_term_sheet", id: "terms-a", version: 2 };
const delivery = (id: string, version: number, sentAt: string, status = "sent"): OfferDelivery => ({
  id, subject: "Synthetic offer", status, sent_at: sentAt, recipient_emails: [],
  items: [{ id: `item-${id}`, kind: "application_term_sheet", item_key: `application_term_sheet:terms-a:v${version}`, label: "Financing terms", title: "Terms", file_name: "terms.pdf", content_type: "application/pdf", status: "pending", decision_status: "pending" }],
});

describe("current immutable client terms response", () => {
  it("recognizes the legacy client_terms reference without accepting another version", () => {
    expect(termsReferenceMatches({ ...terms, kind: "client_terms" }, terms)).toBe(true);
    expect(termsReferenceMatches({ ...terms, kind: "client_terms", version: 1 }, terms)).toBe(false);
    expect(termsReferenceMatches({ ...terms, kind: "production_term_sheet" }, terms)).toBe(false);
    expect(termsReferenceMatches(null, terms)).toBe(false);
  });
  it("matches source identity and version rather than the latest unrelated sent offer", () => {
    const old = delivery("old", 1, "2026-11-10T13:00:00Z"), current = delivery("current", 2, "2026-11-09T13:00:00Z");
    expect(currentTermsDelivery([old, current], terms)?.delivery.id).toBe("current");
    expect(currentTermsDelivery([old], terms)).toBeNull();
  });
  it("uses the latest successfully delivered copy and ignores failed or uncertain handoffs", () => {
    const first = delivery("first", 2, "2026-11-08T13:00:00Z"), latest = delivery("latest", 2, "2026-11-09T13:00:00Z");
    expect(currentTermsDelivery([delivery("failed", 2, "2026-11-10T13:00:00Z", "failed"), first, delivery("uncertain", 2, "2026-11-10T14:00:00Z", "sending"), latest], terms)?.delivery.id).toBe("latest");
  });
  it("supports explicit source metadata and never matches a different instrument or missing source", () => {
    const current = delivery("current", 2, "2026-11-09T13:00:00Z");
    current.items[0].item_key = undefined;
    expect(currentTermsDelivery([current], terms)).toBeNull();
    current.items[0].source_id = "terms-a"; current.items[0].source_version = 2;
    expect(currentTermsDelivery([current], terms)?.item.id).toBe("item-current");
    current.items[0].kind = "production_term_sheet";
    expect(currentTermsDelivery([current], terms)).toBeNull();
    expect(currentTermsDelivery([current], null)).toBeNull();
  });
});

describe("a decision the desk recorded with nothing sent", () => {
  const desk = (id: string, version: number, recordedAt: string, decision = "accepted"): OfferDelivery => ({
    ...delivery(id, version, "", "completed"), sent_at: null, origin: "desk_record", recorded_at: recordedAt,
    items: [{ ...delivery(id, version, "").items[0], status: decision, decision_status: decision, responded_at: recordedAt, responded_name: "Sample Underwriter", response_channel: "desk" }],
  });
  it("counts as the decision on that exact version although it was never sent", () => {
    const record = desk("desk", 2, "2026-11-12T09:00:00Z");
    expect(isDeskRecord(record)).toBe(true);
    expect(currentTermsDelivery([record], terms)?.item.response_channel).toBe("desk");
    expect(currentTermsDelivery([desk("old", 1, "2026-11-12T09:00:00Z")], terms)).toBeNull();
    expect(deliveredToClient([record], terms)).toBe(false);
    expect(deliveredToClient([record, delivery("sent", 2, "2026-11-10T13:00:00Z")], terms)).toBe(true);
    expect(deliveredToClient([delivery("failed", 2, "2026-11-10T13:00:00Z", "failed")], terms)).toBe(false);
  });
  it("keeps the recorded decision when the same version is sent to the client afterwards", () => {
    const record = desk("desk", 2, "2026-11-12T09:00:00Z"), later = delivery("later", 2, "2026-11-13T09:00:00Z");
    expect(currentTermsDelivery([later, record], terms)?.delivery.id).toBe("desk");
    const answered = delivery("answered", 2, "2026-11-13T09:00:00Z");
    answered.items[0] = { ...answered.items[0], status: "accepted", decision_status: "accepted", responded_at: "2026-11-14T09:00:00Z" };
    expect(currentTermsDelivery([record, answered], terms)?.delivery.id).toBe("answered");
  });
  it("leaves an open package as the current one until something is decided", () => {
    const first = delivery("first", 2, "2026-11-08T13:00:00Z"), latest = delivery("latest", 2, "2026-11-09T13:00:00Z");
    expect(currentTermsDelivery([first, latest], terms)?.delivery.id).toBe("latest");
    expect(currentTermsDelivery([first, latest, desk("declined", 2, "2026-11-07T09:00:00Z", "declined")], terms)?.item.decision_status).toBe("declined");
  });
});
