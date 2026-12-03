import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarketplaceOfferingBadge, MarketplaceOfferingContext } from "@/components/marketplace/MarketplaceOfferingContext";
import { marketplaceFundedLoanHref, marketplaceFundingReviewRequired, marketplaceOfferingLabel, marketplaceOfferingType, marketplaceSourceRefreshAllowed } from "@/lib/marketplaceOffering";

describe("marketplace funding and resale identity", () => {
  it("does not turn a funded initial offering into a resale because it links to a loan", () => {
    const initial = { offering_type: "initial_funding" as const, servicing_facility_id: "facility-a" };
    expect(marketplaceOfferingLabel(initial)).toBe("Initial funding");
    expect(marketplaceFundedLoanHref(initial)).toBe("/loans/servicing/facility-a");
    expect(marketplaceOfferingType({ servicing_facility_id: "facility-a" })).toBe("initial_funding");
  });

  it("uses projected resale identity and the exact projected facility", () => {
    const resale = { offering_type: "resale" as const, servicing_facility_id: "facility-b", source_snapshot: { servicing_facility_id: "older-facility" } };
    expect(marketplaceOfferingLabel(resale)).toBe("Resale");
    expect(marketplaceFundedLoanHref(resale)).toBe("/loans/servicing/facility-b");
  });

  it("recognizes older resale details by the existing exact-loan snapshot marker", () => {
    const legacy = { source_snapshot: { servicing_facility_id: "facility/a?version=2" } };
    expect(marketplaceOfferingType(legacy)).toBe("resale");
    expect(marketplaceFundedLoanHref(legacy)).toBe("/loans/servicing/facility%2Fa%3Fversion%3D2");
  });

  it("defaults older responses to initial funding and ignores malformed resale markers", () => {
    for (const source_snapshot of [undefined, {}, { servicing_facility_id: " " }, { servicing_facility_id: 3 }, { funding_lifecycle: { facility_id: "facility-a" } }]) {
      expect(marketplaceOfferingLabel({ source_snapshot })).toBe("Initial funding");
      expect(marketplaceFundedLoanHref({ source_snapshot })).toBeNull();
    }
  });

  it("keeps an explicit initial-funding classification authoritative over legacy markers", () => {
    const initial = { offering_type: "initial_funding" as const, source_snapshot: { servicing_facility_id: "old-marker" } };
    expect(marketplaceOfferingType(initial)).toBe("initial_funding");
    expect(marketplaceFundedLoanHref(initial)).toBeNull();
  });

  it("directs funded initial offers to a separate loan resale draft while retaining history", () => {
    const html = renderToStaticMarkup(createElement(MarketplaceOfferingContext, { listing: { status: "funded", offering_type: "initial_funding", servicing_facility_id: "facility-a" } }));
    expect(html).toContain("stays in Funded history");
    expect(html).toContain("Actions → List for sale");
    expect(html).toContain('href="/loans/servicing/facility-a"');
    expect(html).toContain("prepare a separate draft");
  });

  it("offers the loan portfolio instead of guessing a loan when the exact funding link is absent", () => {
    const html = renderToStaticMarkup(createElement(MarketplaceOfferingContext, { listing: { status: "funded" } }));
    expect(html).toContain('href="/loans"');
    expect(html).not.toContain("/loans/servicing/");
  });

  it("labels a resale draft and keeps publication an explicit separate step", () => {
    const listing = { status: "draft", source_snapshot: { servicing_facility_id: "facility-a" } };
    expect(renderToStaticMarkup(createElement(MarketplaceOfferingBadge, { listing }))).toContain("Resale");
    const html = renderToStaticMarkup(createElement(MarketplaceOfferingContext, { listing }));
    expect(html).toContain("resale draft for an existing funded loan");
    expect(html).toContain("publish it separately");
    expect(html).toContain('href="/loans/servicing/facility-a"');
  });

  it("does not announce funding completion for an open initial offer", () => {
    expect(renderToStaticMarkup(createElement(MarketplaceOfferingContext, { listing: { status: "open" } }))).toBe("");
  });

  it("reads explicit funding review state and supports older review metadata", () => {
    expect(marketplaceFundingReviewRequired({ funding_review_required: true })).toBe(true);
    expect(marketplaceFundingReviewRequired({ source_snapshot: { funding_lifecycle: { state: "review_required" } } })).toBe(true);
    expect(marketplaceFundingReviewRequired({ source_snapshot: { funding_lifecycle: { state: "funded" } } })).toBe(false);
    expect(marketplaceFundingReviewRequired({ funding_review_required: false, source_snapshot: { funding_lifecycle: { state: "review_required" } } })).toBe(false);
  });

  it("explains the required funding review without changing the recorded offering state", () => {
    const listing = { status: "open", funding_review_required: true };
    const html = renderToStaticMarkup(createElement(MarketplaceOfferingContext, { listing }));
    expect(html).toContain("before publication or new investor subscriptions");
    expect(html).toContain("choose Mark funded and enter a reason");
    expect(renderToStaticMarkup(createElement(MarketplaceOfferingBadge, { listing }))).toContain("Funding review required");
    expect(listing.status).toBe("open");
  });

  it("never replaces a resale source from the current profile, including older lookup projections", () => {
    expect(marketplaceSourceRefreshAllowed({ offering_type: "resale" })).toBe(false);
    expect(marketplaceSourceRefreshAllowed({ source_snapshot: { servicing_facility_id: "facility-a" } })).toBe(false);
    expect(marketplaceSourceRefreshAllowed({}, { profile_refresh_allowed: false })).toBe(false);
    expect(marketplaceSourceRefreshAllowed({ offering_type: "initial_funding" })).toBe(true);
    expect(marketplaceSourceRefreshAllowed({ funding_review_required: true })).toBe(false);
    expect(marketplaceSourceRefreshAllowed({ source_snapshot: { funding_lifecycle: { state: "funded" } } })).toBe(false);
    expect(marketplaceSourceRefreshAllowed({ status: "funded" })).toBe(false);
  });
});
