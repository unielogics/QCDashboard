import { describe, expect, it } from "vitest";
import { calculateDealEarnings, expectedDealEarnings, feeBasisLabel, feeEconomicsPresentation, feePricingLabel, formatFeeMoney, parseDealEconomicsDraft, type FeeEconomics } from "@/lib/dealEconomics";

function fees(patch: Partial<FeeEconomics> = {}): FeeEconomics {
  return {
    source: "deal_budget", budget_revision: 4, currency: "USD", amount_basis: "accepted_amount", basis_amount: 100_000,
    origination_amount: 6_500, consulting_amount: 1_500, total_amount: 8_000, known_subtotal: 8_000, complete: true,
    origination_pricing: { row_id: "origination", method: "fixed", value: 6_500, editable: true },
    consulting_pricing: { row_id: "consulting", method: "percent", value: 1.5, editable: true },
    rows: [
      { id: "origination", label: "Success fee", category: "origination", method: "fixed", value: 6_500, basis: "loan_amount", amount: 6_500, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
      { id: "consulting", label: "Advisory", category: "consulting", method: "percent", value: 1.5, basis: "loan_amount", amount: 1_500, enabled: true, payer: "borrower", recipient_role: "platform", applicability: "all", applies: true },
    ], ...patch,
  };
}

describe("deal economics", () => {
  it("uses only the client-accepted amount as the percentage basis", () => {
    expect(calculateDealEarnings(250_000, 2, null)).toBe(5_000);
    expect(calculateDealEarnings(null, 2, null)).toBeNull();
  });

  it("supports a consulting-only earnings structure", () => {
    expect(calculateDealEarnings(null, null, 7_500)).toBe(7_500);
  });

  it("combines origination and consulting earnings", () => {
    expect(calculateDealEarnings(400_000, 1.5, 4_000)).toBe(10_000);
  });

  it("returns null when no earnings inputs are configured", () => {
    expect(calculateDealEarnings(400_000, null, null)).toBeNull();
  });

  it("parses optional values and rejects invalid ranges", () => {
    const valid = parseDealEconomicsDraft({
      acceptedAmount: "350000",
      originationFeePoints: "2.25",
      consultingFee: "1500",
    });
    expect(valid).toMatchObject({
      acceptedAmount: 350_000,
      originationFeePoints: 2.25,
      consultingFee: 1_500,
      valid: true,
      earnings: 9_375,
    });

    expect(parseDealEconomicsDraft({ acceptedAmount: "-1", originationFeePoints: "2", consultingFee: "0" }).valid).toBe(false);
    expect(parseDealEconomicsDraft({ acceptedAmount: "1", originationFeePoints: "101", consultingFee: "0" }).valid).toBe(false);
    expect(parseDealEconomicsDraft(
      { acceptedAmount: "1", originationFeePoints: "3.01", consultingFee: "0" },
      { maxOriginationFeePoints: 3 },
    ).valid).toBe(false);
    expect(parseDealEconomicsDraft(
      { acceptedAmount: "1", originationFeePoints: "3", consultingFee: "0" },
      { maxOriginationFeePoints: 3 },
    ).valid).toBe(true);
    expect(parseDealEconomicsDraft({ acceptedAmount: "1", originationFeePoints: "2", consultingFee: "-50" }).valid).toBe(false);
  });

  it("permits saved percentages above three while retaining explicit program caps", () => {
    const values = { acceptedAmount: "100000", originationFeePoints: "6.5", consultingFee: "0" };
    expect(parseDealEconomicsDraft(values).valid).toBe(true);
    expect(parseDealEconomicsDraft(values, { maxOriginationFeePoints: 5 }).valid).toBe(false);
  });

  it("shows fixed origination and percentage consulting without turning either into a legacy scalar", () => {
    const model = feeEconomicsPresentation({ fee_economics: fees(), forecast_earnings: 8_000, forecast_origination_earnings: 6_500, forecast_consulting_earnings: 1_500 });
    expect(model).toMatchObject({ earnings: 8_000, origination: 6_500, consulting: 1_500, originationPricing: "$6,500 fixed", consultingPricing: "1.5%", preview: false });
  });

  it("never revives obsolete legacy earnings for a present but incomplete canonical budget", () => {
    const source = { accepted_amount: 100_000, forecast_fee_points: 3, forecast_consulting_fee: 5_000, forecast_earnings: null, fee_economics: fees({ complete: false, total_amount: null, known_subtotal: 6_500, consulting_amount: null }) };
    expect(expectedDealEarnings(source)).toBeNull();
    expect(feeEconomicsPresentation(source)).toMatchObject({ earnings: null, knownSubtotal: 6_500, consulting: null, complete: false });
  });

  it("keeps proposal previews separate from accepted earnings and accepted category amounts", () => {
    const source = { accepted_amount: null, forecast_fee_points: 3, forecast_consulting_fee: 5_000, forecast_earnings: 6_500, forecast_origination_earnings: 6_500, forecast_consulting_earnings: null, fee_economics: fees({ amount_basis: "proposal_amount" }) };
    expect(feeEconomicsPresentation(source)).toMatchObject({ earnings: 6_500, origination: 6_500, consulting: null, preview: true, previewTotal: 8_000 });
    expect(expectedDealEarnings({ ...source, forecast_earnings: null })).toBeNull();
  });

  it("keeps requested payouts visible without inventing accepted earnings or using stale fee aliases", () => {
    const source = { accepted_amount: null, forecast_fee_points: 99, forecast_consulting_fee: 9000, forecast_earnings: null, fee_economics: fees({ amount_basis: "requested_amount", basis_amount: 200000, origination_amount: 8000, consulting_amount: 500, total_amount: 8500 }) };
    expect(expectedDealEarnings(source)).toBeNull();
    expect(feeEconomicsPresentation(source)).toMatchObject({ earnings: null, origination: null, consulting: null, preview: true, previewTotal: 8500, previewOrigination: 8000, previewConsulting: 500, previewLabel: "Requested amount · estimate" });
  });

  it("names accepted, proposed, requested and unavailable bases explicitly", () => {
    expect(feeBasisLabel("accepted_amount")).toBe("Accepted amount");
    expect(feeBasisLabel("proposal_amount")).toBe("Proposed amount · estimate");
    expect(feeBasisLabel("requested_amount")).toBe("Requested amount · estimate");
    expect(feeBasisLabel("unavailable")).toBe("Amount not established");
  });

  it("preserves explicit zero amounts and unknown amounts independently", () => {
    expect(feeEconomicsPresentation({ fee_economics: fees({ origination_amount: 0, consulting_amount: null }), forecast_earnings: 0 })).toMatchObject({ earnings: 0, origination: 0, consulting: null });
    expect(formatFeeMoney(0)).toBe("$0");
    expect(formatFeeMoney(null)).toBe("Not available");
    expect(formatFeeMoney(Number.NaN)).toBe("Not available");
  });

  it("describes itemized fee rows without re-summing or reclassifying their labels", () => {
    const original = fees();
    const itemized = fees({ origination_pricing: null, rows: [...original.rows, { ...original.rows[0], id: "second", label: "Lender fee" }] });
    expect(feePricingLabel(itemized, "origination")).toBe("2 itemized fees");
    expect(feeEconomicsPresentation({ fee_economics: itemized, forecast_earnings: 8_000 }).earnings).toBe(8_000);
    expect(feePricingLabel(fees({ rows: [], origination_pricing: { row_id: null, method: "percent", value: null, editable: true } }), "origination")).toBe("Not set");
  });

  it("keeps currency explicit rather than relabeling foreign or unknown values as dollars", () => {
    expect(formatFeeMoney(6_500, "EUR")).toContain("€6,500");
    expect(formatFeeMoney(6_500, null)).toBe("6,500 (currency unconfirmed)");
    expect(feePricingLabel(fees({ currency: "EUR" }), "origination")).toBe("€6,500 fixed");
  });

  it("keeps an unknown canonical fee distinct from absent pricing and explicit zero", () => {
    const original = fees();
    for (const method of ["fixed", "percent"] as const) {
      const unknown = fees({ rows: [{ ...original.rows[0], method, value: null }], origination_pricing: { row_id: "origination", method, value: null, editable: true } });
      expect(feePricingLabel(unknown, "origination")).toBe("Amount not set");
      expect(feePricingLabel({ ...unknown, rows: [{ ...unknown.rows[0], value: 0 }] }, "origination")).toBe(method === "fixed" ? "$0 fixed" : "0%");
    }
  });
});
