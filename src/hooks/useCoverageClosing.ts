"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";

export type ClosingTerms = {
  profileId: string;
  kind: "application_term_sheet" | "production_term_sheet";
  termSheetId: string;
  version: number;
};

export type CoverageClosing = {
  profile_id: string;
  kind: ClosingTerms["kind"];
  term_sheet_id: string;
  term_sheet_version: number;
  status: "awaiting_decision" | "accepted" | "declined" | "scheduled" | "closed" | "superseded";
  revision: number;
  as_of: string;
  accepted_on: string | null;
  closing_date: string | null;
  first_payment_date: string | null;
  contracted_first_payment_date?: string | null;
  creditor_name: string | null;
  loan_principal: string | null;
  servicing_loan_id: string | null;
  debt_id?: string | null;
  payoffs: { debt_id: string; lender: string; amount: string | number }[];
  blockers: string[];
  funding_blockers: string[];
};

export const closingStatusLabel: Record<CoverageClosing["status"], string> = {
  awaiting_decision: "Awaiting client response", accepted: "Accepted", declined: "Declined",
  scheduled: "Closing scheduled", closed: "Funded", superseded: "Superseded",
};

export function requireSameTerms(data: CoverageClosing, ref: ClosingTerms) {
  if (data?.profile_id !== ref.profileId || data.kind !== ref.kind || data.term_sheet_id !== ref.termSheetId || data.term_sheet_version !== ref.version) {
    throw new Error("The saved terms version changed. Reopen the current term sheet.");
  }
  return data;
}

export function coverageClosingPath(profileId: string) {
  return `/application-profiles/${encodeURIComponent(profileId)}/coverage-closing`;
}

export function useCoverageClosing(ref: ClosingTerms | null, active = true) {
  const api = useAuthedApi();
  const staff = useCurrentUser();
  const canRead = Boolean(staff.authScope && (staff.data?.role === Role.SUPER_ADMIN || staff.data?.role === Role.LOAN_EXEC));
  const queryKey = ["coverage-closing", ref?.profileId, ref?.kind, ref?.termSheetId, ref?.version, staff.authScope];
  const query = useQuery({
    queryKey, retry: false, enabled: active && !!ref && canRead,
    queryFn: async ({ signal }) => {
      if (!ref || !canRead) throw new Error("A staff session and a saved term sheet are required.");
      const params = new URLSearchParams({ kind: ref.kind, term_sheet_id: ref.termSheetId });
      return requireSameTerms(await api<CoverageClosing>(coverageClosingPath(ref.profileId) + "?" + params, { signal }), ref);
    },
  });
  return { ...query, queryKey, canRead };
}
