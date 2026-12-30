import { FILES_OVERVIEW_TIMEZONE, filesOverviewDateError, isOverviewDate, type FilesOverviewRange, type FilesOverviewRead } from "./filesOverview";
import { adIdQuery } from "./fileAcquisition";

export const searchPages = {
  direct: "UltraFlex",
  loan_basics: "Business loan guide",
  application_checklist: "Application checklist",
  approval_readiness: "Approval guide",
};
export const searchSteps = {
  visits: "Opt-in visits",
  apply: "Apply link clicks",
  amount: "Amount step views",
  init: "Apply on amount step",
  contact: "Contact step views",
};
type Entry = {
  content: "core_en" | "core_es";
  page: keyof typeof searchPages | null;
  locale: "en" | "es" | null;
  device: "compact" | "wide" | null;
  campaign_id: string | null;
  ad_group_id: string | null;
  ad_id: string | null;
  visits: number;
} & Record<keyof typeof searchSteps, number | null>;
type Report = {
  period: FilesOverviewRead["period"];
  minimum: number;
  groups_hidden: boolean;
  rows: Entry[];
};

export function searchReportPath(range: FilesOverviewRange, today: string) {
  // Both day labels are Eastern calendar dates. Count dates, not elapsed
  // hours across DST. Never silently truncate an older report to fit.
  if (filesOverviewDateError(range) || !isOverviewDate(today) || range.to > today ||
      Date.parse(today) - Date.parse(range.from) > 365 * 86_400_000) return null;
  return "/admin/ai-underwriter-leads/ultraflex-search?" + new URLSearchParams({
    date_from: range.from, date_to: range.to, timezone: FILES_OVERVIEW_TIMEZONE,
  });
}

const dimensions = ["content","page","locale","device","campaign_id","ad_group_id","ad_id"] as const;
function exact(value: unknown, keys: string[]) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

// The staff API emits either one pooled row or a breakdown per campaign language.
// Reject mixed partitions, duplicates, private fields and inferable small cells.
export function isSearchReport(value: unknown, expected: Report["period"]): value is Report {
  const report = value as Report;
  if (!exact(report, ["period","minimum","groups_hidden","rows"]) ||
      !exact(report.period, ["date_from","date_to","timezone","starts_at","ends_before"]) ||
      report.minimum !== 5 || typeof report.groups_hidden !== "boolean" || !Array.isArray(report.rows)) return false;
  const period = report.period;
  if (period.timezone !== FILES_OVERVIEW_TIMEZONE || period.date_from !== expected.date_from ||
      period.date_to !== expected.date_to || typeof period.starts_at !== "string" || typeof period.ends_before !== "string" ||
      Date.parse(period.starts_at) !== Date.parse(expected.starts_at) ||
      Date.parse(period.ends_before) !== Date.parse(expected.ends_before)) return false;

  const seen = new Set<string>(), pooled = new Map<string, boolean>();
  for (const row of report.rows) {
    if (!exact(row, [...dimensions, ...Object.keys(searchSteps)]) ||
        !["core_en","core_es"].includes(row.content) ||
        !Number.isSafeInteger(row.visits) || row.visits < report.minimum) return false;
    const ids = [row.campaign_id, row.ad_group_id, row.ad_id];
    const collapsed = row.page === null;
    if (collapsed) {
      if (!report.groups_hidden || row.locale !== null || row.device !== null || ids.some(id => id !== null)) return false;
    } else if (typeof row.page !== "string" || !Object.hasOwn(searchPages,row.page) ||
        (row.locale !== "en" && row.locale !== "es") || (row.device !== "compact" && row.device !== "wide") ||
        !ids.every(id => id === null || (typeof id === "string" && adIdQuery("ad:"+id) === id))) return false;
    const key = dimensions.map(d => row[d]).join("/");
    if (seen.has(key) || (pooled.has(row.content) && pooled.get(row.content) !== collapsed)) return false;
    seen.add(key);
    pooled.set(row.content,collapsed);

    const visible = [row.visits];
    for (const n of [row.apply,row.amount,row.init,row.contact]) {
      if (n === null) continue;
      if (!Number.isSafeInteger(n) || n < 0 || n > row.visits || (n > 0 && n < report.minimum) ||
          visible.some(m => m !== n && Math.abs(m-n) < report.minimum)) return false;
      visible.push(n);
    }
  }
  return true;
}
