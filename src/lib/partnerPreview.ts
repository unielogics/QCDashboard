export const PARTNER_PREVIEW_PATH = "/admin/partner-preview";

export type PartnerPreviewAccount = "cpa" | "broker";
export type PartnerPreviewPanel = "files" | "new" | "payments";

export function partnerPreviewHref(account: PartnerPreviewAccount, panel?: PartnerPreviewPanel) {
  return PARTNER_PREVIEW_PATH + "?account=" + account + (panel ? "&panel=" + panel : "");
}

export function partnerPreviewPanel(account: PartnerPreviewAccount, panel: string | null): PartnerPreviewPanel {
  if (panel === "files" || panel === "new" || panel === "payments") return panel;
  return account === "cpa" ? "new" : "files";
}
