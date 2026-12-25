import { filesOverviewDateError, isOverviewDate, type FilesOverviewRange } from "./filesOverview";

const STATUSES = ["not_connected", "configuration_error", "pending", "authorization", "rate_limit", "unavailable", "stale", "incomplete", "ready"] as const;
export const CREATIVES = {
  earnings_gap: { campaign: "underwriting_secrets", program: "Funding Playbook", title: "Earnings gap" },
  tax_filing: { campaign: "underwriting_secrets", program: "Funding Playbook", title: "Tax filing" },
  video_a: { campaign: "ultraflex_retarget", program: "UltraFlex", title: "Video A" },
  image_b: { campaign: "ultraflex_retarget", program: "UltraFlex", title: "Image B" },
} as const;

export type CampaignCostRow = {
  campaign: "underwriting_secrets" | "ultraflex_retarget";
  content: keyof typeof CREATIVES;
  ad_ids: string[];
  cohort_matched: boolean;
  spend: number | null;
  link_clicks: number | null;
  outbound_clicks: number | null;
  cost_per_click: number | null;
  website_leads: number;
  cost_per_lead: number | null;
  playbook_signups: number;
  application_starts: number;
  application_submissions: number;
  funding_confirmations: number;
  cost_per_submission: number | null;
  cost_per_funded: number | null;
};

export type CampaignCostsRead = {
  status: typeof STATUSES[number];
  last_synced_at: string | null;
  timezone: string | null;
  currency: string | null;
  date_from: string;
  date_to: string;
  coverage_from: string | null;
  coverage_to: string | null;
  account_spend: number | null;
  account_link_clicks: number | null;
  account_outbound_clicks: number | null;
  account_cost_per_click: number | null;
  unmapped_spend: number | null;
  unmapped_ads: number | null;
  rows: CampaignCostRow[];
};

// A separate account-wide read. Search, role labels and file filters must never enter the URL.
export function campaignCostsPath(range: FilesOverviewRange) {
  if (filesOverviewDateError(range) || Date.parse(range.to) - Date.parse(range.from) >= 366 * 86_400_000) return null;
  return "/admin/ai-underwriter-leads/campaign-costs?" + new URLSearchParams({ date_from: range.from, date_to: range.to });
}

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function amount(value: unknown) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}
function validZone(value: string | null) {
  if (value === null) return true;
  if (typeof value !== "string" || !/^[A-Za-z0-9_+/-]+$/.test(value)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

export function isCampaignCostsRead(value: unknown, range: FilesOverviewRange): value is CampaignCostsRead {
  if (!value || typeof value !== "object") return false;
  const data = value as CampaignCostsRead;
  if (!STATUSES.includes(data.status) || data.date_from !== range.from || data.date_to !== range.to ||
      !Array.isArray(data.rows) || data.rows.length > 4 || !validZone(data.timezone) ||
      (data.currency !== null && (typeof data.currency !== "string" || !/^[A-Z]{3}$/.test(data.currency))) ||
      (data.last_synced_at !== null && (typeof data.last_synced_at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(data.last_synced_at) || !Number.isFinite(Date.parse(data.last_synced_at)))) ||
      ![data.account_spend, data.account_cost_per_click, data.unmapped_spend].every(amount) ||
      ![data.account_link_clicks, data.account_outbound_clicks, data.unmapped_ads].every(n => n === null || count(n))) return false;
  if ([data.coverage_from, data.coverage_to].some(d => d !== null && (typeof d !== "string" || !isOverviewDate(d))) ||
      (data.coverage_from && data.coverage_to && data.coverage_from > data.coverage_to)) return false;
  // Account totals can arrive before any ad is mapped. The same complete-period rules
  // apply even if the creative list is empty or a later sync failed.
  const hasMetrics = data.rows.length > 0 || [data.account_spend, data.account_link_clicks, data.account_outbound_clicks,
    data.account_cost_per_click, data.unmapped_spend, data.unmapped_ads].some(v => v !== null);
  const coversDates = data.coverage_from && data.coverage_to && data.coverage_from <= range.from && data.coverage_to >= range.to;
  if (hasMetrics && ["not_connected", "configuration_error", "pending", "incomplete"].includes(data.status)) return false;
  if (data.status === "incomplete" && (!data.coverage_from || !data.coverage_to || coversDates)) return false;
  if (hasMetrics || data.status === "ready" || data.status === "stale") {
    if (!coversDates || !data.last_synced_at || !data.timezone || !data.currency ||
        data.account_spend === null || data.unmapped_spend === null || data.unmapped_ads === null) return false;
  }
  const creatives = new Set<string>();
  for (const row of data.rows) {
    if (!row || typeof row.content !== "string" || !Object.hasOwn(CREATIVES, row.content) ||
        CREATIVES[row.content].campaign !== row.campaign || creatives.has(row.content) || typeof row.cohort_matched !== "boolean" ||
        !Array.isArray(row.ad_ids) || ![row.website_leads, row.playbook_signups, row.application_starts, row.application_submissions, row.funding_confirmations].every(count) ||
        ![row.link_clicks, row.outbound_clicks].every(n => n === null || count(n)) ||
        ![row.spend, row.cost_per_click, row.cost_per_lead, row.cost_per_submission, row.cost_per_funded].every(amount)) return false;
    creatives.add(row.content);
    // One ad can move between creatives on different days in this period.
    const ads = new Set<string>();
    for (const id of row.ad_ids) {
      if (typeof id !== "string" || !/^[1-9]\d{0,31}$/.test(id) || ads.has(id)) return false;
      ads.add(id);
    }
  }
  return true;
}

export function campaignMoney(amount: number | null, currency: string | null) {
  if (amount === null || !currency) return "Unknown";
  const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const unit = 10 ** -(formatter.resolvedOptions().maximumFractionDigits ?? 2);
  return amount > 0 && amount < unit ? "<" + formatter.format(unit) : formatter.format(amount);
}

export function campaignUnitCost(currency: string | null, spend: number | null, cost: number | null, denominator: number | null, matched = true) {
  if (spend === null || denominator === null) return "Unknown";
  if (denominator === 0) return "N/A";
  return matched ? campaignMoney(cost, currency) : "Unknown";
}
