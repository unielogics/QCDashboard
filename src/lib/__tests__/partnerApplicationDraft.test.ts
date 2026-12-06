import { describe, expect, it } from "vitest";
import { changedDraftFields, draftApplicationProblem, draftClientProblem, draftFileProblem, rebaseDraftFields, type PartnerDraftFields } from "../partnerApplicationDraft";
const fields: PartnerDraftFields = { variant: "main_street", program_key: "working_capital", full_name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148", business_name: "Morgan Services LLC", loan_purpose: "Inventory and operating capital", requested_amount: 100000, intent: "working_capital", business_street: "12 Main Street", business_city: "Newark", business_state: "NJ", business_zip: "07102", industry: "professional_practice", business_phone: "9735550148", employee_count: "0", business_website: "N/A", business_description: "Professional bookkeeping and business support services" };
describe("partner application review", () => {
  it("requires a real intended client before authorization staging", () => {
    expect(draftClientProblem({ full_name: "Morgan Owner", email: "morgan@example.test", phone: "9735550148" })).toBeNull();
    expect(draftClientProblem({ full_name: "M", email: "morgan@example.test", phone: "9735550148" })).toMatch(/full name/);
    expect(draftClientProblem({ full_name: "Morgan Owner", email: "wrong", phone: "9735550148" })).toMatch(/email/);
    expect(draftClientProblem({ full_name: "Morgan Owner", email: "morgan@example.test", phone: "12" })).toMatch(/phone/);
  });
  it("accepts prepared complete application fields and zero employees without fabricating financing", () => {
    expect(draftApplicationProblem(fields)).toBeNull();
    expect(draftApplicationProblem({ ...fields, requested_amount: null })).toMatch(/financing amount/);
    expect(draftApplicationProblem({ ...fields, requested_amount: 0 })).toMatch(/financing amount/);
    expect(draftApplicationProblem({ ...fields, employee_count: "" })).toMatch(/employees/);
  });
  it("respects canonical non-lending intents while retaining the financial profile requirements", () => {
    expect(draftApplicationProblem({ ...fields, requested_amount: null, intent: "merchant_services" })).toBeNull();
    expect(draftApplicationProblem({ ...fields, requested_amount: null, intent: "business_systems" })).toBeNull();
    expect(draftApplicationProblem({ ...fields, requested_amount: null, intent: "not_sure" })).toMatch(/amount/);
  });
  it("requires the real-estate subject instead of an operating business profile", () => {
    const property: PartnerDraftFields = { variant: "real_estate", program_key: "dscr", business_name: "Morgan Property LLC", loan_purpose: "Refinance rental", requested_amount: 100000, target_property_address: "123 Main Street, Newark, NJ 07102" };
    expect(draftApplicationProblem(property)).toBeNull();
    expect(draftApplicationProblem({ ...property, target_property_address: "" })).toMatch(/address/);
  });
  it("saves only changed fields and never changes the authorization identity", () => {
    expect(changedDraftFields(fields, { ...fields, full_name: "Another person", email: "other@example.test", requested_amount: 125000 })).toEqual({ requested_amount: 125000 });
    expect(changedDraftFields(fields, { ...fields, requested_amount: null })).toEqual({ requested_amount: null });
  });
  it("retains explicit manual edits and flags conflicting later member answers", () => {
    const working = { ...fields, requested_amount: 125000 }, latest = { ...fields, requested_amount: 150000, business_city: "Elizabeth" };
    const result = rebaseDraftFields(fields, working, latest);
    expect(result.fields.requested_amount).toBe(125000); expect(result.fields.business_city).toBe("Elizabeth"); expect(result.conflicts).toEqual(["requested_amount"]);
  });
  it("does not invent a conflict for a source-only revision or already matching answer", () => {
    expect(rebaseDraftFields(fields, { ...fields, requested_amount: 125000 }, { ...fields }).conflicts).toEqual([]);
    expect(rebaseDraftFields(fields, { ...fields, requested_amount: 125000 }, { ...fields, requested_amount: 125000 }).conflicts).toEqual([]);
  });
  it("rejects empty, oversized and unbounded filenames before sending upload initialization", () => {
    expect(draftFileProblem({ name: "packet.zip", type: "application/zip", size: 100 * 1024 * 1024 })).toBeNull();
    expect(draftFileProblem({ name: "empty.pdf", type: "application/pdf", size: 0 })).toMatch(/greater than zero/);
    expect(draftFileProblem({ name: "large.pdf", type: "application/pdf", size: 100 * 1024 * 1024 + 1 })).toMatch(/100 MB/);
    expect(draftFileProblem({ name: "x".repeat(256), type: "text/plain", size: 20 })).toMatch(/filename/);
  });
});
