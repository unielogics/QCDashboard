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

  it("separates acceptance, delivery and reply times from reminder creation", () => {
    const html = render([
      grant,
      { ...grant, kind: "auto_reminder", status: "delivered", at: "2026-12-21T15:10:02+00:00" },
      { ...grant, kind: "auto_accepted", status: "accepted", at: "2026-12-21T15:10:03Z" },
      { ...grant, kind: "auto_delivered", status: "delivered", at: "2026-12-21T15:10:12Z" },
      { ...grant, kind: "auto_reply", status: "reply", at: "2026-12-21T15:11:02.123456Z" },
    ]);
    expect(html).toContain("Follow-up log");
    expect(html).toContain("SMS");
    expect(html).toContain("10:11:02 AM ET");
    expect(html).toMatch(/Reply received.*Delivery confirmed.*Provider accepted.*Check-in created.*Follow-up allowed/);
    expect(html.match(/Delivery confirmed/g)).toHaveLength(1);
    expect(html).toContain("Earlier activity (1)");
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
