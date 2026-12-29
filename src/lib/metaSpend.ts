import { filesOverviewToday, isOverviewDate } from "./filesOverview";

export const META_SPEND_PATH = "/admin/ai-underwriter-leads/meta-spend";
export type MetaSpendReport = (
  | { source: "reported" | "verified_csv" | "meta_api" }
  | { source: "ads_manager"; ads_manager_from: string }
) & {
  date_from: string;
  date_to: string;
  recorded_at: string;
  spend_cents: number;
  clicks: number | null;
  impressions: number | null;
  campaigns: Array<{ campaign_id: string | null; label: string | null; spend_cents: number }>;
  days: Array<{ day: string; spend_cents: number }>;
};
export type MetaSpend = {
  automation: "unconfigured" | "scheduled" | "attention";
  last_attempt_at: string | null;
  error: "authorization" | "rate_limit" | "unavailable" | "invalid_response" | null;
  report: MetaSpendReport | null;
};

const exact = (item: unknown, keys: string[]) => !!item && typeof item === "object" && !Array.isArray(item) &&
  Object.keys(item).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(item, key));
const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const stamp = (v: unknown) => typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v) &&
  isOverviewDate(v.slice(0, 10)) && Number.isFinite(Date.parse(v));
const sum = (rows: { spend_cents: number }[]) => rows.reduce((total, row) => total + row.spend_cents, 0);

// Compare calendar dates, not elapsed hours across New York DST transitions.
export function missingMetaDays(through: string, now = new Date()) {
  return Math.max(0, (Date.parse(filesOverviewToday(now)) - Date.parse(through)) / 86400000 - 1);
}

// Account delivery is never joined to the acquisition cohort in this view.
// Validate currency in whole cents and preserve publisher identifiers as text.
export function isMetaSpend(input: unknown): input is MetaSpend {
  if (!exact(input, ["automation", "last_attempt_at", "error", "report"])) return false;
  const { automation, last_attempt_at, error, report } = input as MetaSpend;
  if (!["unconfigured", "scheduled", "attention"].includes(automation) ||
      (last_attempt_at !== null && !stamp(last_attempt_at)) ||
      (error !== null && !["authorization", "rate_limit", "unavailable", "invalid_response"].includes(error))) return false;
  if (report === null) return true;
  const manager = report?.source === "ads_manager";
  const fields = ["source", "date_from", "date_to", "recorded_at", "spend_cents", "clicks", "impressions", "campaigns", "days"];
  if (manager) fields.push("ads_manager_from");
  if (!exact(report, fields) || !["reported", "verified_csv", "ads_manager", "meta_api"].includes(report.source) ||
      !stamp(report.recorded_at) || !count(report.spend_cents) ||
      ![report.clicks, report.impressions].every(v => v === null || count(v)) ||
      ![report.date_from, report.date_to].every(d => typeof d === "string" && isOverviewDate(d)) ||
      !Array.isArray(report.campaigns) || !Array.isArray(report.days)) return false;

  const { date_from, date_to, campaigns, days, spend_cents } = report;
  const start = Date.parse(date_from);
  const length = (Date.parse(date_to) - start) / 86400000 + 1;
  const periodOnly = report.source === "reported";
  if (length < 1 || length > 366 || days.length > length || (periodOnly && days.length)) return false;
  if (manager && (typeof report.ads_manager_from !== "string" || !isOverviewDate(report.ads_manager_from) ||
      report.ads_manager_from < date_from || report.ads_manager_from > date_to || days.length !== length ||
      date_to >= filesOverviewToday(new Date(report.recorded_at)))) return false;
  const seen = new Set<string>();
  for (const row of campaigns) {
    if (!exact(row, ["campaign_id", "label", "spend_cents"]) || !count(row.spend_cents)) return false;
    const { campaign_id: id, label } = row;
    if (periodOnly) {
      if (id !== null || typeof label !== "string" || !/^[A-Za-z0-9 -]{1,72}$/.test(label) ||
          !label.trim() || seen.has(label)) return false;
      seen.add(label);
    } else {
      if (label !== null || typeof id !== "string" || !/^[1-9][0-9]{0,19}$/.test(id) || seen.has(id)) return false;
      seen.add(id);
    }
  }
  if (sum(campaigns) !== spend_cents) return false;
  return periodOnly || (days.every((item, i) => exact(item, ["day", "spend_cents"]) && count(item.spend_cents) &&
    typeof item.day === "string" && isOverviewDate(item.day) && item.day >= date_from && item.day <= date_to &&
    (i === 0 || days[i - 1].day < item.day)) && sum(days) === spend_cents);
}
