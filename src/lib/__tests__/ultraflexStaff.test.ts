import { describe, expect, it } from "vitest";
import { ultraFlexDecisionIssues, ultraFlexMoney, ultraFlexPolicyIssues, type UltraFlexBankConfig } from "../ultraflexStaff";

const bank: UltraFlexBankConfig = { schema_version: 2, min_qualifying_deposits: "30000", min_qualifying_deposit_count: 4, min_true_adb: "3000", required_periods: 3, max_active_mcas: 1, max_latest_period_age_days: 45 };
describe("UltraFlex staff validation", () => {
  it("accepts the agreed three-period policy and rejects missing values", () => {
    expect(ultraFlexPolicyIssues(bank)).toEqual([]);
    expect(ultraFlexPolicyIssues({ ...bank, min_true_adb: "", min_qualifying_deposits: "", required_periods: 2 })).toHaveLength(3);
  });
  it("requires whole counts and valid freshness", () => {
    expect(ultraFlexPolicyIssues({ ...bank, min_qualifying_deposit_count: 1.5, max_active_mcas: -1, max_latest_period_age_days: 91 })).toHaveLength(3);
  });
  it("requires an actual decision file and a positive bounded actual approval amount", () => {
    const files = [{ id: "proof", name: "Lender decision.pdf" }];
    expect(ultraFlexDecisionIssues("approved", "45000.25", "proof", files)).toEqual([]);
    for (const amount of ["", "0", "250000.01", "1.123", "Infinity", "1e3"]) expect(ultraFlexDecisionIssues("approved", amount, "proof", files)).toHaveLength(1);
    expect(ultraFlexDecisionIssues("declined", "", "proof", files)).toEqual([]);
    expect(ultraFlexDecisionIssues("declined", "", "borrower-file", files)).toHaveLength(1);
  });
  it("keeps unknown evidence visibly distinct from zero", () => {
    expect(ultraFlexMoney(null)).toBe("Not verified");
    expect(ultraFlexMoney(0)).toBe("$0.00");
  });
});
