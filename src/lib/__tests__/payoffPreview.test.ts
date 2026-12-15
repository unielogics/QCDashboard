import { describe, expect, it } from "vitest";
import type { Obligation } from "../financialCockpit";
import { payoffSelection } from "../financingProjection";
import { payoffPreview, suggestedPayoff } from "../payoffPreview";

const debt = (payoff: number | null, balance: number | null, review = false): Obligation =>
  ({ payoff, balance, payoff_requires_review: review, in_debt_service: true, monthly: 125 } as Obligation);

describe("illustrative payoff totals", () => {
  it("uses a balance only for a missing or unconfirmed payoff and preserves the evidence", () => {
    const debts = [debt(500.25, 550), debt(null, 200.35), debt(450, 400.5, true)];
    expect(suggestedPayoff(debts)).toBe(1101.1);
    expect(payoffSelection(debts)).toEqual({ total: null, review: 1, monthly: 375 });
    expect(debts[2].payoff).toBe(450);
    expect(suggestedPayoff(debts.slice(0, 2))).toBe(700.6);
  });

  it("does not treat unavailable amounts as zero or replace a zero payoff with the balance", () => {
    expect(suggestedPayoff([])).toBeNull();
    expect(suggestedPayoff([debt(500, 700), debt(400, null, true)])).toBeNull();
    expect(suggestedPayoff([debt(0, 300)])).toBeNull();
    expect(suggestedPayoff([debt(500, 0, true)])).toBeNull();
  });
});

describe("payoff preview", () => {
  const assumptions = { principal: 12_000, rate: 0, months: 12, replaced: 1_500, baseline: 2_000, annual: 36_000 };

  it("keeps the other payments and compares both coverage ratios using the same earnings", () => {
    expect(payoffPreview(assumptions)).toEqual({
      payment: 1_000, freed: 500, firstYearFreed: 6_000, after: 1_500, coverage: 2, currentCoverage: 1.5, error: null,
    });
    expect(payoffPreview({ ...assumptions, annual: -36_000 })).toMatchObject({ coverage: -2, currentCoverage: -1.5 });
  });

  it("uses monthly amortization and the actual first year of a multi-year term", () => {
    const result = payoffPreview({ ...assumptions, rate: 12, months: 24 });
    expect(result.payment).toBe(564.88);
    expect(result.firstYearFreed).toBe(11_221.44);
    expect(result.coverage).toBeCloseTo(36_000 / 12_778.56, 8);
  });

  it("accounts for the last cent and maturity even when monthly payments increase", () => {
    const result = payoffPreview({ ...assumptions, principal: 5_000, months: 3 });
    expect(result).toMatchObject({ payment: 1666.67, freed: -166.67, firstYearFreed: 13_000, after: 2166.67 });
    expect(result.coverage).toBeCloseTo(36_000 / 11_000, 8);
  });

  it("keeps known values separate from missing information and blocks excess removals", () => {
    expect(payoffPreview({ ...assumptions, replaced: null })).toMatchObject({
      payment: 1_000, freed: null, firstYearFreed: null, after: null, coverage: null, currentCoverage: 1.5,
    });
    expect(payoffPreview({ ...assumptions, baseline: null })).toMatchObject({
      payment: 1_000, freed: 500, firstYearFreed: 6_000, after: null, coverage: null, currentCoverage: null,
    });
    expect(payoffPreview({ ...assumptions, annual: null })).toMatchObject({ after: 1_500, coverage: null, currentCoverage: null });
    expect(payoffPreview({ ...assumptions, replaced: 0, baseline: 0 })).toMatchObject({
      freed: -1_000, firstYearFreed: -12_000, after: 1_000, coverage: 3, currentCoverage: null,
    });
    expect(payoffPreview({ ...assumptions, replaced: 2_001 })).toMatchObject({
      payment: 1_000, freed: null, firstYearFreed: null, after: null, coverage: null, error: expect.stringMatching(/exceed/),
    });
  });

  it("does not price invalid or unfinished terms", () => {
    for (const input of [
      { rate: null }, { rate: -1 }, { rate: 101 }, { rate: NaN },
      { months: null }, { months: 0 }, { months: 7.5 }, { months: 481 },
      { principal: null }, { principal: 0 }, { principal: 1e10 + 1 }, { principal: Infinity },
    ]) {
      expect(payoffPreview({ ...assumptions, ...input })).toMatchObject({
        payment: null, freed: null, firstYearFreed: null, after: null, coverage: null, error: expect.any(String),
      });
    }
  });
});
