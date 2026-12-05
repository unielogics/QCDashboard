import { describe, expect, it } from "vitest";
import { drilldownPeriod, fileStatusDrilldown, filesTableParams, withStatusDrilldown, legacyVisibilityForStatus } from "@/lib/fileStatusDrilldown";

const range = { from: "2026-12-01", to: "2026-12-05" };
describe("Files status drilldown", () => {
  it("accepts exactly the four clickable workflow buckets", () => {
    for (const value of ["active", "approved", "denied", "archived"]) expect(fileStatusDrilldown(value)).toBe(value);
    for (const value of [null, "funded", "closed", "all", "unknown"]) expect(fileStatusDrilldown(value)).toBeNull();
  });
  it("routes a manual denied or funded status to the compatible legacy visibility", () => {
    for (const status of ["denied", "disqualified", "closed_lost"]) expect(legacyVisibilityForStatus(status)).toBe("archived");
    for (const status of ["funded", "closed_won"]) expect(legacyVisibilityForStatus(status)).toBe("funded");
    for (const status of ["all", "approved", "collecting"]) expect(legacyVisibilityForStatus(status)).toBe("active");
  });
  it("enters and clears mode atomically while preserving normal filters and directory scope", () => {
    const original = new URLSearchParams("partner=example&visibility=archived&status=reviewed");
    const selected = withStatusDrilldown(original, "approved", { preset: "current_month" }, range);
    expect(Object.fromEntries(selected)).toMatchObject({ overview_status: "approved", overview_period: "current_month", date_from: range.from, date_to: range.to, timezone: "America/New_York", partner: "example", visibility: "archived", status: "reviewed" });
    expect(withStatusDrilldown(selected, null).toString()).toBe(original.toString());
    expect(original.has("overview_status")).toBe(false);
  });
  it("restores an exact custom range or a moving reporting preset from the URL", () => {
    expect(drilldownPeriod(new URLSearchParams("overview_period=last_30&date_from=2026-01-01&date_to=2026-01-30"))).toEqual({ preset: "last_30" });
    expect(drilldownPeriod(new URLSearchParams("overview_period=custom&date_from=2026-01-01&date_to=2026-01-01"))).toEqual({ preset: "custom", from: "2026-01-01", to: "2026-01-01" });
    expect(drilldownPeriod(new URLSearchParams())).toEqual({ preset: "current_month" });
  });
  it("sends one exact date/status mode without contradictory legacy table filters", () => {
    const params = new URLSearchParams(filesTableParams({ q: " example ", variant_filter: "dealer", partner_user_id: "partner", probability_status: "review", opportunity_filter: "opportunity" }, { status: "reviewed", visibility: "archived", drilldown: "denied", range }));
    expect(Object.fromEntries(params)).toEqual({ date_from: range.from, date_to: range.to, timezone: "America/New_York", overview_status: "denied", q: "example", variant_filter: "dealer", partner_user_id: "partner", probability_status: "review", opportunity_filter: "opportunity" });
  });
  it("leaves normal browsing undated, including after a reporting period changes", () => {
    const first = filesTableParams({}, { status: "reviewed", visibility: "active", drilldown: null, range });
    expect(filesTableParams({}, { status: "reviewed", visibility: "active", drilldown: null, range: { from: "2025-01-01", to: "2025-02-01" } })).toBe(first);
    expect(Object.fromEntries(new URLSearchParams(first))).toMatchObject({ status_filter: "reviewed", archived_filter: "active" });
    expect(first).not.toContain("date_"); expect(first).not.toContain("overview_status");
  });
});
