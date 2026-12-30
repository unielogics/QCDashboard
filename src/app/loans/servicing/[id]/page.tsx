"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, IconBtn, Kpi, KpiRow, Loading, PageHeader } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { LoanPayments } from "@/components/loans/LoanPayments";
import { StaffLoanPortal } from "@/components/loan-portal/StaffPortal";
import { CustomerPortalSettings } from "@/components/loan-portal/CustomerPortalSettings";
import { LoanReferences } from "@/components/loans/LoanDocuments";
import { LoanCollectionPolicy } from "@/components/loans/LoanCollectionPolicy";
import { LoanCommunications } from "@/components/loans/LoanCommunications";
import { LoanEconomics } from "@/components/loans/LoanEconomics";
import { LoanInvestorAccess } from "@/components/loans/LoanInvestorAccess";
import { LoanInvestorDocuments } from "@/components/loans/LoanInvestorDocuments";
import { LoanInvestorReport } from "@/components/loans/LoanInvestorReport";
import { LoanMiddeskResearch } from "@/components/loans/LoanMiddeskResearch";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { amount, calendarDate, servicingHref, servicingPath, stateLabel, stateTone, type ServicingDetail } from "@/lib/loanServicing";
import styles from "../../servicing.module.css";

const allLoanViews = [
  ["payments", "Payments"],
  ["wires", "Wire reports & ACH"],
  ["customer", "Customer access"],
  ["rules", "Reminders & late fees"],
  ["economics", "Earnings & fees"],
  ["communications", "Communications"],
  ["research", "Extended Research"],
  ["investors", "Investor access"],
  ["investor-documents", "Investor documents"],
] as const;
type LoanView = typeof allLoanViews[number][0];

export default function ServicingPage({params, searchParams}: {params:{id:string}; searchParams?: {view?: string}}) {
  const router = useRouter();
  const tabsId = useId();
  const initialView = searchParams?.view === "wires" || searchParams?.view === "customer" ? searchParams.view : "payments";
  const [view, setView] = useState<LoanView>(initialView);
  const [marketplaceFocusRequest, setMarketplaceFocusRequest] = useState(0);
  const [visited, setVisited] = useState<Partial<Record<LoanView, boolean>>>({ [initialView]: true });
  function changeView(next: LoanView) { setView(next); setVisited(current => ({ ...current, [next]: true })); }
  const {data:user, isLoading, error} = useCurrentUser();
  const api = useAuthedApi();
  const staff = user?.role === Role.SUPER_ADMIN || user?.role === Role.LOAN_EXEC;
  const loanViews = allLoanViews.filter(([key]) => user?.role === Role.SUPER_ADMIN || !["customer", "investors", "investor-documents"].includes(key));
  const visibleView = loanViews.some(([key]) => key === view) ? view : "payments";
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
      meta={<CellChip tone={stateTone(loan.status)}>{stateLabel(loan.status)}</CellChip>} actions={<><LoanInvestorReport loan={loan} renderTrigger={openReport => <PageActionMenu label="Actions" showLabel items={[
        ...(user.role === Role.SUPER_ADMIN ? [{ label: "Manage customer access", onSelect: () => changeView("customer") }] : []),
        { label: "List for sale", onSelect: () => { setMarketplaceFocusRequest(request => request + 1); changeView("economics"); } },
        { label: "Print report", onSelect: openReport },
      ]} />} /><IconBtn aria-label="Close loan and return to portfolio" title="Close loan" onClick={() => router.push("/loans")}><Icon name="close" size={18} /></IconBtn></>} />
    {loan.refinanced_by_id && <Callout>This loan was refinanced {calendarDate(loan.refinanced_on)}. <BtnLink href={servicingHref(loan.refinanced_by_id)}>Replacement loan</BtnLink></Callout>}
    <KpiRow className={styles.metrics}>
      <Kpi label="Outstanding principal" value={amount(loan.outstanding_principal_cents)} sub={loan.outstanding_principal_cents == null ? "Awaiting payment allocation" : "Original " + amount(loan.original_principal_cents)} />
      <Kpi label="Next payment" value={amount(loan.next_due_cents)} sub={loan.next_due_on ? "Due " + calendarDate(loan.next_due_on) : "No open installment"} />
      <Kpi label="Past due" value={amount(loan.past_due_cents)} tone={loan.past_due_cents > 0 ? "bad" : "mut"} sub={loan.days_past_due ? loan.days_past_due + " days overdue" : undefined} />
      <Kpi label="Maturity" value={calendarDate(loan.maturity_date)} sub={loan.rate_pct == null ? undefined : loan.rate_pct + "% interest rate"} />
    </KpiRow>
    <nav className={styles.loanTabs} role="tablist" aria-label="Loan workspace" onKeyDown={event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const index = loanViews.findIndex(([key]) => key === visibleView);
      const next = event.key === "Home" ? loanViews[0][0] : event.key === "End" ? loanViews[loanViews.length - 1][0] : loanViews[(index + (event.key === "ArrowRight" ? 1 : -1) + loanViews.length) % loanViews.length][0];
      changeView(next); document.getElementById(`${tabsId}-${next}-tab`)?.focus();
    }}>{loanViews.map(([key, label]) => <button key={key} id={`${tabsId}-${key}-tab`} role="tab" type="button" aria-selected={visibleView === key} aria-controls={`${tabsId}-${key}-panel`} tabIndex={visibleView === key ? 0 : -1} onClick={() => changeView(key)}>{label}</button>)}</nav>
    {loanViews.map(([key]) => <section key={key} className={styles.loanTabPanel} role="tabpanel" id={`${tabsId}-${key}-panel`} aria-labelledby={`${tabsId}-${key}-tab`} hidden={visibleView !== key}>
      {visited[key] && (key === "payments" ? <div className={styles.layout}><LoanPayments loan={loan} user={user} /><LoanReferences loan={loan} onFiled={async () => {await detail.refetch();}} /></div>
        : key === "wires" ? <StaffLoanPortal key={loan.id} id={loan.id} userId={user.id} />
        : key === "customer" ? (visibleView === key ? <CustomerPortalSettings key={user.id + loan.id} id={loan.id} userId={user.id} /> : null)
        : key === "rules" ? <LoanCollectionPolicy loan={loan} user={user} />
          : key === "economics" ? <LoanEconomics loan={loan} user={user} marketplaceFocusRequest={marketplaceFocusRequest} />
            : key === "communications" ? <LoanCommunications loan={loan} user={user} />
              : key === "research" ? (visibleView === key ? <LoanMiddeskResearch profileId={loan.profile_id} /> : null)
                : key === "investors" ? <LoanInvestorAccess loanId={loan.id} />
                  : <LoanInvestorDocuments loanId={loan.id} />)}
    </section>)}
  </main>;
}
