import { describe, expect, it } from "vitest";
import type { Obligation } from "../financialCockpit";
import { coveragePlanComparison, type CoveragePlanComparisonInput } from "../coveragePlanComparison";

const obligation = (id: string, extra: Partial<Obligation> = {}): Obligation => ({ id, kind: "row", lender: "Same lender",
  category: "loan", is_mca: false, monthly: 1000, balance: 10000, payoff: 10000, in_debt_service: true,
  count_in_dscr: true, linked_payee_key: null, linked_payee: null, observed_monthly: null,
  cadence: "monthly", source: "debt_schedule_row", origin: "staff", ...extra });
const terms = (amount: number) => ({ amount, rate_pct: 12, term_months: 24, interest_only: false });
const input = (extra: Partial<CoveragePlanComparisonInput> = {}): CoveragePlanComparisonInput => ({
  obligations: [obligation("row:one"), obligation("row:two", { monthly: 200, balance: 5000, in_debt_service: false, count_in_dscr: false })],
  retire: ["row:one"], evaluation: { newRegularPayment: 100, newPayment: 9999, loanTerms: terms(10000) },
  newLoanSet: true, recurringMonthly: 20, existingDebtKnown: true, recordedPayoffs: { "row:one": 10500 }, ...extra,
});

describe("actual monthly responsibility and stated balances", () => {
  it("includes excluded DSCR debts and never substitutes the stress payment for the regular installment", () => {
    const value = coveragePlanComparison(input());
    expect(value.current.monthly).toMatchObject({ amount: 1200, complete: true });
    expect(value.current.balance.amount).toBe(15000);
    expect(value.selected).toMatchObject({ count: 1, monthly: { amount: 1000 }, balance: { amount: 10000 }, payoff: { amount: 10500 } });
    expect(value.retained).toMatchObject({ monthly: { amount: 200 }, balance: { amount: 5000 } });
    expect(value.added).toMatchObject({ monthly: { amount: 100 }, recurringMonthly: { amount: 20 }, principal: { amount: 10000 } });
    expect(value.working).toMatchObject({ monthly: { amount: 320 }, balance: { amount: 15000 }, monthlyRelief: 880 });
  });

  it("removes a selected excluded payment too, without changing the DSCR evaluation", () => {
    const value = coveragePlanComparison(input({ retire: ["row:two"], recordedPayoffs: { "row:two": 5100 } }));
    expect(value.selected.monthly.amount).toBe(200);
    expect(value.retained.monthly.amount).toBe(1000);
    expect(value.working.monthly.amount).toBe(1120);
  });

  it("does not label an Obligation.payoff balance fallback or a today estimate as a recorded quote", () => {
    const rows = [obligation("row:one", { payoff: 10000, today: { estimated_balance: 1 } as unknown as Obligation["today"] })];
    const value = coveragePlanComparison(input({ obligations: rows, recordedPayoffs: undefined }));
    expect(value.selected.balance.amount).toBe(10000);
    expect(value.selected.payoff).toMatchObject({ amount: null, knownSubtotal: null, missingCount: 1, complete: false });
    expect(value.working.balance.amount).toBe(10000);
    expect(value.working.monthly.amount).toBe(120);
  });

  it("honors payoff review even when a recorded amount was supplied", () => {
    const value = coveragePlanComparison(input({ obligations: [obligation("row:one", { payoff_requires_review: true })] }));
    expect(value.selected.payoff.amount).toBeNull();
    expect(value.selected.balance.amount).toBe(10000);
    expect(value.selected.monthly.amount).toBe(1000);
  });

  it("keeps independent balance/payment completeness and exposes a named known subtotal", () => {
    const rows = [obligation("row:one", { balance: null }), obligation("row:two", { monthly: null, balance: 5000 })];
    const value = coveragePlanComparison(input({ obligations: rows, retire: ["row:two"] }));
    expect(value.current.balance).toMatchObject({ amount: null, knownSubtotal: 5000, missingCount: 1, complete: false });
    expect(value.current.monthly).toMatchObject({ amount: null, knownSubtotal: 1000, missingCount: 1 });
    expect(value.selected.monthly.amount).toBeNull();
    expect(value.selected.balance.amount).toBe(5000);
    expect(value.retained.monthly.amount).toBe(1000);
    expect(value.working.monthly.amount).toBe(1120);
    expect(value.working.monthlyRelief).toBeNull();
    expect(value.working.balance.amount).toBeNull();
  });

  it("preserves known zeros and no selection as zero", () => {
    const value = coveragePlanComparison(input({ obligations: [obligation("row:zero", { monthly: 0, balance: 0 })],
      retire: [], newLoanSet: false, recurringMonthly: 0 }));
    expect(value.current.monthly.amount).toBe(0);
    expect(value.selected).toMatchObject({ count: 0, monthly: { amount: 0 }, balance: { amount: 0 }, payoff: { amount: 0 } });
    expect(value.working).toMatchObject({ monthly: { amount: 0 }, balance: { amount: 0 }, monthlyRelief: 0 });
  });

  it.each([null, Number.NaN, Number.POSITIVE_INFINITY, -1])("treats invalid monthly data %s as unknown", (monthly) => {
    const value = coveragePlanComparison(input({ obligations: [obligation("row:one", { monthly })] }));
    expect(value.current.monthly.amount).toBeNull();
    expect(value.selected.monthly.amount).toBeNull();
    expect(value.current.balance.amount).toBe(10000);
  });

  it("withholds overflow instead of returning infinity", () => {
    const value = coveragePlanComparison(input({ obligations: [obligation("a", { monthly: 1e308 }), obligation("b", { monthly: 1e308 })], retire: [] }));
    expect(value.current.monthly.amount).toBeNull();
    expect(value.current.monthly.knownSubtotal).toBeNull();
    expect(JSON.stringify(value)).not.toContain("Infinity");
  });

  it("does not equate an empty or incomplete source with explicit no debt", () => {
    const empty = coveragePlanComparison(input({ obligations: [], retire: [] }));
    expect(empty.current.monthly.amount).toBeNull();
    expect(empty.current.monthly.knownSubtotal).toBeNull();
    expect(empty.current.balance.amount).toBeNull();
    expect(empty.current.balance.knownSubtotal).toBeNull();
    expect(empty.working.monthly.amount).toBeNull();
    const declared = coveragePlanComparison(input({ obligations: [], retire: [], noDebtDeclared: true, currency: null }));
    expect(declared.currency).toBe("USD");
    expect(declared.current.monthly.amount).toBe(0);
    expect(declared.working.monthly.amount).toBe(120);
    expect(declared.working.balance.amount).toBe(10000);
    expect(declared.working.monthlyRelief).toBe(-120);
  });

  it("blocks conflicted sources while keeping the standalone proposed USD loan explicit", () => {
    const value = coveragePlanComparison(input({ sourceIntegrity: false }));
    expect(value.current.monthly.amount).toBeNull();
    expect(value.current.balance.amount).toBeNull();
    expect(value.working.monthly.amount).toBeNull();
    expect(value.added).toMatchObject({ currency: "USD", monthly: { amount: 100 }, principal: { amount: 10000 } });
  });

  it("uses USD for legacy undefined currency, but never converts explicit unknown or foreign debt", () => {
    expect(coveragePlanComparison(input()).working.monthly.amount).toBe(320);
    const unknown = coveragePlanComparison(input({ currency: null }));
    expect(unknown.current.monthly.amount).toBeNull();
    const foreign = coveragePlanComparison(input({ currency: "CAD" }));
    expect(foreign.current.monthly.amount).toBe(1200);
    expect(foreign.currency).toBe("CAD");
    expect(foreign.added.currency).toBe("USD");
    expect(foreign.working.monthly.amount).toBeNull();
    expect(foreign.working.monthly.knownSubtotal).toBeNull();
    expect(foreign.working.balance.amount).toBeNull();
    expect(foreign.working.balance.knownSubtotal).toBeNull();
  });

  it("allows an unchanged foreign-currency schedule with no new USD financing", () => {
    const value = coveragePlanComparison(input({ currency: "EUR", retire: [], newLoanSet: false, recurringMonthly: 0 }));
    expect(value.working.monthly.amount).toBe(1200);
    expect(value.working.balance.amount).toBe(15000);
  });

  it("a confirmed zero balance carries no exchange exposure when USD financing is added", () => {
    const value = coveragePlanComparison(input({ obligations: [], retire: [], noDebtDeclared: true, currency: "CAD" }));
    expect(value.currency).toBe("USD");
    expect(value.current.balance.amount).toBe(0);
    expect(value.working.balance.amount).toBe(10000);
  });

  it("deduplicates IDs without merging separate loans at the same lender and excludes payee aliases", () => {
    const first = obligation("row:one");
    const value = coveragePlanComparison(input({ obligations: [first, { ...first }, obligation("row:two"),
      obligation("payee:one", { kind: "payee", monthly: 99999 })], retire: ["row:one", "row:one"] }));
    expect(value.current.monthly.amount).toBe(2000);
    expect(value.selected.count).toBe(1);
  });

  it("excludes inactive and duplicate aliases, and blocks conflicting identities", () => {
    const inactive = { ...obligation("dismissed"), status: "dismissed" };
    const duplicate = { ...obligation("alias"), duplicate_of_id: "row:one" };
    expect(coveragePlanComparison(input({ obligations: [obligation("row:one"), inactive, duplicate] })).current.monthly.amount).toBe(1000);
    const conflict = coveragePlanComparison(input({ obligations: [obligation("row:one"), obligation("row:one", { balance: 2 })] }));
    expect(conflict.current.monthly.amount).toBeNull();
    expect(conflict.current.balance.amount).toBeNull();
    expect(conflict.needsReview).toBe(true);
  });

  it("does not treat a no-debt declaration that conflicts with rows as zero", () => {
    const value = coveragePlanComparison(input({ noDebtDeclared: true }));
    expect(value.current.monthly.amount).toBeNull();
    expect(value.working.balance.amount).toBeNull();
  });

  it("unknown universe leaves selected inputs visible but blocks a complete retained/after total", () => {
    const value = coveragePlanComparison(input({ existingDebtKnown: false }));
    expect(value.current.monthly).toMatchObject({ amount: null, knownSubtotal: 1200 });
    expect(value.selected.monthly.amount).toBe(1000);
    expect(value.retained.monthly).toMatchObject({ amount: null, knownSubtotal: 200 });
    expect(value.working.monthly.amount).toBeNull();
  });
});

describe("working and saved plan comparison", () => {
  it("does not present an unapplied solved principal as the last saved plan", () => {
    const value = coveragePlanComparison(input({ saved: { retire: ["row:one"],
      evaluation: { newRegularPayment: 200, loanTerms: terms(20000) },
      newLoanSet: true, recurringMonthly: 20, unavailable: true } }));
    expect(value.working.monthly.amount).toBe(320);
    expect(value.working.balance.amount).toBe(15000);
    expect(value.saved?.monthly.amount).toBeNull();
    expect(value.saved?.balance.amount).toBeNull();
    expect(value.vsSaved).toEqual({ monthly: null, balance: null, monthlyRelief: null });
    expect(value.reasons.join(" ")).toContain("unapplied");
  });

  it("compares both plans on current debt without suggesting an immutable historic baseline", () => {
    const value = coveragePlanComparison(input({ saved: { retire: ["row:one"], evaluation: { newRegularPayment: 200, loanTerms: terms(20000) },
      newLoanSet: true, recurringMonthly: 20, savedAt: "2026-12-03T16:00:00Z" } }));
    expect(value.saved).toMatchObject({ label: "Saved plan on current debt schedule", savedAt: "2026-12-03T16:00:00Z",
      monthly: { amount: 420 }, balance: { amount: 25000 } });
    expect(value.vsSaved).toEqual({ monthly: -100, balance: -10000, monthlyRelief: 100 });
  });

  it("has no previous-plan deltas without a real saved plan", () => {
    const value = coveragePlanComparison(input());
    expect(value.saved).toBeNull();
    expect(value.vsSaved).toEqual({ monthly: null, balance: null, monthlyRelief: null });
  });

  it("keeps pending selected totals and known principal live while hiding affected after totals and deltas", () => {
    const value = coveragePlanComparison(input({ pending: true, saved: { retire: [], evaluation: {}, newLoanSet: false } }));
    expect(value.current.monthly.amount).toBe(1200);
    expect(value.selected.monthly.amount).toBe(1000);
    expect(value.selected.balance.amount).toBe(10000);
    expect(value.retained.balance.amount).toBe(5000);
    expect(value.added.principal.amount).toBe(10000);
    expect(value.added.monthly.amount).toBeNull();
    expect(value.working.monthly.amount).toBeNull();
    expect(value.working.balance.amount).toBeNull();
    expect(value.saved?.monthly.amount).toBe(1200);
    expect(value.vsSaved.monthly).toBeNull();
  });

  it("uses explicit plan principal if evaluation has none and never guesses principal from a manual payment", () => {
    const fallback = coveragePlanComparison(input({ evaluation: { newRegularPayment: 100 }, principal: 12345 }));
    expect(fallback.working.balance.amount).toBe(17345);
    const manual = coveragePlanComparison(input({ evaluation: { newRegularPayment: 100 }, principal: null }));
    expect(manual.working.monthly.amount).toBe(320);
    expect(manual.working.balance.amount).toBeNull();
  });

  it("never substitutes underwriting stress when a regular installment is unknown", () => {
    const value = coveragePlanComparison(input({ evaluation: { newRegularPayment: null, newPayment: 99999, loanTerms: terms(10000) } }));
    expect(value.added.monthly.amount).toBeNull();
    expect(value.working.monthly.amount).toBeNull();
    expect(value.working.balance.amount).toBe(15000);
  });

  it("keeps missing recurring costs distinct from an explicit known zero", () => {
    expect(coveragePlanComparison(input({ recurringMonthly: null })).working.monthly.amount).toBeNull();
    expect(coveragePlanComparison(input({ recurringMonthly: 0 })).working.monthly.amount).toBe(300);
    expect(coveragePlanComparison(input({ recurringMonthly: undefined })).working.monthly.amount).toBe(300);
  });

  it("does not treat unresolved selections or an unset replacement loan as completed relief", () => {
    const missing = coveragePlanComparison(input({ retire: ["row:one", "hidden"] }));
    expect(missing.selected.balance).toMatchObject({ amount: null, knownSubtotal: 10000, missingCount: 1 });
    expect(missing.working.monthly.amount).toBeNull();
    const noReplacement = coveragePlanComparison(input({ newLoanSet: false }));
    expect(noReplacement.selected.monthly.amount).toBe(1000);
    expect(noReplacement.working.monthly.amount).toBeNull();
    expect(noReplacement.working.balance.amount).toBeNull();
  });

  it("does not mutate the current obligations, evaluation or saved plan", () => {
    const value = input({ saved: { retire: [], evaluation: {}, newLoanSet: false } });
    const before = JSON.stringify(value);
    coveragePlanComparison(value);
    expect(JSON.stringify(value)).toBe(before);
  });
});
