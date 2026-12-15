export type FinancingLoan = {
  id: string;
  name: string;
  funder: string;
  program_key: string | null;
  included: boolean;
  amount_mode: "built" | "typed";
  amount: number;
  funds: number;
  fee_pct: number;
  closing_costs: number;
  reserve_pct: number;
  fee_basis: "loan" | "payoffs";
  rate_pct: number;
  term_months: number;
  io_months: number;
  extra_monthly: number;
  structure: "amortizing" | "simple_interest" | "interest_only";
  frequency: "monthly" | "weekly" | "daily";
  start_month: number;
  takeout_id: string | null;
  stackable: boolean;
  linked_ids: string[];
  debt_ids: string[];
  collateral: string[];
};

export type FinancingPlan = {
  loans: FinancingLoan[];
  basis: "documented" | "working" | "reviewed";
  funding_date: string | null;
  add_backs: { label: string; amount: number }[];
  income_override: number | null;
  override_note: string;
};

export type LoanDecision = {
  desk: "pending" | "approved" | "exception" | "declined";
  lender: "pending" | "submitted" | "prequalified" | "conditional" | "approved" | "declined";
  conditions: { label: string; cleared: boolean }[];
  client: "pending" | "sent" | "accepted" | "declined";
  response_basis: "signed" | "external" | "partner";
  processing_offer: boolean;
  closing: "pending" | "scheduled" | "funded" | "lost";
  closing_date: string | null;
  consulting_fee: number;
  ach_authorized: boolean;
  note: string;
};

export type FinancingRecord = {
  new_loan_ucc_by_program?: Record<string, boolean>;
  payoffs?: Record<string, {
    lender: string;
    monthly: number | null;
    balance: number | null;
    payoff: number | null;
    payoff_requires_review: boolean;
    in_debt_service: boolean;
  }>;
  servicing?: { id: string; name: string; principal: number | null; closed_on: string | null; status: string }[];
  profile_id: string;
  revision: number;
  plan: FinancingPlan | null;
  versions: Record<string, number>;
  decisions: Record<string, LoanDecision>;
  updated_at: string | null;
};

export type FinancingDecisionWrite = {
  loan_id: string;
  version: number;
  decision: LoanDecision;
};
