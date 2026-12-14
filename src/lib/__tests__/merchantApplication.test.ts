import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { merchantApplicationDetails, merchantReportPeriodLabel } from "../merchantApplication";
import { MerchantApplicationSummary } from "@/components/file/MerchantApplicationSummary";

describe("merchant application staff view", () => {
  it("does not reinterpret ordinary intake state as a merchant application", () => {
    for (const state of [null, {}, [], { merchant_application: [] }, { merchant_application: { business_status: "other" } }]) {
      expect(merchantApplicationDetails(state)).toBeNull();
    }
  });
  it("reads a combined report and only known staff fields", () => {
    const summary = merchantApplicationDetails({ merchant_application: {
      status: "submitted", business_status: "existing", report_basis: "monthly",
      monthly_volume: 100000, number_of_terminals: 0, years_in_business: 4,
      pos_software_name: "Example POS", upload_token: "secret",
      report_coverage: [{ file_id: "report-1", periods: ["2026-10", "2026-11", "2026-11", "2026-13", "secret"] }],
    } })!;
    expect(summary.report_coverage).toEqual([{ file_id: "report-1", periods: ["2026-10", "2026-11"] }]);
    expect(summary.number_of_terminals).toBe(0);
    expect(summary).not.toHaveProperty("upload_token");
    expect(merchantReportPeriodLabel("2026-11")).toBe("November 2026");
    expect(merchantReportPeriodLabel("2025")).toBe("2025");
    const html = renderToStaticMarkup(createElement(MerchantApplicationSummary, {
      application: summary, contact: { full_name: "Sample Contact", business_name: "Example Company", email: "sample@example.com", phone: "7045550100", industry: "Retail" },
      onOpenReports: () => {},
    }));
    for (const text of ["Submitted", "Example POS", "October 2026", "November 2026", "7045550100", "Open reports"]) expect(html).toContain(text);
    expect(html).not.toContain("Ownership");
    expect(html).not.toContain("secret");
  });
  it("shows the new-business exemption and missing optional answers without inventing values", () => {
    const summary = merchantApplicationDetails({ merchant_application: { business_status: "new", monthly_volume: NaN, number_of_terminals: -1 } })!;
    expect(summary.monthly_volume).toBeNull();
    expect(summary.number_of_terminals).toBeNull();
    const html = renderToStaticMarkup(createElement(MerchantApplicationSummary, {
      application: summary, contact: { full_name: "Sample", email: "sample@example.com" }, onOpenReports: () => {},
    }));
    expect(html).toContain("Draft");
    expect(html).toContain("Projected monthly processing volume");
    expect(html).toContain("Reports are not required");
    expect(html).toContain("Not provided");
    expect(html).not.toContain("application was submitted");
  });
});
