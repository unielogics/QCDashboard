import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FinancingRecord, LoanDecision } from "@/lib/financingPlan";
import { newFinancingLoan } from "@/lib/financingModel";
import { projectFinancing } from "@/lib/financingProjection";
import { decisionSteps, initialDecision, nextDecisionLabel, nextDecisionStep, reviewDecision } from "@/lib/loanApprovals";
import { LoanApprovals } from "../LoanApprovals";

vi.mock("../LoanHistory", () => ({ LoanHistory: () => null }));

vi.mock("@/components/ds/PageActionMenu", () => ({ PageActionMenu: ({ label }: { label: string }) => label }));

function fixture(): FinancingRecord {
  const a = { ...newFinancingLoan(60_000), name: "Bridge", included: true };
  const b = { ...newFinancingLoan(180_000), name: "Refinance", start_month: 7, included: true, takeout_id: a.id };
  return {
    revision: 11, profile_id: "business", updated_at: null,
    plan: { loans: [a, b], basis: "working", income_override: null, override_note: "", funding_date: null, add_backs: [] },
    versions: { [a.id]: 3, [b.id]: 1 },
    decisions: { [a.id]: { ...initialDecision, desk: "approved", lender: "submitted" } },
  };
}

describe("tracking loan decisions", () => {
  it("advances different loans in one file from separate saved steps and versions", () => {
    const file = fixture();
    const [a, b] = file.plan!.loans;
    const updates = [a, b].map(loan => reviewDecision(file, loan.id, file.decisions[loan.id] ?? initialDecision, "next").update);
    expect(updates).toMatchObject([
      { loan_id: a.id, version: 3, decision: { desk: "approved", lender: "approved" } },
      { loan_id: b.id, version: 1, decision: { desk: "approved", lender: "pending" } },
    ]);
    expect(file.decisions[a.id].lender).toBe("submitted");
    expect(file.decisions[b.id]).toBeUndefined();
    expect(reviewDecision(file, "removed", initialDecision, "next").update).toBeUndefined();
  });

  it("does not silently advance declined loans or loans with open conditions", () => {
    const loan: LoanDecision = { ...initialDecision, desk: "approved", lender: "conditional", conditions: [{ label: "Payoff letter", cleared: false }] };
    expect(nextDecisionStep(loan, true)).toBeNull();
    expect(nextDecisionLabel(loan, true)).toBe("Clear 1 condition");
    expect(decisionSteps(loan, true)).not.toContain("approved");
    expect(nextDecisionStep({ ...loan, conditions: [{ label: "Payoff letter", cleared: true }] }, true)).toBe("approved");
    expect(nextDecisionStep({ ...loan, lender: "declined" }, true)).toBeNull();
    expect(nextDecisionStep({ ...loan, lender: "approved", conditions: [] }, false)).toBeNull();
    expect(nextDecisionStep({ ...loan, lender: "approved", conditions: [] }, true)).toBe("sent");
  });

  it("requires a client answer, closing date and evidence before funding, then locks the entry", () => {
    const file = fixture();
    const id = file.plan!.loans[0].id;
    const loan: LoanDecision = { ...initialDecision, desk: "approved", lender: "approved", client: "sent" };
    expect(reviewDecision(file, id, loan, "funded").update).toBeUndefined();
    expect(nextDecisionStep(loan, true)).toBe("accepted");
    const accepted: LoanDecision = { ...loan, client: "accepted" };
    expect(reviewDecision(file, id, accepted, "scheduled").issue).toMatch(/closing date/);
    const closing: LoanDecision = { ...accepted, closing: "scheduled", closing_date: "2020-03-12" };
    expect(reviewDecision(file, id, closing, "funded").issue).toMatch(/note/);
    expect(reviewDecision(file, id, { ...closing, closing_date: "2999-04-02", note: "Confirmation" }, "funded").issue).toMatch(/future/);
    const result = reviewDecision(file, id, { ...closing, note: "Confirmation" }, "funded");
    expect(result.issue).toBeNull();
    file.decisions[id] = result.update!.decision;
    expect(reviewDecision(file, id, file.decisions[id], "details").update).toBeUndefined();
  });

  it("shows each version and saved lender status, with edits disabled on an unsaved plan", () => {
    const file = fixture();
    const html = renderToStaticMarkup(createElement(LoanApprovals, {
      projection: projectFinancing(file.plan!, [], 5000, 180000, 125000),
      plan: file.plan!, record: file, selectedId: file.plan!.loans[1].id, onSelect: vi.fn(), onEdit: vi.fn(),
      dirty: true, canEdit: true, canApprove: true, onSave: vi.fn(), onOpenTerms: vi.fn(), fit: {},
    }));
    expect(html).toContain("A · Bridge");
    expect(html).toContain("B · Refinance");
    expect(html).toContain("terms v3");
    expect(html).toContain("terms v1");
    expect(html).toContain("Submitted");
    expect(html).toContain("Loan B · Refinance · lender conditions");
    expect(html).toMatch(/aria-label="Select all loans" disabled/);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
  });
});
