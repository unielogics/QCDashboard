import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { fundingOpportunityInlineMetrics, fundingOpportunityLabel, fundingOpportunityMatches, fundingOpportunityStaff, fundingOpportunityTone, fundingOpportunityValue, normalizeFundingOpportunityDetail, type FundingOpportunitySummary } from "../fundingOpportunity";
import { invalidateFundingOpportunityCaches } from "../fundingOpportunityCache";

const summary = (state: FundingOpportunitySummary["state"]) => ({ profile_id: "profile-a", revision: 1, state, label: "", reason: "Recorded reason", as_of: null, is_new: false, reviewed_at: null, metrics: {}, changes: [] });

describe("funding opportunity presentation", () => {
  it("keeps missing signals neutral and only colors review candidates", () => {
    expect(fundingOpportunityLabel(null)).toBe("Not evaluated");
    expect(fundingOpportunityTone()).toBe("mut");
    expect(fundingOpportunityTone("opportunity")).toBe("ok");
    for (const state of ["improving", "needs_review"] as const) expect(fundingOpportunityTone(state)).toBe("warn");
    for (const state of ["watch", "unavailable", "pending", "error", "inactive"] as const) expect(fundingOpportunityTone(state)).toBe("mut");
  });
  it("groups missing, unavailable and failed checks in the unavailable filter", () => {
    expect(fundingOpportunityMatches(undefined, "unavailable")).toBe(true);
    expect(fundingOpportunityMatches(summary("error"), "unavailable")).toBe(true);
    expect(fundingOpportunityMatches(summary("unavailable"), "unavailable")).toBe(true);
    expect(fundingOpportunityMatches(summary("pending"), "unavailable")).toBe(false);
    expect(fundingOpportunityMatches(summary("inactive"), "watch")).toBe(false);
    expect(fundingOpportunityMatches(summary("opportunity"), "opportunity")).toBe(true);
    expect(fundingOpportunityMatches(summary("improving"), "opportunity")).toBe(false);
  });
  it("restricts internal signals to underwriting staff", () => {
    expect(fundingOpportunityStaff("super_admin")).toBe(true);
    expect(fundingOpportunityStaff("loan_exec")).toBe(true);
    for (const role of [undefined, "client", "broker", "regional_manager", "investor"]) expect(fundingOpportunityStaff(role)).toBe(false);
  });
  it("preserves unavailable and negative figures without deriving financial conclusions", () => {
    expect(fundingOpportunityValue(null, "ratio")).toBe("Unavailable");
    expect(fundingOpportunityValue(Number.NaN)).toBe("Unavailable");
    expect(fundingOpportunityValue(-0.26, "ratio")).toBe("-0.26x");
    expect(fundingOpportunityValue(-54369, "USD")).toBe("-$54,369");
    expect(fundingOpportunityValue(0, "USD")).toBe("$0");
    expect(fundingOpportunityValue(60000, "currency/year", "USD")).toBe("$60,000/yr");
    expect(fundingOpportunityValue(500, "currency/month", "USD")).toBe("$500/mo");
    expect(fundingOpportunityValue(500, "currency/month")).toBe("500/mo · currency unconfirmed");
  });
  it("does not reuse detail from a different profile", () => {
    expect(() => normalizeFundingOpportunityDetail({ summary: summary("opportunity") }, "profile-b")).toThrow("another file");
  });
  it("tolerates incomplete receipts and ignores malformed change entries", () => {
    const detail = normalizeFundingOpportunityDetail({ summary: { profile_id: "profile-a", state: "pending" }, current: { revision: 2, metrics: null, changes: [null, { metric: "dscr", before: 1, after: 1.2, delta: 0.2, comparable: true }] }, history: [null] }, "profile-a");
    expect(detail.summary.state).toBe("pending");
    expect(detail.summary.revision).toBe(2);
    expect(detail.current?.metrics).toEqual({});
    expect(detail.current?.changes).toEqual([{ metric: "dscr", label: "dscr", before: 1, after: 1.2, delta: 0.2, comparable: true, unit: null }]);
    expect(detail.history).toEqual([]);
  });
});

describe("inline financial summary", () => {
  const metrics = { monthly_responsibility: 18750, monthly_responsibility_complete: true, total_debt_balance: 310000, total_debt_balance_complete: true,
    debt_totals_currency: "USD", debt_totals_basis: "accepted_debt_schedule", ebitda_annual: 180000, earnings_annual: 180000, earnings_kind: "profit_and_loss", currency: "USD", dscr: 1.35, source_signature: "reviewed-source" };
  const inline = (overrides = {}, state: FundingOpportunitySummary["state"] = "opportunity") => fundingOpportunityInlineMetrics({ ...summary(state), metrics: { ...metrics, ...overrides } });
  it("shows four positions from actual saved totals rather than DSCR service or estimated balances", () => {
    const result = inline({ monthly_debt_service: 11111, estimated_debt_balance: 12345, payoff_total: 999999 });
    expect(result.map(item => [item.label, item.value])).toEqual([["Monthly responsibility", "$18,750"], ["Total debt balance", "$310,000"], ["Annual EBITDA", "$180,000"], ["DSCR", "1.35x"]]);
    expect(result[1].description).toContain("Reported saved balances");
    expect(result[1].description).toContain("Accepted debt schedule");
  });
  it("retains explicit zero totals and earnings", () => {
    expect(inline({ monthly_responsibility: 0, total_debt_balance: 0, ebitda_annual: 0, earnings_annual: 0, dscr: 0, debt_totals_basis: "declared_none" }).map(item => item.value)).toEqual(["$0", "$0", "$0", "0.00x"]);
  });
  it("treats missing and nonfinite values as unknown, never as zero", () => {
    expect(fundingOpportunityInlineMetrics(null).map(item => item.value)).toEqual(["—", "—", "—", "—"]);
    expect(inline({ monthly_responsibility: null, total_debt_balance: Number.NaN, ebitda_annual: null, earnings_annual: null, dscr: null }).map(item => item.value)).toEqual(["—", "—", "—", "—"]);
  });
  it("uses independent completeness and rejects partial totals or missing completeness flags", () => {
    const result = inline({ total_debt_balance_complete: false });
    expect(result[0].value).toBe("$18,750");
    expect(result[1].value).toBe("—");
    expect(result[1].hint).toBe("Review schedule");
    expect(inline({ monthly_responsibility_complete: undefined })[0].value).toBe("—");
  });
  it("does not substitute the debt-service denominator when saved totals are absent", () => {
    const result = fundingOpportunityInlineMetrics({ ...summary("needs_review"), metrics: { monthly_debt_service: 999, monthly_responsibility_complete: true, total_debt_balance_complete: true, estimated_debt_balance: 12345 } });
    expect(result.slice(0, 2).map(item => item.value)).toEqual(["—", "—"]);
  });
  it("labels annual tax-derived earnings and provisional DSCR explicitly", () => {
    const result = inline({ ebitda_annual: null, earnings_annual: 120000, earnings_kind: "tax_estimate", earnings_label: "Tax-derived earnings estimate", source_signature: null }, "needs_review");
    expect(result[2].label).toBe("Annual earnings (tax est.)");
    expect(result[2].value).toBe("$120,000");
    expect(result[3].label).toBe("DSCR (est.)");
    expect(result[3].hint).toBe("Needs source review");
  });
  it("retains the reviewed DSCR label when another funding criterion needs review", () => {
    expect(inline({}, "needs_review")[3]).toMatchObject({ label: "DSCR", value: "1.35x", hint: null });
    expect(inline({ source_signature: null }, "needs_review")[3].label).toBe("DSCR (est.)");
  });
  it.each(["pending", "error", "inactive"] as const)("hides old %s metrics while preserving all four positions", state => {
    expect(inline({}, state).map(item => item.value)).toEqual(["—", "—", "—", "—"]);
  });
  it("keeps debt and earnings currencies independent and identifies unknown currency", () => {
    const result = inline({ debt_totals_currency: "CAD", currency: "USD" });
    expect(result[0].value).toBe("CA$18,750");
    expect(result[2].value).toBe("$180,000");
    expect(inline({ debt_totals_currency: null })[0]).toMatchObject({ value: "18,750", hint: "Currency unconfirmed" });
    expect(inline({ debt_totals_currency: null, debt_totals_basis: "declared_none", monthly_responsibility: 0 })[0]).toMatchObject({ value: "0", hint: "Currency unconfirmed" });
  });
});

it("financial writes invalidate projected rows and only the changed profile's detail", () => {
  const client = new QueryClient();
  for (const key of [["operator-files", "staff"], ["operator-file", "staff", "intake", "file-a"], ["funding-opportunity", "staff", "profile-a"], ["funding-opportunity", "staff", "profile-b"], ["unrelated"]]) client.setQueryData(key, {});
  invalidateFundingOpportunityCaches(client, "profile-a");
  expect(client.getQueryState(["operator-files", "staff"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["operator-file", "staff", "intake", "file-a"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["funding-opportunity", "staff", "profile-a"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["funding-opportunity", "staff", "profile-b"])?.isInvalidated).toBe(false);
  expect(client.getQueryState(["unrelated"])?.isInvalidated).toBe(false);
  client.clear();
});
