"use client";

import { usePathname } from "next/navigation";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerFirmWorkspace } from "@/hooks/usePartnerRead";
import { isReferralPartner } from "@/lib/roleAccess";
import { partnerFirstName } from "@/lib/partnerWorkspace";
import { PARTNER_FILES_PATH, PARTNER_NEW_FILE_PATH, PARTNER_PAYMENTS_PATH } from "@/lib/partnerPortalRoutes";
import { PartnerPortalMasthead } from "./PartnerPortalMasthead";

export function PartnerWorkspaceNav() {
  const pathname = usePathname();
  const viewer = useCurrentUser();
  const workspace = usePartnerFirmWorkspace();
  if (!workspace.eligible || !workspace.data) return null;

  const role = viewer.data?.role;
  const referralPartner = isReferralPartner(role);
  const portalType = workspace.data.company.portal_type ?? (role === "broker" ? "broker" : "partner");
  const portal = { accountant: "Accountant portal", broker: "Broker portal", partner: "Partner portal" }[portalType];
  const accountant = portalType === "accountant";
  const current = pathname === PARTNER_FILES_PATH ? "files" : pathname === PARTNER_PAYMENTS_PATH ? "payments" : null;

  return (
    <PartnerPortalMasthead
      workspace
      firm={workspace.data.company.name}
      portal={portal}
      filesHref={PARTNER_FILES_PATH}
      paymentsHref={PARTNER_PAYMENTS_PATH}
      homeHref={accountant ? PARTNER_NEW_FILE_PATH : undefined}
      newFileHref={accountant ? PARTNER_NEW_FILE_PATH : undefined}
      welcome={accountant ? { firstName: partnerFirstName(viewer.data), verified: true } : undefined}
      current={current}
      showFiles={accountant || pathname !== PARTNER_NEW_FILE_PATH}
      actions={<PageActionMenu label="Workspace actions" items={[
        { label: "Clients", group: "Workspace", href: "/broker/clients" },
        { label: "Active programs", group: "Workspace", href: "/broker/programs" },
        { label: "Documents", group: "Workspace", href: "/broker/buckets", hidden: !referralPartner },
        { label: "Team messages", group: "Workspace", href: "/broker/messages", hidden: !referralPartner },
        { label: "Firm & team", group: "Account", href: "/broker/team" },
        { label: "Local introductions", group: "Workspace", href: "/broker/referrals", hidden: !referralPartner },
        { label: "Referral preferences", group: "Workspace", href: "/broker/referrals?view=preferences", hidden: !referralPartner },
        { label: "Foreclosure rescue files", group: "Workspace", href: "/foreclosure-rescues", hidden: !referralPartner },
        { label: "Profile & settings", group: "Account", href: "/profile" },
      ]} />}
    />
  );
}
