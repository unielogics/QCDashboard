import { FILES_OVERVIEW_TIMEZONE, filesOverviewDateError, type FilesOverviewRange, type FilesOverviewRead } from "./filesOverview";
import { isPaidCampaign, type PaidCampaign } from "./paidCampaign";

type OfferSource =
  | { source: "facebook" | "instagram" | "meta"; medium: "paid_social"; campaign: "ultraflex_retarget"; content: "video_a" | "image_b" }
  | Extract<PaidCampaign, { source: "google"; campaign: "ultraflex_search" | "ultraflex_pmax" }>
  | { source: "unattributed"; medium: ""; campaign: ""; content: "" };

export type OfferCohort = OfferSource & {
  landing_visits: number;
  // Older report responses omit this metric. A recorded zero is distinct.
  apply_clicks?: number;
  application_starts: number;
  application_submissions: number;
  // Both metrics are absent on old responses. Null means incomplete evidence.
  bank_prequalified_submissions?: number | null;
  cost_per_bank_prequalified_submission_usd?: number | null;
  funding_confirmations: number;
  spend_usd: number | null;
  cost_per_application_start_usd?: number | null;
  /** @deprecated Legacy wire alias for cost_per_application_start_usd. */
  cost_per_lead_usd?: number | null;
  cost_per_submission_usd: number | null;
  cost_per_funded_usd: number | null;
};
export type OfferReport = { period: FilesOverviewRead["period"]; rows: OfferCohort[] };

export function applicationStartCost(row: OfferCohort) {
  return row.cost_per_application_start_usd !== undefined
    ? row.cost_per_application_start_usd : row.cost_per_lead_usd ?? null;
}

// Match spend to the entire original visit cohort. Never send directory filters or search text.
export function offerReportPath(range: FilesOverviewRange) {
  if (filesOverviewDateError(range)) return null;
  return "/admin/ai-underwriter-leads/ultraflex-offer?" + new URLSearchParams({
    date_from: range.from, date_to: range.to, timezone: FILES_OVERVIEW_TIMEZONE,
  });
}

function validLabels({ source, medium, campaign, content }: OfferCohort) {
  if (source === "unattributed") return medium === "" && campaign === "" && content === "";
  if (source === "google") return (campaign === "ultraflex_search" || campaign === "ultraflex_pmax")
    && isPaidCampaign({ source, medium, campaign, content });
  return (source === "facebook" || source === "instagram" || source === "meta")
    && medium === "paid_social" && campaign === "ultraflex_retarget"
    && (content === "video_a" || content === "image_b");
}

function money(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && Number.isSafeInteger(Math.round(value * 100))
    && Math.round(value * 100) / 100 === value;
}

// Verify the server's rounded value independently using whole cents. Never
// recompute a missing rate from unrelated rows or the general Meta report.
export function validRate(spend: number | null, total: number, rate: number | null) {
  if (spend === null || !total) return rate === null;
  if (!money(rate)) return false;
  const cents = BigInt(Math.round(spend * 100));
  const n = BigInt(total);
  return BigInt(Math.round(rate * 100)) === (2n * cents + n) / (2n * n);
}

function validStageCosts(row: OfferCohort) {
  const { spend_usd: spend, cost_per_application_start_usd: start, cost_per_lead_usd: legacy,
    bank_prequalified_submissions: count, cost_per_bank_prequalified_submission_usd: cost } = row;
  if (start === undefined && legacy === undefined) return false;
  if (start !== undefined && legacy !== undefined && start !== legacy) return false;
  if (!validRate(spend, row.application_starts, applicationStartCost(row))) return false;
  if (count === undefined || cost === undefined) return count === undefined && cost === undefined;
  if (count === null) return cost === null;
  return Number.isSafeInteger(count) && count >= 0 && count <= row.application_submissions
    && validRate(spend, count, cost);
}

export function isOfferReport(value: unknown, range: FilesOverviewRange): value is OfferReport {
  if (!value || typeof value !== "object" || filesOverviewDateError(range)) return false;
  const { period, rows } = value as OfferReport;
  if (period?.date_from !== range.from || period.date_to !== range.to || period.timezone !== FILES_OVERVIEW_TIMEZONE
    || !Array.isArray(rows) || rows.length > 9) return false;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || !validLabels(row)) return false;
    const key = [row.source, row.medium, row.campaign, row.content].join("/");
    if (seen.has(key)) return false;
    seen.add(key);
    const { landing_visits: visits, apply_clicks: clicks, application_starts: starts, application_submissions: submissions,
      funding_confirmations: funded, spend_usd: spend } = row;
    // Clicks count distinct visits. A click can occur without a new file, and a file without a recorded click.
    if (clicks !== undefined && (!Number.isSafeInteger(clicks) || clicks < 0 || clicks > visits)) return false;
    // Several different files can originate from one visit. A resumed file counts once.
    if (![visits, starts, submissions, funded].every(n => Number.isSafeInteger(n) && n >= 0)
      || starts > 0 && !visits || submissions > starts || funded > starts
      || spend !== null && (row.source === "unattributed" || !money(spend))
      || !validStageCosts(row)
      || !validRate(spend, submissions, row.cost_per_submission_usd)
      || !validRate(spend, funded, row.cost_per_funded_usd)) return false;
  }
  return true;
}
