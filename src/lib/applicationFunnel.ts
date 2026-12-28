import { FILES_OVERVIEW_TIMEZONE, filesOverviewDateError, type FilesOverviewRange, type FilesOverviewRead } from "./filesOverview";

export const SOURCES = {
  google_search: "Google Search", google_pmax: "Google Performance Max", meta: "Meta · placement unknown",
  instagram: "Instagram", facebook: "Facebook", direct: "Direct", organic: "Organic",
  referral: "Referral", unknown: "Unknown source",
};
export const LABELS = {
  verified: "Contact verified", verification: "Initial verification complete", access: "Secure PIN set",
  business: "Business confirmed", bank: "Bank evidence started", plaid: "Active Plaid connection",
  manual: "Manual statement upload", statements: "Three distinct statements", bank_check: "Bank step complete",
  roster: "Owner roster saved", owner_ids: "All owner IDs received", submitted: "Submitted",
  reviewed: "Staff review recorded", funded: "Funding confirmed",
};
export const GAP_LABELS = {
  verified: "First contact verification", verification: "Remaining verification", access: "Secure PIN",
  business: "Business confirmation", bank: "Plaid or bank statements", statements: "Complete statement set",
  bank_check: "Bank or account selection", roster: "Owner roster", owner_ids: "Owner ID uploads",
  submitted: "Final details and submission", other: "Other path, archive or missing history",
};
type Stage = keyof typeof LABELS;
type Gap = keyof typeof GAP_LABELS;
export const STAGES = Object.keys(LABELS) as Stage[];
export const GAPS = Object.keys(GAP_LABELS) as Gap[];
export const EZ_STAGES = ["verified", "submitted", "reviewed", "funded"] as const;
type Milestone = { reached: number; median_minutes: number | null };
export type ApplicationCohort = {
  product: "ultraflex" | "ez_term";
  source: keyof typeof SOURCES;
  starts: number;
  milestones: Partial<Record<Stage, Milestone | null>>;
  unavailable: Stage[];
  gaps: Partial<Record<Gap, number | null>>;
};
export type FunnelReport = {
  period: FilesOverviewRead["period"];
  rows: ApplicationCohort[];
  small_groups_hidden: boolean;
  minimum: number;
};

export function funnelPath(range: FilesOverviewRange) {
  return filesOverviewDateError(range) ? null : "/admin/ai-underwriter-leads/application-funnel?" + new URLSearchParams({
    date_from: range.from, date_to: range.to, timezone: FILES_OVERVIEW_TIMEZONE,
  });
}
const named = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const safe = (value: number, total: number, floor: number) => count(value) && value <= total &&
  (value === 0 || value >= floor) && (value === total || total - value >= floor);
const shape = (obj: object, keys: readonly string[]) => obj && typeof obj === "object" && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(k => named(obj, k));

export function isFunnelReport(value: unknown, range: FilesOverviewRange): value is FunnelReport {
  if (!value || typeof value !== "object" || filesOverviewDateError(range)) return false;
  const { period, rows, small_groups_hidden, minimum } = value as FunnelReport;
  if (period?.date_from !== range.from || period.date_to !== range.to || period.timezone !== FILES_OVERVIEW_TIMEZONE
    || !count(minimum) || minimum < 5 || typeof small_groups_hidden !== "boolean"
    || !Array.isArray(rows) || rows.length > Object.keys(SOURCES).length + 1) return false;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || !shape(row, ["starts", "product", "source", "milestones", "unavailable", "gaps"])) return false;
    const { starts, product, source, milestones, gaps, unavailable } = row;
    const ez = product === "ez_term", key = product + "/" + source;
    const stages = ez ? EZ_STAGES : STAGES;
    if (!(ez ? source === "unknown" : product === "ultraflex") || typeof source !== "string" || !named(SOURCES, source)
      || !count(starts) || starts < minimum || seen.has(key) || !shape(milestones, stages)
      || !shape(gaps, ez ? [] : GAPS) || !Array.isArray(unavailable)
      || !unavailable.every(s => typeof s === "string" && named(milestones, s) && milestones[s] === null)) return false;
    seen.add(key);
    for (const k of stages) {
      const item = milestones[k];
      if (item === null) continue;
      if (!item || !shape(item, ["reached", "median_minutes"]) || !safe(item.reached, starts, minimum)
        || (item.median_minutes !== null && (!count(item.median_minutes) || item.reached < minimum))) return false;
    }
    if (ez && milestones.verified?.reached !== starts) return false;
    if (!ez) {
      const pending = milestones.submitted ? starts - milestones.submitted.reached : null;
      let hidden = 0, known = 0;
      for (const gap of GAPS) {
        const n = gaps[gap];
        if (n === null) { hidden++; continue; }
        if (pending === null || !count(n) || !safe(n, pending, minimum)) return false;
        known += n;
      }
      if (pending !== null && (known > pending || hidden === 1 || (!hidden && known !== pending))) return false;
    }
  }
  return true;
}
