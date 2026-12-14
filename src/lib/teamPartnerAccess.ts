import { Role } from "@/lib/enums.generated";
import { canUseReferralIntake } from "@/lib/roleAccess";
import type { PartnerFirmPortalType, PartnerFirmType, ReferralCompany } from "@/lib/types";

export const TEAM_PARTNER_WORKSPACES = {
  accountant: { label: "CPA / tax preparer", workspace: "Accountant portal" },
  broker: { label: "Broker agency", workspace: "Broker portal" },
} as const;

export const TEAM_PARTNER_FIRM_TYPES: Record<PartnerFirmPortalType, ReadonlyArray<{ value: PartnerFirmType; label: string }>> = {
  accountant: [
    { value: "cpa_firm", label: "CPA firm" },
    { value: "tax_preparer", label: "Tax preparation firm" },
    { value: "enrolled_agent", label: "Enrolled agent practice" },
    { value: "bookkeeping_accounting", label: "Bookkeeping or accounting firm" },
  ],
  broker: [
    { value: "mortgage_brokerage", label: "Mortgage brokerage" },
    { value: "real_estate_brokerage", label: "Real estate brokerage" },
  ],
};

export function teamPartnerWorkspace(role: Role, portal?: ReferralCompany["portal_type"]) {
  return canUseReferralIntake(role) && (portal === "accountant" || portal === "broker")
    ? TEAM_PARTNER_WORKSPACES[portal]
    : undefined;
}

export function matchingPartnerCompany(company: ReferralCompany | undefined, portal: PartnerFirmPortalType) {
  return company?.kind === "referral_partner" && company.portal_type === portal;
}

export function partnerInviteRole(portal: PartnerFirmPortalType, seat: "owner" | "staff"): Role {
  return portal === "accountant" && seat === "owner" ? Role.DEALER_PARTNER : Role.PROFESSIONAL_REFERRAL_PARTNER;
}
