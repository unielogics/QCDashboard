"use client";

import { BtnLink, Callout, CellChip } from "@/components/ds";
import { marketplaceFundedLoanHref, marketplaceFundingReviewRequired, marketplaceOfferingLabel, marketplaceOfferingType, type MarketplaceOfferingIdentity } from "@/lib/marketplaceOffering";

type Offering = MarketplaceOfferingIdentity & { status: string };

export function MarketplaceOfferingBadge({ listing }: { listing: MarketplaceOfferingIdentity }) {
  return <><CellChip tone={marketplaceOfferingType(listing) === "resale" ? "gold" : "mut"}>{marketplaceOfferingLabel(listing)}</CellChip>{marketplaceFundingReviewRequired(listing) && <CellChip tone="warn">Funding review required</CellChip>}</>;
}

export function MarketplaceOfferingContext({ listing }: { listing: Offering }) {
  const resale = marketplaceOfferingType(listing) === "resale";
  const loanHref = marketplaceFundedLoanHref(listing);
  if (marketplaceFundingReviewRequired(listing)) return <Callout tone="warn">
    <p>Funding review required. Review the exact funded loan and listing linkage before publication or new investor subscriptions. After confirming funding, choose Mark funded and enter a reason. The recorded offering status is retained until that review is resolved.</p>
    <BtnLink href={loanHref || "/loans"} size="sm">{loanHref ? "Review funded loan" : "Find funded loan"}</BtnLink>
  </Callout>;
  if (!resale && listing.status !== "funded") return null;
  return <Callout>
    {resale ? <p>{listing.status === "draft" ? "This is a resale draft for an existing funded loan. Review its sale terms and offering documents, then publish it separately." : "This resale offering is separate from the loan’s original initial funding listing."}</p>
      : <p>Initial funding is complete. This listing stays in Funded history. To offer the funded loan for resale, open the loan and choose Actions → List for sale to prepare a separate draft.</p>}
    {loanHref ? <BtnLink href={loanHref} size="sm">Open funded loan</BtnLink> : !resale ? <BtnLink href="/loans" size="sm">Find funded loan</BtnLink> : null}
  </Callout>;
}
