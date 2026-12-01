import { describe, expect, it } from "vitest";
import { allOn, changedDates, dateProblem, loanNames, sourceWords, startBound, startsInFuture, suggestionWords, withSuggestions, type BalanceDateRow } from "@/lib/balanceDates";

// The words and checks of the drawer where the desk says which day a balance is from. Every name is made up.

const row = (changes: Partial<BalanceDateRow> = {}): BalanceDateRow => ({
  id: "row-a",
  lender: "Sample Funding",
  debt_type_label: "Merchant cash advance (MCA)",
  balance: 60_000,
  balance_as_of: "2026-11-20",
  originated_on: "2026-03-02",
  source: { source: "saved", basis: null, by_name: null, at: null, file_id: null, file_name: null },
  suggestion: null,
  ...changes,
});
const bounds = { today: "2026-12-01", earliest: "2016-11-24" };

describe("where a day came from", () => {
  it("says who or what set it", () => {
    expect(sourceWords(row())).toBe("The day the balance was saved");
    expect(sourceWords(row({ source: { ...row().source, source: "desk", by_name: "Avery Example", at: "2026-12-01T14:00:00Z" } }))).toBe("Set by Avery Example on Dec 1, 2026");
    expect(sourceWords(row({ source: { ...row().source, source: "desk" } }))).toBe("Set by the desk");
    expect(sourceWords(row({ source: { ...row().source, source: "document", basis: "printed", file_name: "Debt schedule.pdf" } }))).toBe('The date printed on "Debt schedule.pdf"');
    expect(sourceWords(row({ source: { ...row().source, source: "document", basis: "uploaded" } }))).toBe("The day the uploaded schedule was uploaded");
    expect(sourceWords(row({ balance_as_of: null }))).toBe("No day on file yet");
  });

  it("says what an uploaded schedule offers", () => {
    expect(suggestionWords({ day: "2026-10-31", basis: "printed", file_name: "Debt schedule.pdf" })).toBe('"Debt schedule.pdf" states this balance as of Oct 31, 2026.');
    expect(suggestionWords({ day: "2026-11-03", basis: "uploaded", file_name: null })).toBe("the uploaded schedule states this balance and was uploaded on Nov 3, 2026.");
  });
});

describe("a day that cannot be right", () => {
  it("is caught before it is sent, by the API's own rules", () => {
    expect(dateProblem(row(), "2026-10-31", bounds)).toBeNull();
    expect(dateProblem(row(), "2026-12-01", bounds)).toBeNull();
    expect(dateProblem(row(), "2026-12-02", bounds)).toBe("A balance cannot be from a day that has not come yet.");
    expect(dateProblem(row(), "2014-10-31", bounds)).toBe("That is more than ten years back. Check the year.");
    expect(dateProblem(row(), "2026-02-01", bounds)).toBe("The loan started on Mar 2, 2026; its balance cannot be from before that.");
    expect(dateProblem(row({ originated_on: null }), "2026-02-01", bounds)).toBeNull();
    expect(dateProblem(row(), "", bounds)).toBe("Enter a date.");
    expect(dateProblem(row(), "2026-02-31", bounds)).toBe("Enter a date.");
  });

  it("does not hold a balance to a start date that has not come yet", () => {
    // A slip on the schedule: the loan cannot have started tomorrow.
    const slip = row({ originated_on: "2026-12-02" });
    expect(startsInFuture(slip, bounds.today)).toBe(true);
    expect(startBound(slip, bounds.today)).toBeNull();
    expect(dateProblem(slip, "2026-10-31", bounds)).toBeNull();
    expect(startsInFuture(row(), bounds.today)).toBe(false);
    expect(startBound(row(), bounds.today)).toBe("2026-03-02");
  });
});

describe("what is sent", () => {
  const rows = [row(), row({ id: "row-b", lender: "Example Capital", balance_as_of: "2026-11-09" }), row({ id: "row-c", lender: "Example Bank", balance_as_of: null })];

  it("is only the days that changed", () => {
    expect(changedDates(rows, {})).toEqual([]);
    expect(changedDates(rows, { "row-a": "2026-11-20" })).toEqual([]);
    expect(changedDates(rows, { "row-a": "2026-10-31", "row-c": "2026-10-31" })).toEqual([
      { row_id: "row-a", balance_as_of: "2026-10-31" },
      { row_id: "row-c", balance_as_of: "2026-10-31" },
    ]);
  });

  it("can put every loan on one day", () => {
    const applied = allOn(rows, "2026-10-31", bounds);
    expect(Object.keys(applied.draft)).toEqual(["row-a", "row-b", "row-c"]);
    expect(applied.skipped).toEqual([]);
    expect(changedDates(rows, applied.draft)).toHaveLength(3);
  });

  it("leaves a loan that started after that day as it was, and says which", () => {
    const later = [rows[0], { ...rows[1], originated_on: "2026-11-10" }, rows[2]];
    const applied = allOn(later, "2026-10-31", bounds, { "row-b": "2026-11-12" });
    expect(applied.draft).toEqual({ "row-a": "2026-10-31", "row-b": "2026-11-12", "row-c": "2026-10-31" });
    expect(applied.skipped.map((skipped) => skipped.lender)).toEqual(["Example Capital"]);
  });

  it("can take every upload's date at once and leave the rest as typed", () => {
    const offered = [rows[0], { ...rows[1], suggestion: { day: "2026-10-31", basis: "printed" as const, file_name: "Debt schedule.pdf" } }, rows[2]];
    expect(withSuggestions(offered, { "row-a": "2026-11-01" })).toEqual({ "row-a": "2026-11-01", "row-b": "2026-10-31" });
  });
});

describe("what a loan is called in a sentence", () => {
  it("is the lender, with the balance when two loans share one", () => {
    const rows = [row(), row({ id: "row-b", balance: 90_000 }), row({ id: "row-c", lender: "Example Bank", balance: 120_000 })];
    expect(loanNames(rows)).toEqual({ "row-a": "Sample Funding ($60,000)", "row-b": "Sample Funding ($90,000)", "row-c": "Example Bank" });
    expect(loanNames([])).toEqual({});
  });
});
