import { expect, test } from "vitest";
import { isMetaSpend, type MetaSpend } from "../metaSpend";

const sample: MetaSpend = {
  automation: "scheduled", error: null, last_attempt_at: "2026-03-10T14:25:00Z",
  report: {
    source: "meta_api", recorded_at: "2026-03-10T14:26:00.125+00:00", date_from: "2026-03-07",
    date_to: "2026-03-09", spend_cents: 845, clicks: 23, impressions: 345,
    campaigns: [{ campaign_id: "90071992547409999", label: null, spend_cents: 845 }],
    days: [{ day: "2026-03-07", spend_cents: 800 }, { day: "2026-03-08", spend_cents: 0 },
      { day: "2026-03-09", spend_cents: 45 }],
  },
};
const report = sample.report!;
const reported = { ...report, source: "reported", clicks: null, impressions: null, days: [],
  campaigns: [{ campaign_id: null, label: "Previous campaign - March", spend_cents: 845 }] };

test("accepts New York calendar dates through a DST boundary and precise IDs", () => {
  expect(isMetaSpend(sample)).toBe(true);
  expect(isMetaSpend({ ...sample, automation: "attention", error: "rate_limit" })).toBe(true);
  expect(isMetaSpend({ ...sample, report: { ...report, source: "verified_csv", clicks: null } })).toBe(true);
  expect(isMetaSpend({ automation: "unconfigured", last_attempt_at: null, report: null, error: null })).toBe(true);
});
test("permits reconciled sparse days and distinguishes a recorded zero from an absent report", () => {
  expect(isMetaSpend({ ...sample, report: { ...report, days: [report.days[0], report.days[2]] } })).toBe(true);
  expect(isMetaSpend({ ...sample, report: { ...report, clicks: 0, impressions: 0, spend_cents: 0, campaigns: [], days: [] } })).toBe(true);
});
test("period reports can contain plain labels but no daily values or private details", () => {
  expect(isMetaSpend({ ...sample, report: reported })).toBe(true);
  for (const field of [{ days: report.days }, { campaigns: report.campaigns }, { email: "never@example.test" },
    ...["", " ", "name@example.test", "a".repeat(73), "https://example.test", "<script>"].map(label =>
      ({campaigns: [{ ...reported.campaigns[0], label }]}))]) {
    expect(isMetaSpend({ ...sample, report: { ...reported, ...field } })).toBe(false);
  }
});
test("rejects inconsistent dollars, invalid counters, scope and identity ambiguity", () => {
  const campaign = report.campaigns[0];
  for (const field of [{ campaigns: [] }, { days: [] }, { recorded_at: "tomorrow" }, { date_from: "2026-04-31" },
    { date_from: "2023-03-07" }, { date_to: "2026-03-01" }, { source: "other" }, { clicks: 0.1 }, { impressions: -2 },
    { days: [report.days[1], ...report.days] }, { days: [...report.days].reverse() }, { days: report.days.slice(1) },
    { campaigns: [campaign, { ...campaign, spend_cents: 0 }] }, { campaigns: [{ ...campaign, label: "Private" }] },
    ...[123, null, "", "01", "1E+11", "name@example.test"].map(campaign_id => ({campaigns:[{...campaign,campaign_id}]})),
    ...[-1, 0, 12.3, Number.MAX_SAFE_INTEGER + 1].map(spend_cents => ({spend_cents}))]) {
    expect(isMetaSpend({ ...sample, report: { ...report, ...field } })).toBe(false);
  }
  for (const field of [{ automation: "injected" }, { error: "sensitive" }, { last_attempt_at: "earlier" },
    { token: "secret" }, { report: {} }, { report: "bad" }]) expect(isMetaSpend({ ...sample, ...field })).toBe(false);
});
