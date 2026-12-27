import { describe, expect, it } from "vitest";
import { editableOwnerName, isPlaceholderName, needsOwnerName, principalName, validateOwnerField } from "@/lib/ownerFieldValidation";

describe("Personal names", () => {
  it.each([
    "UltraFlex", "UltraFlex applicant", "Example Applicant", "ＡＰＰＬＩＣＡＮＴ", "applicant",
    "Primary borrower", "Owner", "N/A", "First Name", "Loan Applicant", "Solicitante", "Sin apellido", "Sample Applicant", "Sample Owner",
    "John Doe LLC", "Company Inc.", "www.example.test", "a@example.test", "999", "n123", "qwerty", "XXX", "--",
  ])("requires a correction for %s", (value) => {
    expect(isPlaceholderName(value)).toBe(true);
    expect(validateOwnerField("first_name", value).error).toBeTruthy();
  });

  it.each(["Buff", "Testa", "Example", "Élodie", "De la Cruz", "Ng", "毛", "علي", "O’Neil", "J.", "Anne-Marie", "John Doe", "Jane Doe"])("preserves %s", (value) => {
    expect(validateOwnerField("last_name", " " + value + " ")).toEqual({ value, error: null });
  });

  it("recognizes split labels and keeps legitimate first or last names intact", () => {
    const record = { first_name: "UltraFlex", last_name: "applicant", ownership_pct: 100 };
    expect(editableOwnerName(record)).toEqual({ first_name: "", last_name: "" });
    expect(record).toEqual({ first_name: "UltraFlex", last_name: "applicant", ownership_pct: 100 });
    expect(editableOwnerName({ first_name: "Élodie", last_name: "Unknown" })).toEqual({ first_name: "Élodie", last_name: "" });
    expect(needsOwnerName({ first_name: "First", last_name: "Last" })).toBe(true);
    expect(needsOwnerName({ first_name: "Jane", last_name: "Doe" })).toBe(false);
    expect(needsOwnerName({ first_name: "Jordan", last_name: "Sample" })).toBe(false);
    expect(principalName("UltraFlex applicant")).toBe("");
    expect(principalName("Ana María Buff")).toBe("Ana María Buff");
  });
});

describe("owner field validation", () => {
  it("blocks blank required names before a PATCH", () => {
    expect(validateOwnerField("first_name", "  ").error).toBe("First name is required.");
    expect(validateOwnerField("last_name", "").error).toBe("Last name is required.");
  });

  it("accepts only ownership percentages from zero through one hundred", () => {
    expect(validateOwnerField("ownership_pct", "").error).toBeTruthy();
    expect(validateOwnerField("ownership_pct", "-0.01").error).toBeTruthy();
    expect(validateOwnerField("ownership_pct", "100.01").error).toBeTruthy();
    expect(validateOwnerField("ownership_pct", "not-a-number").error).toBeTruthy();
    expect(validateOwnerField("ownership_pct", "20")).toEqual({ value: 20, error: null });
  });

  it("allows a blank optional email but blocks malformed non-empty values", () => {
    expect(validateOwnerField("email", " ")).toEqual({ value: null, error: null });
    expect(validateOwnerField("email", "owner@example.com")).toEqual({ value: "owner@example.com", error: null });
    expect(validateOwnerField("email", "owner@example").error).toBeTruthy();
  });
});
