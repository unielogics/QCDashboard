import { isPaidCampaign, type GoogleCampaign, type PaidCampaign } from "./paidCampaign";

export const FILES_OVERVIEW_TIMEZONE = "America/New_York";
export const FILES_OVERVIEW_PRESETS = [
  { value: "current_month", label: "Current month" },
  { value: "last_30", label: "Last 30 days" },
  { value: "last_60", label: "Last 60 days" },
  { value: "last_90", label: "Last 90 days" },
  { value: "custom", label: "Custom range" },
] as const;
export type FilesOverviewPreset = typeof FILES_OVERVIEW_PRESETS[number]["value"];
export type FilesOverviewPeriod = { preset: Exclude<FilesOverviewPreset, "custom"> } | { preset: "custom"; from: string; to: string };
export type FilesOverviewRange = { from: string; to: string };
export type FilesOverviewScope = { acquisition_source?: import("./fileAcquisition").AcquisitionSource; ad_id?: string; q?: string; variant_filter?: string; partner_user_id?: string | null; probability_status?: string; opportunity_filter?: string };
export type FilesOverviewEarnings = { total_amount: number | null; known_subtotal: number; known_count: number; unknown_count: number; excluded_currency_count: number; open_file_count: number; currency: "USD" };
type CampaignCohort =
  | Extract<PaidCampaign, { source: "meta" }>
  | (Extract<PaidCampaign, { source: "google"; content: "core_en" | "asset_en" }> & { tagged_files: number });
export type FilesOverviewPaidCampaign<Source extends PaidCampaign["source"] = PaidCampaign["source"]> =
  Extract<CampaignCohort, { source: Source }> & {
    playbook_signups: number; playbook_converted: number; application_starts: number;
    application_submissions: number; funding_confirmations: number;
  };
type GoogleCampaignRow<C extends GoogleCampaign> = Extract<FilesOverviewPaidCampaign<"google">, { campaign: C }>;
export type FilesOverviewRead = {
  period: { date_from: string; date_to: string; timezone: string; starts_at: string; ends_before: string };
  files: { total: number; active: number; approved: number; denied: number; archived: number; funded: number; closed: number };
  requested_loan: { average_amount: number | null; total_amount: number; known_count: number; unknown_count: number; excluded_currency_count: number; currency: "USD" };
  potential_earnings: FilesOverviewEarnings;
  // Older API versions omit this; never substitute the dated total for it.
  pipeline_earnings?: FilesOverviewEarnings;
  missing_items: { total: number; files_with_missing: number; open_file_count: number };
  // Not defined by older API versions; never present missing coverage as zero.
  paid_campaigns?: FilesOverviewPaidCampaign<"meta">[];
  // Each array retains its original scope so older clients can ignore new campaigns.
  google_campaigns?: GoogleCampaignRow<"ultraflex_pmax">[];
  google_search_campaigns?: GoogleCampaignRow<"ultraflex_search">[];
};

export function filesOverviewToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: FILES_OVERVIEW_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (name: string) => parts.find(item => item.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function isOverviewDate(value: string): boolean {
  if (!/^[0-9]{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === "0000") return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export function filesOverviewRange(period: FilesOverviewPeriod, today = filesOverviewToday()): FilesOverviewRange {
  if (period.preset === "custom") return { from: period.from, to: period.to };
  if (period.preset === "current_month") return { from: `${today.slice(0, 7)}-01`, to: today };
  const days = Number(period.preset.slice(5));
  const from = new Date(new Date(`${today}T12:00:00Z`).valueOf() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to: today };
}
export function filesOverviewDateError(range: FilesOverviewRange): string | null {
  if (!range.from || !range.to) return "Choose both reporting dates.";
  if (!isOverviewDate(range.from) || !isOverviewDate(range.to)) return "Enter valid reporting dates.";
  return range.from > range.to ? "The start date must be on or before the end date." : null;
}
export function filesOverviewRangeLabel(range: FilesOverviewRange): string {
  const format = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `Files created ${format(range.from)} – ${format(range.to)}`;
}
/** Only reporting scope belongs here. Table status, visibility and paging stay independent. */
export function filesOverviewParams(scope: FilesOverviewScope, range: FilesOverviewRange): string {
  const params = new URLSearchParams({ date_from: range.from, date_to: range.to, timezone: FILES_OVERVIEW_TIMEZONE, variant_filter: scope.variant_filter || "all", probability_status: scope.probability_status || "all", opportunity_filter: scope.opportunity_filter || "all" });
  if (scope.acquisition_source) params.set("acquisition_source", scope.acquisition_source);
  if (scope.ad_id) params.set("ad_id", scope.ad_id);
  if (scope.q?.trim()) params.set("q", scope.q.trim());
  if (scope.partner_user_id) params.set("partner_user_id", scope.partner_user_id);
  return params.toString();
}
export function isFilesOverviewRead(value: unknown): value is FilesOverviewRead {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<FilesOverviewRead>;
  const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  const amount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  const money = (value: unknown) => value === null || amount(value);
  const shape = Boolean(row.period && isOverviewDate(row.period.date_from) && isOverviewDate(row.period.date_to) && row.period.timezone === FILES_OVERVIEW_TIMEZONE
    && row.files && [row.files.total, row.files.active, row.files.approved, row.files.denied, row.files.archived, row.files.funded, row.files.closed].every(count)
    && row.requested_loan && money(row.requested_loan.average_amount) && amount(row.requested_loan.total_amount) && [row.requested_loan.known_count, row.requested_loan.unknown_count, row.requested_loan.excluded_currency_count].every(count) && row.requested_loan.currency === "USD"
    && row.potential_earnings && money(row.potential_earnings.total_amount) && amount(row.potential_earnings.known_subtotal) && [row.potential_earnings.known_count, row.potential_earnings.unknown_count, row.potential_earnings.excluded_currency_count, row.potential_earnings.open_file_count].every(count) && row.potential_earnings.currency === "USD"
    && row.missing_items && [row.missing_items.total, row.missing_items.files_with_missing, row.missing_items.open_file_count].every(count)
    && (row.pipeline_earnings === undefined || isFilesOverviewEarnings(row.pipeline_earnings))
    && validCampaignRows(row.paid_campaigns, "meta")
    && validCampaignRows(row.google_campaigns, "ultraflex_pmax")
    && validCampaignRows(row.google_search_campaigns, "ultraflex_search"));
  if (!shape) return false;
  const data = row as FilesOverviewRead;
  const files = data.files, requests = data.requested_loan, earnings = data.potential_earnings, missing = data.missing_items;
  const open = files.active + files.approved;
  return files.active + files.approved + files.denied + files.archived + files.funded + files.closed === files.total
    && requests.known_count + requests.unknown_count + requests.excluded_currency_count === files.total
    && (requests.known_count ? requests.average_amount != null && requests.average_amount > 0 : requests.average_amount === null)
    && earnings.open_file_count === open && earnings.known_count + earnings.unknown_count + earnings.excluded_currency_count === open
    && (!(earnings.unknown_count || earnings.excluded_currency_count) || earnings.total_amount === null)
    && missing.open_file_count === open && missing.files_with_missing <= open && missing.total >= missing.files_with_missing;
}

export function isFilesOverviewPaidCampaign(value: unknown): value is FilesOverviewPaidCampaign {
  // Spanish campaign cohorts are published only by the masked acquisition report.
  if (!isPaidCampaign(value) || value.content === "core_es" || value.campaign === "ultraflex_es") return false;
  const row = value as Partial<FilesOverviewPaidCampaign>;
  const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
  const milestones = [row.application_starts, row.application_submissions, row.funding_confirmations];
  if (row.source === "google") {
    const total = row.tagged_files;
    // A single intake can reach all three milestones, so compare each separately.
    return row.playbook_signups === 0 && row.playbook_converted === 0 && count(total)
      && milestones.every(n => count(n) && n <= total);
  }
  return count(row.playbook_signups) && count(row.playbook_converted) && row.playbook_converted <= row.playbook_signups
    && milestones.every(count);
}

function validCampaignRows(rows: unknown, scope: "meta" | GoogleCampaign): boolean {
  if (rows === undefined) return true;
  if (!Array.isArray(rows)) return false;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!isFilesOverviewPaidCampaign(row)) return false;
    if ((row.source === "google" ? row.campaign : row.source) !== scope) return false;
    const key = row.campaign + "/" + row.content;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

function isFilesOverviewEarnings(value: unknown): value is FilesOverviewEarnings {
  if (!value || typeof value !== "object") return false;
  const earnings = value as FilesOverviewEarnings;
  const amount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  const counts = [earnings.known_count, earnings.unknown_count, earnings.excluded_currency_count, earnings.open_file_count];
  return counts.every(value => Number.isSafeInteger(value) && value >= 0)
    && amount(earnings.known_subtotal) && (earnings.total_amount === null || amount(earnings.total_amount))
    && earnings.currency === "USD"
    && earnings.known_count + earnings.unknown_count + earnings.excluded_currency_count === earnings.open_file_count
    && (!(earnings.unknown_count || earnings.excluded_currency_count) || earnings.total_amount === null);
}
