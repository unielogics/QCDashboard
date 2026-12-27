import { describe, expect, it } from "vitest";
import {
  buildQuidityApplication, ensureQuidityOwnerRows, hydrateQuidityDraft, latestQuidityBirthDate,
  mergeQuidityPrefill, ownershipTotal, quidityCanRetry, quidityChangedPaths, quidityOwnerUpdate,
  quidityPhone, quidityVendorBlockers, quidityOwnerRefreshConflict, quidityOwnerRosterComplete, validateQuidityDraft, type QuidityDraft,
} from "../quiditySubmission";

const today = new Date("2026-12-09T17:00:00Z");
function validDraft(): QuidityDraft {
  const draft = hydrateQuidityDraft({
    business: { legal_name: "Synthetic QA LLC", tax_id: "12-3456789", entity_type: "llc", phone: "+1 (201) 555-0100", email: "qa@example.test",
      address: { line1: "100 Example St", city: "Newark", state: "NJ", zip: "07102" } },
    contact: { first_name: "Alice", last_name: "O'Example-Smith", phone: "(201) 555-0101" },
    loan: { amount_requested: 25000, annual_revenue: 120000, purpose: "expansion" },
    owners: [{ first_name: "Alice", last_name: "Example", ownership_percentage: 100, date_of_birth: "1985-01-02", email: "owner@example.test", phone: "201-555-0101",
      home_address: { line1: "100 Sample Ave", city: "Newark", state: "NJ", zip: "07102-1234" } }],
  });
  draft.owners[0].ssn = "123-45-6789";
  return draft;
}
describe("Quidity application capture and source reuse", () => {
  it("withholds labels and saved identity references on legacy drafts while preserving owner facts", () => {
    const draft = validDraft();
    const legacy = hydrateQuidityDraft({ ...draft, sole_twenty_percent_owner: undefined,
      contact: { ...draft.contact, first_name: "UltraFlex", last_name: "Applicant" },
      owners: [{ ...draft.owners[0], first_name: "Ana", last_name: "Solicitante", owner_id: "owner-a", ssn_on_file: true, ssn_last_four: "9876", ssn_ref: "old", credit_collection: { label: "Report", tone: "success" } }],
    });
    expect(legacy.contact).toEqual({ first_name: "", last_name: "", phone: draft.contact.phone });
    expect(legacy.owners[0]).toMatchObject({ owner_id: "owner-a", first_name: "Ana", last_name: "", ownership_percentage: "100", email: draft.owners[0].email,
      ssn: "", ssn_on_file: false, ssn_ref: null, ssn_last_four: null, ssn_needs_entry: true, credit_collection: null });
    expect(legacy.sole_twenty_percent_owner).toBeNull();
    expect(quidityOwnerRosterComplete(legacy.owners)).toBe(false);
    expect(buildQuidityApplication(legacy).owners[0]).not.toHaveProperty("ssn_ref");
  });
  it("rejects placeholder edits and accepts legitimate personal names", () => {
    const draft = validDraft();
    draft.contact.first_name = "UltraFlex";
    draft.owners[0].last_name = "applicant";
    const errors = validateQuidityDraft(draft, today);
    expect(errors.some(error => error.includes("contact"))).toBe(true);
    expect(errors.some(error => error.includes("Owner 1") && error.includes("last name"))).toBe(true);
    draft.contact.first_name = "Jordan";
    draft.owners[0].last_name = "Sample";
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    expect(quidityOwnerRosterComplete(draft.owners)).toBe(true);
  });
  it("does not import a reference for another identity when an edited name survives refresh", () => {
    const baseline = validDraft();
    baseline.owners[0] = { ...baseline.owners[0], owner_id: "stable", ssn: "" };
    const current = { ...baseline, owners: [quidityOwnerUpdate(baseline.owners[0], {first_name:"Harriet"})] };
    const incoming = hydrateQuidityDraft({ ...baseline, owners: [{ ...baseline.owners[0], ssn_ref: "other-reference", ssn_on_file: true, ssn_last_four: "9999" }] });
    const merged = mergeQuidityPrefill(current, incoming, new Set(["owners.0.first_name"]), baseline);
    expect(merged.owners[0]).toMatchObject({ first_name: "Harriet", ssn_ref: null, ssn_last_four: null, ssn_on_file: false });
    expect(quidityOwnerUpdate(incoming.owners[0], { owner_id:"replacement" }).ssn_ref).toBeNull();
    expect(quidityOwnerRefreshConflict(baseline, current, new Set(["owners.0.phone"]))).toBe(true);
  });
  it("avoids name-only identifier matches for a legacy row without an owner ID", () => {
    const draft = validDraft();
    draft.owners[0].ssn = "";
    const incoming = hydrateQuidityDraft({ ...draft, owners: [{ ...draft.owners[0], email: "different@example.test", ssn_ref: "unrelated-reference" }] });
    expect(mergeQuidityPrefill(draft, incoming, new Set(["owners"])).owners[0].ssn_ref).toBeNull();
  });
  it("normalizes IDs and US phones while keeping internal capture controls distinct", () => {
    const draft = validDraft();
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    const sent = buildQuidityApplication(draft);
    expect(sent.business.tax_id).toBe("123456789");
    expect(sent.business.phone).toBe("2015550100");
    expect(sent.contact.phone).toBe("2015550101");
    expect(sent.owners[0]).toHaveProperty("ssn", "123456789");
    expect(sent.sole_twenty_percent_owner).toBe(true);
    expect(sent).not.toHaveProperty("external_reference_id");
    expect(sent).not.toHaveProperty("product");
  });
  it("requires exactly 100%, including named minority owners", () => {
    const draft = validDraft();
    draft.owners[0].ownership_percentage = "80";
    expect(validateQuidityDraft(draft, today)).toContain("Combined owner ownership must total exactly 100%.");
    draft.owners.push({ ...draft.owners[0], first_name: "Minority", ownership_percentage: "20", ssn: "", date_of_birth: "" });
    draft.sole_twenty_percent_owner = false;
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners[0].ownership_percentage = "90";
    draft.owners[1].ownership_percentage = "10";
    draft.sole_twenty_percent_owner = true;
    expect(validateQuidityDraft(draft, today)).toEqual([]);
  });
  it("allows only primary identity at capture and honestly identifies vendor completion blockers", () => {
    const draft = validDraft();
    draft.owners[0].ownership_percentage = "50";
    draft.owners.push({ ...draft.owners[0], first_name: "Second", ssn: "", date_of_birth: "" });
    draft.sole_twenty_percent_owner = false;
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    const sent = buildQuidityApplication(draft);
    expect(sent.owners[1]).not.toHaveProperty("ssn");
    expect(sent.owners[1]).not.toHaveProperty("date_of_birth");
    expect(quidityVendorBlockers(draft)).toHaveLength(1);
  });
  it("supports 25 owners internally without dropping any from the capture", () => {
    const draft = validDraft(), owner = draft.owners[0];
    draft.owners = Array.from({ length: 25 }, (_, index) => ({ ...owner, first_name: `Alex ${String.fromCharCode(65 + index)}.`, ownership_percentage: "4", ssn: index ? "" : owner.ssn, date_of_birth: index ? "" : owner.date_of_birth }));
    draft.sole_twenty_percent_owner = false;
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    expect(buildQuidityApplication(draft).owners).toHaveLength(25);
    expect(quidityVendorBlockers(draft)[0]).toContain("up to three owners");
  });
  it("validates the sole 20% answer without assuming the primary owner has a minimum share", () => {
    const draft = validDraft();
    draft.owners[0].ownership_percentage = "5";
    draft.owners.push({ ...draft.owners[0], first_name: "Second", ownership_percentage: "95", ssn: "", date_of_birth: "" });
    draft.sole_twenty_percent_owner = false;
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.sole_twenty_percent_owner = true;
    expect(validateQuidityDraft(draft, today).some(error => error.includes("must match"))).toBe(true);
  });
  it("creates a new row immediately for No or unallocated minority ownership", () => {
    const draft = validDraft();
    expect(ensureQuidityOwnerRows({ ...draft, sole_twenty_percent_owner: false }).owners).toHaveLength(2);
    draft.owners[0].ownership_percentage = "80";
    expect(ensureQuidityOwnerRows(draft).owners).toHaveLength(2);
    expect(ensureQuidityOwnerRows(draft).owners[1].first_name).toBe("");
  });
  it("uses a protected saved SSN reference instead of revealing or retyping the full value", () => {
    const draft = validDraft();
    const saved = hydrateQuidityDraft({ ...draft, owners: [{ ...draft.owners[0], ssn: "never-return-this-plaintext", ssn_on_file: true, ssn_ref: "opaque-reference", ssn_last_four: "6789", ssn_needs_entry: false }] });
    expect(saved.owners[0].ssn).toBe("");
    expect(saved.owners[0].ssn_last_four).toBe("6789");
    expect(validateQuidityDraft(saved, today)).toEqual([]);
    expect(buildQuidityApplication(saved).owners[0]).toHaveProperty("ssn_ref", "opaque-reference");
    expect(buildQuidityApplication(saved).owners[0]).not.toHaveProperty("ssn");
    expect(buildQuidityApplication(saved).owners[0]).not.toHaveProperty("ssn_last_four");
  });
  it("clears saved identity association when an owner name changes", () => {
    const owner = { ...validDraft().owners[0], ssn_ref: "opaque-reference", ssn_on_file: true };
    expect(quidityOwnerUpdate(owner, { first_name: "Different" }).ssn_ref).toBe(null);
    expect(quidityOwnerUpdate({ ...owner, credit_collection: { label: "Credit activity recorded", tone: "info" } }, { first_name: "Different" }).credit_collection).toBe(null);
    expect(quidityOwnerUpdate(owner, { ownership_percentage: "80" }).ssn_ref).toBe("opaque-reference");
  });
  it("refreshes document-derived values while preserving intentional edits and clears", () => {
    const before = validDraft(), incoming = validDraft();
    incoming.business.legal_name = "New Document LLC"; incoming.business.phone = "2015550199";
    const edited = { ...before, business: { ...before.business, legal_name: "", email: "edited@example.test" } };
    const dirty = new Set(quidityChangedPaths(before, edited));
    const merged = mergeQuidityPrefill(edited, incoming, dirty);
    expect(merged.business.legal_name).toBe("");
    expect(merged.business.email).toBe("edited@example.test");
    expect(merged.business.phone).toBe("2015550199");
  });
  it("renews opaque references for the same named owner without undoing an explicit replacement", () => {
    const current = validDraft(), incoming = validDraft();
    current.owners[0].ssn = ""; current.owners[0].ssn_ref = "old";
    incoming.owners[0].ssn = ""; incoming.owners[0].ssn_ref = "fresh"; incoming.owners[0].ssn_on_file = true;
    expect(mergeQuidityPrefill(current, incoming, new Set(["owners"])).owners[0].ssn_ref).toBe("fresh");
    current.owners[0].ssn_ref = null;
    expect(mergeQuidityPrefill(current, incoming, new Set(["owners.0.ssn_ref"])).owners[0].ssn_ref).toBe(null);
  });
  it("handles exact percentage totals despite floating point and rejects duplicate entered SSNs", () => {
    const draft = validDraft(), owner = draft.owners[0];
    draft.owners = ["0.01", "65.4", "34.59"].map((ownership_percentage, index) => ({ ...owner, ownership_percentage, ssn: ["111223333", "222334444", "333445555"][index] }));
    draft.sole_twenty_percent_owner = false;
    expect(ownershipTotal(draft.owners)).toBe(100);
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners[2].ssn = draft.owners[0].ssn;
    expect(validateQuidityDraft(draft, today)).toContain("Owner 3: each owner must be listed only once.");
  });
  it("validates the primary owner's real date and eighteenth birthday", () => {
    const draft = validDraft();
    draft.owners[0].date_of_birth = "2008-12-09";
    expect(validateQuidityDraft(draft, today)).toEqual([]);
    draft.owners[0].date_of_birth = "2008-12-10";
    expect(validateQuidityDraft(draft, today).some(error => error.includes("aged 18"))).toBe(true);
    draft.owners[0].date_of_birth = "2000-02-30";
    expect(validateQuidityDraft(draft, today).some(error => error.includes("valid birth date"))).toBe(true);
    expect(latestQuidityBirthDate(new Date("2024-02-29T12:00:00Z"))).toBe("2006-02-28");
  });
  it("enforces lender amounts, US details and safe validation messages", () => {
    const draft = validDraft();
    draft.loan.amount_requested = "250000.01"; draft.loan.annual_revenue = "";
    draft.business.phone = "+44 20 7946 0123"; draft.business.address.state = "ZZ";
    draft.owners[0].ssn = "sensitive-test-sentinel";
    const errors = validateQuidityDraft(draft, today);
    expect(errors).toContain("Requested amount must be $5,001–$250,000.");
    expect(errors).toContain("Annual revenue must be $10,000–$50,000,000.");
    expect(errors).toContain("Enter a ten-digit US business phone.");
    expect(errors.join(" ")).not.toContain("sensitive-test-sentinel");
    expect(quidityPhone("+1 (201) 555-0101")).toBe("2015550101");
  });
  it("never offers an accepted or pending-completion application as an immutable retry", () => {
    const submission = { id: "test", status: "retry_pending", reference_id: null } as Parameters<typeof quidityCanRetry>[0];
    expect(quidityCanRetry(submission)).toBe(true);
    expect(quidityCanRetry({ ...submission!, reference_id: "QDS-EXAMPLE" })).toBe(false);
    expect(quidityCanRetry({ ...submission!, status: "pending_completion" })).toBe(false);
  });

  it("preserves edited rows instead of mapping Alice's contact edits onto a replacement owner", () => {
    const baseline = validDraft(), edited = validDraft(), incoming = validDraft();
    baseline.owners[0].owner_id = "alice"; edited.owners[0].owner_id = "alice";
    edited.owners[0].email = "alice-edited@example.test";
    incoming.owners[0] = { ...incoming.owners[0], owner_id: "bob", first_name: "Bob", email: "bob@example.test", ssn_ref: "bob-reference" };
    const dirty = new Set(["owners.0.email"]);
    expect(quidityOwnerRefreshConflict(baseline, incoming, dirty)).toBe(true);
    const merged = mergeQuidityPrefill(edited, incoming, dirty, baseline);
    expect(merged.owners[0].first_name).toBe("Alice");
    expect(merged.owners[0].email).toBe("alice-edited@example.test");
    expect(merged.owners[0].ssn_ref).not.toBe("bob-reference");
  });
  it("detects canonical reordering and same-named recreated owners using stable identities", () => {
    const baseline = validDraft();
    baseline.owners = [{ ...baseline.owners[0], owner_id: "first" }, { ...baseline.owners[0], owner_id: "second", first_name: "Second" }];
    const incoming = { ...baseline, owners: [...baseline.owners].reverse() };
    expect(quidityOwnerRefreshConflict(baseline, incoming, new Set(["owners.0.phone"]))).toBe(true);
    const recreated = { ...baseline, owners: [{ ...baseline.owners[0], owner_id: "recreated", ssn_ref: "new-person-reference" }, baseline.owners[1]] };
    const merged = mergeQuidityPrefill(baseline, recreated, new Set(["owners.0.email"]), baseline);
    expect(merged.owners[0].owner_id).toBe("first");
    expect(merged.owners[0].ssn_ref).not.toBe("new-person-reference");
  });

});
