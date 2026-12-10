import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RequestedFundingProgramDetails, type IntakeProgramReview } from "../RequestedFundingProgram";

import { requestedProgramLabel } from "@/lib/requestedProgramLabel";

const review: IntakeProgramReview = {
  intake_id: "fixture",
  requested_funding_program: {
    name: "Test program", program_key: "test_program", requested_amount: 325000,
    minimum_amount: 50000, maximum_amount: 250000, terms_version: 1,
    minimum_term_months: 24, maximum_term_months: 24, amount_status: "outside_published_range",
  },
  small_business_loan_facts: { sic_code: "8021", naics_code: "621210", industry_description: "Dental practice" },
};

describe("the funding request saved at intake", () => {
  it("distinguishes the requested amount from the program limits and shows the staff catalog link", () => {
    const html = renderToStaticMarkup(createElement(RequestedFundingProgramDetails, { review, canOpenCatalog: true }));
    expect(html).toContain("$325,000");
    expect(html).toContain("$50,000 – $250,000");
    expect(html).toContain("24 months");
    expect(html).toContain("Amount outside published range");
    expect(html).toContain("SIC 8021 · NAICS 621210");
    expect(html).toContain("/settings?section=funding_programs&amp;program=test_program");
  });

  it("shows the applicant's saved uses and identifies the primary use", () => {
    const application = {
      ...review,
      small_business_loan_facts: {
        use_of_funds: ["purchase_inventory", "debt_consolidation_refinance"],
        primary_use_of_funds: "debt_consolidation_refinance",
      },
    };
    const html = renderToStaticMarkup(createElement(RequestedFundingProgramDetails, { review: application, canOpenCatalog: false }));
    expect(html).toContain("Use of funds");
    expect(html).toContain("Purchase inventory · Debt consolidation / refinance (primary)");
  });

  it("shows an upper limit without inventing a floor and keeps the catalog link staff-role scoped", () => {
    const updated: IntakeProgramReview = {
      ...review,
      requested_funding_program: {
        ...review.requested_funding_program, minimum_amount: null, maximum_amount: 3000000,
        minimum_term_months: 24, maximum_term_months: 60, amount_status: "within_published_range",
      },
      small_business_loan_facts: {},
    };
    const html = renderToStaticMarkup(createElement(RequestedFundingProgramDetails, { review: updated, canOpenCatalog: false }));
    expect(html).toContain("Up to $3,000,000");
    expect(html).toContain("24 – 60 months");
    expect(html).not.toContain("View current program");
    expect(html).not.toContain("Amount outside published range");
    expect(html).not.toContain("Reported industry codes");
    expect(html).not.toContain("Use of funds");
  });
  it("displays both programs on the same request, flags only the affected offer, and keeps the shared amount once", () => {
    const primary = review.requested_funding_program;
    const additional = { ...primary, program_key: "second_program", name: "Second program", maximum_amount: 500000, amount_status: "within_published_range" as const };
    const html = renderToStaticMarkup(createElement(RequestedFundingProgramDetails, {
      review: { ...review, requested_funding_programs: [primary, additional] }, canOpenCatalog: true,
    }));
    expect(html).toContain("Requested programs (2)");
    expect(html).toContain("Test program · Second program");
    expect(html.match(/Requested at intake/g)).toHaveLength(1);
    expect(html.match(/Amount outside published range/g)).toHaveLength(1);
    expect(html).toContain("program=second_program");
    expect(html).toContain("$500,000");
  });

  it("uses the same selection order across staff and partner file lists and reads legacy records", () => {
    expect(requestedProgramLabel({ requested_program_names: ["EZ", "Fast"], requested_program_name: "EZ" })).toBe("EZ · Fast");
    expect(requestedProgramLabel({ requested_program_names: [], requested_program_name: "EZ" })).toBe("EZ");
    expect(requestedProgramLabel({})).toBe("");
  });
});
