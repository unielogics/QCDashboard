import { SOURCES } from "./applicationFunnel";
import { FILES_OVERVIEW_TIMEZONE, filesOverviewDateError, type FilesOverviewRange, type FilesOverviewRead } from "./filesOverview";
import { isPaidCampaign } from "./paidCampaign";
import { adIdQuery } from "./fileAcquisition";
import { validRate } from "./ultraflexOffer";

export const PRODUCTS = {
  ultraflex: "UltraFlex", offer: "Offer visits", ez_term: "EZ Term", playbook: "Playbook",
};
export type Product = keyof typeof PRODUCTS;
export type Source = keyof typeof SOURCES;
export type Filter = Source | "all";
export type Scope = { product: Product; source: Filter; range: FilesOverviewRange; compare: boolean; weekly?: boolean };
export const counters = ["starts", "verified", "bank", "owner_ids", "submitted", "reviewed", "funded", "landing_visits", "apply_clicks", "signups", "converted"] as const;
export const money = ["spend_usd", "cost_per_start_usd", "cost_per_submission_usd", "cost_per_funded_usd"] as const;
export const keys = [...counters, ...money];
export type Metric = typeof keys[number];
export type Measures = Record<Metric, number | null> & { hidden: Metric[] };
export type Placement = {
  source: Source; campaign: string | null; content: string | null;
  campaign_id: string | null; adset_id: string | null; ad_group_id: string | null; ad_id: string | null;
  metrics: Measures;
};
export type Interval = { date_from: string; date_to: string; metrics: Measures };
export type WindowData = {
  period: FilesOverviewRead["period"]; totals: Measures; series: Interval[];
  sources: Placement[]; campaigns: Placement[]; ads: Placement[]; groups_hidden: boolean;
};
export type Acquisition = {
  product: Product; source: Filter; generated_at: string; minimum: number;
  grain: "day" | "week" | "four_weeks"; current: WindowData; previous: WindowData | null;
};
export const dimensionKeys = ["sources","campaigns","ads"] as const;
export type Dimension = typeof dimensionKeys[number];

export function sourcesFor(product: Product): Source[] {
  const all = Object.keys(SOURCES) as Source[];
  if (product === "ez_term") return ["unknown"];
  if (product === "playbook") return all.filter(k => !k.startsWith("google_"));
  if (product === "offer") return all.filter(k => !["referral", "direct", "organic"].includes(k));
  return all;
}
const days = (range: FilesOverviewRange) => (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1;
const offset = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0,10);

export function prior(range: FilesOverviewRange) {
  return { from: offset(range.from, -days(range)), to: offset(range.from, -1) };
}
export const canGroupWeeks = (range: FilesOverviewRange) => days(range) >= 7 && days(range) <= 31;
export function seriesFor(range: FilesOverviewRange, weekly = false) {
  const n = days(range);
  const width = n <= 31 && !(weekly && canGroupWeeks(range)) ? 1 : n <= 120 ? 7 : 28;
  const grain = width === 1 ? "day" : width === 7 ? "week" : "four_weeks";
  return { grain, buckets: Array.from({length: Math.ceil(n / width)}, (_, i) => ({
    date_from: offset(range.from, i * width), date_to: offset(range.from, Math.min(n, (i + 1) * width) - 1),
  })) };
}
export function acquisitionPath({ product, source, range, compare, weekly }: Scope) {
  if (filesOverviewDateError(range) || days(range) > 366 || (compare && filesOverviewDateError(prior(range)))) return null;
  return "/admin/ai-underwriter-leads/acquisition?" + new URLSearchParams({
    date_from: range.from, date_to: range.to, timezone: FILES_OVERVIEW_TIMEZONE, product, source, compare: String(compare),
    ...(weekly && canGroupWeeks(range) ? {grain:"week"} : {}),
  });
}

function exact(value: unknown, fields: readonly string[]) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(k => Object.prototype.hasOwnProperty.call(value, k));
}
const validStamp = (s: unknown) => typeof s === "string" && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s));
export const fields: Record<Product, readonly Metric[]> = {
  ultraflex: ["starts", "verified", "bank", "owner_ids", "submitted", "reviewed", "funded"],
  offer: ["landing_visits", "apply_clicks", "starts", "submitted", "funded", ...money],
  ez_term: ["starts", "verified", "submitted", "reviewed", "funded"],
  playbook: ["signups", "converted", "submitted", "funded"],
};

function validMeasures(m: Measures, product: Product, minimum: number) {
  if (!exact(m, [...keys, "hidden"]) || !Array.isArray(m.hidden) || new Set(m.hidden).size !== m.hidden.length ||
      !m.hidden.every(k => keys.includes(k) && m[k] === null)) return false;
  for (const k of keys) if (m[k] !== null && !fields[product].includes(k)) return false;
  for (const k of counters) {
    const n = m[k];
    if (n !== null && (!Number.isSafeInteger(n) || (n !== 0 && n < minimum))) return false;
  }
  for (const k of money) {
    const n = m[k];
    if (n !== null && (!Number.isSafeInteger(Math.round(n*100)) || Math.round(n*100)/100 !== n || n < 0)) return false;
  }
  for (const [cost, base] of [["cost_per_start_usd","starts"],["cost_per_submission_usd","submitted"],["cost_per_funded_usd","funded"]] as const) {
    const price = m[cost], count = m[base];
    if (price !== null && (!count || !validRate(m.spend_usd,count,price))) return false;
  }
  const base = product==="playbook"?m.signups:m.starts;
  if (base !== null && [m.verified,m.bank,m.owner_ids,m.submitted,m.reviewed,m.funded,m.converted].some(n=>n!==null&&n>base)) return false;
  if (m.landing_visits !== null && m.apply_clicks !== null && m.apply_clicks > m.landing_visits) return false;
  return true;
}
export const placementKey = (r: Placement) => [r.source, r.campaign, r.content, r.campaign_id, r.adset_id, r.ad_group_id, r.ad_id].join("/");
function validRow(r: Placement, dim: Dimension, scope: Scope, minimum: number) {
  if (!exact(r, ["source","campaign","content","campaign_id","adset_id","ad_group_id","ad_id","metrics"]) ||
      !sourcesFor(scope.product).includes(r.source) || (scope.source !== "all" && r.source !== scope.source) ||
      !validMeasures(r.metrics,scope.product,minimum)) return false;
  const ids = [r.campaign_id, r.adset_id, r.ad_group_id, r.ad_id];
  if (!ids.every(id => id === null || (dim === "ads" && typeof id === "string" && adIdQuery("ad:"+id) === id))) return false;
  if (dim === "sources") return r.campaign === null && r.content === null;
  if (dim === "ads" && (!ids.some(Boolean) || money.some(k => r.metrics[k] !== null))) return false;
  const google = r.source === "google_search" || r.source === "google_pmax";
  if ((scope.product === "playbook") !== (r.campaign === "underwriting_secrets")) return false;
  if (google ? r.adset_id !== null || r.campaign !== (r.source === "google_search" ? "ultraflex_search" : "ultraflex_pmax")
    : r.ad_group_id !== null || !["facebook","instagram","meta"].includes(r.source)) return false;
  return isPaidCampaign({ source: google ? "google" : "meta", medium: google ? "cpc" : "paid_social", campaign: r.campaign, content: r.content });
}
function validWindow(w: WindowData, scope: Scope, range: FilesOverviewRange, minimum: number) {
  if (!exact(w, ["period","totals","series","sources","campaigns","ads","groups_hidden"]) ||
      typeof w.groups_hidden !== "boolean" || !validMeasures(w.totals, scope.product, minimum)) return false;
  const p = w.period, { buckets } = seriesFor(range,scope.weekly);
  if (!exact(p, ["date_from","date_to","timezone","starts_at","ends_before"]) || p.timezone !== FILES_OVERVIEW_TIMEZONE ||
      p.date_from !== range.from || p.date_to !== range.to || !validStamp(p.starts_at) || !validStamp(p.ends_before) ||
      !Array.isArray(w.series) || w.series.length !== buckets.length ||
      !w.series.every((b,i) => exact(b, ["date_from","date_to","metrics"]) && b.date_from === buckets[i].date_from &&
        b.date_to === buckets[i].date_to && validMeasures(b.metrics, scope.product, minimum))) return false;
  return dimensionKeys.every(d => Array.isArray(w[d]) && w[d].every(r => validRow(r, d, scope, minimum))
    && new Set(w[d].map(placementKey)).size === w[d].length);
}
// Validate again after the staff boundary. A stale response, unknown label, or
// invalid small count must not make it into any chart or spreadsheet.
export function isAcquisition(v: unknown, scope: Scope): v is Acquisition {
  const a = v as Acquisition;
  return !!acquisitionPath(scope) && exact(a, ["product","source","generated_at","minimum","grain","current","previous"]) &&
    a.product === scope.product && a.source === scope.source && validStamp(a.generated_at) &&
    Number.isSafeInteger(a.minimum) && a.minimum >= 5 && a.grain === seriesFor(scope.range,scope.weekly).grain &&
    validWindow(a.current, scope, scope.range, a.minimum) &&
    (scope.compare ? !!a.previous && validWindow(a.previous, scope, prior(scope.range), a.minimum) : a.previous === null);
}

export function measureState(m: Measures, key: Metric) {
  return m.hidden.includes(key) ? "Hidden" : m[key] == null ? "Unavailable" : "Recorded";
}
export function acquisitionCsv(data: Acquisition, key: Metric) {
  // Only the selected aggregate series and coverage status. No flexible text,
  // per-file dimensions, external IDs or spreadsheet formulas.
  const lines = ["period,from_ny,to_ny,product,source,metric,value,coverage"];
  for (const w of [data.current,data.previous]) if (w) for (const b of w.series)
    lines.push([w === data.current ? "current" : "prior", b.date_from,b.date_to,data.product,data.source,key,
      b.metrics[key] ?? "",measureState(b.metrics,key)].join(","));
  return lines.join("\r\n")+"\r\n";
}
