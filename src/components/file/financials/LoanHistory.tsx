"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { money } from "@/lib/financialCockpit";
import type { FinancingLoan, FinancingRecord, LoanDecision } from "@/lib/financingPlan";
import { initialDecision } from "@/lib/loanApprovals";
import s from "./Financing.module.css";

type HistoryEntry = { revision: number; version: number; recorded_at: string; loan: FinancingLoan; decision: LoanDecision | null };
type History = { profile_id: string; loan_id: string; entries: HistoryEntry[] };

export function LoanHistory({ record, loanId, label }: { record: FinancingRecord; loanId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const api = useAuthedApi();
  const { authScope } = useCurrentUser();
  const profileId = record.profile_id;
  const history = useQuery({
    queryKey: ["financing-history", profileId, authScope, loanId, record.revision],
    enabled: open && !!record.versions[loanId],
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await api<History>("/application-profiles/" + encodeURIComponent(profileId) + "/financing-plan/loans/" + encodeURIComponent(loanId) + "/history", { signal });
      if (data.profile_id !== profileId || data.loan_id !== loanId || !data.entries.every(row => row.loan.id === loanId)) throw new Error("Unexpected loan history.");
      return data.entries;
    },
  });
  if (!record.versions[loanId]) return null;
  return <details className={s.card} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className={s.link}>Terms and decision history · {label}</summary>
    {history.isLoading && <p>Loading saved revisions…</p>}
    {history.isError && <p>Could not load this loan’s history. <Btn size="sm" onClick={() => void history.refetch()}>Retry</Btn></p>}
    {history.data && <div className={s.scroll}>
      <table className={s.table} aria-label="Loan history">
        <thead><tr><th>Recorded</th><th>Terms</th><th>Desk</th><th>Lender</th><th>Client</th><th>Closing</th><th>Notes</th></tr></thead>
        <tbody>{history.data.map(({ revision, version, loan, decision, recorded_at }) => {
          const d = decision ?? initialDecision;
          return <tr key={revision}>
            <th scope="row">{new Date(recorded_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })} ET<small>Revision {revision}</small></th>
            <td>v{version} · {loan.amount_mode === "built" ? "Built from payoffs" : money(loan.amount)}
              <small>{loan.name} · {loan.rate_pct}% · {loan.term_months} mo · {loan.included ? "In plan" : "Outside plan"}</small></td>
            <td className={s.status}>{d.desk}</td>
            <td className={s.status}>{d.lender}<small>{d.conditions.length ? d.conditions.filter(c => c.cleared).length + " of " + d.conditions.length + " cleared" : ""}</small></td>
            <td className={s.status}>{d.client}</td>
            <td className={s.status}>{d.closing}<small>{d.closing_date}</small></td>
            <td><small>{d.note || "—"}</small></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </details>;
}
