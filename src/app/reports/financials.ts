import { FILES_OVERVIEW_TIMEZONE, filesOverviewToday, isOverviewDate } from "@/lib/filesOverview";
import { QC_FMT } from "@/lib/fmt";

export const usd = (n?: number | null) => n == null || !Number.isFinite(n) ? "—" : QC_FMT.usd(n, n % 1 ? 2 : 0);
export const noun = (n: number, word = "loan") => QC_FMT.num(n) + " " + word + (n === 1 ? "" : "s");
// A one-cent shortfall must never read as fully paid.
export const percent = (n: number) => n > 0 && n < .001 ? "<0.1%" : n > .999 && n < 1 ? ">99.9%" :
  n.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 });

const feeCounts = ["obligations", "included", "excluded_currency", "unreconciled",
  "fully_collected", "partly_collected", "unpaid", "noncollectible", "earned_unresolved"] as const;
const feeAmounts = ["gross_usd", "waived_usd", "deferred_usd", "collectible_usd", "collected_usd",
  "ach_usd", "bank_direct_usd", "external_usd", "refunded_usd", "outstanding_usd", "earned_usd"] as const;
type Fees = Record<typeof feeCounts[number], number> & Record<typeof feeAmounts[number], number | null>;
type FundingMonth = { month: string; profiles: number; principal_usd: number | null };
const cashAmounts = ["receipts_usd", "refunds_usd", "returns_usd", "net_usd"] as const;
type CashMonth = { month: string } & Record<typeof cashAmounts[number], number | null>;

export type ExecutiveFinancials = {
  as_of: string;
  through: string;
  timezone: "America/New_York";
  currency: "USD";
  funding: {
    profiles: number;
    principal_usd: number | null;
    ytd_profiles: number;
    ytd_principal_usd: number | null;
    months: FundingMonth[];
  };
  fees: Fees;
  cash: {
    status: "recorded" | "no_postings" | "incomplete";
    missing_dates: number;
    unreconciled: number;
    excluded_currency: number;
    ytd_net_usd: number | null;
    months: CashMonth[];
  };
};

function exactKeys(value: unknown, keys: string[]): boolean {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const cents = (n: number | null) => Math.round((n ?? 0) * 100);
const signedMoney = (n: number | null) => typeof n === "number" &&
  Number.isSafeInteger(cents(n)) && cents(n) / 100 === n;
const money = (n: number | null) => typeof n === "number" && n >= 0 && signedMoney(n);
const principal = (n: number | null, profiles: number) =>
  count(profiles) && (profiles ? money(n) && cents(n) > 0 : n === null);

function validFunding(f: ExecutiveFinancials["funding"], through: string): boolean {
  if (!exactKeys(f, ["profiles", "principal_usd", "ytd_profiles", "ytd_principal_usd", "months"]) ||
      !principal(f.principal_usd, f.profiles) || !principal(f.ytd_principal_usd, f.ytd_profiles) ||
      !Array.isArray(f.months) || f.months.length !== 12) return false;

  const end = new Date(through + "T12:00:00Z");
  let volume = 0, profiles = 0, ytdVolume = 0, ytdProfiles = 0;
  for (const [i, row] of f.months.entries()) {
    const key = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7);
    if (!exactKeys(row, ["month", "profiles", "principal_usd"]) || row.month !== key ||
        !principal(row.principal_usd, row.profiles)) return false;
    profiles += row.profiles;
    volume += cents(row.principal_usd);
    if (key.slice(0, 4) === through.slice(0, 4)) {
      ytdProfiles += row.profiles;
      ytdVolume += cents(row.principal_usd);
    }
  }
  return ytdProfiles === f.ytd_profiles && ytdVolume === cents(f.ytd_principal_usd) &&
    profiles <= f.profiles && (profiles === f.profiles ? volume === cents(f.principal_usd) : volume < cents(f.principal_usd));
}

function validFees(f: Fees): boolean {
  if (!exactKeys(f, [...feeCounts, ...feeAmounts]) || !feeCounts.every(k => count(f[k])) ||
      f.included + f.excluded_currency + f.unreconciled !== f.obligations ||
      f.fully_collected + f.partly_collected + f.unpaid + f.noncollectible !== f.included ||
      f.earned_unresolved > f.included) return false;
  // An empty ledger and unresolved earned milestones must stay unknown.
  if (!feeAmounts.every(k => !f.included || (k === "earned_usd" && f.earned_unresolved > 0)
    ? f[k] === null : money(f[k]))) return false;
  const collectible = cents(f.collectible_usd), collected = cents(f.collected_usd);
  return cents(f.gross_usd) === collectible + cents(f.waived_usd) + cents(f.deferred_usd) &&
    collectible === collected + cents(f.outstanding_usd) &&
    collected === cents(f.ach_usd) + cents(f.bank_direct_usd) + cents(f.external_usd) &&
    (collected > 0) === (f.fully_collected + f.partly_collected > 0) &&
    (cents(f.outstanding_usd) > 0) === (f.partly_collected + f.unpaid > 0) &&
    cents(f.earned_usd) <= collectible;
}

function validCash({ cash, funding, through }: ExecutiveFinancials): boolean {
  if (!exactKeys(cash, ["status", "missing_dates", "unreconciled", "excluded_currency", "ytd_net_usd", "months"]) ||
      ![cash.missing_dates, cash.unreconciled, cash.excluded_currency].every(count) ||
      !Array.isArray(cash.months) || cash.months.length !== 12) return false;
  const incomplete = cash.missing_dates > 0 || cash.unreconciled > 0;
  let posted = false;
  let ytdCents: number | null = null;
  for (const [i, row] of cash.months.entries()) {
    if (!exactKeys(row, ["month", ...cashAmounts]) || row.month !== funding.months[i].month) return false;
    if (cashAmounts.every(k => row[k] === null)) continue;
    // A refund or return can post long after the original receipt. Net can be negative.
    if (incomplete || !money(row.receipts_usd) || !money(row.refunds_usd) || !money(row.returns_usd) ||
        !signedMoney(row.net_usd) ||
        cents(row.net_usd) !== cents(row.receipts_usd) - cents(row.refunds_usd) - cents(row.returns_usd)) return false;
    posted = true;
    if (row.month.slice(0, 4) === through.slice(0, 4)) ytdCents = (ytdCents ?? 0) + cents(row.net_usd);
  }
  return cash.status === (incomplete ? "incomplete" : posted ? "recorded" : "no_postings") &&
    (ytdCents === null ? cash.ytd_net_usd === null : signedMoney(cash.ytd_net_usd) && cents(cash.ytd_net_usd) === ytdCents);
}

// Reject unexpected fields before they can enter the aggregate-only query cache.
export function isExecutiveFinancials(input: unknown): input is ExecutiveFinancials {
  if (!exactKeys(input, ["as_of", "through", "timezone", "currency", "funding", "fees", "cash"])) return false;
  const report = input as ExecutiveFinancials;
  return report.currency === "USD" && report.timezone === FILES_OVERVIEW_TIMEZONE &&
    typeof report.through === "string" && isOverviewDate(report.through) &&
    typeof report.as_of === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(report.as_of) &&
    isOverviewDate(report.as_of.slice(0, 10)) && Number.isFinite(Date.parse(report.as_of)) &&
    filesOverviewToday(new Date(report.as_of)) === report.through &&
    validFunding(report.funding, report.through) && validFees(report.fees) && validCash(report);
}
