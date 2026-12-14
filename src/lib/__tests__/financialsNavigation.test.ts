import { describe, expect, it } from "vitest";
import { financialsNavigationQuery, parseFinancialDecisionStep, parseFinancialsTab } from "@/lib/financialsNavigation";

describe("Financials view navigation", () => {
  it.each(["coverage", "earnings", "statements"] as const)("opens %s without reusing an older closing step", tab => {
    const query = new URLSearchParams(financialsNavigationQuery("decision_step=close&notes=1", tab));
    expect(parseFinancialsTab(query.get("financial_tab"))).toBe(tab);
    expect(Object.fromEntries(query)).toEqual({ section: "financials", financial_tab: tab, notes: "1" });
  });

  it("keeps existing Financials links on Overview and rejects unknown views", () => {
    for (const value of [null, undefined, "", "overview", "closing", "unexpected"]) expect(parseFinancialsTab(value)).toBe("overview");
    expect(parseFinancialsTab("decision")).toBe("decision");
  });

  it("supports all three decision steps and defaults unknown steps to the client decision", () => {
    expect(parseFinancialDecisionStep("close")).toBe("close");
    expect(parseFinancialDecisionStep("offer")).toBe("offer");
    for (const value of [null, undefined, "", "terms", "unexpected"]) expect(parseFinancialDecisionStep(value)).toBe("terms");
  });

  it.each(["terms", "close", "offer"] as const)("opens the %s step on this file and removes competing package/editor requests", step => {
    const query = new URLSearchParams(financialsNavigationQuery("section=evidence&workspace=package&financial_action=terms&notes=1", "decision", step));
    expect(Object.fromEntries(query)).toEqual({ section: "financials", financial_tab: "decision", decision_step: step, notes: "1" });
  });

  it("clears the hidden decision step when shared coverage/terms returns to Overview", () => {
    const query = new URLSearchParams(financialsNavigationQuery("section=financials&financial_tab=decision&decision_step=close&notes=1", "overview"));
    expect(Object.fromEntries(query)).toEqual({ section: "financials", financial_tab: "overview", notes: "1" });
  });

  it("does not generate another URL change after the requested view is already selected", () => {
    const first = financialsNavigationQuery("section=evidence&notes=1", "decision", "offer");
    expect(financialsNavigationQuery(first, "decision", "offer")).toBe(first);
  });
});
