/** Only the exact first-party tags accepted at intake can be displayed. */
export type PaidCampaign =
  | { source: "meta"; medium: "paid_social"; campaign: "underwriting_secrets"; content: "earnings_gap" | "tax_filing" }
  | { source: "meta"; medium: "paid_social"; campaign: "ultraflex_retarget"; content: "video_a" | "image_b" }
  | { source: "google"; medium: "cpc"; campaign: "ultraflex_pmax"; content: "asset_en" }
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
      (campaign === "ultraflex_search" && content === "core_en")
    );
  }
  return source === "meta" && medium === "paid_social"
    && (campaign === "underwriting_secrets" ? content === "earnings_gap" || content === "tax_filing"
      : campaign === "ultraflex_retarget" && (content === "video_a" || content === "image_b"));
}

export function paidCampaignHint(tags: unknown): string | null {
  if (!tags || typeof tags !== "object") return null;
  const { utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: content } = tags as Partial<PaidCampaignTags>;
  const row = { source, medium, campaign, content };
  if (!isPaidCampaign(row)) return null;
  if (row.source === "google") {
    return GOOGLE_CAMPAIGN_LABELS[row.campaign] + " · UltraFlex · " + row.campaign + " · " + row.content + " (source tag only, click unverified)";
  }
  return "Campaign tag: " + row.campaign + " · " + row.content + " (source hint, not a verified ad click)";
}
