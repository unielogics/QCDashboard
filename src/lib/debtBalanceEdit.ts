import type { DebtToday, FinancialCockpit, Obligation } from "./financialCockpit";

export type DebtBalanceRead = {
  profile_id: string; row_id: string; lender: string; balance: number | null; balance_as_of: string | null;
  originated_on: string | null; today: string; earliest: string; can_edit: boolean; unavailable_reason: string | null;
  source_digest: string; family_id: string | null; current_version_id: string | null; draft_revision: number | null; currency?: string | null;
  estimate: DebtToday | null; estimated_payoff_low: number | null; estimated_payoff_high: number | null;
};
export type DebtBalanceWrite = {
  balance: number; balance_as_of: string; expected_balance: number | null; expected_balance_as_of: string | null;
  expected_source_digest: string; expected_version_id: string | null; expected_draft_revision: number | null; idempotency_key: string;
};
export type DebtBalanceReceipt = { profile_id: string; row_id: string; balance: number; balance_as_of: string; saved_version_id: string | null; version_number: number | null; replayed: boolean; cockpit: FinancialCockpit };
export const balanceEditStaff = (role?: string | null) => role === "super_admin" || role === "loan_exec";
export function canonicalBalanceRowId(row: Pick<Obligation, "kind" | "id">): string | null {
  const id = row.id.replace(/^row:/, "");
  return row.kind === "row" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id.toLowerCase() : null;
}
export const debtBalancePath = (profileId: string, rowId: string) => `/application-profiles/${encodeURIComponent(profileId)}/debt-schedule/rows/${encodeURIComponent(rowId)}/balance`;
export function checkedDebtBalance<T extends DebtBalanceRead | DebtBalanceReceipt>(value: T, profileId: string, rowId: string): T {
  if (!value || value.profile_id !== profileId || value.row_id !== rowId || "cockpit" in value && value.cockpit.profile_id !== profileId) throw new Error("The balance response does not match this file and loan. Reopen the balance editor.");
  return value;
}
export function balanceEditMinimum(read: Pick<DebtBalanceRead, "earliest" | "today" | "originated_on">): string {
  return read.originated_on && read.originated_on <= read.today && read.originated_on > read.earliest ? read.originated_on : read.earliest;
}
export function balanceEditProblem(amount: string, date: string, read: DebtBalanceRead): string | null {
  if (!amount.trim() || !/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount.trim()) || !Number.isFinite(Number(amount)) || Number(amount) < 0 || Number(amount) > 1e9) return "Enter a balance from 0 to 1,000,000,000 with at most two decimal places.";
  const day = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return "Enter the date this balance was recorded.";
  if (date < balanceEditMinimum(read) || date > read.today) return "The balance date must be within the allowed dates and no later than today in New York.";
  return null;
}
export function balanceEditWrite(read: DebtBalanceRead, amount: string, date: string, key: string): DebtBalanceWrite {
  const issue = balanceEditProblem(amount, date, read); if (issue) throw new Error(issue);
  return { balance: Number(amount), balance_as_of: date, expected_balance: read.balance, expected_balance_as_of: read.balance_as_of, expected_source_digest: read.source_digest, expected_version_id: read.current_version_id, expected_draft_revision: read.draft_revision, idempotency_key: key };
}
