import { describe, expect, it } from "vitest";

import { asksBusinessProfile } from "@/lib/businessProfile";
import { PROPERTY_ADDRESS_MAX, cleanPropertyAddress, propertyAddressProblem } from "@/lib/subjectProperty";

describe("which file types are asked for the business profile", () => {
  it("never asks a real-estate file, under either of its names", () => {
    for (const kind of ["real_estate", "real_estate_dscr_v1", " Real_Estate "]) expect(asksBusinessProfile(kind)).toBe(false);
  });

  it("asks every operating-business file, and an unknown type as well", () => {
    for (const kind of ["dealer", "main_street", "mca", "mca_funding", "mca_refinance", "dealer_gatekeeper_v1", "foreclosure_rescue", "", null, undefined]) {
      expect(asksBusinessProfile(kind)).toBe(true);
    }
  });
});

describe("the property address a real-estate file states", () => {
  it("is kept as one line, the way the server keeps it", () => {
    expect(cleanPropertyAddress("  12   Sample\tStreet,\n Tampa, FL 33602 ")).toBe("12 Sample Street, Tampa, FL 33602");
    expect(cleanPropertyAddress("")).toBe("");
    expect(cleanPropertyAddress(null)).toBe("");
    expect(cleanPropertyAddress(undefined)).toBe("");
    expect(cleanPropertyAddress(`9 ${"Long Road ".repeat(60)}`)).toHaveLength(PROPERTY_ADDRESS_MAX);
  });

  it("is required of a completed application, in one plain sentence", () => {
    expect(propertyAddressProblem("12 Sample Street, Tampa, FL 33602")).toBeNull();
    for (const blank of ["", "   ", "\n\t", null, undefined]) {
      expect(propertyAddressProblem(blank)).toBe("Enter the property address. A real estate application starts from the property.");
    }
  });
});
