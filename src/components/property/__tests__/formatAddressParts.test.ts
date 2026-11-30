import { describe, expect, it } from "vitest";
import { formatAddressParts } from "@/components/property/GoogleAddressInput";

describe("formatAddressParts", () => {
  it("uses the full line when there is one, house number and all", () => {
    expect(formatAddressParts({ full: " 12 Sample Street, Tampa, FL 33602, United States of America ", street: "12 Sample Street" }))
      .toBe("12 Sample Street, Tampa, FL 33602, United States of America");
  });

  it("builds the line from the parts and keeps the unit with the street", () => {
    expect(formatAddressParts({ street: "12 Sample Street", line2: "Apt 4B", city: "Tampa", state: "FL", zip: "33602" }))
      .toBe("12 Sample Street Apt 4B, Tampa FL 33602");
    expect(formatAddressParts({ street: "12 Sample Street", city: "Tampa", state: "FL", zip: "33602" }))
      .toBe("12 Sample Street, Tampa FL 33602");
    expect(formatAddressParts({ street: " 12 Sample Street ", line2: "  " })).toBe("12 Sample Street");
  });

  it("falls back when there is nothing to show", () => {
    expect(formatAddressParts(null, " Property TBD ")).toBe("Property TBD");
    expect(formatAddressParts({}, "Property TBD")).toBe("Property TBD");
    expect(formatAddressParts(undefined)).toBe("");
  });
});
