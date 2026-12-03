import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { balanceEditMinimum, balanceEditProblem, balanceEditStaff, balanceEditWrite, canonicalBalanceRowId, checkedDebtBalance, type DebtBalanceRead } from "../debtBalanceEdit";
import { coveragePayoffRange } from "../coveragePayoffRange";
import { CoveragePayoffRangeView, payoffRangeMoney } from "@/components/file/financials/CoveragePayoffRangeView";
import type { Obligation } from "../financialCockpit";

const id = "90000000-0000-4000-8000-000000000001";
const read: DebtBalanceRead = { profile_id: "file-a", row_id: id, lender: "Example lender", balance: 60000, balance_as_of: "2026-10-01", originated_on: "2025-01-01", today: "2026-12-03", earliest: "2016-11-25", can_edit: true, unavailable_reason: null, source_digest: "a".repeat(64), family_id: "family-1", current_version_id: "version-1", draft_revision: 3, currency: "USD", estimate: null, estimated_payoff_low: 40000, estimated_payoff_high: 60000 };
const row = { id: `row:${id}`, kind: "row", lender: "Example lender", balance: 60000, balance_as_of: "2026-10-01", monthly: 5000, payoff: 60000, today: { on: "2026-12-03", as_of: "2026-10-01", status: "estimated", kind: "advance", stated_balance: 60000, balance: 40000 } } as Obligation;

describe("focused debt balance editing", () => {
  it("accepts canonical saved loan identities and rejects document or ambiguous lines", () => {
    expect(canonicalBalanceRowId(row)).toBe(id); expect(canonicalBalanceRowId({ ...row, id })).toBe(id);
    expect(canonicalBalanceRowId({ ...row, kind: "document" })).toBeNull(); expect(canonicalBalanceRowId({ ...row, id: "row:unresolved" })).toBeNull();
    expect(["super_admin", "loan_exec", "client", "dealer", null].map(balanceEditStaff)).toEqual([true, true, false, false, false]);
  });
  it("writes only the balance/date and exact optimistic tokens", () => {
    expect(balanceEditWrite(read, "50000.25", "2026-11-01", "retry-key")).toEqual({ balance: 50000.25, balance_as_of: "2026-11-01", expected_balance: 60000, expected_balance_as_of: "2026-10-01", expected_source_digest: "a".repeat(64), expected_version_id: "version-1", expected_draft_revision: 3, idempotency_key: "retry-key" });
  });
  it("allows real zero and cent precision but rejects invalid or unbounded amounts", () => {
    expect(balanceEditProblem("0", "2026-11-01", read)).toBeNull(); expect(balanceEditProblem(".25", "2026-11-01", read)).toBeNull();
    for (const amount of ["", "-1", "Infinity", "NaN", "1e9", "10.001", "1000000001"]) expect(balanceEditProblem(amount, "2026-11-01", read)).toMatch(/balance/);
  });
  it("enforces calendar dates, origination and the server's New York date bounds", () => {
    expect(balanceEditMinimum(read)).toBe("2025-01-01"); expect(balanceEditMinimum({ ...read, originated_on: "2027-01-01" })).toBe(read.earliest);
    for (const date of ["", "2026-02-30", "2026-12-04", "2024-12-31"]) expect(balanceEditProblem("100", date, read)).toBeTruthy();
    expect(balanceEditProblem("100", "2026-12-03", read)).toBeNull();
  });
  it("rejects read or receipt data from another file and row", () => {
    expect(checkedDebtBalance(read, "file-a", id)).toBe(read);
    expect(() => checkedDebtBalance(read, "file-b", id)).toThrow(/match/); expect(() => checkedDebtBalance(read, "file-a", "other")).toThrow(/match/);
  });
});
describe("payoff range presentation", () => {
  it("shows estimate to entered, separates quotes and provides an accessible edit action", () => {
    const range = coveragePayoffRange({ obligations: [row], retire: [row.id], recordedPayoffs: { [row.id]: 61000 } });
    const html = renderToStaticMarkup(createElement(CoveragePayoffRangeView, { range, onEdit: () => {}, editLabel: "Edit Example lender balance ($60,000)" }));
    expect(html).toContain("$40,000"); expect(html).toContain("$60,000"); expect(html).toContain("$61,000"); expect(html).toContain("not a lender payoff quote"); expect(html).toContain('aria-label="Edit Example lender balance ($60,000)"');
  });
  it("never sorts an estimate above the entered balance into a false lower bound", () => {
    const range = coveragePayoffRange({ obligations: [{ ...row, today: { ...row.today!, balance: 65000 } }], retire: [row.id] });
    const html = renderToStaticMarkup(createElement(CoveragePayoffRangeView, { range })); expect(html.indexOf("$65,000")).toBeLessThan(html.indexOf("$60,000")); expect(html).toContain("Estimate exceeds the entered balance");
  });
  it("shows entered-only amounts and unavailable estimates without inventing zero", () => {
    const range = coveragePayoffRange({ obligations: [{ ...row, today: null }], retire: [row.id] });
    const html = renderToStaticMarkup(createElement(CoveragePayoffRangeView, { range })); expect(html).toContain("$60,000"); expect(html).toContain("Estimate unavailable"); expect(html).not.toContain("$0");
  });
  it("makes mixed calculated and entered fallback amounts explicit", () => {
    const second = { ...row, id: "line-2", balance: 20000, today: { ...row.today!, kind: "revolving", status: "revolving", balance: null, stated_balance: 20000 } } as Obligation;
    const range = coveragePayoffRange({ obligations: [row, second], retire: [row.id, second.id] });
    const html = renderToStaticMarkup(createElement(CoveragePayoffRangeView, { range })); expect(html).toContain("Entered amount retained for 1 loan"); expect(html).toContain("Calculated + entered");
  });
  it("formats confirmed currencies and unknown currency without assumed dollars", () => {
    expect(payoffRangeMoney(120, "EUR")).toBe("€120"); expect(payoffRangeMoney(120, null)).toBe("120"); expect(payoffRangeMoney(null, "USD")).toBe("—"); expect(payoffRangeMoney(0, "USD")).toBe("$0");
  });
});
