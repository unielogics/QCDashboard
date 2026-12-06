import { BUSINESS_STATES } from "./businessProfile";
export const REFERRAL_STATES = BUSINESS_STATES.filter(state => !["AA", "AE", "AP"].includes(state.code));
export const PARTNER_SPECIALTIES = ["business_tax", "individual_tax", "tax_transcripts", "filing_corrections", "bookkeeping", "tax_planning"] as const;
export type PartnerSpecialty = typeof PARTNER_SPECIALTIES[number];
export type ReferralCredential = { kind: "cpa" | "enrolled_agent" | "tax_preparer" | "other"; identifier: string; state: string | null };
export type PartnerReferralProfile = { company_id: string; can_edit?: boolean; version: number; opted_in: boolean; service_states: string[]; service_cities: string[]; service_zips: string[]; specialties: PartnerSpecialty[]; credentials: ReferralCredential[]; availability: "available" | "limited" | "unavailable"; professional_status_confirmed: boolean; compensation_rules_confirmed: boolean; independent_engagement_confirmed: boolean; review_status: "pending" | "approved" | "suspended"; compensation_review_status?: "approved" | "requires_review"; compensation_eligible: boolean; reviewed_at: string | null };
export function referralList(text: string): string[] { return [...new Set(text.split(/[\n,]/).map(value => value.trim()).filter(Boolean))]; }
export function referralProfileProblem(profile: Pick<PartnerReferralProfile, "service_states" | "service_cities" | "service_zips" | "credentials" | "opted_in" | "specialties">): string | null {
  if (profile.service_states.some(code => !REFERRAL_STATES.some(state => state.code === code))) return "Choose a supported US jurisdiction for referrals.";
  if (profile.service_zips.some(zip => !/^\d{5}$/.test(zip))) return "Use five-digit ZIP codes, separated by commas.";
  if (profile.service_cities.some(city => city.length > 100) || profile.service_cities.length > 100 || profile.service_zips.length > 200) return "Keep service areas within the listed limits.";
  if (profile.credentials.some(item => !item.identifier.trim() || item.identifier.length > 100)) return "Enter an identifier for each credential, or remove the empty row.";
  if (profile.opted_in && (!profile.service_states.length || !profile.specialties.length)) return "Choose at least one jurisdiction and specialty to receive introductions.";
  return null;
}
