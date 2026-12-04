import type { CockpitAccount, CockpitMonth } from "./financialCockpit";

export type StatementTrendRow = {
  month: string;
  label: string;
  accepted: boolean;
  missingMonth: boolean;
  deposits: number | null;
  withdrawals: number | null;
  net: number | null;
  beginningBalance: number | null;
  averageBalance: number | null;
  endingBalance: number | null;
  fileIds: string[];
  accountLabels: string[];
  balanceIssue?: string;
  breakBefore?: boolean;
};
export type StatementTrendOptions = { accounts?: CockpitAccount[]; maxMonths?: number; currency?: string | null };
export type StatementTrendResult = { rows: StatementTrendRow[]; notes: string[] };

const finite = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
const balanceFields = ["beginning_balance", "average_balance", "ending_balance"] as const;
const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthIndex(value: string): number | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  return match && Number(match[1]) > 0 ? Number(match[1]) * 12 + Number(match[2]) - 1 : null;
}
const keyOf = (index: number) => `${String(Math.floor(index / 12)).padStart(4, "0")}-${String(index % 12 + 1).padStart(2, "0")}`;
const labelOf = (index: number) => `${monthNames[index % 12]} ${Math.floor(index / 12)}`;
const currencyOf = (source: { currency?: unknown }): string | null => {
  const value = typeof source.currency === "string" ? source.currency.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(value) ? value : null;
};

/** Source-provided monthly figures only; never infer a balance from cash movement or a summary proxy. */
export function buildStatementTrend(months: CockpitMonth[], options: StatementTrendOptions = {}): StatementTrendResult {
  const byMonth = new Map<number, CockpitMonth[]>();
  for (const month of months) {
    const index = monthIndex(month.month);
    if (index != null) byMonth.set(index, [...(byMonth.get(index) ?? []), month]);
  }
  const indices = [...byMonth.keys()].sort((a, b) => a - b);
  if (!indices.length) return { rows: [], notes: [] };
  const maximum = finite(options.maxMonths);
  const limit = maximum == null ? 12 : Math.max(1, Math.floor(maximum));
  const last = indices[indices.length - 1];
  const first = Math.max(indices[0], last - limit + 1);
  const notes = new Set<string>();
  const cohort = options.accounts;
  const invalidCohort = cohort != null && (!cohort.length || cohort.some(account => !account.key)
    || new Set(cohort.map(account => account.key)).size !== cohort.length);
  // Bank currency is not available in older DTOs. Honor explicit source metadata
  // when supplied, without certifying absent currency or borrowing a loan's.
  const sourceCurrencies = new Set<string>();
  const rememberCurrency = (source: object) => {
    const currency = currencyOf(source as { currency?: unknown });
    if (currency) sourceCurrencies.add(currency);
  };
  rememberCurrency({ currency: options.currency });
  for (const [index, records] of byMonth) if (index >= first) records.forEach(rememberCurrency);
  for (const account of cohort ?? []) {
    rememberCurrency(account);
    for (const statement of account.series) {
      const index = monthIndex(statement.month);
      if (index != null && index >= first && index <= last) rememberCurrency(statement);
    }
  }
  const currencyConflict = sourceCurrencies.size > 1;
  const rows: StatementTrendRow[] = [];
  let previousAccountLabels: string[] | undefined;
  for (let index = first; index <= last; index++) {
    const sources = byMonth.get(index) ?? [];
    const source = sources.length === 1 ? sources[0] : undefined;
    const row: StatementTrendRow = {
      month: keyOf(index), label: source?.label || labelOf(index), accepted: source?.accepted === true,
      missingMonth: !sources.length, deposits: finite(source?.deposits), withdrawals: finite(source?.withdrawals),
      net: finite(source?.net), beginningBalance: null, averageBalance: null, endingBalance: null,
      fileIds: unique(sources.flatMap(month => month.file_ids ?? [])),
      accountLabels: unique(sources.flatMap(month => month.accounts ?? [])),
    };
    let balances: Array<number | null> = balanceFields.map(() => null);
    if (!sources.length) {
      row.balanceIssue = "Statement month missing.";
      notes.add("Missing calendar months are shown as gaps.");
    } else if (!source) {
      row.balanceIssue = "Duplicate monthly records; confirm the statement source.";
    } else if (currencyConflict) {
      row.deposits = row.withdrawals = row.net = null;
      row.balanceIssue = "Statement sources contain different currencies; amounts are not comparable.";
      notes.add("Currency conflict: amounts are not comparable; no currency conversion has been applied.");
    } else if (cohort != null) {
      const accountMonths = cohort.map(account => account.series.filter(month => month.month === row.month));
      if (invalidCohort) row.balanceIssue = "The selected account cohort is unavailable or ambiguous.";
      else if (accountMonths.some(found => found.length !== 1)) {
        row.balanceIssue = "A selected account has missing or duplicate statements for this month.";
        row.accepted = false;
      } else if (row.accountLabels.length && JSON.stringify(unique(row.accountLabels.map(label => label.trim())))
          !== JSON.stringify(unique(cohort.map(account => account.label.trim())))) {
        row.balanceIssue = "The activity and balance sources cover different account cohorts; balance lines are unavailable.";
      } else {
        const statements = accountMonths.map(found => found[0]);
        row.accepted = row.accepted && statements.every(month => month.accepted === true);
        row.fileIds = unique([...row.fileIds, ...statements.flatMap(month => month.file_ids ?? [])]);
        row.accountLabels = unique(cohort.map(account => account.label));
        if (!row.accepted) row.balanceIssue = "One or more statement sources still need acceptance.";
        else {
          balances = balanceFields.map(field => {
            const values = statements.map(month => finite(month[field]));
            return values.some(value => value == null) ? null : finite(values.reduce<number>((sum, value) => sum + value!, 0));
          });
          if (balances.some(value => value == null)) row.balanceIssue = "Some balances are unavailable for the complete selected account cohort.";
        }
      }
    } else if (row.accountLabels.length !== 1) {
      row.balanceIssue = "Account-level statement detail is required for combined balances.";
    } else if (!row.accepted) row.balanceIssue = "The statement source still needs acceptance.";
    else {
      balances = balanceFields.map(field => finite(source[field]));
      if (balances.some(value => value == null)) row.balanceIssue = "Some reported balances are unavailable.";
    }
    [row.beginningBalance, row.averageBalance, row.endingBalance] = balances;
    if (!row.missingMonth) {
      if (previousAccountLabels && JSON.stringify(previousAccountLabels) !== JSON.stringify(row.accountLabels)) row.breakBefore = true;
      previousAccountLabels = row.accountLabels;
    }
    if (row.balanceIssue && !row.missingMonth) notes.add("Balance lines have gaps where account coverage, acceptance or reported amounts are incomplete.");
    rows.push(row);
  }
  if (rows.some(row => row.averageBalance != null)) notes.add("Reported average balances are source-provided monthly figures, not a mean of month-end balances or a guarantee of daily coverage.");
  if (new Set(rows.filter(row => !row.missingMonth).map(row => JSON.stringify(row.accountLabels))).size > 1) {
    notes.add("Reported account coverage changes across months; compare those months with care.");
  }
  return { rows, notes: [...notes] };
}
