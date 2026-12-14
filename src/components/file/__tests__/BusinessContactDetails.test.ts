import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BusinessContactDetails, BusinessContactFields, businessContactChanges, businessContactDraft, type BusinessContactValues } from "@/components/file/BusinessContactDetails";

const values: BusinessContactValues = {
  business_street: "123 Main Street, Suite 4", business_city: "Miami", business_state: "FL", business_zip: "33101-1234",
  industry: "professional_practice", business_website: "https://example.com", business_description: "We provide physical therapy services to children.",
};
const draft = (source: BusinessContactValues = values) => ({ ...businessContactDraft(source), business_website: source.business_website || (source.business_website_none ? "N/A" : ""), business_description: source.business_description || "" });

describe("business details in the Contact card", () => {
  it("shows a compact full business address, declared industry and a safe website link", () => {
    const html = renderToStaticMarkup(createElement(BusinessContactDetails, { values }));
    expect(html).toContain("123 Main Street, Suite 4, Miami, FL 33101-1234");
    expect(html).toContain("Declared industry");
    expect(html).toContain("Professional and medical practices");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("<details>");
    expect(html).not.toContain("<details open");
    expect(html).toContain("We provide physical therapy services to children.");
    expect(html).not.toContain("confirmed NAICS");
  });

  it("keeps missing legacy answers distinct from an explicit no-website answer", () => {
    const empty = renderToStaticMarkup(createElement(BusinessContactDetails, { values: {} }));
    // Phone, employees, address, industry and website: the card gained the first two after this test was written.
    for (const label of ["Business phone", "Number of employees", "Business address", "Declared industry"]) expect(empty).toContain(label);
    expect(empty.match(/Not provided/g)).toHaveLength(5);
    const none = renderToStaticMarkup(createElement(BusinessContactDetails, { values: { business_website_none: true } }));
    expect(none).toContain("None (N/A)");
    expect(none).not.toContain("href=");
  });

  it("shows a real-estate file only the business answers it holds, never a row of blanks", () => {
    // A real-estate file is about a property and is never asked these questions.
    expect(renderToStaticMarkup(createElement(BusinessContactDetails, { values: {}, hideEmpty: true }))).toBe("");
    const some = renderToStaticMarkup(createElement(BusinessContactDetails, { values: { business_phone: "+12025550123", business_city: "Tampa", business_state: "FL" }, hideEmpty: true }));
    expect(some).toContain("Business phone");
    expect(some).toContain("Tampa, FL");
    for (const label of ["Number of employees", "Declared industry", "Website", "Not provided"]) expect(some).not.toContain(label);
    // An explicit "no website" and a count of zero are answers, not blanks.
    const answered = renderToStaticMarkup(createElement(BusinessContactDetails, { values: { business_website_none: true, employee_count: 0 }, hideEmpty: true }));
    expect(answered).toContain("None (N/A)");
    expect(answered).toContain("Number of employees");
    // An older file keeps what it was given, in full.
    const full = renderToStaticMarkup(createElement(BusinessContactDetails, { values, hideEmpty: true }));
    for (const text of ["123 Main Street, Suite 4, Miami, FL 33101-1234", "Professional and medical practices", 'href="https://example.com"', "<details>"]) expect(full).toContain(text);
  });

  it("does not turn an unsafe historical website into an executable link", () => {
    const html = renderToStaticMarkup(createElement(BusinessContactDetails, { values: { business_website: "javascript:alert(1)", industry: "<script>legacy</script>" } }));
    expect(html).not.toContain("href=");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;legacy&lt;/script&gt;");
  });

  it("uses the existing editable form fields and preserves an unfamiliar legacy industry until changed", () => {
    const html = renderToStaticMarkup(createElement(BusinessContactFields, { value: { ...businessContactDraft(values), industry: "legacy_sector" }, onChange: () => {} }));
    for (const label of ["Business street address", "Business city", "Business state", "Business ZIP code", "Declared industry"]) expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('value="legacy_sector" selected');
    expect(html).toContain("legacy_sector (existing value)");
    expect(html).toContain("Review its NAICS separately in Classification");
  });
});

describe("contact business-field changes", () => {
  it("does not assert missing or invalid historical business answers during an unrelated contact edit", () => {
    const original = { business_website: "old unverified address", business_description: "old", business_state: "fl", industry: "legacy_sector" };
    expect(businessContactChanges(draft(original), original)).toEqual({ changes: {}, problem: null });
    const untouched = { ...draft({}), business_name: "" };
    expect(businessContactChanges(untouched, {})).toEqual({ changes: {}, problem: null });
    const empty = draft({});
    expect(businessContactChanges({ ...empty, business_city: "Miami" }, {})).toEqual({ changes: { business_city: "Miami" }, problem: null });
  });

  it("patches only changed values and leaves the reviewed classification untouched", () => {
    const original = { ...values, naics_code: "621340", classification_revision: 3 };
    const result = businessContactChanges({ ...draft(original), business_state: " ca ", industry: "manufacturing" }, original);
    expect(result).toEqual({ changes: { business_state: "CA", industry: "manufacturing" }, problem: null });
    expect(result.changes).not.toHaveProperty("naics_code");
    expect(original.naics_code).toBe("621340");
    expect(original.classification_revision).toBe(3);
  });

  it("rejects a newly invalid ZIP or industry without substituting another industry", () => {
    expect(businessContactChanges({ ...draft(), business_zip: "abc" }, values).problem).toBeTruthy();
    const industry = businessContactChanges({ ...draft(), industry: "unrecognized_new_sector" }, values);
    expect(industry.problem).toBeTruthy();
    expect(industry.changes).toEqual({});
  });

  it("supports deliberate clearing and explicit N/A without requiring other legacy fields", () => {
    expect(businessContactChanges({ ...draft(), business_street: "", industry: "" }, values)).toEqual({ changes: { business_street: "", industry: "" }, problem: null });
    expect(businessContactChanges({ ...draft(), business_name: "" }, { ...values, business_name: "Existing LLC" }))
      .toEqual({ changes: { business_name: null }, problem: null });
    const original = { business_description: "old" };
    expect(businessContactChanges({ ...draft(original), business_website: "N/A" }, original)).toEqual({ changes: { business_website: "N/A" }, problem: null });
    const none = { business_website_none: true };
    expect(businessContactChanges(draft(none), none)).toEqual({ changes: {}, problem: null });
  });
});
