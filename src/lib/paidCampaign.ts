/** Only the exact first-party tags accepted at intake can be displayed. */
export type PaidCampaign =
  | { source: "meta"; medium: "paid_social"; campaign: "underwriting_secrets"; content: "earnings_gap" | "tax_filing" }
  | { source: "meta"; medium: "paid_social"; campaign: "ultraflex_retarget"; content: "video_a" | "image_b" }
  | { source: "facebook" | "instagram"; medium: "paid_social"; campaign: "ultraflex_es"; content: "image_a" }
  | { source: "google"; medium: "cpc"; campaign: "ultraflex_pmax"; content: "asset_en" }
  | { source: "google"; medium: "cpc"; campaign: "ultraflex_search"; content: "core_es" }
  | { source: "google"; medium: "cpc"; campaign: "ultraflex_search"; content: "core_en" };

export type GoogleCampaign = Extract<PaidCampaign, { source: "google" }>["campaign"];
export const GOOGLE_CAMPAIGN_LABELS: Record<GoogleCampaign, string> = {
  ultraflex_pmax: "Google Performance Max",
  ultraflex_search: "Google Search",
};

type UtmFields<T> = { [K in keyof T as `utm_${K & string}`]: T[K] };
export type PaidCampaignTags = UtmFields<PaidCampaign>;

export function isPaidCampaign(value: unknown): value is PaidCampaign {
  if (!value || typeof value !== "object") return false;
  const { source, medium, campaign, content } = value as Partial<PaidCampaign>;
  if (source === "google") {
    return medium === "cpc" && (
      (campaign === "ultraflex_pmax" && content === "asset_en") ||
      (campaign === "ultraflex_search" && (content === "core_en" || content === "core_es"))
    );
  }
  if (source === "facebook" || source === "instagram")
    return medium === "paid_social" && campaign === "ultraflex_es" && content === "image_a";
  return source === "meta" && medium === "paid_social"
    && (campaign === "underwriting_secrets" ? content === "earnings_gap" || content === "tax_filing"
      : campaign === "ultraflex_retarget" && (content === "video_a" || content === "image_b"));
}

// File and acquisition projections use the recorded placement, not raw UTM
// fields. A generic Meta placement cannot stand in for a Spanish campaign.
export function isPaidPlacement(product: string, source: string, campaign?: string | null, content?: string | null) {
  if (product !== "ultraflex" && product !== "offer" && product !== "playbook") return false;
  if ((product === "playbook") !== (campaign === "underwriting_secrets")) return false;
  if (product !== "ultraflex" && (content === "core_es" || campaign === "ultraflex_es")) return false;
  if (source === "google_pmax" || source === "google_search") {
    return campaign === (source === "google_search" ? "ultraflex_search" : "ultraflex_pmax")
      && isPaidCampaign({source:"google", medium:"cpc", campaign, content});
  }
  return (source === "facebook" || source === "instagram" || source === "meta")
    && isPaidCampaign({source: campaign === "ultraflex_es" ? source : "meta", medium:"paid_social", campaign, content});
}

// Creative language is evidence about the ad, never the applicant's locale.
export function campaignLanguage(campaign?: string | null, content?: string | null) {
  if (campaign === "ultraflex_search" && content === "core_es" ||
      campaign === "ultraflex_es" && content === "image_a") return "Spanish";
  if (campaign === "ultraflex_search" && content === "core_en" ||
      campaign === "ultraflex_pmax" && content === "asset_en") return "English";
  return null;
}

export function paidCampaignHint(tags: unknown): string | null {
  if (!tags || typeof tags !== "object") return null;
  const { utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: content } = tags as Partial<PaidCampaignTags>;
  const row = { source, medium, campaign, content };
  if (!isPaidCampaign(row)) return null;
  if (row.source === "google") {
    return GOOGLE_CAMPAIGN_LABELS[row.campaign] + " · UltraFlex · " + row.campaign + " · " + row.content + " (source tag only, click unverified)";
  }
  if (row.source === "facebook" || row.source === "instagram") {
    return (row.source === "facebook" ? "Facebook" : "Instagram") + " · UltraFlex · " + row.campaign + " · " + row.content + " (source tag only, click unverified)";
  }
  return "Campaign tag: " + row.campaign + " · " + row.content + " (source hint, not a verified ad click)";
}
