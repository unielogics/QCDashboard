import { describe, expect, it } from "vitest";
import type { CockpitAccount, CockpitMonth } from "../financialCockpit";
import { buildStatementTrend } from "../statementTrends";

const month = (key: string, patch: Partial<CockpitMonth> = {}): CockpitMonth => ({
  month: key, label: key, accounts: ["Operating account"], file_ids: [`file-${key}`], accepted: true,
  deposits: 100, withdrawals: 80, net: 20, beginning_balance: 10, average_balance: 15, ending_balance: 30,
  low_balance: 5, deposit_count: null, nsf: null, returned_checks: null, negative_days: null,
  outflow_ratio: null, negative_dates: [], overdraft_items: [], fees: null, ...patch,
});
const account = (key: string, series: CockpitMonth[]): CockpitAccount => ({
  key, label: key, months: series.map(row => row.month), accepted_months: series.filter(row => row.accepted).map(row => row.month),
  series, summary: {} as CockpitAccount["summary"], counted: true,
});

describe("statement balance trends", () => {
  it("sorts without mutating input and inserts calendar gaps across year boundaries", () => {
    const input = [month("2026-02"), month("2025-12")];
    const { rows, notes } = buildStatementTrend(input);
    expect(rows.map(row => row.month)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(input[0].month).toBe("2026-02");
    expect(rows[1]).toMatchObject({ label: "Jan 2026", missingMonth: true, accepted: false,
      deposits: null, withdrawals: null, net: null, beginningBalance: null, averageBalance: null, endingBalance: null,
      fileIds: [], accountLabels: [] });
    expect(notes.some(note => note.includes("Missing calendar months"))).toBe(true);
  });

  it("limits the calendar window to the latest12 months by default, including gaps", () => {
    const { rows } = buildStatementTrend([month("2020-01"), month("2026-02")]);
    expect(rows).toHaveLength(12);
    expect(rows[0].month).toBe("2025-03");
    expect(rows.at(-1)?.month).toBe("2026-02");
    expect(rows.slice(0, -1).every(row => row.missingMonth)).toBe(true);
    expect(buildStatementTrend([month("2026-01"), month("2026-03")], { maxMonths: 2 }).rows.map(row => row.month))
      .toEqual(["2026-02", "2026-03"]);
  });

  it("retains finite zero and negative figures without substituting missing amounts", () => {
    const { rows: [row] } = buildStatementTrend([month("2026-01", {
      deposits: 0, withdrawals: -4, net: -4, beginning_balance: -20, average_balance: 0, ending_balance: -24,
    })]);
    expect(row).toMatchObject({ deposits: 0, withdrawals: -4, net: -4, beginningBalance: -20, averageBalance: 0, endingBalance: -24 });
    const invalid = buildStatementTrend([month("2026-01", { deposits: NaN, net: Infinity, average_balance: -Infinity })]).rows[0];
    expect(invalid.deposits).toBeNull();
    expect(invalid.net).toBeNull();
    expect(invalid.averageBalance).toBeNull();
  });

  it("sums complete accepted account stocks once per month rather than using aggregate partials", () => {
    const first = month("2026-01", { beginning_balance: 0, average_balance: 30, ending_balance: -10, file_ids: ["first"] });
    const second = month("2026-01", { beginning_balance: 100, average_balance: 70, ending_balance: 40, file_ids: ["second"] });
    const aggregate = month("2026-01", { accounts: ["Checking", "Savings"], beginning_balance: 999, average_balance: 999, ending_balance: 999 });
    const { rows: [row] } = buildStatementTrend([aggregate], { accounts: [account("Checking", [first]), account("Savings", [second])] });
    expect(row).toMatchObject({ beginningBalance: 100, averageBalance: 100, endingBalance: 30, accepted: true,
      accountLabels: ["Checking", "Savings"] });
    expect(row.fileIds).toEqual(["file-2026-01", "first", "second"]);
  });

  it("withholds only incomplete measures without partial summing or inventing an average", () => {
    const accounts = [account("Checking", [month("2026-01")]), account("Savings", [month("2026-01", {
      beginning_balance: null, average_balance: null, ending_balance: 0,
    })])];
    const row = buildStatementTrend([month("2026-01", { accounts: ["Checking", "Savings"], average_balance: 99_000 })], { accounts }).rows[0];
    expect(row.beginningBalance).toBeNull();
    expect(row.averageBalance).toBeNull();
    expect(row.endingBalance).toBe(30);
    expect(row.balanceIssue).toContain("complete selected account cohort");
    expect(row.deposits).toBe(100);
  });

  it("leaves balance gaps when a selected account is missing in a month", () => {
    const accounts = [account("Checking", [month("2026-01"), month("2026-02")]), account("Savings", [month("2026-01")])];
    const { rows } = buildStatementTrend([month("2026-01", { accounts: ["Checking", "Savings"] }), month("2026-02")], { accounts });
    expect(rows[0].endingBalance).toBe(60);
    expect(rows[1]).toMatchObject({ accepted: false, beginningBalance: null, averageBalance: null, endingBalance: null, deposits: 100 });
    expect(rows[1].balanceIssue).toContain("missing or duplicate");
  });

  it("requires acceptance of every source even when the combined month says accepted", () => {
    const accounts = [account("Checking", [month("2026-01")]), account("Savings", [month("2026-01", { accepted: false })])];
    const row = buildStatementTrend([month("2026-01", { accounts: ["Checking", "Savings"], accepted: true })], { accounts }).rows[0];
    expect(row).toMatchObject({ accepted: false, beginningBalance: null, averageBalance: null, endingBalance: null });
    expect(row.balanceIssue).toContain("acceptance");
  });

  it("rejects duplicate monthly statements and duplicate account identities instead of choosing one", () => {
    const source = month("2026-01");
    const duplicate = buildStatementTrend([source], { accounts: [account("Checking", [source, source])] }).rows[0];
    expect(duplicate.endingBalance).toBeNull();
    expect(duplicate.balanceIssue).toContain("duplicate statements");
    const identity = buildStatementTrend([source], { accounts: [account("Checking", [source]), account("Checking", [source])] }).rows[0];
    expect(identity.endingBalance).toBeNull();
    const aggregate = buildStatementTrend([source, source]).rows[0];
    expect(aggregate.deposits).toBeNull();
    expect(aggregate.endingBalance).toBeNull();
  });

  it("trusts only a single accepted account when account-level detail is absent", () => {
    const rows = buildStatementTrend([
      month("2026-01", { accounts: ["Checking", "Savings"] }),
      month("2026-02", { accounts: [] }),
      month("2026-03", { accepted: false }),
      month("2026-04"),
    ]).rows;
    expect(rows.map(row => row.endingBalance)).toEqual([null, null, null, 30]);
    expect(buildStatementTrend([month("2026-01")], { accounts: [] }).rows[0].endingBalance).toBeNull();
  });

  it("never uses ending balances, bank net, lows or summary averages to fill missing reported averages", () => {
    const source = month("2026-01", { accounts: ["Checking"], average_balance: null });
    const holder = account("Checking", [source]);
    holder.summary.average_balance = 9000;
    holder.summary.average_balance_basis = "ending_balance";
    const { rows: [row], notes } = buildStatementTrend([source], { accounts: [holder] });
    expect(row.averageBalance).toBeNull();
    expect(row.endingBalance).toBe(30);
    expect(row).not.toHaveProperty("lowBalance");
    expect(notes.some(note => note.includes("source-provided monthly"))).toBe(false);
  });

  it("records changing reported account coverage and skips invalid month keys", () => {
    const { rows, notes } = buildStatementTrend([month("2026-01"), month("2026-02", { accounts: ["Savings"] }), month("2026-13"), month("January")]);
    expect(rows).toHaveLength(2);
    expect(notes.some(note => note.includes("account coverage changes"))).toBe(true);
    expect(rows[0].breakBefore).toBeUndefined();
    expect(rows[1].breakBefore).toBe(true);
    expect(rows[1].endingBalance).toBe(30);
    expect(buildStatementTrend([])).toEqual({ rows: [], notes: [] });
  });

  it("breaks the line on account changes across a calendar gap without losing either endpoint", () => {
    const { rows } = buildStatementTrend([month("2026-01"), month("2026-03", { accounts: ["Savings"] })]);
    expect(rows.map(row => row.endingBalance)).toEqual([30, null, 30]);
    expect(rows[1].breakBefore).toBeUndefined();
    expect(rows[2].breakBefore).toBe(true);
  });

  it("withholds all chart amounts for explicit conflicting account currencies instead of adding them", () => {
    const usd = { ...account("Checking", [month("2026-01")]), currency: "USD" };
    const eur = { ...account("Savings", [month("2026-01")]), currency: "EUR" };
    const { rows: [row], notes } = buildStatementTrend([month("2026-01")], { accounts: [usd, eur] });
    expect(row).toMatchObject({ deposits: null, withdrawals: null, net: null, beginningBalance: null, averageBalance: null, endingBalance: null });
    expect(row.balanceIssue).toContain("different currencies");
    expect(notes.some(note => note.includes("no currency conversion"))).toBe(true);
  });

  it("honors per-month currency conflicts and leaves unconfirmed or same-currency legacy data usable", () => {
    const usd = { ...month("2026-01", { accounts: ["Checking"] }), currency: "usd" };
    const eur = { ...month("2026-02"), currency: "EUR" };
    expect(buildStatementTrend([usd, eur]).rows.every(row => row.endingBalance == null)).toBe(true);
    const confirmed = { ...month("2026-01"), currency: "USD" };
    const holder = { ...account("Checking", [confirmed]), currency: " usd " };
    expect(buildStatementTrend([usd], { accounts: [holder] }).rows[0].endingBalance).toBe(30);
    expect(buildStatementTrend([month("2026-01")]).rows[0].endingBalance).toBe(30);
    const unconfirmed = { ...month("2026-01"), currency: null };
    expect(buildStatementTrend([usd], { accounts: [account("Checking", [unconfirmed])] }).rows[0].endingBalance).toBe(30);
  });

  it("withholds different-currency chart amounts when the explicit chart currency contradicts its source", () => {
    const source = { ...month("2026-01"), currency: "EUR" };
    const { rows: [row], notes } = buildStatementTrend([source], { currency: "USD" });
    expect(row).toMatchObject({ deposits: null, withdrawals: null, net: null, beginningBalance: null, averageBalance: null, endingBalance: null });
    expect(notes.some(note => note.includes("Currency conflict"))).toBe(true);
    expect(buildStatementTrend([source], { currency: "eur" }).rows[0].endingBalance).toBe(30);
  });

  it("withholds balances when the supplied cohort differs from activity, preserving the original bars and labels", () => {
    const source = month("2026-01", { accounts: ["Checking", "Savings"], deposits: 300, withdrawals: 200, net: 100 });
    const { rows: [row] } = buildStatementTrend([source], { accounts: [account("Checking", [month("2026-01")])] });
    expect(row).toMatchObject({ deposits: 300, withdrawals: 200, net: 100,
      beginningBalance: null, averageBalance: null, endingBalance: null, accountLabels: ["Checking", "Savings"] });
    expect(row.balanceIssue).toContain("different account cohorts");
    const matching = buildStatementTrend([source], { accounts: [account("Savings", [month("2026-01")]), account("Checking", [month("2026-01")])] });
    expect(matching.rows[0].endingBalance).toBe(60);
  });
});
