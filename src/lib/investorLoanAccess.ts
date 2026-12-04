export const investorLoanAdminPath = (loanId: string) => `/capital/admin/loans/${encodeURIComponent(loanId)}`;

export interface LoanInvestorAccess {
  member_id: string;
  user_id: string;
  name: string | null;
  email: string;
  status: string;
  cleared: boolean;
  assigned: boolean;
  granted_at: string | null;
  revoked_at: string | null;
}

export interface InvestorLoanDocument {
  id: string;
  kind: "bucket" | "contract" | "receipt" | "accepted_terms" | "collateral_schedule" | "investment_closing_costs";
  title: string;
  file_name: string;
  content_type: string;
  size_bytes: number | null;
  created_at: string | null;
  download_kind: "signed_url" | "pdf";
  download_path: string;
  can_unlink: boolean;
  bucket_file_id?: string;
}

export interface InvestorLoanDocuments {
  items: InvestorLoanDocument[];
  bucket: { id: string; name: string } | null;
}

export interface InvestorDocumentCandidate {
  id: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string | null;
  linked: boolean;
  preview_path?: string | null;
}

export function investorEligibility(status: string, cleared: boolean): string {
  if (status === "suspended") return "Suspended · access blocked";
  if (cleared) return "Cleared for access";
  if (status === "waiting") return "Waiting period · access pending";
  return "Approval pending · access pending";
}
