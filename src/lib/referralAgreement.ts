import { APP_ORIGIN } from "@/lib/appUrl";
import { Role } from "@/lib/enums.generated";
import { isReferralPartner } from "@/lib/roleAccess";
import { PARTNER_FILES_PATH, PARTNER_NEW_FILE_PATH } from "@/lib/partnerPortalRoutes";

export const OWNER_REFERRAL_AGREEMENT_PATH = "/agreement/referral-protection/owner";
export const OWNER_REFERRAL_AGREEMENT_URL = APP_ORIGIN + OWNER_REFERRAL_AGREEMENT_PATH;

export const PARTNER_ONBOARDING_PATH = "/agreement/partner-onboarding";
export const PARTNER_ONBOARDING_URL = APP_ORIGIN + PARTNER_ONBOARDING_PATH;

export function partnerAgreementLanding(portalType: "accountant" | "broker") {
  return portalType === "broker"
    ? { href: APP_ORIGIN + PARTNER_FILES_PATH, label: "Open My files" }
    : { href: APP_ORIGIN + PARTNER_NEW_FILE_PATH, label: "Start a funding file" };
}

export function firmOwnerAgreementContinuation(owner: { portal_type?: "accountant" | "broker"; platform_access_signed?: boolean }) {
  if (owner.platform_access_signed === false) {
    return { href: PARTNER_ONBOARDING_URL, label: "Finish account setup" };
  }
  return partnerAgreementLanding(owner.portal_type ?? "accountant");
}

export function requiresFirmAgreementGate(
  user: { role: Role; referral_partner_company_id?: string | null },
  status: { required: boolean; owner_signing_required?: boolean },
) {
  if (!status.required) return false;
  if (isReferralPartner(user.role)) return true;
  return user.role === Role.BROKER && Boolean(user.referral_partner_company_id) && status.owner_signing_required === true;
}
