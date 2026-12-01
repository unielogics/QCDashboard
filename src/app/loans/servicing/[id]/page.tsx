"use client";

import { useQuery } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Kpi, KpiRow, Loading, PageHeader } from "@/components/ds";
import { LoanPayments } from "@/components/loans/LoanPayments";
import { LoanReferences } from "@/components/loans/LoanDocuments";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { amount, calendarDate, servicingHref, servicingPath, stateLabel, stateTone, type ServicingDetail } from "@/lib/loanServicing";
import styles from "../../servicing.module.css";

export default function ServicingPage({params}: {params:{id:string}}) {
  const {data:user, isLoading, error} = useCurrentUser();
  const api = useAuthedApi();
  const staff = user?.role === Role.SUPER_ADMIN || user?.role === Role.LOAN_EXEC;
  const detail = useQuery({
    queryKey:["servicing-detail", user?.id, params.id], enabled:staff, retry:false,
    queryFn:() => api<ServicingDetail>(servicingPath + "/" + encodeURIComponent(params.id)),
  });
  if (isLoading) return <Loading>Loading loan.</Loading>;
  if (error) return <Callout tone="bad">Could not load your account. Refresh to try again.</Callout>;
  if (!staff || !user) return <Callout>Loan servicing is available to underwriting staff.</Callout>;
  if (detail.isLoading) return <Loading>Loading loan records.</Loading>;
  if (detail.isError || !detail.data) return <Callout tone="bad">Could not load this loan. <Btn onClick={() => void detail.refetch()}>Retry</Btn> <BtnLink href="/loans">Loan portfolio</BtnLink></Callout>;
  const loan = detail.data;
  return <main className={styles.page} key={loan.id}>
    <PageHeader title={loan.business_name || loan.borrower_name || "Serviced loan"} lede={["Loan servicing", loan.borrower_name !== loan.business_name && loan.borrower_name].filter(Boolean).join(" · ")}
      meta={<CellChip tone={stateTone(loan.status)}>{stateLabel(loan.status)}</CellChip>} actions={<BtnLink href="/loans">Loan portfolio</BtnLink>} />
    {loan.refinanced_by_id && <Callout>This loan was refinanced {calendarDate(loan.refinanced_on)}. <BtnLink href={servicingHref(loan.refinanced_by_id)}>Replacement loan</BtnLink></Callout>}
    <KpiRow className={styles.metrics}>
      <Kpi label="Outstanding principal" value={amount(loan.outstanding_principal_cents)} sub={loan.outstanding_principal_cents == null ? "Awaiting payment allocation" : "Original " + amount(loan.original_principal_cents)} />
      <Kpi label="Next payment" value={amount(loan.next_due_cents)} sub={loan.next_due_on ? "Due " + calendarDate(loan.next_due_on) : "No open installment"} />
      <Kpi label="Past due" value={amount(loan.past_due_cents)} tone={loan.past_due_cents > 0 ? "bad" : "mut"} sub={loan.days_past_due ? loan.days_past_due + " days overdue" : undefined} />
      <Kpi label="Maturity" value={calendarDate(loan.maturity_date)} sub={loan.rate_pct == null ? undefined : loan.rate_pct + "% interest rate"} />
    </KpiRow>
    <div className={styles.layout}><LoanPayments loan={loan} user={user} /><LoanReferences loan={loan} onFiled={async () => {await detail.refetch();}} /></div>
  </main>;
}
