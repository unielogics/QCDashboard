import { describe, expect, it } from "vitest";
import { campaignCostsPath, campaignMoney, campaignUnitCost, isCampaignCostsRead, type CampaignCostsRead } from "@/lib/campaignCosts";

const range = { from: "2026-12-01", to: "2026-12-05" };
const report: CampaignCostsRead = {
  status: "ready", date_from: range.from, date_to: range.to, coverage_from: range.from, coverage_to: range.to,
  timezone: "America/New_York", currency: "USD", last_synced_at: "2026-12-05T15:00:00Z",
  account_spend: 100, account_link_clicks: 50, account_outbound_clicks: 30, account_cost_per_click: 2,
  unmapped_spend: 20, unmapped_ads: 1,
  rows: [{
    campaign: "underwriting_secrets", content: "earnings_gap", ad_ids: ["4381", "4382"], cohort_matched: true,
    spend: 80, link_clicks: 40, outbound_clicks: 30, cost_per_click: 2, website_leads: 5, cost_per_lead: 16,
    playbook_signups: 5, application_starts: 0, application_submissions: 1, funding_confirmations: 0,
    cost_per_submission: 80, cost_per_funded: null,
  }],
};

const noMetrics = {
  account_spend: null, account_link_clicks: null, account_outbound_clicks: null,
  account_cost_per_click: null, unmapped_ads: null, unmapped_spend: null, rows: [],
};

describe("Meta cost reporting scope", () => {
  it("only sends dates, even if passed directory filters", () => {
    const input = { ...range, q: "sensitive", partner_user_id: "example", variant_filter: "all" };
    expect(campaignCostsPath(input)).toBe("/admin/ai-underwriter-leads/campaign-costs?date_from=2026-12-01&date_to=2026-12-05");
  });
  it("allows 366 days inclusive across a leap year, rejecting longer or invalid dates", () => {
    expect(campaignCostsPath({ from: "2024-01-01", to: "2024-12-31" })).toBeTruthy();
    expect(campaignCostsPath({ from: "2024-01-01", to: "2025-01-01" })).toBeNull();
    expect(campaignCostsPath({ from: "2025-02-29", to: "2025-03-01" })).toBeNull();
    expect(campaignCostsPath({ from: range.to, to: range.from })).toBeNull();
  });
  it("accepts complete and explicitly stale snapshots for the selected period", () => {
    expect(isCampaignCostsRead(report, range)).toBe(true);
    expect(isCampaignCostsRead({ ...report, status: "stale" }, range)).toBe(true);
    expect(isCampaignCostsRead({ ...report, status: "incomplete", ...noMetrics, coverage_from: range.to }, range)).toBe(true);
  });
  it.each([
    { status: "incomplete" }, { status: "bad" }, { coverage_from: range.to }, { coverage_to: range.from },
    { date_from: range.to }, { timezone: "bad/zone" }, { currency: "email@example.org" },
    { account_spend: -1 }, { account_link_clicks: 0.1 }, { account_cost_per_click: NaN },
    { rows: [...report.rows, ...report.rows] },
    { rows: [{ ...report.rows[0], ad_ids: ["4381", "4381"] }] },
    { rows: [], status: "incomplete", coverage_from: range.to }, { rows: [], status: "not_connected" },
    { rows: [], status: "pending" }, { rows: [], status: "configuration_error" },
    { rows: [], coverage_from: null }, { rows: [], coverage_to: null }, { rows: [], timezone: null },
    { rows: [], currency: null }, { rows: [], last_synced_at: null }, { rows: [], account_spend: null },
    { rows: [], status: "authorization", coverage_from: range.to },
  ])("rejects malformed reports and duplicate ads or creatives %j", fields => {
    expect(isCampaignCostsRead({ ...report, ...fields }, range)).toBe(false);
  });
  it("allows one ad to map to distinct creatives on different days", () => {
    const rows = [...report.rows, { ...report.rows[0], content: "tax_filing" }];
    expect(isCampaignCostsRead({ ...report, rows }, range)).toBe(true);
  });
  it("allows account-only coverage with unknown clicks and recognizes a disabled account", () => {
    expect(isCampaignCostsRead({ ...report, rows: [], account_link_clicks: null, account_cost_per_click: null }, range)).toBe(true);
    expect(isCampaignCostsRead({ ...report, status: "not_connected", ...noMetrics, last_synced_at: null, timezone: null, currency: null, coverage_from: null, coverage_to: null }, range)).toBe(true);
  });
  it.each([
    { content: "image_b" }, { content: "constructor" }, { ad_ids: ["0"] }, { ad_ids: ["client@example.org"] },
    { cohort_matched: undefined }, { website_leads: -1 }, { spend: Infinity }, { cost_per_lead: "0" },
  ])("rejects unsafe creative fields %j", fields => {
    expect(isCampaignCostsRead({ ...report, rows: [{ ...report.rows[0], ...fields }] }, range)).toBe(false);
  });
});

describe("Unit costs", () => {
  it("distinguishes zero, unavailable inputs and zero denominators", () => {
    expect(campaignMoney(0, "USD")).toBe("$0.00");
    expect(campaignMoney(12.34, "EUR")).toBe("€12.34");
    expect(campaignMoney(10, null)).toBe("Unknown");
    expect(campaignUnitCost("USD", null, null, 0)).toBe("Unknown");
    expect(campaignUnitCost("USD", 10, null, null)).toBe("Unknown");
    expect(campaignUnitCost("USD", 0, null, 0)).toBe("N/A");
    expect(campaignUnitCost("USD", 0, 0, 1)).toBe("$0.00");
    expect(campaignUnitCost("USD", 12, null, 1)).toBe("Unknown");
  });
  it("keeps small positive prices distinct from free delivery across currency precisions", () => {
    expect(campaignUnitCost("USD", 0.01, 0.001, 10)).toBe("<$0.01");
    expect(campaignMoney(0.0099, "USD")).toBe("<$0.01");
    expect(campaignMoney(0.01, "USD")).toBe("$0.01");
    expect(campaignMoney(0.5, "JPY")).toBe("<\u00a51");
    expect(campaignMoney(0.0001, "KWD")).toMatch(/^<KWD\s+0\.001$/);
    expect(campaignMoney(0, "USD")).toBe("$0.00");
  });
  it("suppresses cost estimates on unequal coverage and keeps the actual link CPC", () => {
    expect(campaignUnitCost("USD", 80, 16, 5, false)).toBe("Unknown");
    expect(campaignUnitCost("USD", 80, null, 0, false)).toBe("N/A");
    expect(campaignUnitCost("USD", 80, 2, 40)).toBe("$2.00");
  });
});
