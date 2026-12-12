export const PARTNER_PREVIEW_PATH = "/admin/partner-preview";

export type PartnerPreviewAccount = "cpa" | "broker";
export type PartnerPreviewPanel = "files" | "new" | "payments";

export function partnerPreviewHref(account: PartnerPreviewAccount) {
  return `${PARTNER_PREVIEW_PATH}?account=${account}`;
}
