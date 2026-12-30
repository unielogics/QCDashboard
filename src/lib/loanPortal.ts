import type { ServicedLoan, ServicingInstallment, ServicingPayment } from "./loanServicing";
import { ApiError } from "./api";

export const portalPath = "/loan-portal";
export const loanPath = (id: string) => portalPath + "/loans/" + encodeURIComponent(id);
export const staffPath = (id: string) => portalPath + "/staff/" + encodeURIComponent(id);

// GET /loan-portal/loans -> {items: PortalLoan[]}
export type PortalLoan = Pick<ServicedLoan, "id" | "business_name" | "closing_reference">;
export type Preferences = { email: boolean; sms: boolean };
export type TransferMethod = "wire" | "ach";
export type TransferInstructions = {
  customer_reference?: string;
  version: number;
  reporting_enabled: boolean;
  wire: string | null;
  ach: string | null;
  updated_at: string | null;
};
export type LoanPolicy = {
  version: number;
  ready: boolean;
  allocation_order: string[];
  overdue_first: boolean;
  extra_principal_method: "keep_payment" | "recast";
  agreement_reference: string;
};
export type WireStatus = "pending" | "needs_info" | "declined" | "duplicate" | "unapplied" | "confirmed" | "reversed";
export type WireReport = {
  transfer_method?: TransferMethod;
  id: string;
  amount_cents: number;
  sent_on: string;
  reference: string;
  extra_to_principal: boolean;
  status: WireStatus;
  submitted_at: string;
  proof_name: string;
  proof_path: string;
  ach_status: "held" | "processing" | null;
  note: string | null;
  received_cents: number | null;
  received_on: string | null;
};
export type PortalPayment = Omit<ServicingPayment, "installment_id" | "proof_path"> & {
  installment_id: string | null;
  reversed_on?: string | null;
  unapplied_cents?: number;
  receipt_path: string | null;
  allocations?: { sequence: number; component: string; amount_cents: number }[];
};

// GET /loan-portal/loans/{id} -> PortalDetail
export type PortalDetail = PortalLoan & {
  as_of: string;
  closed_on: string;
  maturity_date: string | null;
  outstanding_principal_cents: number | null;
  remaining_scheduled_cents: number;
  past_due_cents: number;
  outstanding_fee_cents?: number;
  amount_due_cents?: number;
  next_due_on: string | null;
  next_due_cents: number | null;
  interest_only: boolean;
  can_report: boolean;
  reporting_enabled?: boolean;
  wire_available?: boolean;
  ach_available?: boolean;
  instruction_version?: number;
  installments: Pick<ServicingInstallment, "id" | "sequence" | "due_date" | "amount_cents" | "paid_cents" | "remaining_cents" | "status">[];
  history: PortalPayment[];
  reports: WireReport[];
  documents: { title: string; download_path: string }[];
  support: { phone: string | null; email: string | null; unread_count?: number };
  preferences: Preferences;
};
// GET /loan-portal/loans/{id}/statement?start=YYYY-MM-DD&end=YYYY-MM-DD -> PDF blob
// PUT /loan-portal/loans/{id}/preferences -> Preferences (JSON body Preferences)
// POST /loan-portal/loans/{id}/preview -> LoanPreview (JSON body PreviewRequest)
export type PreviewRequest = { amount_cents: number; extra_to_principal: boolean };
export type LoanPreview = {
  applied_cents: number;
  extra_cents: number;
  next_due_on: string | null;
  next_due_cents: number | null;
  outstanding_principal_cents: number | null;
  maturity_date: string | null;
  projected_payoff_on: string | null;
  final_payment_cents: number | null;
  note: string | null;
};
// POST /loan-portal/loans/{id}/reports -> WireReport (multipart)
export type ReportRequest = PreviewRequest & {
  transfer_method: TransferMethod;
  sent_on: string;
  reference: string;
  idempotency_key: string;
  proof: File;
};
// GET /loan-portal/staff -> {items: ReviewQueueLoan[]}
export type ReviewQueueLoan = PortalLoan & { pending_count: number; oldest_submitted_at: string };
// GET /loan-portal/staff/{id} -> StaffPortal
export type StaffReport = WireReport & {
  customer_name: string;
  bank_reference: string | null;
  staff_pdf_path: string | null;
  version: string;
};
export type StaffPortal = { reports: StaffReport[]; policy: LoanPolicy | null; as_of: string; can_review: boolean };
// PUT /loan-portal/staff/{id}/policy -> LoanPolicy (JSON body LoanPolicy)
// POST /loan-portal/staff/{id}/reports/{report_id}/review -> StaffReport (multipart)
export type ReviewRequest = {
  action: "confirm" | "request_info" | "reject" | "duplicate" | "reverse";
  version: string;
  note?: string;
  received_cents?: number;
  received_on?: string;
  bank_reference?: string;
  staff_pdf?: File;
  idempotency_key: string;
};
// POST /loan-portal/staff/{id}/reports/{report_id}/attachment -> StaffReport (multipart staff_pdf)

export const wireLabels: Record<WireStatus, string> = {
  pending: "Pending review", needs_info: "More information needed", declined: "Declined",
  duplicate: "Duplicate", unapplied: "Received · awaiting allocation", confirmed: "Confirmed", reversed: "Reversed",
};

export function needsReview(report: WireReport) {
  return ["pending", "needs_info", "unapplied"].includes(report.status);
}

export function reportForm(request: ReportRequest | ReviewRequest | { staff_pdf: File }) {
  const data = new FormData();
  for (const [key, value] of Object.entries(request)) {
    if (value != null) data.set(key, value instanceof Blob ? value : String(value));
  }
  return data;
}

export function uncertainResult(error: unknown) {
  return !(error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status));
}

export function portalError(error: unknown, fallback: string) {
  return error instanceof ApiError && error.status < 500 ? error.message : fallback;
}

export function loanLabel(loan: PortalLoan) {
  return [loan.business_name, loan.closing_reference || "Loan ••" + loan.id.slice(-4)].filter(Boolean).join(" · ");
}

export function loanOption(loan: PortalLoan) {
  return loan.business_name && loan.closing_reference?.startsWith("LOAN-")
    ? loan.business_name + " · ••" + loan.closing_reference.slice(-6)
    : loanLabel(loan);
}

export const maxProofBytes = 10 * 1024 * 1024;
export const proofTypes = "application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp";

// Check that the file matches its extension before opening a local preview.
// The server independently parses and validates the entire upload.
export async function proofFormat(file: File, pdfOnly: boolean) {
  if (!file.size || file.size > maxProofBytes) throw new Error("Choose a nonempty file of 10 MB or less.");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  const name = file.name.toLowerCase();
  const pdf = name.endsWith(".pdf") && header.startsWith("%PDF-");
  const format = pdf ? "application/pdf"
    : /\.jpe?g$/.test(name) && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "image/jpeg"
    : name.endsWith(".png") && header.startsWith("\x89PNG\r\n\x1a\n") ? "image/png"
    : name.endsWith(".webp") && header.startsWith("RIFF") && header.endsWith("WEBP") ? "image/webp" : null;
  if (!format || (pdfOnly && !pdf) || (file.type && file.type !== format)) {
    throw new Error(pdfOnly ? "Select a readable PDF." : "Select a valid PDF, JPEG, PNG or WebP file.");
  }
  if (pdf && !(await file.slice(-1024).text()).includes("%%EOF")) {
    throw new Error("The PDF is incomplete. Download it from your bank again.");
  }
  return format;
}
