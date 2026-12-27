import { describe, expect, it } from "vitest";
import {
  conciergeLabel, conciergeLink, draftChannel, duration, responseClock, scopedItems, validIntake, type ConciergeLead,
} from "@/lib/concierge";

const intake = "12345678-8765-4098-9000-000000000001";
const now = Date.parse("2026-12-28T15:00:00Z");
const lead = {
  intake_id: intake, priority: "waiting", status: "draft", verified: true,
  channel: "whatsapp", whatsapp: true, sms: true, due_at: "2026-12-28T15:02:00Z",
} as ConciergeLead;

describe("concierge projection", () => {
  it("fails closed on missing or ambiguous file identity", () => {
    expect(validIntake("../messages")).toBe(false);
    expect(validIntake("")).toBe(false);
    expect(validIntake(intake + "?session=secret")).toBe(false);
    expect(conciergeLink(intake)).toBe("/messages?view=concierge&intake_id=" + intake);
    expect(scopedItems([lead], intake)).toEqual([lead]);
    expect(scopedItems([lead], intake.replace(/1$/, "2"))).toEqual([]);
    expect(scopedItems([lead, lead], intake)).toEqual([]);
    expect(scopedItems([lead], "")).toEqual([]);
    expect(scopedItems([{ ...lead, intake_id: "secret" }], null)).toEqual([]);
    expect(conciergeLabel("unknown customer text")).toBe("Check file");
  });

  it("matches each grant independently and hides drafts when review or consent blocks contact", () => {
    expect(draftChannel(lead)).toBe("WhatsApp");
    expect(draftChannel({ ...lead, channel: "sms", whatsapp: false })).toBe("SMS");
    expect(draftChannel({ ...lead, channel: "sms", sms: false })).toBeNull();
    expect(draftChannel({ ...lead, whatsapp: false })).toBeNull();
    expect(draftChannel({ ...lead, verified: false })).toBeNull();
    expect(draftChannel({ ...lead, channel: "callback" })).toBeNull();
    for (const status of ["review", "closed", "suppressed"] as const) {
      expect(draftChannel({ ...lead, status })).toBeNull();
    }
  });

  it("uses a live deadline through staff takeover and only counts actual answers", () => {
    expect(responseClock(lead, now, true)).toEqual({ text: "2m 0s left", overdue: false });
    expect(responseClock({ ...lead, handoff: true }, now + 119_900, true).text).toBe("1s left");
    expect(responseClock(lead, now + 120_000, true).overdue).toBe(true);
    expect(responseClock(lead, now + 120_000, false)).toEqual({ text: "Outside coverage", overdue: false });
    expect(responseClock({ ...lead, due_at: null }, now, true).text).toBe("No deadline");
    expect(responseClock({ ...lead, due_at: null, accepted_at: lead.due_at }, now, true).text).toBe("Response logged");
    expect(responseClock({ ...lead, accepted_at: lead.due_at }, now + 130_000, true).text).toBe("10s overdue");
    expect(responseClock({ ...lead, status: "closed" }, now + 130_000, true).text).toBe("Closed");
    expect(responseClock({ ...lead, status: "suppressed" }, now + 130_000, true).text).toBe("Contact blocked");
    expect(duration(0)).toBe("0s");
    expect(duration(null)).toBe("—");
    expect(duration(3660)).toBe("1h 1m");
  });
});
