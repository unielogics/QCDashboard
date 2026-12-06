import { describe, expect, it } from "vitest";
import { compensationBasisLabel, settlementCents } from "../partnerCompensationInput";

describe("manual partner settlement entry", () => {
  it("preserves exact cents without silently rounding financial evidence", () => {
    expect(settlementCents("1234.56")).toBe(123456);
    expect(settlementCents(" 0.01 ")).toBe(1);
    expect(settlementCents("19.9")).toBe(1990);
    expect(settlementCents("100000000")).toBe(10000000000);
  });
  it("rejects ambiguous, nonpositive, excess-precision and out-of-range amounts", () => {
    for (const value of ["", "0", "-2", "1.005", "1e4", "NaN", "Infinity", "1,000", "100000000.01"]) {
      expect(settlementCents(value)).toBeNull();
    }
  });
  it("keeps partner compensation bases explicit", () => {
    expect(compensationBasisLabel("qc_collected_fees")).toBe("QC collected fees");
    expect(compensationBasisLabel("funded_principal")).toBe("funded principal");
    expect(compensationBasisLabel(null)).toBe("basis not configured");
  });
});
