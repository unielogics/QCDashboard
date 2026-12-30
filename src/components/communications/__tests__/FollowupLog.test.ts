import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FollowupEntry } from "@/lib/concierge";
import { FollowupLog } from "../FollowupLog";

const grant: FollowupEntry = {
  kind: "auto_grant", channel: "sms", at: "2026-12-21T15:00:00Z", status: "recorded",
};
const render = (entries?: FollowupEntry[]) =>
  renderToStaticMarkup(createElement(FollowupLog, { entries }));

describe("application follow-up log", () => {
  it("stays hidden for an older API, empty log or ordinary staff actions alone", () => {
    expect(render()).toBe("");
    expect(render([])).toBe("");
    expect(render([{ ...grant, channel: null, kind: "response_attempt" }])).toBe("");
  });

  it.each([
    ["sms", "SMS"], ["whatsapp", "WhatsApp"], ["email", "Email"],
  ])("preserves separate %s receipts and their timestamps", (channel, name) => {
    const html = render([
      { ...grant, channel },
      { channel, kind: "auto_reminder", status: "delivered", at: "2026-12-21T15:10:02+00:00" },
      { channel, kind: "auto_accepted", status: "accepted", at: "2026-12-21T15:10:03Z" },
      { channel, kind: "auto_delivered", status: "delivered", at: "2026-12-21T15:10:12Z" },
      { channel, kind: "auto_reply", status: "reply", at: "2026-12-21T15:11:02.123456Z" },
    ]);
    expect(html).toContain("Follow-up log");
    expect(html).toContain(name);
    expect(html).toContain("10:11:02 AM ET");
    expect(html).toMatch(/Reply received.*Delivery confirmed.*Provider accepted.*Check-in created.*Permission recorded/);
    expect(html.match(/Delivery confirmed/g)).toHaveLength(1);
    expect(html).not.toMatch(/Reminders off|Verify outcome|Follow-up allowed/);
    expect(html).toContain("Earlier activity (1)");
  });

  it("keeps prior WhatsApp permissions and reservations without inferring a send outcome", () => {
    const prior = { ...grant, channel: "whatsapp" };
    const html = render([
      prior,
      { ...prior, kind: "auto_reminder", status: "pending" },
      { ...prior, kind: "auto_reminder", status: "reserved" },
      { ...prior, kind: "auto_revoke" },
    ]);
    expect(html).toContain("Permission recorded");
    expect(html).toContain("Reminders off");
    expect(html).toContain("Previous reservation · Verify outcome");
    expect(html).toContain("Follow-up permission revoked");
    expect(html).not.toMatch(/Queued|Awaiting provider|Canceled|Provider accepted|Delivery confirmed|Check-in failed/);
  });

  it("keeps confirmed WhatsApp cancellations and failures visible", () => {
    const html = render([
      { ...grant, channel: "whatsapp", kind: "auto_reminder", status: "cancelled" },
      { ...grant, channel: "whatsapp", kind: "auto_failed", status: "failed" },
    ]);
    expect(html).toContain("Canceled");
    expect(html).toContain("Check-in failed");
    expect(html).not.toMatch(/Reminders off|Verify outcome/);
  });

  it.each(["sms", "email"])("retains %s queue labels", channel => {
    const html = render([
      { ...grant, channel, kind: "auto_reminder", status: "pending" },
      { ...grant, channel, kind: "auto_reminder", status: "reserved" },
    ]);
    expect(html).toContain("Queued");
    expect(html).toContain("Awaiting provider confirmation");
  });

  it("uses fixed channel and status labels even for a blocked or uncertain result", () => {
    const html = render([
      { ...grant, kind: "auto_revoke", channel: "whatsapp" },
      { ...grant, kind: "auto_blocked", status: "blocked", channel: "email" },
      { ...grant, kind: "auto_uncertain", status: "uncertain" },
      { ...grant, kind: "response_attempt", channel: null },
    ]);
    for (const label of ["WhatsApp", "permission revoked", "Email", "Check-in blocked",
      "Send unconfirmed", "Human attempt"]) expect(html).toContain(label);
    expect(html).not.toMatch(/Delivery confirmed|Provider accepted|Reply received/);
  });

  it("drops unknown or mismatched fields and never renders arbitrary metadata", () => {
    const unsafe = "fixture@example.test";
    expect(render([
      { ...grant, channel: null }, { ...grant, channel: unsafe }, { ...grant, kind: unsafe },
      { ...grant, status: unsafe }, { ...grant, at: grant.at + unsafe },
      { ...grant, kind: "auto_delivered", status: "failed" },
      { ...grant, kind: "auto_unknown" }, { ...grant, kind: "constructor" },
    ])).toBe("");
    const extra = { ...grant, reference: unsafe, provider: unsafe, body: unsafe };
    const html = render(Array(30).fill(extra));
    expect(html).not.toContain(unsafe);
    expect(html.match(/<time /g)).toHaveLength(20);
  });
});
