import type { TermsDocumentRecord } from "./termsDocuments";
import { paymentMoney } from "@/lib/payments";

export const servicingPath = "/servicing/loans";
export const servicingHref = (id: string) => "/loans/servicing/" + encodeURIComponent(id);
export const amount = (cents: number | null | undefined) => paymentMoney(cents == null ? null : cents / 100);

export function calendarDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? value + "T12:00:00Z" : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}

export const stateLabel = (value: string) => value.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase());
export const stateTone = (state: string) => ["overdue", "past_due", "returned", "failed"].includes(state) ? "bad"
  : ["settled", "received", "funds_available", "paid", "paid_in_full", "current", "active"].includes(state) ? "ok"
  : ["pending", "processing", "needs_schedule", "partial", "due_today", "grace_period"].includes(state) ? "warn" : "mut";

export interface ServicedLoan {
  id: string; profile_id: string; term_sheet_id: string; client_id: string | null;
  borrower_name: string | null; business_name: string | null;
  closing_reference: string | null; creditor_name: string | null;
  closed_on: string; maturity_date: string | null; rate_pct: number | null;
  original_principal_cents: number; outstanding_principal_cents: number | null; status: string;
  next_due_on: string | null; next_due_cents: number | null; past_due_cents: number; days_past_due: number;
}

export interface LoanPortfolio {
  as_of: string; items: ServicedLoan[]; total: number;
  summary: {loan_count: number; active_loan_count: number; client_count: number; original_principal_cents: number;
    outstanding_principal_cents: number | null; known_outstanding_principal_cents: number; unallocated_principal_count: number; overdue_count: number; past_due_cents: number; due_this_month_cents: number};
}
export interface ServicingDetail extends ServicedLoan {
  refinanced_by_id: string | null; refinanced_on: string | null;
  contact: {name: string | null; email: string | null; phone: string | null; href: string | null} | null;
  file: {id: string; href: string | null} | null;
  bucket: {id: string; name: string; href: string | null} | null;
  listings: {id: string; name: string; ref: string | null; href: string | null}[];
  terms_documents?: TermsDocumentRecord[];
  executed_contracts: {id: string; title: string; signed_at: string | null; scope: "loan" | "file"; download_path: string | null; download_kind: "signed_url" | "pdf"}[];
  term_sheet: {id: string; version: number; download_path: string | null; download_kind: "pdf"} | null;
  paid_off_debts: {label: string; amount_cents: number | null}[];
  refinance: {days_to_maturity: number | null; notes: string[]; coverage_plan_href: string | null; debt_schedule_href: string | null};
}
export interface ServicingInstallment {
  id: string; sequence: number; due_date: string; amount_cents: number; paid_cents: number;
  remaining_cents: number; status: string; days_past_due: number;
  principal_cents: number | null; refinanced_cents: number;
  can_record_manual: boolean; manual_blocker: string | null;
}
export interface ServicingPayment {
  id: string; installment_id: string; method: "manual" | "plaid_ach" | "client_credit" | "wire" | "external_ach"; amount_cents: number;
  status: string; date: string; reference: string | null; proof_path?: string | null;
  credited_cents: number; refunded_cents?: number; component?: string;
}
export interface ServicingPayments {
  as_of: string;
  summary: {scheduled_cents: number; paid_cents: number; remaining_scheduled_cents: number; past_due_cents: number;
    past_due_count: number; next_due_date: string | null; next_due_cents: number | null};
  installments: ServicingInstallment[]; history: ServicingPayment[];
  ach: {plan_id: string | null; status: string | null; eligible: boolean; reason: string | null; production_term_sheet_id: string | null;
    production_term_sheet_version: number | null;
    next_action?: "prepare_dealer_agreement" | "record_manual_payment" | "review_filed_agreement" | "manage_filed_plan" | null;
    agreements?: {production_term_sheet_id:string; version:number; creditor_name:string | null; agreement_reference:string; eligible:boolean; reason:string | null}[]};
}

export function dollarsToCents(value: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [dollars, cents = ""] = value.split(".");
  const amount = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
