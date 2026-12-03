import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { checkedCoveragePlanDetail, checkedCoveragePlanPackage, checkedCoveragePlanPackages, checkedCoveragePlanShare, coveragePlanMoney, coveragePlanPackageStaff, coveragePlanPackagesPath, coveragePlanPdfName, coveragePlanRatio, type CoveragePlanPackage, type CoveragePlanSnapshot } from "../coveragePlanPackages";
import { CoveragePlanPackageComparison } from "@/components/file/financials/CoveragePlanPackages";

const row: CoveragePlanPackage = { id: "package-2", profile_id: "file-a", bucket_id: "bucket-a", bucket_file_id: "pdf-2", version: 2, title: "Coverage plan", file_name: "Coverage plan v2.pdf", created_at: "2026-12-03T12:00:00Z", created_by_name: "Example staff", pdf_sha256: "a".repeat(64), size_bytes: 100, source_digest: "b".repeat(64), saved_plan_updated_at: "2026-12-03T11:00:00Z", is_latest: true, source_status: "current", download_available: true, share_available: true };
const side = { income_annual: 120000, debt_service_annual: 96000, dscr: 1.25, cash_surplus_annual: 24000, cash_shortfall_annual: 0 };
const snapshot: CoveragePlanSnapshot = { schema_version: 1, status: "complete", signature: "saved", monthly: { before: 10000, removed: 7000, retained: 3000, new_loan: 2000, other: 100, after: 5100, relief: 4900, relief_pct: 49, annualized_run_rate_relief: 58800, currency: "USD", complete: true, basis: "Saved schedule" }, balances: { before: 200000, retired: 100000, payoffs: 100000, retained: 100000, new_principal: 125000, after: 225000, currency: "USD", complete: true }, coverage: { before: side, after: { ...side, dscr: 2.5 }, comparison: { has_nonpositive_earnings: false, shortfall_reduction_annual: 0 }, ebitda_annual: 120000, source_earnings_annual: 120000, projected_earnings_annual: 120000, earnings_kind: "profit_and_loss", earnings_label: "Reviewed P&L EBITDA", currency: "USD", period: null, basis: "accrual" }, obligations: { retired: [], retained: [], unresolved: [] }, loan: {}, sources: [], warnings: [] };
const render = (value: CoveragePlanSnapshot) => renderToStaticMarkup(createElement(CoveragePlanPackageComparison, { snapshot: value }));

describe("immutable coverage plan packages", () => {
  it("limits staff actions to super admin and loan executive", () => {
    expect(["super_admin", "loan_exec", "client", "investor", "dealer", undefined].map(coveragePlanPackageStaff)).toEqual([true, true, false, false, false, false]);
  });
  it("encodes exact profile and package identifiers", () => { expect(coveragePlanPackagesPath("a/b", "v/1")).toBe("/application-profiles/a%2Fb/coverage-plan/packages/v%2F1"); });
  it("rejects another file or package and orders versions without replacing them", () => {
    expect(() => checkedCoveragePlanPackage({ ...row, profile_id: "file-b" }, "file-a")).toThrow(/match/);
    expect(() => checkedCoveragePlanPackage(row, "file-a", "different")).toThrow(/match/);
    const items = [row, { ...row, id: "package-3", version: 3 }];
    expect(checkedCoveragePlanPackages({ profile_id: "file-a", bucket_id: "bucket-a", current_source_digest: row.source_digest, saved_plan_updated_at: row.saved_plan_updated_at, can_generate: true, unavailable_reason: null, items }, "file-a").items.map(item => item.version)).toEqual([3, 2]);
    expect(items.map(item => item.version)).toEqual([2, 3]);
  });
  it("binds selected detail to version, bucket file and PDF hash", () => {
    const detail = { ...row, snapshot };
    expect(checkedCoveragePlanDetail(detail, row)).toBe(detail);
    for (const changes of [{ version: 1 }, { bucket_file_id: "other" }, { pdf_sha256: "wrong" }]) expect(() => checkedCoveragePlanDetail({ ...detail, ...changes }, row)).toThrow(/selected/);
  });
  it("allows stale exact-version shares but rejects wrong versions and unsafe links", () => {
    const share = { id: "share-1", url: "https://app.example.test/buckets/share/secure-token", passcode: "123456", expires_at: "2026-12-10T12:00:00Z", package_id: row.id, version: row.version, bucket_file_id: row.bucket_file_id, can_download: true };
    expect(checkedCoveragePlanShare(share, { ...row, source_status: "stale" }, "https://app.example.test").version).toBe(2);
    for (const changes of [{ version: 1 }, { bucket_file_id: "different" }, { passcode: "" }, { url: "javascript:alert(1)" }, { url: "https://app.example.test/buckets/public-share/token" }]) expect(() => checkedCoveragePlanShare({ ...share, ...changes }, row, "https://app.example.test")).toThrow();
  });
  it("formats actual zero, unavailable values and independent currencies", () => {
    expect(coveragePlanMoney(0, "USD")).toBe("$0"); expect(coveragePlanMoney(null, "USD")).toBe("—"); expect(coveragePlanMoney(Number.NaN, "USD")).toBe("—");
    expect(coveragePlanMoney(100, "EUR")).toBe("€100"); expect(coveragePlanMoney(100, null)).toContain("currency not confirmed"); expect(coveragePlanRatio(-0.25)).toBe("-0.25×");
    expect(coveragePlanPdfName({ ...row, file_name: "../wrong:name.pdf" })).toBe(".._wrong_name.pdf");
  });
  it("shows saved monthly relief, explicit recurring costs and annualized run-rate wording", () => {
    const html = render(snapshot); expect(html).toContain("$4,900"); expect(html).toContain("49% lower"); expect(html).toContain("$100"); expect(html).toContain("annualized run-rate relief"); expect(html).toContain("Actual first-year payments depend"); expect(html).toContain("1.25× → 2.50×");
  });
  it("shows increases, zero change and incomplete comparisons without a green relief claim", () => {
    expect(render({ ...snapshot, monthly: { ...snapshot.monthly, relief: -100 } })).toContain("Monthly payment increase");
    expect(render({ ...snapshot, monthly: { ...snapshot.monthly, relief: 0, relief_pct: 0 } })).toContain("No change in regular monthly responsibility");
    const html = render({ ...snapshot, status: "partial", monthly: { ...snapshot.monthly, complete: false } }); expect(html).toContain("Some inputs need review"); expect(html).not.toContain("$4,900"); expect(html).not.toContain("annualized run-rate relief");
  });
  it("uses annual coverage shortfall for negative earnings and preserves a tax estimate label", () => {
    const html = render({ ...snapshot, coverage: { ...snapshot.coverage, ebitda_annual: null, earnings_label: "Tax-derived earnings estimate", earnings_kind: "tax_estimate", before: { ...side, dscr: -0.5, cash_shortfall_annual: 144000 }, after: { ...side, dscr: -1, cash_shortfall_annual: 96000 }, comparison: { has_nonpositive_earnings: true, shortfall_reduction_annual: 48000 } } });
    expect(html).toContain("Annual coverage shortfall"); expect(html).toContain("$144,000 → $96,000"); expect(html).toContain("Tax-derived earnings estimate"); expect(html).not.toContain("-0.50× → -1.00×");
  });
  it("distinguishes historical and scenario currencies and discloses partial-period annualization", () => {
    const html = render({ ...snapshot, coverage: { ...snapshot.coverage, currency: "EUR", after_currency: "USD", months_covered: 6, annualization_factor: 2, before: { ...side, cash_shortfall_annual: 144000 }, after: { ...side, cash_shortfall_annual: 96000 }, comparison: { has_nonpositive_earnings: true, shortfall_reduction_annual: null } } });
    expect(html).toContain("€144,000 → $96,000"); expect(html).toContain("annualized from 6 months"); expect(html).toContain("not a reported full-year result");
  });
});
