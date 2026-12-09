import { describe, expect, it } from "vitest";
import {
  buildQuidityApplication, hydrateQuidityDraft, latestQuidityBirthDate,
  quidityCanRetry, quidityPhone, validateQuidityDraft, type QuidityDraft,
} from "../quiditySubmission";

const today = new Date("2026-12-09T17:00:00Z");
function validDraft(): QuidityDraft {
  const draft = hydrateQuidityDraft({
    business: { legal_name: "Synthetic QA LLC", tax_id: "12-3456789", entity_type: "llc", phone: "+1 (201) 555-0100", email: "qa@example.test",
      address: { line1: "100 Example St", city: "Newark", state: "NJ", zip: "07102" } },
    contact: { first_name: "Test", last_name: "O'Example-Smith", phone: "(201) 555-0101" },
    loan: { amount_requested: 25000, annual_revenue: 120000, purpose: "expansion" },
    owners: [{ first_name: "Test", last_name: "Example", ownership_percentage: 100, date_of_birth: "1985-01-02", email: "owner@example.test", phone: "201-555-0101",
      home_address: { line1: "100 Sample Ave", city: "Newark", state: "NJ", zip: "07102-1234" } }],
  });
  // The guarded GET intentionally does not return stored SSNs.
  draft.owners[0].ssn = "123-45-6789";
  return draft;
}

describe("manual Quidity application validation", () => {
  it("accepts complete US applications and normalizes common phone and ID formatting", () => {
    const draft = validDraft();
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    const sent = buildQuidityApplication(draft);
    expect(sent.business.tax_id).toBe("123456789");
    expect(sent.business.phone).toBe("2015550100");
    expect(sent.contact.phone).toBe("2015550101");
    expect(sent.owners[0].ssn).toBe("123456789");
    expect(sent.loan.amount_requested).toBe(25000);
    expect(sent.loan.annual_revenue).toBe(120000);
    expect(sent.business).not.toHaveProperty("start_year");
    expect(sent).not.toHaveProperty("external_reference_id");
    expect(sent).not.toHaveProperty("product");
  });
  it("requires owners to represent 50–100% and rejects missing ownership rather than inventing it", () => {
    const draft = validDraft();
    draft.owners[0].ownership_percentage = "";
    expect(validateQuidityDraft(draft, today)).toContain("Combined owner ownership must total 50%–100%.");
    draft.owners[0].ownership_percentage = "49";
    expect(validateQuidityDraft(draft, today)).toContain("Combined owner ownership must total 50%–100%.");
    draft.owners[0].ownership_percentage = "50";
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners.push({ ...draft.owners[0], ownership_percentage: "51" });
    expect(validateQuidityDraft(draft, today)).toContain("Combined owner ownership must total 50%–100%.");
  });
  it("accepts exact percentage totals despite float rounding and rejects duplicate owner identities", () => {
    const draft = validDraft();
    const owner = draft.owners[0];
    draft.owners = ["0.01", "65.4", "34.59"].map((ownership_percentage, index) => ({ ...owner, ownership_percentage, ssn: ["111223333", "222334444", "333445555"][index] }));
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners[2].ssn = draft.owners[0].ssn;
    expect(validateQuidityDraft(draft, today)).toContain("Owner 3: each owner must be listed only once.");
  });

  it("validates actual birth dates and the eighteenth birthday", () => {
    const draft = validDraft();
    draft.owners[0].date_of_birth = "2008-12-09";
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners[0].date_of_birth = "2008-12-10";
    expect(validateQuidityDraft(draft, today).some(error => error.includes("aged 18"))).toBe(true);
    draft.owners[0].date_of_birth = "2000-02-30";
    expect(validateQuidityDraft(draft, today).some(error => error.includes("valid birth date"))).toBe(true);
    expect(latestQuidityBirthDate(new Date("2024-02-29T12:00:00Z"))).toBe("2006-02-28");
  });
  it("enforces lender limits without converting empty input into valid zeroes", () => {
    const draft = validDraft();
    draft.loan.amount_requested = "5000";
    draft.loan.annual_revenue = "";
    const errors = validateQuidityDraft(draft, today);
    expect(errors).toContain("Requested amount must be $5,001–$250,000.");
    expect(errors).toContain("Annual revenue must be $10,000–$50,000,000.");
    draft.loan.amount_requested = "250000.01";
    expect(validateQuidityDraft(draft, today)).toContain("Requested amount must be $5,001–$250,000.");
  });
  it("does not accept international numbers or invalid state codes as US details", () => {
    const draft = validDraft();
    draft.business.phone = "+44 20 7946 0123";
    draft.business.address.state = "ZZ";
    expect(validateQuidityDraft(draft, today)).toContain("Enter a ten-digit US business phone.");
    expect(validateQuidityDraft(draft, today)).toContain("Business address: choose a valid US state or territory code.");
    expect(quidityPhone("+1 (201) 555-0101")).toBe("2015550101");
  });
  it("does not hydrate a stored SSN into the browser or leak sensitive values into validation messages", () => {
    const draft = hydrateQuidityDraft({ owners: [{ ssn: "private-server-secret" }] });
    expect(draft.owners[0].ssn).toBe("");
    draft.owners[0].ssn = "sensitive-test-sentinel";
    expect(validateQuidityDraft(draft, today).join(" ")).not.toContain("sensitive-test-sentinel");
  });
  it("treats accepted references as received and never offers them as a retry", () => {
    const submission = { id: "test", status: "retry_pending", reference_id: null } as Parameters<typeof quidityCanRetry>[0];
    expect(quidityCanRetry(submission)).toBe(true);
    expect(quidityCanRetry({ ...submission!, reference_id: "QDS-EXAMPLE" })).toBe(false);
    expect(quidityCanRetry(null)).toBe(false);
  });
});
