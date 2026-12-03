import { describe, expect, it } from "vitest";
import type { DebtToday, Obligation } from "../financialCockpit";
import { coveragePayoffRange, type CoveragePayoffRangeInput } from "../coveragePayoffRange";

const reading = (extra: Partial<DebtToday> = {}): DebtToday => ({ on: "2026-12-03", as_of: "2026-11-03",
  days: 30, kind: "advance", status: "estimated", stated_balance: 45000, balance: 42000,
  payments: 6, payment: 500, frequency: "weekly", paid_since: 3000, paid_since_pct: 6.67,
  paid_pct: null, paid_pct_basis: null, payoff_on: null, months_left: null, paid_off: false,
  matured: false, origination: null, note: null, ...extra });
const row = (id: string, extra: Partial<Obligation> = {}): Obligation => ({ id, kind: "row", lender: "Example lender",
  category: "merchant_cash_advance", is_mca: true, monthly: 2000, balance: 45000, payoff: 45000,
  balance_as_of: "2026-11-03", in_debt_service: true, count_in_dscr: true, linked_payee_key: null,
  linked_payee: null, observed_monthly: null, cadence: "weekly", source: "debt_schedule_row", origin: "staff",
  today: reading(), ...extra });
const input = (extra: Partial<CoveragePayoffRangeInput> = {}): CoveragePayoffRangeInput => ({
  obligations: [row("row:a"), row("row:b", { balance: 30000, payoff: 30000,
    today: reading({ stated_balance: 30000, balance: 28604 }) }),
    row("row:loc", { balance: 14934, payoff: 14934, category: "line_of_credit", is_mca: false,
      today: reading({ kind: "revolving", status: "revolving", stated_balance: 14934, balance: null }) })],
  retire: ["row:a", "row:b", "row:loc"], currency: "USD", on: "2026-12-03", ...extra,
});

describe("selected payoff estimate and entered range", () => {
  it("returns the requested 85,538–89,934 mixed-basis example with its entered fallback disclosed", () => {
    const result = coveragePayoffRange(input());
    expect(result.range).toEqual({ estimate: 85538, entered: 89934 });
    expect(result).toMatchObject({ selectedCount: 3, estimatedCount: 2, enteredFallbackCount: 1,
      estimatedOn: "2026-12-03", order: "estimate_below_input", needsReview: true });
    expect(result.estimate).toMatchObject({ complete: true, amount: 85538, missingCount: 0 });
    expect(result.fallbackReasons).toEqual([{ code: "revolving", count: 1,
      message: "Revolving balances retained as entered; future draws and payments are not projected." }]);
    expect(result.basis).toContain("1 entered amount retained");
    expect(result.basis).toContain("not a guaranteed lender payoff");
    expect(result.basis).toContain("Estimates do not replace entered balances; saved closing payoffs are separate funding inputs.");
  });

  it("uses one selection set, updates from live input changes, and does not mutate loan sizing inputs", () => {
    const value = input({ retire: ["row:a", "row:a"] });
    const before = JSON.stringify(value);
    expect(coveragePayoffRange(value).range).toEqual({ estimate: 42000, entered: 45000 });
    expect(JSON.stringify(value)).toBe(before);
    const changed = input();
    changed.obligations[0].balance = 50000;
    const result = coveragePayoffRange(changed);
    expect(result.range).toEqual({ estimate: 93538, entered: 94934 });
    expect(result.estimatedCount).toBe(1);
    expect(result.enteredFallbackCount).toBe(2);
    expect(result.fallbackReasons.some(reason => reason.code === "changed_balance")).toBe(true);
  });

  it.each(["revolving", "delinquent", "needs_date", "needs_payment", "needs_rate", "not_started"] as const)(
    "retains entered input explicitly for %s, without inventing its own amortization", (status) => {
      const value = input();
      value.obligations[0].today = reading({ status, balance: 1 });
      const result = coveragePayoffRange(value);
      expect(result.range).toEqual({ estimate: 88538, entered: 89934 });
      expect(result.estimatedCount).toBe(1);
      expect(result.enteredFallbackCount).toBe(2);
      expect(result.fallbackReasons.some(reason => reason.code === status)).toBe(true);
    });

  it("does not fabricate an equal estimate if all selected rows only have entered amounts", () => {
    const result = coveragePayoffRange(input({ obligations: [row("only", { today: reading({ status: "needs_rate", balance: null }) })], retire: ["only"] }));
    expect(result.entered.amount).toBe(45000);
    expect(result.estimate).toMatchObject({ amount: null, knownSubtotal: null, complete: false });
    expect(result.range).toBeNull();
    expect(result.estimatedCount).toBe(0);
    expect(result.enteredFallbackCount).toBe(1);
  });

  it("allows a genuine interest-only reading equal to input, including a known zero estimate", () => {
    const interestOnly = coveragePayoffRange(input({ obligations: [row("io", { today: reading({ status: "interest_only", balance: 45000 }) })], retire: ["io"] }));
    expect(interestOnly.range).toEqual({ estimate: 45000, entered: 45000 });
    expect(interestOnly.order).toBe("equal");
    const paidOff = coveragePayoffRange(input({ obligations: [row("paid", { today: reading({ balance: 0, paid_off: true }) })], retire: ["paid"] }));
    expect(paidOff.range).toEqual({ estimate: 0, entered: 45000 });
  });

  it("keeps estimates above input in their true endpoint positions instead of clamping or sorting", () => {
    const result = coveragePayoffRange(input({ obligations: [row("one", { today: reading({ balance: 46000 }) })], retire: ["one"] }));
    expect(result.range).toEqual({ estimate: 46000, entered: 45000 });
    expect(result.order).toBe("estimate_above_input");
    expect(result.needsReview).toBe(true);
    expect(result.reasons.some(reason => reason.includes("exceeds the entered amount"))).toBe(true);
  });

  it("does not replace missing entered balances with their old estimate or a quote", () => {
    const value = input({ recordedPayoffs: { "row:a": 45000, "row:b": 30000, "row:loc": 14934 } });
    value.obligations[0].balance = null;
    const result = coveragePayoffRange(value);
    expect(result.entered).toMatchObject({ amount: null, knownSubtotal: 44934, missingCount: 1 });
    expect(result.estimate).toMatchObject({ amount: null, knownSubtotal: 43538, missingCount: 1 });
    expect(result.quoted.amount).toBe(89934);
    expect(result.range).toBeNull();
  });

  it("shows partial unknown estimates without presenting the known subtotal as the full range", () => {
    const value = input();
    value.obligations[2].balance = null;
    const result = coveragePayoffRange(value);
    expect(result.estimate).toMatchObject({ amount: null, knownSubtotal: 70604, missingCount: 1, complete: false });
    expect(result.enteredFallbackCount).toBe(0);
    expect(result.range).toBeNull();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])("rejects invalid estimates %s and names the input fallback", (balance) => {
    const value = input();
    value.obligations[0].today = reading({ balance });
    const result = coveragePayoffRange(value);
    expect(result.range).toEqual({ estimate: 88538, entered: 89934 });
    expect(result.fallbackReasons.some(reason => reason.code === "invalid_estimate")).toBe(true);
  });

  it("keeps recorded quotes as quotes, including quotes equal to input or a zero quote", () => {
    const result = coveragePayoffRange(input({ recordedPayoffs: { "row:a": 45000, "row:b": 30500, "row:loc": 0 } }));
    expect(result.quoted.amount).toBe(75500);
    expect(result.range).toEqual({ estimate: 85538, entered: 89934 });
    const noQuote = coveragePayoffRange(input());
    expect(noQuote.quoted.amount).toBeNull();
    expect(noQuote.quoted.knownSubtotal).toBeNull();
    expect(noQuote.quoted.missingCount).toBe(3);
  });

  it("honors quote-review flags without discarding valid balance estimates", () => {
    const value = input({ recordedPayoffs: { "row:a": 46000, "row:b": 30500, "row:loc": 15000 } });
    value.obligations[0].payoff_requires_review = true;
    const result = coveragePayoffRange(value);
    expect(result.quoted).toMatchObject({ amount: null, knownSubtotal: 45500, missingCount: 1 });
    expect(result.range).toEqual({ estimate: 85538, entered: 89934 });
  });

  it("deduplicates IDs, excludes payee aliases and does not merge separate loans at the same lender", () => {
    const value = input();
    value.obligations.push({ ...value.obligations[0] }, row("payee:one", { kind: "payee" }));
    const result = coveragePayoffRange(value);
    expect(result.selectedCount).toBe(3);
    expect(result.range).toEqual({ estimate: 85538, entered: 89934 });
  });

  it("blocks conflicting identities and unresolved selections rather than assuming their absence is zero", () => {
    const conflict = input();
    conflict.obligations.push(row("row:a", { balance: 99 }));
    expect(coveragePayoffRange(conflict).entered.knownSubtotal).toBeNull();
    expect(coveragePayoffRange(conflict).range).toBeNull();
    const missing = coveragePayoffRange(input({ retire: ["row:a", "hidden"] }));
    expect(missing.entered).toMatchObject({ amount: null, knownSubtotal: 45000, missingCount: 1 });
    expect(missing.range).toBeNull();
    expect(coveragePayoffRange(input({ unresolvedSelections: true })).range).toBeNull();
  });

  it("does not aggregate mixed currencies or an unconfirmed source", () => {
    for (const value of [input({ currency: null }), input({ sourceIntegrity: false }),
      input({ obligations: [Object.assign(row("row:a"), { currency: "EUR" })] })]) {
      const result = coveragePayoffRange(value);
      expect(result.range).toBeNull();
      expect(result.entered.knownSubtotal).toBeNull();
      expect(result.estimate.knownSubtotal).toBeNull();
    }
    expect(coveragePayoffRange(input({ currency: "EUR" })).currency).toBe("EUR");
    expect(coveragePayoffRange(input({ currency: "EUR" })).range?.estimate).toBe(85538);
  });

  it("never uses a reading for another date or a changed statement date", () => {
    const value = input();
    value.obligations[0].today = reading({ on: "2026-12-02" });
    expect(coveragePayoffRange(value).fallbackReasons.some(reason => reason.code === "stale_estimate")).toBe(true);
    value.obligations[0].balance_as_of = "2026-11-04";
    expect(coveragePayoffRange(value).fallbackReasons.some(reason => reason.code === "changed_date")).toBe(true);
  });

  it.each(["2026-02-30", "soon", "2027-01-01"])("rejects malformed or future statement date %s", (as_of) => {
    const value = input();
    value.obligations[0].today = reading({ as_of });
    value.obligations[0].balance_as_of = as_of;
    const result = coveragePayoffRange(value);
    expect(result.estimatedCount).toBe(1);
    expect(result.fallbackReasons.some(reason => reason.code === "needs_date")).toBe(true);
  });

  it("uses a single dated reading basis when no expected day was supplied", () => {
    const value = input({ on: undefined });
    value.obligations[0].today = reading({ on: "2026-12-02" });
    const result = coveragePayoffRange(value);
    expect(result.estimatedOn).toBe("2026-12-03");
    expect(result.estimatedCount).toBe(1);
    expect(result.range).toEqual({ estimate: 88538, entered: 89934 });
  });

  it("does not take an unsupported row's date as a newer calculated reading", () => {
    const value = input({ on: undefined });
    value.obligations[2].today = reading({ status: "revolving", kind: "revolving", on: "2026-12-04", balance: null });
    const result = coveragePayoffRange(value);
    expect(result.estimatedOn).toBe("2026-12-03");
    expect(result.range).toEqual({ estimate: 85538, entered: 89934 });
  });

  it("retains entered values while a refresh is pending without showing a fabricated estimate", () => {
    const result = coveragePayoffRange(input({ pending: true }));
    expect(result.entered.amount).toBe(89934);
    expect(result.estimate.amount).toBeNull();
    expect(result.range).toBeNull();
    expect(result.fallbackReasons).toEqual([{ code: "pending", count: 3,
      message: "Entered balances retained while their updated readings are being calculated." }]);
  });

  it("does not produce infinity from overflowing entered totals or estimates", () => {
    const value = input({ obligations: [row("a", { balance: 1e308, today: reading({ stated_balance: 1e308, balance: 1e308 }) }),
      row("b", { balance: 1e308, today: reading({ stated_balance: 1e308, balance: 1e308 }) })], retire: ["a", "b"] });
    const result = coveragePayoffRange(value);
    expect(result.range).toBeNull();
    expect(result.entered.amount).toBeNull();
    expect(result.estimate.amount).toBeNull();
    expect(JSON.stringify(result)).not.toContain("Infinity");
  });

  it("does not create a range when no loans are selected", () => {
    const result = coveragePayoffRange(input({ retire: [] }));
    expect(result.entered.amount).toBe(0);
    expect(result.quoted.amount).toBe(0);
    expect(result.estimate.amount).toBeNull();
    expect(result.selectedCount).toBe(0);
    expect(result.range).toBeNull();
  });
});
