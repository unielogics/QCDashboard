import { describe, expect, it } from "vitest";
import type { ClientAccessDetail } from "@/lib/types";
import { customerAccessDraft } from "../customerAccessDraft";

const detail = () => ({ subject: { user_id: "customer", account_status: "active", account_types: ["funding", "audit"] },
  loan_facility_ids: ["other"], available_loan_facilities: [{ id: "this" }, { id: "other" }],
} as ClientAccessDetail);
const context = { facilityId: "this", label: "This loan", intent: "grant" as const };

describe("servicing access drafts", () => {
  it("adds only the selected loan and Loans product while retaining other selections", () => {
    const original = detail();
    expect(customerAccessDraft(original, context)).toEqual({ products: ["funding", "audit", "loans"], loans: ["other", "this"] });
    expect(original.loan_facility_ids).toEqual(["other"]);
    expect(original.subject.account_types).toEqual(["funding", "audit"]);
  });
  it("revokes only this facility, including the last loan, without removing product rights", () => {
    const initial = detail(); initial.subject.account_types.push("loans"); initial.loan_facility_ids = ["other", "this"];
    expect(customerAccessDraft(initial, { ...context, intent: "revoke" })).toEqual({ products: ["funding", "audit", "loans"], loans: ["other"] });
    initial.loan_facility_ids = ["this"];
    expect(customerAccessDraft(initial, { ...context, intent: "revoke" }).loans).toEqual([]);
  });
  it("does not seed changes for suspended accounts, missing ownership or manage-only requests", () => {
    for (const mode of ["suspended", "missing", "manage"]) {
      const initial = detail();
      if (mode === "suspended") initial.subject.account_status = "suspended";
      if (mode === "missing") initial.available_loan_facilities = [];
      expect(customerAccessDraft(initial, { ...context, intent: mode === "manage" ? "manage" : "grant" }))
        .toEqual({ products: ["funding", "audit"], loans: ["other"] });
    }
  });
});
