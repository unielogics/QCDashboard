import { describe, expect, it } from "vitest";
import { partnerDate, partnerListQuery, partnerMoney, partnerViewerKey } from "../partnerWorkspace";
describe("partner workspace display and request boundaries", () => {
  it("expires private state when a firm's membership or administrator capability changes", () => {
    const viewer = { authReady: true, authScope: "clerk:partner:session", data: { id: "partner", role: "dealer_partner", referral_partner_company_id: "firm-one", referral_partner_company_admin: true } };
    expect(partnerViewerKey(viewer)).not.toBe(partnerViewerKey({ ...viewer, data: { ...viewer.data, referral_partner_company_id: "firm-two" } }));
    expect(partnerViewerKey(viewer)).not.toBe(partnerViewerKey({ ...viewer, data: { ...viewer.data, referral_partner_company_admin: false } }));
    expect(partnerViewerKey({ ...viewer, authScope: null })).toBe(""); expect(partnerViewerKey({ ...viewer, authReady: false })).toBe("");
  });
  it("preserves date-only follow-ups across New York DST and UTC boundaries", () => {
    expect(partnerDate("2027-01-01")).toBe("Jan 1, 2027");
    expect(partnerDate("2027-03-14")).toBe("Mar 14, 2027");
    expect(partnerDate("2027-11-07")).toBe("Nov 7, 2027");
  });
  it("dates timestamped events in New York without changing date-only follow-ups", () => { expect(partnerDate("2027-01-01T02:00:00Z")).toBe("Dec 31, 2026"); expect(partnerDate("2027-01-01")).toBe("Jan 1, 2027"); });
  it("does not turn missing or malformed dates into today", () => {
    for (const value of [null, undefined, "", "not-a-date", "2027-02-30", "2027-13-01"]) expect(partnerDate(value)).toBe("—");
  });
  it("retains legitimate zero and distinguishes missing compensation", () => {
    expect(partnerMoney(0, true)).toBe("$0.00"); expect(partnerMoney(null, true)).toBe("—"); expect(partnerMoney(undefined)).toBe("—");
    expect(partnerMoney(150050, true)).toBe("$1,500.50"); expect(partnerMoney(6500)).toBe("$6,500.00");
  });
  it("formats recorded reversals without hiding their sign", () => { expect(partnerMoney(-12500, true)).toBe("-$125.00"); expect(partnerMoney(Number.NaN)).toBe("—"); expect(partnerMoney(Infinity)).toBe("—"); });
  it("sends the entire server filter scope with bounded paging and no client-selected firm", () => {
    const url = new URL(partnerListQuery({ q: "  Morgan & Co  ", status: "archived", program: "sba_7a", assignee: "member-two", followUp: "due", sort: "follow_up", offset: 25 }), "https://synthetic.test");
    expect(url.pathname).toBe("/partner-workspace/leads"); expect(Object.fromEntries(url.searchParams)).toEqual({ q: "Morgan & Co", status: "archived", sort: "follow_up", limit: "25", offset: "25", program_key: "sba_7a", assignee_id: "member-two", follow_up: "due" });
    expect(url.searchParams.has("company_id")).toBe(false); expect(url.searchParams.has("broker_user_id")).toBe(false);
  });
  it("loads saved prospects separately without fabricating an application", () => {
    const url = new URL(partnerListQuery({ q: "", status: "ready", program: "", assignee: "", followUp: "", sort: "updated", offset: 0 }, true), "https://synthetic.test");
    expect(url.pathname).toBe("/partner-workspace/prospects"); expect(url.searchParams.has("program_key")).toBe(false); expect(url.searchParams.get("status")).toBe("ready");
  });
});
