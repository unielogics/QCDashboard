import { describe, expect, it } from "vitest";
import { quidityReceiptDifferences, quidityReceiptFields, quidityReceiptValue } from "../quidityReceipt";
import { submittedApplicationFixture } from "./fixtures/quidityReceiptFixture";

describe("safe accepted Quidity snapshot", () => {
  it("shows only allowlisted included values and protected presence flags", () => {
    const receipt = submittedApplicationFixture();
    receipt.values!.owners[0].ssn = "synthetic-raw-identifier";
    receipt.values!.owners[0].date_of_birth = "synthetic-raw-birth-date";
    receipt.values!.owners[0].home_address = { line1: "synthetic-private-home" };
    receipt.values!.business.tax_id = "synthetic-raw-tax-id";
    receipt.values!.business._canonical_baseline = "synthetic-internal-baseline";
    const fields = quidityReceiptFields(receipt), output = JSON.stringify(fields);
    expect(fields).toContainEqual({ path: "business.tax_id", label: "Business EIN", value: "••••9876" });
    expect(fields.some(field => field.path === "owners.0.date_of_birth_provided")).toBe(true);
    expect(output).not.toMatch(/synthetic-raw|synthetic-private|canonical_baseline/);
  });
  it("never treats a raw identifier as an already masked value", () => {
    expect(quidityReceiptValue("business.tax_id", "123456789")).toBe("Provided securely");
    expect(quidityReceiptValue("business.tax_id", "**-***9876")).toBe("••••9876");
  });
  it("compares the immutable vendor override to canonical amount without asserting chronology", () => {
    expect(quidityReceiptDifferences(submittedApplicationFixture())).toEqual([{ path: "loan.amount_requested", label: "Requested amount", submitted: "$250,000", current: "$273,000" }]);
  });
  it("does not display unknown, protected, conflicting, or unproven comparison values", () => {
    const receipt = submittedApplicationFixture({ different_fields: ["owners.0.ssn", "owners.0.date_of_birth", "business.address.line1", "unknown.secret", "loan.annual_revenue"], compared_fields: ["owners.0.ssn", "owners.0.date_of_birth", "unknown.secret", "loan.annual_revenue"], current_values: { "owners.0.ssn": "private-sentinel", "owners.0.date_of_birth": "private-date", "business.address.line1": "unreviewed-street", "unknown.secret": "private-sentinel" } });
    expect(quidityReceiptDifferences(receipt)).toEqual([]);
  });
  it("does not infer included checks or differences when snapshot data is unavailable", () => {
    const receipt = submittedApplicationFixture({ available: false, values: null });
    expect(quidityReceiptFields(receipt)).toEqual([]); expect(quidityReceiptDifferences(receipt)).toEqual([]);
  });
  it("formats included purpose and financial values for review", () => {
    expect(quidityReceiptFields(submittedApplicationFixture())).toContainEqual({ path: "loan.purpose", label: "Use of funds", value: "Expansion" });
    expect(quidityReceiptValue("loan.annual_revenue", 600000)).toBe("$600,000");
  });
});


it("preserves cents in submitted and internal financial values", () => {
  const receipt = submittedApplicationFixture(); receipt.values!.loan.amount_requested = 250000.5; receipt.current_values["loan.amount_requested"] = 250000.75;
  expect(quidityReceiptDifferences(receipt)[0]).toMatchObject({ submitted: "$250,000.50", current: "$250,000.75" });
});
