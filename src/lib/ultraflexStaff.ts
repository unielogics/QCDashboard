export const ULTRAFLEX_PROGRAM_KEY = "small_business_fast_working_capital";

export type UltraFlexBankConfig = {
  schema_version: 2;
  min_qualifying_deposits: string | number;
  min_qualifying_deposit_count: number;
  min_true_adb: string | number;
  required_periods: number;
  max_active_mcas: number;
  max_latest_period_age_days: number;
};
export type UltraFlexBankPolicy = {
  version: number;
  bank: UltraFlexBankConfig;
  clear_miss_action: "enhanced" | "manual";
};
export type UltraFlexEvidenceRef = { file_id: string; analysis_id?: string | null; document_version?: number | null; analysis_version?: string | number | null; content_hash?: string | null; financial_version_id?: string | null };
export type UltraFlexBankAssessment = {
  status: "pass" | "enhanced" | "manual";
  selected_account_key: string | null;
  active_mca_count: number | null;
  reasons: string[];
  checks: Array<{ key: string; status: "pass" | "enhanced" | "manual"; reason: string; actual?: string | number | null; required?: string | number | null; period_start?: string | null; period_end?: string | null; evidence?: UltraFlexEvidenceRef[] }>;
  periods: Array<{ period_start: string; period_end: string; qualifying_deposits: string | number | null; qualifying_deposit_count: number | null; true_adb: string | number | null; evidence?: UltraFlexEvidenceRef[] }>;
  account_choices?: Array<{ key: string; label: string; verified?: boolean; period_count?: number }>;
};
export type UltraFlexStaffCase = {
  status: string;
  bank_outcome: "prequalified" | "not_matched" | "review_needed" | "pending" | null;
  bank_evidence: { policy_version?: number; checked_at?: string; policy?: UltraFlexBankPolicy; assessment?: UltraFlexBankAssessment } | null;
  can_record_decision: boolean;
  can_release: boolean;
  evidence_files: Array<{ id: string; name: string }>;
  result: { decision: "approved" | "declined"; approved_amount?: string | number } | null;
  target_at: string | null;
  overdue: boolean;
};

export function ultraFlexPolicyIssues(bank: UltraFlexBankConfig): string[] {
  const issues: string[] = [];
  const deposits = Number(bank.min_qualifying_deposits), adb = Number(bank.min_true_adb);
  if (String(bank.min_qualifying_deposits).trim() === "" || !Number.isFinite(deposits) || deposits <= 0) issues.push("Enter a qualifying deposit minimum greater than $0.");
  if (!Number.isInteger(bank.min_qualifying_deposit_count) || bank.min_qualifying_deposit_count < 1) issues.push("Enter at least one qualifying operating deposit per period.");
  if (String(bank.min_true_adb).trim() === "" || !Number.isFinite(adb) || adb < 0) issues.push("Enter a valid true average daily balance minimum.");
  if (bank.required_periods !== 3) issues.push("UltraFlex requires three complete statement periods.");
  if (!Number.isInteger(bank.max_active_mcas) || bank.max_active_mcas < 0) issues.push("Enter a whole-number limit for active MCA obligations.");
  if (!Number.isInteger(bank.max_latest_period_age_days) || bank.max_latest_period_age_days < 1 || bank.max_latest_period_age_days > 90) issues.push("Statement freshness must be between 1 and 90 days.");
  return issues;
}

export function ultraFlexDecisionIssues(decision: string, amount: string, evidenceFileId: string, files: UltraFlexStaffCase["evidence_files"]): string[] {
  const issues: string[] = [];
  if (decision !== "approved" && decision !== "declined") issues.push("Select the lender's actual decision.");
  if (decision === "approved" && (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || Number(amount) > 250000)) issues.push("Enter the actual approved amount, up to $250,000, with at most two decimal places.");
  if (!files.some(file => file.id === evidenceFileId)) issues.push("Select a staff-uploaded lender decision from this file.");
  return issues;
}

export function ultraFlexMoney(value: string | number | null | undefined): string {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "Not verified";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(value));
}
export function ultraFlexDateTime(value: string | null | undefined): string {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Not set" : new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(date) + " ET";
}
