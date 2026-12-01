// The day each debt balance is from, as the desk checks and corrects it.
//
// A balance is carried forward from the day it was stated. That day is the
// day the balance was saved unless someone knew better: the desk set it, or
// an uploaded schedule states the same figure as of its own date. These are
// the words and the checks for the drawer where the desk does that; the days
// themselves, and what an upload suggests, come from the API.

import { dayLabel } from "@/lib/debtToday";

export type BalanceDateSource = {
  source: "desk" | "document" | "saved" | null;
  basis: "printed" | "uploaded" | null;
  by_name: string | null;
  at: string | null;
  file_id: string | null;
  file_name: string | null;
};

export type BalanceDateSuggestion = { day: string; basis: "printed" | "uploaded" | null; file_name: string | null };

export type BalanceDateRow = {
  id: string;
  lender: string;
  debt_type_label: string | null;
  balance: number;
  balance_as_of: string | null;
  originated_on: string | null;
  source: BalanceDateSource;
  suggestion: BalanceDateSuggestion | null;
};

export type BalanceDates = { today: string; earliest: string; rows: BalanceDateRow[] };

/** The days typed in the drawer, by row id. A row left out keeps its day. */
export type BalanceDateDraft = Record<string, string>;

const schedule = (name: string | null | undefined) => (name ? `"${name}"` : "the uploaded schedule");

/** Where a row's day came from, in a few words. */
export function sourceWords(row: Pick<BalanceDateRow, "source" | "balance_as_of">): string {
  const { source } = row;
  if (!row.balance_as_of) return "No day on file yet";
  if (source.source === "desk") {
    const when = dayLabel(source.at);
    return `Set by ${source.by_name || "the desk"}${when ? ` on ${when}` : ""}`;
  }
  if (source.source === "document") {
    return source.basis === "printed" ? `The date printed on ${schedule(source.file_name)}` : `The day ${schedule(source.file_name)} was uploaded`;
  }
  return "The day the balance was saved";
}

/** What an uploaded schedule says about a row's balance, in a sentence. */
export function suggestionWords(suggestion: BalanceDateSuggestion): string {
  const day = dayLabel(suggestion.day);
  return suggestion.basis === "printed"
    ? `${schedule(suggestion.file_name)} states this balance as of ${day}.`
    : `${schedule(suggestion.file_name)} states this balance and was uploaded on ${day}.`;
}

/** Why a typed day cannot be right, or null. The same rules the API enforces. */
export function dateProblem(row: Pick<BalanceDateRow, "originated_on">, value: string, bounds: Pick<BalanceDates, "today" | "earliest">): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !dayLabel(value)) return "Enter a date.";
  if (value > bounds.today) return "A balance cannot be from a day that has not come yet.";
  if (value < bounds.earliest) return "That is more than ten years back. Check the year.";
  if (row.originated_on && value < row.originated_on.slice(0, 10)) return `The loan started on ${dayLabel(row.originated_on)}; its balance cannot be from before that.`;
  return null;
}

/** The rows whose day the draft changes, as the API takes them. */
export function changedDates(rows: BalanceDateRow[], draft: BalanceDateDraft): Array<{ row_id: string; balance_as_of: string }> {
  return rows
    .filter((row) => draft[row.id] != null && draft[row.id] !== (row.balance_as_of ?? ""))
    .map((row) => ({ row_id: row.id, balance_as_of: draft[row.id] }));
}

/** Every row set to one day: "these balances are all from the October statement". */
export function allOn(rows: BalanceDateRow[], day: string): BalanceDateDraft {
  return Object.fromEntries(rows.map((row) => [row.id, day]));
}

/** Every suggestion taken at once. Rows with nothing suggested keep what the draft says. */
export function withSuggestions(rows: BalanceDateRow[], draft: BalanceDateDraft): BalanceDateDraft {
  return { ...draft, ...Object.fromEntries(rows.filter((row) => row.suggestion).map((row) => [row.id, row.suggestion!.day.slice(0, 10)])) };
}
