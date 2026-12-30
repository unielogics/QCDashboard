import { filesOverviewToday, isOverviewDate } from "./filesOverview";

export const GOOGLE_SPEND_PATH = "/admin/ai-underwriter-leads/google-spend";
export type GoogleDelivery = { spend_cents: number; clicks: number; impressions: number };
type Day = GoogleDelivery & { day: string };
type Search = { spend_cents: number; verified: number | null; cost_per_verified_usd: number | null };
export type GoogleSpendReport = GoogleDelivery & {
  source: "google_ads";
  observed_at_utc: string;
  date_from: string;
  date_to: string;
  days: Day[];
  provisional: Day | null;
  search_delivery: GoogleDelivery;
  pmax_delivery: GoogleDelivery;
  search: Search | null;
};
export type GoogleSpend =
  | { status: "ready"; report: GoogleSpendReport }
  | { status: "unconfigured" | "invalid"; report: null };

const counters = ["spend_cents", "clicks", "impressions"] as const;
const date = (d: unknown): d is string => typeof d === "string" && isOverviewDate(d);
const exact = (v: unknown, keys: readonly string[]) => !!v && typeof v === "object" && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const count = (v: number) => Number.isSafeInteger(v) && v >= 0;
const valid = (d: GoogleDelivery) => counters.every(k => count(d[k]));
const dayMs = 86_400_000;

function validDay(row: Day, expected: number) {
  return exact(row, ["day", ...counters]) && date(row.day) && Date.parse(row.day) === expected && valid(row);
}

// Account CPC is an aggregate delivery ratio. Verified CPL comes only from
// the server's closed, matched UltraFlex cohort and is checked independently.
function divide(cents: number, count: number) {
  const n = BigInt(count);
  return Number((2n * BigInt(cents) + n) / (2n * n)) / 100;
}
export const googleCpc = (row: GoogleDelivery) => row.clicks ? divide(row.spend_cents, row.clicks) : null;

function validSearch(search: Search | null, matchedCents: number) {
  if (search === null) return true;
  if (!exact(search, ["spend_cents","verified","cost_per_verified_usd"]) ||
      search.spend_cents !== matchedCents) return false;
  const {verified, cost_per_verified_usd: cost} = search;
  if (verified === null || verified === 0) return cost === null;
  return count(verified) && verified >= 5 && (cost === null || cost === divide(matchedCents, verified));
}

export function googleTotals(report: GoogleSpendReport): GoogleDelivery {
  const open = report.provisional;
  return {
    spend_cents: report.spend_cents + (open?.spend_cents ?? 0),
    clicks: report.clicks + (open?.clicks ?? 0),
    impressions: report.impressions + (open?.impressions ?? 0),
  };
}

export function isGoogleSpend(input: unknown, now = new Date()): input is GoogleSpend {
  if (!exact(input, ["status","report"])) return false;
  const {status,report:r} = input as GoogleSpend;
  if (status !== "ready") return (status === "unconfigured" || status === "invalid") && r === null;
  if (!exact(r, ["source","observed_at_utc","date_from","date_to",...counters,"days","provisional",
    "search_delivery","pmax_delivery","search"]) || r.source !== "google_ads" || !valid(r) ||
    !date(r.date_from) || !date(r.date_to) || !Array.isArray(r.days) ||
    typeof r.observed_at_utc !== "string" ||
    !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|\+00:00)$/.test(r.observed_at_utc) ||
    !date(r.observed_at_utc.slice(0,10))) return false;
  const observed = new Date(r.observed_at_utc);
  if (!Number.isFinite(observed.valueOf()) || observed.valueOf() > now.valueOf() + 300_000) return false;
  const observedDay = filesOverviewToday(observed);
  // UTC arithmetic on date-only labels handles New York's 23/25-hour days.
  const start = Date.parse(r.date_from), end = Date.parse(r.date_to);
  if (end + dayMs !== Date.parse(observedDay) || !r.days.length || r.days.length > 366 ||
      end - start !== (r.days.length - 1) * dayMs ||
      !r.days.every((d,i) => validDay(d,start + i*dayMs))) return false;
  if (r.provisional !== null && (!validDay(r.provisional,end+dayMs) || r.provisional.day !== observedDay)) return false;
  if (![r.search_delivery,r.pmax_delivery].every(d => exact(d,counters) && valid(d))) return false;
  return counters.every(k => r.search_delivery[k]+r.pmax_delivery[k] === r[k] &&
    r.days.reduce((sum,day) => sum + day[k],0) === r[k]) &&
    valid(googleTotals(r)) && validSearch(r.search,r.search_delivery.spend_cents);
}
