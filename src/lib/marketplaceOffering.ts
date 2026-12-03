import { servicingHref } from "@/lib/loanServicing";

export type MarketplaceOfferingType = "initial_funding" | "resale";
export type MarketplaceOfferingIdentity = {
  offering_type?: MarketplaceOfferingType | null;
  servicing_facility_id?: string | null;
  funding_review_required?: boolean | null;
  source_snapshot?: Record<string, unknown> | null;
  status?: string;
};

export function marketplaceFundingReviewRequired(listing: MarketplaceOfferingIdentity): boolean {
  if (typeof listing.funding_review_required === "boolean") return listing.funding_review_required;
  const lifecycle = listing.source_snapshot?.funding_lifecycle;
  return !!lifecycle && typeof lifecycle === "object" && (lifecycle as Record<string, unknown>).state === "review_required";
}

function savedResaleFacility(listing: MarketplaceOfferingIdentity): string | null {
  const value = listing.source_snapshot?.servicing_facility_id;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function marketplaceOfferingType(listing: MarketplaceOfferingIdentity): MarketplaceOfferingType {
  if (listing.offering_type) return listing.offering_type;
  return savedResaleFacility(listing) ? "resale" : "initial_funding";
}

export function marketplaceOfferingLabel(listing: MarketplaceOfferingIdentity): string {
  return marketplaceOfferingType(listing) === "resale" ? "Resale" : "Initial funding";
}

export function marketplaceSourceRefreshAllowed(listing: MarketplaceOfferingIdentity, sync?: { profile_refresh_allowed?: boolean } | null): boolean {
  return marketplaceOfferingType(listing) !== "resale" && !marketplaceFundingReviewRequired(listing)
    && !listing.source_snapshot?.funding_lifecycle && !["funded", "repaid", "workout", "withdrawn"].includes(listing.status ?? "")
    && sync?.profile_refresh_allowed !== false;
}

export function marketplaceFundedLoanHref(listing: MarketplaceOfferingIdentity): string | null {
  const projected = listing.servicing_facility_id?.trim();
  const facilityId = projected || (marketplaceOfferingType(listing) === "resale" ? savedResaleFacility(listing) : null);
  return facilityId ? servicingHref(facilityId) : null;
}
