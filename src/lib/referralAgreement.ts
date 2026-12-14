import { APP_ORIGIN } from "@/lib/appUrl";
import { Role } from "@/lib/enums.generated";
import { isReferralPartner } from "@/lib/roleAccess";
import { PARTNER_NEW_FILE_PATH } from "@/lib/partnerPortalRoutes";

export const OWNER_REFERRAL_AGREEMENT_PATH = "/agreement/referral-protection/owner";
export const OWNER_REFERRAL_AGREEMENT_URL = APP_ORIGIN + OWNER_REFERRAL_AGREEMENT_PATH;

export const PARTNER_NEW_FILE_URL = APP_ORIGIN + PARTNER_NEW_FILE_PATH;

export function requiresFirmAgreementGate(
  user: { role: Role; referral_partner_company_id?: string | null },
  status: { required: boolean; owner_signing_required?: boolean },
) {
  if (!status.required) return false;
  if (isReferralPartner(user.role)) return true;
  return user.role === Role.BROKER && Boolean(user.referral_partner_company_id) && status.owner_signing_required === true;
}
