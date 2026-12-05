import { FILES_OVERVIEW_PRESETS, FILES_OVERVIEW_TIMEZONE, filesOverviewDateError, filesOverviewParams, type FilesOverviewPeriod, type FilesOverviewRange, type FilesOverviewScope } from "./filesOverview";

export const FILE_STATUS_DRILLDOWNS = ["active", "approved", "denied", "archived"] as const;
export type FileStatusDrilldown = typeof FILE_STATUS_DRILLDOWNS[number];
export const FILE_STATUS_LABELS: Record<FileStatusDrilldown, string> = { active: "Active", approved: "Approved", denied: "Denied", archived: "Archived" };
export function fileStatusDrilldown(value: string | null): FileStatusDrilldown | null {
  return FILE_STATUS_DRILLDOWNS.includes(value as FileStatusDrilldown) ? value as FileStatusDrilldown : null;
}
export function legacyVisibilityForStatus(status: string): "active" | "funded" | "archived" {
  return ["denied", "disqualified", "closed_lost"].includes(status) ? "archived" : ["funded", "closed_won"].includes(status) ? "funded" : "active";
}
export function drilldownPeriod(params: Pick<URLSearchParams, "get">): FilesOverviewPeriod {
  const preset = params.get("overview_period"), from = params.get("date_from") ?? "", to = params.get("date_to") ?? "";
  if (preset && preset !== "custom" && FILES_OVERVIEW_PRESETS.some(item => item.value === preset)) return { preset } as FilesOverviewPeriod;
  return !filesOverviewDateError({ from, to }) ? { preset: "custom", from, to } : { preset: "current_month" };
}
/** One navigation atomically enters, changes or clears the reporting drilldown. */
export function withStatusDrilldown(params: URLSearchParams, status: FileStatusDrilldown | null, period?: FilesOverviewPeriod, range?: FilesOverviewRange): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of ["overview_status", "overview_period", "date_from", "date_to", "timezone"]) next.delete(key);
  if (status && period && range) { next.set("overview_status", status); next.set("overview_period", period.preset); next.set("date_from", range.from); next.set("date_to", range.to); next.set("timezone", FILES_OVERVIEW_TIMEZONE); }
  return next;
}
export function filesTableParams(scope: FilesOverviewScope, filters: { status: string; visibility: "active" | "funded" | "archived"; drilldown: FileStatusDrilldown | null; range: FilesOverviewRange }): string {
  const params = new URLSearchParams(filesOverviewParams(scope, filters.range));
  if (filters.drilldown) params.set("overview_status", filters.drilldown);
  else { for (const key of ["date_from", "date_to", "timezone"]) params.delete(key); params.set("status_filter", filters.visibility === "funded" ? "all" : filters.status); params.set("archived_filter", filters.visibility); }
  return params.toString();
}
