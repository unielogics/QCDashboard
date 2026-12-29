import { describe, expect, it } from "vitest";
import { isOfferReport, offerReportPath, type OfferCohort } from "../ultraflexOffer";

const range = { from: "2026-12-01", to: "2026-12-05" };
const period = { date_from: range.from, date_to: range.to, timezone: "America/New_York",
  starts_at: "2026-12-01T05:00:00Z", ends_before: "2026-12-06T05:00:00Z" };
const noSpend = { spend_usd: null, cost_per_application_start_usd: null, cost_per_submission_usd: null, cost_per_funded_usd: null };
const facebook: OfferCohort = {
  source: "facebook", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a",
  landing_visits: 24, application_starts: 5, application_submissions: 3, funding_confirmations: 1,
  spend_usd: 80, cost_per_application_start_usd: 16, cost_per_submission_usd: 26.67, cost_per_funded_usd: 80,
};
const valid = (...rows: unknown[]) => isOfferReport({ period, rows }, range);
const pmax: OfferCohort = { ...facebook, source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en" };
const search: OfferCohort = { ...pmax, campaign: "ultraflex_search", content: "core_en", apply_clicks: 15,
  spend_usd: 60, cost_per_application_start_usd: 12, cost_per_submission_usd: 20, cost_per_funded_usd: 60 };

describe("UltraFlex offer report", () => {
  it("scopes the read only to the selected dates in the Files timezone", () => {
    const scope = { ...range, q: "private", partner_user_id: "ignored", status: "active" };
    expect(offerReportPath(scope)).toBe("/admin/ai-underwriter-leads/ultraflex-offer?date_from=2026-12-01&date_to=2026-12-05&timezone=America%2FNew_York");
    expect(offerReportPath({ ...range, to: "2026-11-31" })).toBeNull();
    expect(offerReportPath({ from: range.to, to: range.from })).toBeNull();
    expect(isOfferReport({ period: { ...period, timezone: "UTC" }, rows: [] }, range)).toBe(false);
    expect(isOfferReport({ period, rows: [facebook] }, { ...range, to: "2026-12-06" })).toBe(false);
    expect(isOfferReport({ period }, range)).toBe(false);
    expect(valid()).toBe(true);
  });

  it("separates known Meta placement, unknown Meta placement, Google and untagged rows", () => {
    const all = ["facebook", "instagram", "meta"].flatMap(source => ["image_b", "video_a"].map(content => ({ ...facebook, source, content })));
    const untagged = { ...facebook, ...noSpend, source: "unattributed", medium: "", campaign: "", content: "" };
    expect(valid(...all, pmax, untagged)).toBe(true);
    expect(valid(...all, pmax, search, untagged)).toBe(true);
    expect(valid(...all, pmax, search, untagged, search)).toBe(false);
    expect(valid(facebook, facebook)).toBe(false);
  });

  it("keeps Google Search and Performance Max labels, spend and click counts separate", () => {
    expect(valid(search)).toBe(true);
    expect(valid({ ...search, content: "core_es" })).toBe(false);
    expect(valid({ ...facebook, campaign: "ultraflex_es", content: "image_a" })).toBe(false);
    expect(valid({ ...search, ...noSpend }, pmax)).toBe(true);
    expect(valid(search, search)).toBe(false);
    expect(valid({ ...search, cost_per_application_start_usd: pmax.cost_per_application_start_usd })).toBe(false);
    expect(valid({ ...search, cost_per_application_start_usd: 4 })).toBe(false); // Reject cost per click in the start column.
    expect(valid({ ...pmax, content: search.content })).toBe(false);
    for (const changes of [{ content: "asset_en" }, { content: "core_en " }, { medium: "paid_social" },
      { source: "facebook" }, { campaign: "ultraflex_pmax" }, { campaign: "ultraflex_search_other" }]) {
      expect(valid(pmax, { ...search, ...changes })).toBe(false);
    }
  });

  it("accepts the legacy start-cost field only when its value is consistent", () => {
    const { cost_per_application_start_usd: cost, ...other } = search;
    expect(valid({ ...other, cost_per_lead_usd: cost })).toBe(true);
    expect(valid({ ...search, cost_per_lead_usd: cost })).toBe(true);
    expect(valid({ ...search, cost_per_lead_usd: 20 })).toBe(false);
    expect(valid({ ...search, cost_per_lead_usd: null })).toBe(false);
    expect(valid(other)).toBe(false);
  });

  it("requires a matched count and cost for the bank-screened subset of submitted applications", () => {
    const bank = (count: unknown, cost: unknown) => valid({
      ...search, bank_prequalified_submissions: count, cost_per_bank_prequalified_submission_usd: cost,
    });
    expect(bank(null, null)).toBe(true);
    expect(bank(0, null)).toBe(true);
    expect(bank(0, 0)).toBe(false);
    expect(bank(2, 30)).toBe(true);
    expect(bank(2, 12)).toBe(false);
    expect(bank(2, 20)).toBe(false);
    expect(bank(2, null)).toBe(false);
    expect(bank(4, 15)).toBe(false);
    expect(bank(null, 30)).toBe(false);
    expect(bank(2, undefined)).toBe(false);
    expect(bank(undefined, 30)).toBe(false);
    expect(valid({ ...search, ...noSpend, bank_prequalified_submissions: 1,
      cost_per_bank_prequalified_submission_usd: null })).toBe(true);
  });

  it("allows independent file starts on one visit, zero spend, half-up rounding and missing spend", () => {
    expect(valid({ ...facebook, ...noSpend, landing_visits: 1 })).toBe(true);
    expect(valid({ ...facebook, spend_usd: 0, cost_per_application_start_usd: 0, cost_per_submission_usd: 0, cost_per_funded_usd: 0 })).toBe(true);
    expect(valid({ ...facebook, application_starts: 8, cost_per_application_start_usd: 1.01, spend_usd: 8.04,
      application_submissions: 0, cost_per_submission_usd: null, funding_confirmations: 0, cost_per_funded_usd: null })).toBe(true);
    expect(valid({ ...facebook, ...noSpend, landing_visits: 0, spend_usd: 20, application_starts: 0, application_submissions: 0, funding_confirmations: 0 })).toBe(true);
  });

  it("counts QC clicks independently of files and checks cost per application start", () => {
    expect(valid(facebook)).toBe(true); // A previous API omits apply_clicks entirely.
    expect(valid({ ...facebook, apply_clicks: 0 })).toBe(true);
    expect(valid({ ...facebook, apply_clicks: 10 })).toBe(true);
    expect(valid({ ...facebook, apply_clicks: 10, cost_per_application_start_usd: 8 })).toBe(false);
    expect(valid({ ...facebook, ...noSpend, apply_clicks: 24,
      application_starts: 0, application_submissions: 0, funding_confirmations: 0 })).toBe(true);
  });

  it.each([
    { apply_clicks: -1 }, { apply_clicks: 25 }, { apply_clicks: 1.5 }, { apply_clicks: null },
    { apply_clicks: "4" }, { apply_clicks: true }, { apply_clicks: NaN },
    { source: "google" }, { source: "unknown" }, { campaign: "underwriting_secrets" }, { content: "synthetic@example.test" },
    { source: "unattributed", medium: "", campaign: "", content: "" }, { landing_visits: 0 }, { landing_visits: -1 },
    { application_starts: 0.1 }, { application_submissions: 6 }, { funding_confirmations: 6 }, { spend_usd: -1 },
    { spend_usd: NaN }, { spend_usd: 80.001 }, { spend_usd: null }, { cost_per_submission_usd: 26.66 },
    { cost_per_application_start_usd: null }, { cost_per_application_start_usd: 80 }, { cost_per_funded_usd: undefined },
  ])("rejects mixed, impossible or inconsistent rows %o", change => {
    expect(valid({ ...facebook, ...change })).toBe(false);
  });
});
