import { describe, expect, it } from "vitest";
import { derivePipelineEconomics, isOpenFileRow, type UnifiedFileRow } from "@/lib/unifiedOperator";
import type { FeeEconomics } from "@/lib/dealEconomics";

function row(fields: Partial<UnifiedFileRow>): UnifiedFileRow {
  return {
    id: fields.id ?? String(Math.random()),
    source_kind: fields.source_kind ?? "intake",
    source_id: fields.source_id ?? fields.id ?? "source",
    label: "Test file",
    subtitle: null,
    client_id: null,
    client_name: null,
    business_name: null,
    vertical: "dealer",
    vertical_label: "Dealer",
    origin: "ai_intake",
    origin_label: "AI intake",
    stage: { key: "test", label: "Test", index: 0, total: 1, family: "working" },
    amount: null,
    health: "Ready",
    health_tone: "ok",
    coverage: "Ready",
    program_tags: [],
    owner_name: null,
    rep_name: null,
    dealer_name: null,
    bucket_id: null,
    bucket_name: null,
    intake_id: null,
    loan_id: null,
    deal_id: null,
    dealer_id: null,
    source_url: null,
    updated_at: null,
    created_at: null,
    document_progress: { docs_uploaded: 0, docs_total: 0, signatures_uploaded: 0, signatures_total: 0, bucket_progress_label: "" },
    ...fields,
  };
}

describe("derivePipelineEconomics", () => {
  it("projects complete current fees once while keeping accepted forecasts and excluded currencies separate", () => {
    const projection: FeeEconomics = { source: "deal_budget", budget_revision: 1, currency: "USD", amount_basis: "requested_amount", basis_amount: 200000, origination_amount: 8000, consulting_amount: 500, total_amount: 8500, known_subtotal: 8500, complete: true, rows: [], origination_pricing: null, consulting_pricing: null };
    const result = derivePipelineEconomics([
      row({ id: "one", profile_id: "one", pipeline_status: "submitted", projected_fee_economics: projection, forecast_earnings: 2000 }),
      row({ id: "duplicate", profile_id: "one", pipeline_status: "submitted", projected_fee_economics: projection }),
      row({ id: "zero", pipeline_status: "submitted", projected_fee_economics: { ...projection, total_amount: 0 } }),
      row({ id: "partial", pipeline_status: "submitted", projected_fee_economics: { ...projection, total_amount: null, complete: false } }),
      row({ id: "foreign", pipeline_status: "submitted", projected_fee_economics: { ...projection, currency: "EUR" } }),
    ]);
    expect(result.requested).toMatchObject({ count: 4, forecast_earnings: 2000, projected_earnings: 8500, projected_earnings_count: 2, projected_earnings_unknown_count: 1, projected_earnings_excluded_currency_count: 1, projected_earnings_currency: "USD" });
    expect(result.funded.projected_earnings).toBeNull();
  });
  it("groups values by lifecycle, calculates earnings, and excludes files without points from earnings", () => {
    const result = derivePipelineEconomics([
      row({ id: "request", profile_id: "p1", pipeline_status: "submitted", forecast_amount: 100_000, forecast_fee_points: 2, forecast_earnings: 2_000 }),
      row({ id: "underwriting", profile_id: "p2", pipeline_status: "in_underwriting", forecast_amount: 50_000 }),
      row({ id: "approved", profile_id: "p3", pipeline_status: "approved", forecast_amount: 300_000, accepted_amount: 200_000, forecast_fee_points: 1 }),
      row({ id: "funded", profile_id: "p4", pipeline_status: "closed_won", funded_amount: 400_000, accepted_amount: 250_000, forecast_fee_points: 2.5 }),
      row({ id: "denied", profile_id: "p5", pipeline_status: "denied", forecast_amount: 900_000, forecast_fee_points: 10 }),
    ]);

    expect(result.requested).toMatchObject({ count: 1, value: 100_000, forecasted_count: 1, forecast_coverage_pct: 100, forecast_earnings: 2_000 });
    expect(result.underwriting).toMatchObject({ count: 1, value: 50_000, forecasted_count: 0, forecast_coverage_pct: 0, forecast_earnings: 0 });
    expect(result.approved).toMatchObject({ count: 1, value: 300_000, forecasted_count: 1, forecast_earnings: 2_000 });
    expect(result.funded).toMatchObject({ count: 1, value: 400_000, forecasted_count: 1, forecast_earnings: 6_250 });
  });

  it("counts linked projections only once by application profile", () => {
    const result = derivePipelineEconomics([
      row({ id: "intake-row", profile_id: "same-profile", pipeline_status: "submitted", forecast_amount: 125_000, accepted_amount: 125_000, forecast_fee_points: 2 }),
      row({ id: "loan-row", source_kind: "loan", profile_id: "same-profile", pipeline_status: "submitted", forecast_amount: 125_000, accepted_amount: 125_000, forecast_fee_points: 2 }),
    ]);

    expect(result.requested).toMatchObject({ count: 1, value: 125_000, forecast_earnings: 2_500 });
  });

  it("counts consulting-only economics without inventing an accepted amount", () => {
    const result = derivePipelineEconomics([
      row({ id: "consulting", profile_id: "consulting-profile", pipeline_status: "in_underwriting", forecast_amount: 300_000, forecast_consulting_fee: 4_500 }),
    ]);

    expect(result.underwriting).toMatchObject({ count: 1, value: 300_000, forecasted_count: 1, forecast_earnings: 4_500 });
  });

  it("uses accepted canonical earnings including fixed fees and never proposal preview totals", () => {
    const fee_economics: FeeEconomics = {
      source: "deal_budget", budget_revision: 2, currency: "USD", amount_basis: "proposal_amount", basis_amount: 100_000,
      origination_amount: 6_500, consulting_amount: 2_000, total_amount: 8_500, known_subtotal: 8_500, complete: true,
      rows: [], origination_pricing: null, consulting_pricing: null,
    };
    const result = derivePipelineEconomics([
      row({ id: "fixed", pipeline_status: "submitted", fee_economics, forecast_earnings: 6_500 }),
      row({ id: "unaccepted", pipeline_status: "submitted", fee_economics, forecast_earnings: null, forecast_fee_points: 3, accepted_amount: 100_000, forecast_consulting_fee: 5_000 }),
      row({ id: "zero", pipeline_status: "submitted", fee_economics, forecast_earnings: 0 }),
    ]);
    expect(result.requested).toMatchObject({ count: 3, forecasted_count: 2, forecast_earnings: 6_500, forecast_coverage_pct: 67 });
  });
});

describe("isOpenFileRow", () => {
  it("leaves lost and denied files out and keeps every file still being worked", () => {
    expect(isOpenFileRow(row({ pipeline_status: "closed_lost" }))).toBe(false);
    expect(isOpenFileRow(row({ pipeline_status: "denied" }))).toBe(false);
    for (const status of ["submitted", "collecting_docs", "in_underwriting", "term_sheet_provided", "approved", "closed_won"] as const) {
      expect(isOpenFileRow(row({ pipeline_status: status }))).toBe(true);
    }
  });

  it("reads the underwriting status when the pipeline has none, and counts a file with neither as open", () => {
    expect(isOpenFileRow(row({ pipeline_status: null, underwriting_status: "closed_lost" }))).toBe(false);
    expect(isOpenFileRow(row({ pipeline_status: null, underwriting_status: null }))).toBe(true);
    expect(isOpenFileRow(row({}))).toBe(true);
  });
});
