import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialTermsReceipt } from "../financials/FinancialTermsHandoff";
import type { TermsOnFile } from "../UnderwritingFlow";
import { requireSameTerms, type CoverageClosing } from "@/hooks/useCoverageClosing";

const terms: TermsOnFile = {
  kind: "application_term_sheet", id: "terms-3", version: 3, status: "current", label: "Term sheet v3",
  amount: 80000, ratePct: 8, termMonths: 24, structureLabel: "Amortizing", interestOnlyMonths: 0,
  paymentMonthly: null, paymentAmount: 815, paymentLabel: "Payment · weekly", coverageAfter: null,
  recordedAt: null, sentToClient: false,
};
const record: CoverageClosing = {
  profile_id: "profile-1", kind: terms.kind, term_sheet_id: terms.id, term_sheet_version: terms.version,
  status: "awaiting_decision", revision: 0, as_of: "2026-12-01", accepted_on: null, closing_date: null,
  first_payment_date: null, loan_principal: null, creditor_name: null, servicing_loan_id: null,
  payoffs: [{ debt_id: "old-debt", lender: "Example creditor", amount: "12500.50" }],
  blockers: [], funding_blockers: [],
};
const render = (changes: Partial<CoverageClosing> = {}, dirty = false) => renderToStaticMarkup(createElement(FinancialTermsReceipt, {
  intakeId: "file-1", terms, record: { ...record, ...changes }, dirty, onOpenStep: () => {},
}));

describe("the saved closing record on Financials", () => {
  it("keeps the stated payment cadence and labels proposed payoffs separately from funded debt", () => {
    const html = render({}, true);
    expect(html).toContain("Debts selected for payoff");
    expect(html).toContain("Example creditor");
    expect(html).toContain("$12,500.50");
    expect(html).toContain("Payment · weekly");
    expect(html).not.toContain("Monthly debt service");
    expect(html).toContain("unsaved changes");
    expect(html).not.toContain("Open loan and payments");
  });
  it("opens the recorded funded debt and servicing loan even if their IDs differ from the profile", () => {
    const html = render({ status: "closed", loan_principal: "80000.00", servicing_loan_id: "facility-9", debt_id: "posted-row",
      accepted_on: "2026-11-17", closing_date: "2026-11-20", first_payment_date: "2026-12-18" });
    expect(html).toContain("/loans/servicing/facility-9");
    expect(html).toContain("debtId=posted-row");
    expect(html).toContain("Debts paid at closing");
    expect(html).toContain("First payment due");
  });
  it("uses the full schedule when a prior closing has no direct debt identifier", () => {
    const html = render({ status: "closed", servicing_loan_id: "facility-9" });
    expect(html).toContain("View business debt schedule");
    expect(html).not.toContain("debtId=");
  });
  it("does not present closing or loan servicing as available for a declined version", () => {
    const html = render({ status: "declined" });
    expect(html).toContain("Review declined terms");
    expect(html).not.toContain("Review closing");
    expect(html).not.toContain("Open loan and payments");
  });
  it("rejects a closing read for another file, term sheet kind, identifier or version", () => {
    const expected = { profileId: "profile-1", kind: terms.kind, termSheetId: terms.id, version: 3 };
    expect(requireSameTerms(record, expected)).toBe(record);
    for (const mismatch of [{ profileId: "other" }, { kind: "production_term_sheet" as const }, { termSheetId: "other" }, { version: 4 }]) {
      expect(() => requireSameTerms(record, { ...expected, ...mismatch })).toThrow("version changed");
    }
  });
});
