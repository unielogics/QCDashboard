import { describe, expect, it } from "vitest";
import { filesOverviewDateError, filesOverviewParams, filesOverviewRange, filesOverviewRangeLabel, filesOverviewToday, isFilesOverviewRead, isOverviewDate, type FilesOverviewRead } from "@/lib/filesOverview";

function overview(): FilesOverviewRead {
  return { period: { date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York", starts_at: "2026-12-01T05:00:00Z", ends_before: "2026-12-06T05:00:00Z" }, files: { total: 20, active: 7, approved: 3, denied: 4, archived: 2, funded: 3, closed: 1 }, requested_loan: { average_amount: 125000.25, total_amount: 2000004, known_count: 16, unknown_count: 3, excluded_currency_count: 1, currency: "USD" }, potential_earnings: { total_amount: null, known_subtotal: 80000, known_count: 8, unknown_count: 1, excluded_currency_count: 1, open_file_count: 10, currency: "USD" }, missing_items: { total: 42, files_with_missing: 6, open_file_count: 10 } };
}

describe("Files overview reporting periods", () => {
  it("accepts optional per-source cohorts without mixing platforms, invalid counts or duplicate rows", () => {
    const counts = { playbook_signups: 0, playbook_converted: 0, application_starts: 5, application_submissions: 3, funding_confirmations: 1 };
    const meta = { ...counts, source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a" };
    const google = { ...counts, tagged_files: 6, source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en" };
    for (const fields of [{}, { paid_campaigns: [meta] }, { google_campaigns: [google] },
      { paid_campaigns: [], google_campaigns: [] }, { paid_campaigns: [meta], google_campaigns: [google] }]) {
      expect(isFilesOverviewRead({ ...overview(), ...fields })).toBe(true);
    }
    for (const fields of [{ paid_campaigns: [google] }, { google_campaigns: [meta] }, { google_campaigns: null },
      { google_campaigns: [google, google] }, { paid_campaigns: [meta, meta] },
      { google_campaigns: [{ ...google, content: "invalid" }] }, { google_campaigns: [{ ...google, application_starts: -1 }] }]) {
      expect(isFilesOverviewRead({ ...overview(), ...fields })).toBe(false);
    }
  });
  it("keeps Search, Performance Max and Meta in their own optional arrays", () => {
    const counts = { playbook_signups: 0, playbook_converted: 0, application_starts: 3, application_submissions: 2, funding_confirmations: 1 };
    const search = { ...counts, tagged_files: 3, source: "google", medium: "cpc", campaign: "ultraflex_search", content: "core_en" };
    const pmax = { ...search, campaign: "ultraflex_pmax", content: "asset_en" };
    const meta = { ...counts, source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a" };
    for (const fields of [{ google_search_campaigns: [] }, { google_search_campaigns: [search] },
      { google_search_campaigns: [search], google_campaigns: [], paid_campaigns: [meta] },
      { google_search_campaigns: [search], google_campaigns: [pmax], paid_campaigns: [meta] }]) {
      expect(isFilesOverviewRead({ ...overview(), ...fields })).toBe(true);
    }
    for (const fields of [{ google_search_campaigns: null }, { google_search_campaigns: search },
      { google_search_campaigns: [search, search] }, { google_search_campaigns: [search, pmax] },
      { google_search_campaigns: [pmax] }, { google_search_campaigns: [meta] },
      { google_campaigns: [search] }, { paid_campaigns: [search] }]) {
      expect(isFilesOverviewRead({ ...overview(), ...fields })).toBe(false);
    }
  });
  it("uses New York calendar dates around midnight and month/year boundaries", () => {
    expect(filesOverviewToday(new Date("2026-12-01T04:59:59Z"))).toBe("2026-11-30");
    expect(filesOverviewToday(new Date("2026-12-01T05:00:00Z"))).toBe("2026-12-01");
    expect(filesOverviewRange({ preset: "current_month" }, filesOverviewToday(new Date("2027-01-01T04:00:00Z")))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("includes today in trailing 30/60/90 calendar-day windows", () => {
    expect(filesOverviewRange({ preset: "last_30" }, "2026-12-05")).toEqual({ from: "2026-11-06", to: "2026-12-05" });
    expect(filesOverviewRange({ preset: "last_60" }, "2026-12-05")).toEqual({ from: "2026-10-07", to: "2026-12-05" });
    expect(filesOverviewRange({ preset: "last_90" }, "2026-12-05")).toEqual({ from: "2026-09-07", to: "2026-12-05" });
    expect(filesOverviewRange({ preset: "last_30" }, "2026-03-10")).toEqual({ from: "2026-02-09", to: "2026-03-10" });
  });
  it("validates real calendar dates and inclusive custom intervals without forbidding future cohorts", () => {
    expect(isOverviewDate("2028-02-29")).toBe(true);
    for (const date of ["2026-02-29", "2026-04-31", "0000-01-01", "2026-1-01", "2026-01-01T00:00:00Z"]) expect(isOverviewDate(date)).toBe(false);
    expect(filesOverviewDateError({ from: "", to: "2026-12-05" })).toContain("both");
    expect(filesOverviewDateError({ from: "2026-12-06", to: "2026-12-05" })).toContain("on or before");
    expect(filesOverviewDateError({ from: "2030-01-01", to: "2030-01-01" })).toBeNull();
    expect(filesOverviewRange({ preset: "custom", from: "2030-01-01", to: "2030-02-01" }, "2026-12-05")).toEqual({ from: "2030-01-01", to: "2030-02-01" });
    expect(filesOverviewRangeLabel({ from: "2026-01-01", to: "2026-01-01" })).toBe("Files created Jan 1, 2026 – Jan 1, 2026");
  });
  it("whitelists global scope while keeping table lifecycle, visibility and paging out of reporting", () => {
    const params = new URLSearchParams(filesOverviewParams({ q: "  sample  ", variant_filter: "dealer", probability_status: "Good probability - book call", opportunity_filter: "opportunity", partner_user_id: "partner-a", ...{ status_filter: "approved", archived_filter: "archived", offset: 50, limit: 50 } }, { from: "2026-12-01", to: "2026-12-05" }));
    expect(Object.fromEntries(params)).toEqual({ date_from: "2026-12-01", date_to: "2026-12-05", timezone: "America/New_York", q: "sample", variant_filter: "dealer", probability_status: "Good probability - book call", opportunity_filter: "opportunity", partner_user_id: "partner-a" });
  });
});

describe("Files overview response boundaries", () => {
  it("accepts an all-dates pipeline independently of the reporting-period counts", () => {
    const row = overview();
    row.pipeline_earnings = { total_amount: 250000, known_subtotal: 250000, known_count: 40, unknown_count: 0, excluded_currency_count: 0, open_file_count: 40, currency: "USD" };
    expect(isFilesOverviewRead(row)).toBe(true);
    row.pipeline_earnings = { total_amount: null, known_subtotal: 250000, known_count: 40, unknown_count: 1, excluded_currency_count: 2, open_file_count: 43, currency: "USD" };
    expect(isFilesOverviewRead(row)).toBe(true);
    row.pipeline_earnings = { total_amount: 0, known_subtotal: 0, known_count: 0, unknown_count: 0, excluded_currency_count: 0, open_file_count: 0, currency: "USD" };
    expect(isFilesOverviewRead(row)).toBe(true);
  });
  it("rejects malformed pipeline totals without confusing missing backend support with zero", () => {
    expect(isFilesOverviewRead(overview())).toBe(true);
    for (const pipeline of [null, {}, { total_amount: 1000, known_subtotal: 1000, known_count: 2, unknown_count: 1, excluded_currency_count: 0, open_file_count: 3, currency: "USD" }, { total_amount: null, known_subtotal: 1000, known_count: 2, unknown_count: 1, excluded_currency_count: 0, open_file_count: 2, currency: "USD" }, { total_amount: 0, known_subtotal: 0, known_count: 0.5, unknown_count: 0, excluded_currency_count: 0, open_file_count: 0.5, currency: "USD" }]) {
      expect(isFilesOverviewRead({ ...overview(), pipeline_earnings: pipeline })).toBe(false);
    }
  });
  it("accepts fractional money with integer cohort counts and honest partial pricing", () => { expect(isFilesOverviewRead(overview())).toBe(true); });
  it("rejects fractional/unsafe counts and impossible status or pricing coverage", () => {
    for (const mutate of [(row: FilesOverviewRead) => { row.files.total = 20.5; }, (row: FilesOverviewRead) => { row.files.total = Number.MAX_SAFE_INTEGER + 1; }, (row: FilesOverviewRead) => { row.files.archived = 4; }, (row: FilesOverviewRead) => { row.requested_loan.unknown_count = 0; }, (row: FilesOverviewRead) => { row.potential_earnings.total_amount = 80000; }, (row: FilesOverviewRead) => { row.missing_items.open_file_count = 20; }]) { const row = overview(); mutate(row); expect(isFilesOverviewRead(row)).toBe(false); }
    for (const value of [null, [], {}, { files: { total: 0 } }]) expect(isFilesOverviewRead(value)).toBe(false);
  });
  it("keeps an empty creation cohort distinct from unavailable data", () => {
    const row = overview(); row.files = { total: 0, active: 0, approved: 0, denied: 0, archived: 0, funded: 0, closed: 0 }; row.requested_loan = { average_amount: null, total_amount: 0, known_count: 0, unknown_count: 0, excluded_currency_count: 0, currency: "USD" }; row.potential_earnings = { total_amount: 0, known_subtotal: 0, known_count: 0, unknown_count: 0, excluded_currency_count: 0, open_file_count: 0, currency: "USD" }; row.missing_items = { total: 0, files_with_missing: 0, open_file_count: 0 };
    expect(isFilesOverviewRead(row)).toBe(true);
    row.requested_loan.average_amount = 0; expect(isFilesOverviewRead(row)).toBe(false);
  });
});
