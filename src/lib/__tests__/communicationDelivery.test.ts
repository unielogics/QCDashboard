import { describe, expect, it } from "vitest";
import { communicationDelivery, deliveryAccepted } from "../communicationDelivery";

describe.each(["sms", "email"] as const)("%s delivery handoff", channel => {
  it("keeps queued messages pending until the provider accepts them", () => {
    const input = { channel, status: "queued", canRetry: true };
    expect(communicationDelivery(input)).toMatchObject({
      accepted: false, pending: true, can_retry: false, action: "refresh",
    });
    expect(deliveryAccepted(input)).toBe(false);
    expect(deliveryAccepted({ channel, status: "sent" })).toBe(true);
  });

  it("never turns an unconfirmed handoff into a send retry", () => {
    expect(communicationDelivery({ channel, status: "failed", delivery: {
      status: "uncertain", label: "Delivery unconfirmed", action: "retry", can_retry: true,
    } })).toMatchObject({ accepted: false, uncertain: true, can_retry: false, action: "refresh" });
  });
});
