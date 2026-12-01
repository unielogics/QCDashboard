import { describe, expect, it } from "vitest";
import {
  balanceMoved,
  dayLabel,
  estimatedPayoffToday,
  finishLabel,
  repaidBasis,
  repaidLabel,
  repaidTone,
  standsOut,
  statedOnlyReason,
  statedShort,
  todayLine,
} from "@/lib/debtToday";
import type { DebtToday, Obligation } from "@/lib/financialCockpit";

// How a balance carried forward by the backend is put into words. Every lender is made up.
// The backend words the file headline as whole sentences; these functions only place it.

const today = (changes: Partial<DebtToday> = {}): DebtToday => ({
  on: "2026-12-01",
  as_of: "2026-09-01",
  days: 91,
  kind: "advance",
  status: "estimated",
  stated_balance: 60_000,
  balance: 28_500,
  payments: 63,
  payment: 500,
  frequency: "daily",
  paid_since: 31_500,
  paid_since_pct: 52.5,
  paid_pct: 79.6,
  paid_pct_basis: "payback",
  payoff_on: "2027-02-22",
  months_left: 2.7,
  paid_off: false,
  matured: false,
  origination: null,
  note: null,
  ...changes,
});

const loan = (id: string, changes: Partial<Obligation> = {}): Obligation => ({
  id,
  kind: "row",
  lender: "Sample Funding",
  category: "merchant_cash_advance",
  is_mca: true,
  monthly: 10_500,
  balance: 60_000,
  payoff: 60_000,
  in_debt_service: true,
  count_in_dscr: true,
  linked_payee_key: null,
  linked_payee: null,
  observed_monthly: null,
  cadence: "daily",
  source: "debt_schedule_row",
  origin: "admin",
  today: today(),
  ...changes,
});

describe("a calendar day", () => {
  it("reads the same in every time zone", () => {
    expect(dayLabel("2026-09-01")).toBe("Sep 1, 2026");
    expect(dayLabel("2026-09-01T23:59:00+00:00")).toBe("Sep 1, 2026");
    expect(dayLabel("2026-09-01", false)).toBe("Sep 1");
  });

  it("is blank for anything that is not a day", () => {
    expect(dayLabel(null)).toBe("");
    expect(dayLabel("soon")).toBe("");
    expect(dayLabel("2026-13-40")).toBe("");
  });
});

describe("where a balance stands today", () => {
  it("says the estimate once the balance has moved", () => {
    expect(balanceMoved(today())).toBe(true);
    expect(todayLine(today())).toBe("about $28,500 today");
  });

  it("says nothing when no payment has come due", () => {
    const fresh = today({ balance: 60_000, paid_since: 0, payments: 0, days: 0 });
    expect(balanceMoved(fresh)).toBe(false);
    expect(todayLine(fresh)).toBeNull();
  });

  it("says a debt that ran out should be gone", () => {
    expect(todayLine(today({ balance: 0, paid_off: true }))).toBe("should be paid off by now");
  });

  it("gives the reason a balance is shown as stated", () => {
    expect(todayLine(today({ status: "revolving", balance: null }))).toBeNull();
    expect(statedOnlyReason(today({ status: "revolving", balance: null }))).toBe("Revolving: moves with use");
    expect(statedOnlyReason(today({ status: "delinquent", balance: null }))).toBe("Delinquent: payments not assumed");
    expect(statedOnlyReason(today({ status: "needs_date", balance: null }))).toBe("No date for this balance");
    expect(statedOnlyReason(today({ status: "needs_payment", balance: null }))).toBe("Needs a payment to carry forward");
    expect(statedOnlyReason(today({ status: "needs_rate", balance: null }))).toBe("Needs an interest rate to carry forward");
    // The schedule says the loan has not started, so no payment is counted.
    expect(statedOnlyReason(today({ status: "not_started", balance: null, paid_pct: null }))).toBe("Start date has not come yet: check it");
    expect(todayLine(today({ status: "not_started", balance: null, paid_pct: null }))).toBeNull();
    expect(statedOnlyReason(today({ status: "interest_only" }))).toBe("Payment covers interest only");
    expect(statedOnlyReason(today())).toBeNull();
    expect(statedOnlyReason(null)).toBeNull();
  });

  it("names the day the balance is from, with the year only when it is another one", () => {
    expect(statedShort(today())).toBe("stated Sep 1");
    expect(statedShort(today({ as_of: "2025-11-20" }))).toBe("stated Nov 20, 2025");
    expect(statedShort(today({ as_of: null }))).toBeNull();
  });

  it("only raises what stands out about an estimate", () => {
    expect(standsOut(today({ note: "Past its maturity date: what is left may be due in full." }))).toBe("Past its maturity date: what is left may be due in full.");
    expect(standsOut(today({ status: "revolving", balance: null, note: "A revolving balance moves with use, so it is shown as stated." }))).toBeNull();
    expect(standsOut(today())).toBeNull();
  });
});

describe("how much is repaid", () => {
  it("rounds the share and says what it is a share of", () => {
    expect(repaidLabel(today())).toBe("80%");
    expect(repaidBasis(today())).toBe("Share of the total payback (amount funded × factor) repaid by today, counting the payments since the balance was stated.");
    expect(repaidBasis(today({ paid_pct_basis: "original" }))).toContain("the amount funded (no factor on file, so this understates it)");
    expect(repaidBasis(today({ kind: "amortizing", paid_pct_basis: "original" }))).toContain("the original amount");
  });

  it("is a dash without an original amount", () => {
    expect(repaidLabel(today({ paid_pct: null }))).toBe("—");
    expect(repaidLabel(null)).toBe("—");
    expect(repaidBasis(today({ paid_pct: null }))).toBe("Needs the original amount to say how much is repaid.");
    // A loan the schedule says has not started: the original amount is not what is missing.
    expect(repaidLabel(today({ status: "not_started", balance: null, paid_pct: null }))).toBe("—");
    expect(repaidBasis(today({ status: "not_started", balance: null, paid_pct: null }))).toBe("The schedule's start date has not come yet, so nothing is counted as repaid.");
  });

  it("marks an advance past halfway and a debt that is gone", () => {
    expect(repaidTone(today())).toBe("ok");
    expect(repaidTone(today({ paid_pct: 49.9 }))).toBeUndefined();
    expect(repaidTone(today({ kind: "amortizing", paid_pct: 70 }))).toBeUndefined();
    expect(repaidTone(today({ kind: "amortizing", paid_pct: 100, paid_off: true }))).toBe("ok");
  });

  it("does not highlight a share the schedule's own origination facts contradict", () => {
    const doubtful = today({ paid_pct_doubtful: true });
    expect(repaidLabel(doubtful)).toBe("80%");
    expect(repaidTone(doubtful)).toBeUndefined();
    expect(repaidBasis(doubtful)).toContain("The balance does not match the payments since origination, so this share is not confirmed.");
  });

  it("says when it finishes", () => {
    expect(finishLabel(today())).toBe("finishes Feb 22, 2027");
    expect(finishLabel(today({ payoff_on: "2026-12-18" }))).toBe("finishes Dec 18");
    expect(finishLabel(today({ paid_off: true, payoff_on: "2026-09-30" }))).toBe("last payment due Sep 30");
    expect(finishLabel(today({ payoff_on: null }))).toBe("");
  });
});

describe("the payoff of the ticked loans today", () => {
  it("adds today's figures for the ticked loans", () => {
    const loans = [loan("row:a"), loan("row:b", { balance: 120_000, payoff: 120_000, today: today({ stated_balance: 120_000, balance: 99_800 }) })];
    expect(estimatedPayoffToday(loans, ["row:a", "row:b"])).toBe(128_300);
    expect(estimatedPayoffToday(loans, ["row:b"])).toBe(99_800);
  });

  it("keeps the stated figure for a loan that is not carried forward", () => {
    const loans = [loan("row:a"), loan("row:line", { balance: 40_000, payoff: 40_000, today: today({ status: "revolving", balance: null }) })];
    expect(estimatedPayoffToday(loans, ["row:a", "row:line"])).toBe(68_500);
  });

  it("leaves a payoff letter as it was written", () => {
    const loans = [loan("row:a", { payoff: 63_250 })];
    // The only ticked loan has a quote, so nothing is carried forward: the estimate adds nothing.
    expect(estimatedPayoffToday(loans, ["row:a"])).toBe(63_250);
  });

  it("is silent when nothing is ticked or nothing has moved", () => {
    expect(estimatedPayoffToday([loan("row:a")], [])).toBeNull();
    const still = loan("row:a", { today: today({ balance: 60_000, paid_since: 0 }) });
    expect(estimatedPayoffToday([still], ["row:a"])).toBeNull();
  });

  it("gives no total when a ticked loan has no figure at all", () => {
    const loans = [loan("row:a"), loan("row:unknown", { balance: null, payoff: null, today: today({ status: "no_balance", balance: null, stated_balance: null }) })];
    expect(estimatedPayoffToday(loans, ["row:a", "row:unknown"])).toBeNull();
  });
});
