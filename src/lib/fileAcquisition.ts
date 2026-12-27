import { isPaidCampaign } from "./paidCampaign";

export const SOURCE_LABELS = {
  facebook: "Facebook",
  instagram: "Instagram",
  meta: "Meta · placement unknown",
  google_search: "Google Search",
  google_pmax: "Google PMax",
  referral: "Referral",
  organic: "Organic",
  direct: "Direct",
  unknown: "Unknown",
} as const;
export type AcquisitionSource = keyof typeof SOURCE_LABELS;
export type FileAcquisition = {
  source: AcquisitionSource;
  evidence: "url_tagged" | "recorded" | "unknown";
  funnel: "ultraflex" | "playbook" | "unknown";
  acquired_at: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  campaign_id?: string | null;
  ad_id?: string | null;
  adset_id?: string | null;
  ad_group_id?: string | null;
};

const ID = /^[1-9][0-9]{0,19}$/;
const numericId = (id: unknown) => typeof id === "string" && ID.test(id) ? id : null;

// Reserve an explicit prefix so a numeric phone search can never silently become an ad search.
export function adIdQuery(value: string) {
  return numericId(/^ad(?:\s+id)?\s*:\s*(.+)$/i.exec(value.trim())?.[1]);
}

export function acquisitionForDisplay(value?: FileAcquisition | null): FileAcquisition | null {
  if (!value) return null;
  const { source, funnel, acquired_at, evidence, utm_campaign, utm_content } = value;
  const base: FileAcquisition = {
    source: "unknown", evidence: "unknown",
    funnel: funnel === "ultraflex" || funnel === "playbook" ? funnel : "unknown",
    acquired_at: typeof acquired_at === "string" && Number.isFinite(Date.parse(acquired_at)) ? acquired_at : null,
  };
  if (evidence === "recorded" && (source === "referral" || source === "direct" || source === "organic")) {
    return { ...base, source, evidence };
  }
  if (evidence !== "url_tagged") return base;
  const google = source === "google_pmax" || source === "google_search";
  if (!google && source !== "meta" && source !== "facebook" && source !== "instagram") return base;
  if (!isPaidCampaign({ source: google ? "google" : "meta", medium: google ? "cpc" : "paid_social", campaign: utm_campaign, content: utm_content })
    || funnel !== (utm_campaign === "underwriting_secrets" ? "playbook" : "ultraflex")
    || (source === "google_search") !== (utm_campaign === "ultraflex_search")) return base;
  return {
    ...base, source, evidence, utm_campaign, utm_content,
    campaign_id: numericId(value.campaign_id), ad_id: numericId(value.ad_id),
    adset_id: google ? null : numericId(value.adset_id),
    ad_group_id: google ? numericId(value.ad_group_id) : null,
  };
}
