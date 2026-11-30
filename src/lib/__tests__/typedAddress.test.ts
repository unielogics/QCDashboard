import { describe, expect, it } from "vitest";
import { lacksHouseNumber, partsFromTypedLine, streetEdit } from "@/lib/typedAddress";

// Made-up addresses throughout.

describe("lacksHouseNumber", () => {
  it("marks an address whose only digits are its ZIP code", () => {
    expect(lacksHouseNumber("Sample Street, Tampa, FL 33602, United States of America")).toBe(true);
    expect(lacksHouseNumber("Sample Street, Tampa, FL 33602")).toBe(true);
    expect(lacksHouseNumber("Sample Street Tampa FL 33602-1234")).toBe(true);
    expect(lacksHouseNumber("Sample Street, Tampa, FL, USA")).toBe(true);
    expect(lacksHouseNumber("Tampa, FL")).toBe(true);
  });

  it("leaves an address with a house number alone", () => {
    expect(lacksHouseNumber("12 Sample Street, Tampa, FL 33602, United States of America")).toBe(false);
    expect(lacksHouseNumber("12A Sample Street")).toBe(false);
    expect(lacksHouseNumber("Sample Tower, 12 Sample Street, Tampa, FL 33602")).toBe(false);
  });

  it("is slow to mark: any other digit or a spelled-out number counts as a number", () => {
    expect(lacksHouseNumber("One Sample Plaza, Tampa, FL 33602")).toBe(false);
    expect(lacksHouseNumber("5th Avenue, Tampa, FL 33602")).toBe(false);
    expect(lacksHouseNumber("Lot 4 Sample Road, Tampa, FL")).toBe(false);
  });

  it("says nothing about an address that is not there", () => {
    expect(lacksHouseNumber("")).toBe(false);
    expect(lacksHouseNumber("   ")).toBe(false);
    expect(lacksHouseNumber(null)).toBe(false);
    expect(lacksHouseNumber(undefined)).toBe(false);
    expect(lacksHouseNumber("33602")).toBe(false);
  });
});

describe("partsFromTypedLine", () => {
  it("splits a line whose commas mark the parts and whose end names a city and a state", () => {
    const parts = { street: "12 Sample Street", city: "Tampa", state: "FL", zip: "33602" };
    expect(partsFromTypedLine("12 Sample Street, Tampa, FL 33602")).toEqual(parts);
    expect(partsFromTypedLine("12 Sample Street, Tampa FL 33602")).toEqual(parts);
    expect(partsFromTypedLine("12 Sample Street, Tampa, FL, 33602")).toEqual(parts);
    expect(partsFromTypedLine("  12 Sample Street ,  Tampa , fl   33602, United States of America ")).toEqual(parts);
    expect(partsFromTypedLine("12 Sample Street, Tampa, Florida 33602")).toEqual(parts);
    expect(partsFromTypedLine("12 Sample Street, Tampa, FL")).toEqual({ ...parts, zip: null });
    expect(partsFromTypedLine("12 Sample Street, Tampa, FL 33602-1234, USA")).toEqual({ ...parts, zip: "33602-1234" });
  });

  it("reads a city of several words and a state of several words", () => {
    expect(partsFromTypedLine("12 Sample Street, New York, NY 10001")).toEqual({ street: "12 Sample Street", city: "New York", state: "NY", zip: "10001" });
    expect(partsFromTypedLine("12 Sample Street, New York NY 10001")).toEqual({ street: "12 Sample Street", city: "New York", state: "NY", zip: "10001" });
    expect(partsFromTypedLine("12 Sample Street, Charleston, West Virginia")).toEqual({ street: "12 Sample Street", city: "Charleston", state: "WV", zip: null });
    expect(partsFromTypedLine("12 Sample Street, Charleston West Virginia 25301")).toEqual({ street: "12 Sample Street", city: "Charleston", state: "WV", zip: "25301" });
  });

  it("keeps a unit with the street", () => {
    expect(partsFromTypedLine("12 Sample Street, Apt 4B, Tampa, FL 33602")).toEqual({ street: "12 Sample Street Apt 4B", city: "Tampa", state: "FL", zip: "33602" });
  });

  it("keeps the whole line as the street when the split is not certain", () => {
    const whole = (line: string) => ({ street: line, city: null, state: null, zip: null });
    expect(partsFromTypedLine("12 Sample Street Tampa FL 33602")).toEqual(whole("12 Sample Street Tampa FL 33602"));
    expect(partsFromTypedLine("12 Sample Street, Tampa")).toEqual(whole("12 Sample Street, Tampa"));
    // A state with no city in front is as likely the city of that name.
    expect(partsFromTypedLine("12 Sample Street, Washington")).toEqual(whole("12 Sample Street, Washington"));
    expect(partsFromTypedLine("12 Sample Street, LA 90001")).toEqual(whole("12 Sample Street, LA 90001"));
    expect(partsFromTypedLine("12 Sample Street, 33602")).toEqual(whole("12 Sample Street, 33602"));
    expect(partsFromTypedLine("12 Sample Street, Suite 200")).toEqual(whole("12 Sample Street, Suite 200"));
    expect(partsFromTypedLine("")).toEqual({ street: null, city: null, state: null, zip: null });
  });
});

describe("streetEdit", () => {
  const picked = {
    street: "Sample Street", line2: null, city: "Tampa", state: "FL", zip: "33602",
    full: "Sample Street, Tampa, FL 33602, United States of America",
    latitude: 27.95, longitude: -82.45, provider: "geoapify" as const, provider_place: { place_id: "street-1" },
  };

  it("puts a house number typed in front on the street and keeps the rest, map position included", () => {
    const typed = "12 Sample Street, Tampa, FL 33602, United States of America";
    expect(streetEdit(picked, picked.full, typed)).toEqual({ ...picked, street: "12 Sample Street", full: typed });
  });

  it("does not mind case or spacing in the part that did not change", () => {
    const typed = "12 Sample Street,  tampa, fl 33602, united states of america ";
    expect(streetEdit(picked, picked.full, typed)).toEqual({ ...picked, street: "12 Sample Street", full: typed.trim() });
  });

  it("works on an address held as parts, with no full line", () => {
    const parts = { street: "Sample Street", city: "Tampa", state: "FL", zip: "33602" };
    expect(streetEdit(parts, "Sample Street, Tampa FL 33602", "12 Sample Street, Tampa FL 33602"))
      .toEqual({ ...parts, street: "12 Sample Street", line2: null, full: "12 Sample Street, Tampa FL 33602" });
  });

  it("corrects a number that was already there", () => {
    const numbered = { ...picked, street: "12 Sample Street", full: "12 Sample Street, Tampa, FL 33602" };
    expect(streetEdit(numbered, numbered.full, "14 Sample Street, Tampa, FL 33602")).toMatchObject({ street: "14 Sample Street", latitude: 27.95, provider: "geoapify" });
  });

  it("keeps a unit that is still there and takes a new one as typed", () => {
    const withUnit = { ...picked, street: "12 Sample Street", line2: "Apt 4B", full: "12 Sample Street Apt 4B, Tampa, FL 33602" };
    expect(streetEdit(withUnit, withUnit.full, "14 Sample Street Apt 4B, Tampa, FL 33602")).toMatchObject({ street: "14 Sample Street", line2: "Apt 4B", latitude: 27.95 });
    // A different unit: nothing typed is dropped, and it is no longer the looked-up address.
    expect(streetEdit(withUnit, withUnit.full, "12 Sample Street Apt 7C, Tampa, FL 33602")).toMatchObject({ street: "12 Sample Street Apt 7C", line2: null, latitude: null, provider: "manual" });
  });

  it("drops the map position when the street itself changes", () => {
    expect(streetEdit(picked, picked.full, "12 Example Avenue, Tampa, FL 33602, United States of America"))
      .toMatchObject({ street: "12 Example Avenue", city: "Tampa", latitude: null, longitude: null, provider: "manual", provider_place: null });
  });

  it("treats a numbered street name as the name it is", () => {
    const avenue = { ...picked, street: "5th Avenue", full: "5th Avenue, Tampa, FL 33602" };
    expect(streetEdit(avenue, avenue.full, "100 5th Avenue, Tampa, FL 33602")).toMatchObject({ street: "100 5th Avenue", latitude: 27.95, provider: "geoapify" });
  });

  it("is not an edit when the rest of the line changed, or there is nothing to compare with", () => {
    expect(streetEdit(picked, picked.full, "12 Sample Street, Orlando, FL 32801")).toBeNull();
    expect(streetEdit(picked, picked.full, "12 Sample Street")).toBeNull();
    expect(streetEdit(picked, picked.full, ", Tampa, FL 33602, United States of America")).toBeNull();
    expect(streetEdit({ full: "Sample Street, Tampa, FL 33602" }, "Sample Street, Tampa, FL 33602", "12 Sample Street, Tampa, FL 33602")).toBeNull();
    expect(streetEdit({ street: "Sample Street" }, "Sample Street", "12 Sample Street")).toBeNull();
  });

  it("is not an edit when the line does not begin with the street", () => {
    const tower = { ...picked, street: "12 Sample Street", full: "Sample Tower, 12 Sample Street, Tampa, FL 33602" };
    expect(streetEdit(tower, tower.full, "Sample Towers, 12 Sample Street, Tampa, FL 33602")).toBeNull();
  });
});
