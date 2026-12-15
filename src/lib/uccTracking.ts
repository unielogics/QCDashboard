export const releaseLabels = {
  review: "Review needed",
  retain: "Keep in place",
  planned: "Release planned",
  requested: "Release requested",
  confirmed: "Release confirmed",
};
export type ReleaseStatus = keyof typeof releaseLabels;
export type UccDebt = {
  id: string;
  lender: string;
  balance: number | null;
  payoff: number | null;
  monthly: number | null;
  is_mca: boolean;
  planned_payoff: boolean;
};
export type UccReview = {
  revision: number;
  debt_ids: string[];
  release_status: ReleaseStatus;
  release_evidence: string | null;
  mca_override: "auto" | "yes" | "no";
};
export type TrackedFiling = UccReview & {
  filing_key: string | null;
  current: boolean;
  filing_number: string | null;
  state: string | null;
  status: string | null;
  filing_date: string | null;
  secured_parties: string[];
  mca_signal: "possible" | "confirmed" | "excluded" | "unknown";
  mca_reason: string | null;
  updated_at: string | null;
};
export type UccTracking = {
  run_id: string | null;
  filings: TrackedFiling[];
  debts: UccDebt[];
  planned_loans: { id: string; name: string; program_key: string | null; new_loan_ucc: boolean | null }[];
};

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function optionalText(value: unknown) {
  return value === null || typeof value === "string";
}
function strings(value: unknown) {
  return Array.isArray(value) && value.every(v => typeof v === "string");
}
function amount(value: unknown) {
  return value === null || Number.isFinite(value);
}
export function isUccTracking(data: unknown): data is UccTracking {
  return object(data) && optionalText(data.run_id)
    && Array.isArray(data.filings) && data.filings.every(f => object(f)
      && optionalText(f.filing_key) && optionalText(f.filing_number) && optionalText(f.state)
      && optionalText(f.filing_date) && optionalText(f.status) && strings(f.secured_parties)
      && typeof f.current === "boolean" && Number.isSafeInteger(f.revision) && strings(f.debt_ids)
      && typeof f.release_status === "string" && Object.hasOwn(releaseLabels, f.release_status)
      && optionalText(f.release_evidence) && optionalText(f.mca_reason) && optionalText(f.updated_at)
      && typeof f.mca_override === "string" && ["auto", "yes", "no"].includes(f.mca_override)
      && typeof f.mca_signal === "string" && ["unknown", "possible", "excluded", "confirmed"].includes(f.mca_signal))
    && Array.isArray(data.debts) && data.debts.every(d => object(d)
      && typeof d.id === "string" && typeof d.lender === "string"
      && amount(d.balance) && amount(d.monthly) && amount(d.payoff)
      && typeof d.is_mca === "boolean" && typeof d.planned_payoff === "boolean")
    && Array.isArray(data.planned_loans) && data.planned_loans.every(loan => object(loan)
      && typeof loan.id === "string" && typeof loan.name === "string" && optionalText(loan.program_key)
      && (loan.new_loan_ucc === null || typeof loan.new_loan_ucc === "boolean"));
}

// Count each filing once, even if multiple obligations are being paid off.
// Keep the underwriting plan independent from the provider's open/closed status.
export function releaseSummary(data: UccTracking) {
  const current = data.filings.filter(f => f.current);
  const payoffs = new Set(data.debts.filter(d => d.planned_payoff).map(d => d.id));
  return {
    linked: current.filter(f => f.debt_ids.length).length,
    payoffReview: current.filter(f => f.release_status === "review" && f.debt_ids.some(id => payoffs.has(id))).length,
    planned: current.filter(f => f.release_status === "planned").length,
    requested: current.filter(f => f.release_status === "requested").length,
    confirmed: current.filter(f => f.release_status === "confirmed").length,
    newFilings: data.planned_loans.filter(loan => loan.new_loan_ucc).length,
    unspecified: data.planned_loans.filter(loan => loan.new_loan_ucc == null).length,
  };
}
