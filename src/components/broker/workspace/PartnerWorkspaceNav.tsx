"use client";

import { usePathname } from "next/navigation";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import { isReferralPartner } from "@/lib/roleAccess";
import { PartnerPortalMasthead } from "./PartnerPortalMasthead";

const filesHref = "/broker/ai-underwriter-leads";
const paymentsHref = "/broker/earnings";

export function PartnerWorkspaceNav() {
  const pathname = usePathname();
  const viewer = useCurrentUser();
  const workspace = usePartnerFirmWorkspace();
  if (!workspace.eligible || !workspace.data) return null;

  const role = viewer.data?.role;
  const referralPartner = isReferralPartner(role);
  const portalType = workspace.data.company.portal_type ?? (role === "broker" ? "broker" : "partner");
  const portal = { accountant: "Accountant portal", broker: "Broker portal", partner: "Partner portal" }[portalType];
  const current = pathname === filesHref ? "files" : pathname === paymentsHref ? "payments" : null;

  return (
    <PartnerPortalMasthead
      workspace
      firm={workspace.data.company.name}
      portal={portal}
      filesHref={filesHref}
      paymentsHref={paymentsHref}
      current={current}
      actions={<PageActionMenu label="Workspace actions" items={[
        { label: "Clients", href: "/broker/clients" },
        { label: "Active programs", href: "/broker/programs" },
        { label: "Documents", href: "/broker/buckets", hidden: !referralPartner },
        { label: "Team messages", href: "/broker/messages", hidden: !referralPartner },
        { label: "Firm & team", href: "/broker/team" },
        { label: "Local introductions", href: "/broker/referrals", hidden: !referralPartner },
        { label: "Referral preferences", href: "/broker/referrals?view=preferences", hidden: !referralPartner },
        { label: "Foreclosure rescue files", href: "/foreclosure-rescues", hidden: !referralPartner },
        { label: "Profile & settings", href: "/profile" },
      ]} />}
    />
  );
}
