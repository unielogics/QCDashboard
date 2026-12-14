import { afterEach, describe, expect, it, vi } from "vitest";
import { newFinancingLoan } from "@/lib/financingModel";
import type { FinancingRecord } from "@/lib/financingPlan";
import { projectFinancing } from "@/lib/financingProjection";
import { initialDecision } from "@/lib/loanApprovals";
import { printFinancingPlan } from "../printFinancingPlan";

function fixture() {
  const a = { ...newFinancingLoan(12_000), name: "Bridge", included: true, term_months: 12 };
  const b = { ...newFinancingLoan(60_000), name: "Takeout", included: true, start_month: 7, takeout_id: a.id };
  const c = { ...newFinancingLoan(120_000), name: "Excluded alternative" };
  const plan = {
    loans: [a, b, c], basis: "working" as const, income_override: 80_000, override_note: "Sensitive override reason", funding_date: "2026-06-01", add_backs: [],
  };
  const record: FinancingRecord = {
    revision: 7, profile_id: "business", updated_at: "2026-05-03T19:17:00Z", plan,
    versions: { [a.id]: 3, [b.id]: 1, [c.id]: 2 },
    decisions: { [a.id]: { ...initialDecision, note: "Internal note" } },
  };
  return { record, projection: projectFinancing(plan, [], 0, 80_000, 60_000) };
}

afterEach(() => vi.unstubAllGlobals());

describe("printing saved multi-loan illustrations", () => {
  it("returns false when a plan is missing, terms cannot be verified or a popup is blocked", () => {
    const open = vi.fn(() => null);
    vi.stubGlobal("window", { open });
    const { record, projection } = fixture();
    expect(printFinancingPlan("Company", { ...record, plan: null }, projection, [], null)).toBe(false);
    expect(printFinancingPlan("Company", { ...record, versions: {} }, projection, [], null)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(printFinancingPlan("Company", record, projection, [], 80_000)).toBe(false);
    expect(open).toHaveBeenCalledOnce();
  });

  it("prints current phases, assigned takeouts and loan versions as plain text, excluding decision and override notes", () => {
    const values: string[] = [];
    const make = (): object => ({
      set textContent(value: string) { values.push(value); },
      appendChild: vi.fn(), createTHead: make, createTBody: make, insertRow: make, insertCell: make,
    });
    const target = {
      document: { body: make(), head: make(), documentElement: {}, createElement: make },
      print: vi.fn(), focus: vi.fn(), opener: {},
    };
    vi.stubGlobal("window", { open: vi.fn(() => target) });
    const { record, projection } = fixture();
    expect(printFinancingPlan("<img> & Co", record, projection, [], 80_000)).toBe(true);
    expect(target.opener).toBeNull();
    expect(target.print).toHaveBeenCalledOnce();
    const printed = values.join(" ");
    expect(printed).toContain("Staff planning illustration only");
    expect(printed).toContain("Financing plan · <img> & Co");
    expect(printed).toContain("Revision 7 · saved May 3, 2026");
    expect(printed).toContain("A · Bridge · v3");
    expect(printed).toContain("B · Takeout · v1");
    expect(printed).toContain("Takeout of A · Bridge Month 7 $6,000.00");
    expect(printed).not.toMatch(/Internal note|Sensitive override reason|Excluded alternative/);
  });
});
