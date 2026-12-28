import type { ExecutiveFinancials } from "@/app/reports/financials";

// Synthetic funding is deliberately different from the loan-register fixture.
export function financialsFixture(empty = false): ExecutiveFinancials {
  const months = [80000, 0, 195000, 320000, 180000, 400000, 245000, 125000, 213000, 332500, 405000, 475000.55]
    .map((volume, i) => ({
      month: "2026-" + String(i + 1).padStart(2, "0"),
      profiles: empty ? 0 : Math.ceil(volume / 180000),
      principal_usd: empty || !volume ? null : volume,
    }));
  const profiles = months.reduce((n, month) => n + month.profiles, 0);
  const volume = months.reduce((n, month) => n + (month.principal_usd ?? 0), 0);
  const cash = months.map(({month}, i) => {
    const receipts = [0, 6200, 5120, 2400, 4500, null, 13500, 700, 5500, 8090, 9030, 11460.25][i];
    const refunds = [1250, 0, 200, 0, 0, 0, 0, 700, 0, 0, 0, 500][i];
    const returns = i === 11 ? 260 : 0;
    return empty || receipts == null
      ? { month, receipts_usd: null, refunds_usd: null, returns_usd: null, net_usd: null }
      : { month, receipts_usd: receipts, refunds_usd: refunds, returns_usd: returns, net_usd: receipts - refunds - returns };
  });
  return {
    as_of: "2026-12-23T18:00:00Z", through: "2026-12-23", timezone: "America/New_York", currency: "USD",
    funding: {
      months, profiles: empty ? 0 : profiles + 4, ytd_profiles: profiles,
      principal_usd: empty ? null : volume + 520000, ytd_principal_usd: empty ? null : volume,
    },
    cash: {
      status: empty ? "no_postings" : "recorded", months: cash, missing_dates: 0, unreconciled: 0, excluded_currency: 0,
      ytd_net_usd: empty ? null : cash.reduce((sum, row) => sum + (row.net_usd ?? 0), 0),
    },
    fees: empty ? {
      obligations: 0, included: 0, excluded_currency: 0, unreconciled: 0,
      gross_usd: null, waived_usd: null, deferred_usd: null, collectible_usd: null, collected_usd: null,
      ach_usd: null, bank_direct_usd: null, external_usd: null, refunded_usd: null, outstanding_usd: null,
      fully_collected: 0, partly_collected: 0, unpaid: 0, noncollectible: 0, earned_usd: null, earned_unresolved: 0,
    } : {
      obligations: 22, included: 22, excluded_currency: 0, unreconciled: 0,
      gross_usd: 95800, waived_usd: 2300, deferred_usd: 1500, collectible_usd: 92000, collected_usd: 70500.25,
      ach_usd: 53000.25, bank_direct_usd: 11500, external_usd: 6000, refunded_usd: 1800, outstanding_usd: 21499.75,
      fully_collected: 14, partly_collected: 3, unpaid: 5, noncollectible: 0, earned_usd: 92000, earned_unresolved: 0,
    },
  };
}
