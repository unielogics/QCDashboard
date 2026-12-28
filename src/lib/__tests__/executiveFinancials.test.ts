import { describe, expect, it } from "vitest";
import { isExecutiveFinancials, percent, usd } from "@/app/reports/financials";
import { financialsFixture } from "./executiveFinancials.fixture";

describe("Executive Reports ledger contract", () => {
  it("accepts a reconciled snapshot including variable fractions and UTC offsets", () => {
    expect(isExecutiveFinancials(financialsFixture())).toBe(true);
    expect(isExecutiveFinancials({ ...financialsFixture(), as_of: "2026-12-24T03:30:45.123456+00:00" })).toBe(true);
  });

  it("uses New York calendar years across the UTC year boundary", () => {
    const report = financialsFixture();
    report.through = "2026-12-31";
    report.as_of = "2027-01-01T04:59:59Z";
    expect(isExecutiveFinancials(report)).toBe(true);
    report.as_of = "2027-01-01T05:00:00Z";
    expect(isExecutiveFinancials(report)).toBe(false);
    report.through = "2027-01-01";
    report.funding.months.shift();
    report.funding.months.push({ month: "2027-01", principal_usd: null, profiles: 0 });
    expect(isExecutiveFinancials(report)).toBe(false); // Previous year YTD would overstate current activity.
    report.funding.ytd_principal_usd = null;
    report.funding.ytd_profiles = 0;
    report.cash.months.shift();
    report.cash.months.push({ month: "2027-01", receipts_usd: null, refunds_usd: null, returns_usd: null, net_usd: null });
    expect(isExecutiveFinancials(report)).toBe(false); // A prior year's receipts cannot be carried forward.
    report.cash.ytd_net_usd = null;
    expect(isExecutiveFinancials(report)).toBe(true);
  });

  it("distinguishes missing ledgers from evidenced zero receipts and partial coverage", () => {
    const empty = financialsFixture(true);
    expect(isExecutiveFinancials(empty)).toBe(true);
    empty.fees.collected_usd = 0;
    expect(isExecutiveFinancials(empty)).toBe(false);
    const known = financialsFixture();
    Object.assign(known.fees, {
      obligations: 25, excluded_currency: 1, unreconciled: 2, collected_usd: 0, ach_usd: 0,
      external_usd: 0, bank_direct_usd: 0, outstanding_usd: 92000, fully_collected: 0, partly_collected: 0, unpaid: 22,
      earned_unresolved: 1, earned_usd: null,
    });
    expect(isExecutiveFinancials(known)).toBe(true);
    known.fees.earned_usd = 0;
    expect(isExecutiveFinancials(known)).toBe(false);
  });

  it("rejects unsupported periods, currencies, and unexpected fields", () => {
    const snapshot = financialsFixture();
    for (const fields of [
      { timezone: "UTC" }, { currency: "CAD" }, { through: "2026-02-30" }, { as_of: "2026-12-23T18:00:00" },
      { application: "sensitive" }, { fees: { ...snapshot.fees, email: "sensitive" } },
      { funding: { ...snapshot.funding, file: "sensitive" } },
    ]) expect(isExecutiveFinancials({ ...snapshot, ...fields })).toBe(false);
  });

  it("rejects duplicate months, contradictory YTD, empty amounts disguised as zero and invalid totals", () => {
    const report = financialsFixture();
    const { months } = report.funding;
    for (const fields of [
      { months: months.slice(1) }, { months: months.toReversed() }, { months: [...months.slice(0, 11), months[0]] },
      { months: months.map(m => ({ ...m, principal_usd: m.principal_usd ?? 0 })) },
      { months: months.map(m => ({ ...m, profile: "unexpected" })) },
      { ytd_principal_usd: 2970500.56 }, { principal_usd: 2900000 }, { profiles: 21 }, { ytd_profiles: 21 },
    ]) expect(isExecutiveFinancials({ ...report, funding: { ...report.funding, ...fields } })).toBe(false);
  });

  it("rejects non-cent amounts, malformed ledger coverage and double-counted payments", () => {
    const report = financialsFixture();
    for (const fields of [
      { gross_usd: "95800" }, { refunded_usd: 0.001 }, { gross_usd: Number.POSITIVE_INFINITY },
      { gross_usd: Number.NaN }, { refunded_usd: -1 }, { deferred_usd: null }, { earned_usd: 92000.01 },
      { excluded_currency: 1 }, { unreconciled: 1 }, { fully_collected: 15 }, { unpaid: 22, fully_collected: 0, partly_collected: 0 },
      { bank_direct_usd: 11500.01 }, { ach_usd: 54800.25 }, { collectible_usd: 94000 }, { outstanding_usd: 0 },
    ]) expect(isExecutiveFinancials({ ...report, fees: { ...report.fees, ...fields } })).toBe(false);
  });

  it("preserves cents, known zeroes, missing values and small residual balances", () => {
    expect(usd(100.1)).toBe("$100.10");
    expect(usd(null)).toBe("—");
    expect(usd(0)).toBe("$0");
    expect(percent(0.999999)).toBe(">99.9%");
    expect(percent(0.000001)).toBe("<0.1%");
    expect(percent(1)).toBe("100%");
  });

  it("reconciles cash independently of current obligations, including reversals from prior payments", () => {
    const report = financialsFixture(true);
    report.cash = financialsFixture().cash;
    expect(isExecutiveFinancials(report)).toBe(true);
    expect(report.cash.months[0].net_usd).toBe(-1250);
    expect(report.cash.months[5].net_usd).toBeNull();
    expect(report.cash.months[7].net_usd).toBe(0);
    for (const changes of [
      { ytd_net_usd: 0 }, { status: "no_postings" }, { unreconciled: 1 }, { months: report.cash.months.toReversed() },
    ]) expect(isExecutiveFinancials({ ...report, cash: { ...report.cash, ...changes } })).toBe(false);
    for (const changes of [
      { net_usd: 1250 }, { refunds_usd: -1250 }, { returns_usd: null }, { receipts_usd: 0.001 }, { note: "sensitive" },
    ]) {
      const modified = structuredClone(report);
      Object.assign(modified.cash.months[0], changes);
      expect(isExecutiveFinancials(modified)).toBe(false);
    }
  });

  it("withholds all cash in the presence of missing dates or unreconciled postings", () => {
    const report = financialsFixture();
    report.cash = financialsFixture(true).cash;
    report.cash.status = "incomplete";
    expect(isExecutiveFinancials(report)).toBe(false);
    report.cash.missing_dates = 1;
    expect(isExecutiveFinancials(report)).toBe(true);
    report.cash.months[0] = financialsFixture().cash.months[0];
    expect(isExecutiveFinancials(report)).toBe(false);
    report.cash.ytd_net_usd = -1250;
    expect(isExecutiveFinancials(report)).toBe(false);
  });
});
