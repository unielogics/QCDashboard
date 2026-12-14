import { redirect } from "next/navigation";
import { adminPartnerWorkspaceAccount, adminPartnerWorkspaceHref, adminPartnerWorkspacePanel } from "@/lib/adminPartnerWorkspace";

export default function FormerPartnerPreview({ searchParams }: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const account = adminPartnerWorkspaceAccount(typeof searchParams?.account === "string" ? searchParams.account : undefined);
  const panel = typeof searchParams?.panel === "string" ? adminPartnerWorkspacePanel(account, searchParams.panel) : undefined;
  redirect(adminPartnerWorkspaceHref(account, { panel }));
}
