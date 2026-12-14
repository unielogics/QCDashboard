export const ADMIN_PARTNER_WORKSPACE_PATH = "/admin/partner-workspace";
export const LEGACY_PARTNER_PREVIEW_PATH = "/admin/partner-preview";

export type AdminPartnerWorkspaceAccount = "cpa" | "broker";
export type AdminPartnerWorkspacePanelName = "files" | "new" | "payments";

export const adminPartnerAccounts = [
  { account: "cpa", label: "CPA / tax preparer", portal: "Accountant portal", portalType: "accountant" },
  { account: "broker", label: "Broker agency", portal: "Broker portal", portalType: "broker" },
] as const;

export function adminPartnerWorkspaceAccount(account?: string | null): AdminPartnerWorkspaceAccount {
  return account === "broker" ? "broker" : "cpa";
}

export function adminPartnerWorkspacePanel(
  account: AdminPartnerWorkspaceAccount,
  panel?: string | null,
): AdminPartnerWorkspacePanelName {
  if (panel === "new" || panel === "files" || panel === "payments") return panel;
  return account === "cpa" ? "new" : "files";
}

export function adminPartnerWorkspaceHref(
  account: AdminPartnerWorkspaceAccount,
  options: { firmId?: string; panel?: AdminPartnerWorkspacePanelName } = {},
): string {
  const search = new URLSearchParams({ account });
  if (options.firmId) search.set("firm", options.firmId);
  if (options.panel) search.set("panel", options.panel);
  return ADMIN_PARTNER_WORKSPACE_PATH + "?" + search.toString();
}
