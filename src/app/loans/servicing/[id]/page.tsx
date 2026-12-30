"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, IconBtn, Kpi, KpiRow, Loading, PageHeader } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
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
  ["payments", "Payments", "dollar"],
  ["instructions", "Wire & ACH instructions", "sliders"],
  ["wires", "Transfer reports", "docCheck"],
  ["customer", "Customer access", "user"],
  ["communications", "Communications", "mail"],
  ["rules", "Reminders & late fees", "bell"],
  ["economics", "Earnings & fees", "trend"],
  ["research", "Extended Research", "search"],
  ["investors", "Investor access", "key"],
  ["investor-documents", "Investor documents", "doc"],
] as const;
type LoanView = typeof allLoanViews[number][0];

function LoanNavigation({ id, views, current, onChange }: {
  id: string; views: readonly typeof allLoanViews[number][]; current: LoanView; onChange: (view: LoanView) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = bar.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Use the space inside the dashboard, which changes when the sidebar opens.
  const capacity = width >= 1120 ? 6 : width >= 940 ? 5 : width >= 760 ? 4 : width >= 560 ? 3 : 2;
  const tabs = views.slice(0, capacity);
  const selected = views.find(([key]) => key === current)!;
  if (!tabs.includes(selected)) tabs[tabs.length - 1] = selected;
  const more = views.filter(tab => !tabs.includes(tab));
  return <div ref={bar} className={styles.loanNav}>
    <WorkspaceTabs id={id} label="Loan workspace" value={current} onChange={key => onChange(key as LoanView)}
      tabs={tabs.map(([value, label, icon]) => ({ value, label, icon: width >= 560 ? <Icon name={icon} /> : undefined }))} />
    {more.length > 0 && <PageActionMenu label="More loan sections" showLabel triggerLabel="More"
      items={more.map(([key, label]) => ({
        label, group: key.startsWith("investor") ? "Investors" : "Loan servicing", onSelect: () => onChange(key),
      }))} />}
  </div>;
}

export default function ServicingPage({params, searchParams}: {params:{id:string}; searchParams?: {view?: string}}) {
  const router = useRouter();
  const tabsId = useId();
  const initialView = searchParams?.view === "wires" || searchParams?.view === "customer" || searchParams?.view === "instructions" ? searchParams.view : "payments";
  const [view, setView] = useState<LoanView>(initialView);
  const [marketplaceFocusRequest, setMarketplaceFocusRequest] = useState(0);
  const [visited, setVisited] = useState<Partial<Record<LoanView, boolean>>>({ [initialView]: true });
  function changeView(next: LoanView) { setView(next); setVisited(current => ({ ...current, [next]: true })); }
  const {data:user, isLoading, error} = useCurrentUser();
  const api = useAuthedApi();
  const staff = user?.role === Role.SUPER_ADMIN || user?.role === Role.LOAN_EXEC;
  const admin = user?.role === Role.SUPER_ADMIN;
  const loanViews = allLoanViews.filter(([key]) => admin || !["customer", "instructions", "investors", "investor-documents"].includes(key));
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
    <LoanNavigation id={tabsId} views={loanViews} current={visibleView} onChange={changeView} />
    {loanViews.map(([key]) => <section key={key} className={styles.loanTabPanel} role="tabpanel" id={`${tabsId}-panel-${key}`} aria-labelledby={visibleView === key ? `${tabsId}-tab-${key}` : undefined} hidden={visibleView !== key}>
      {(visibleView === key || visited[key]) && (key === "payments" ? <div className={styles.layout}><LoanPayments loan={loan} user={user} /><LoanReferences loan={loan} onFiled={async () => {await detail.refetch();}} /></div>
        : key === "wires" ? <StaffLoanPortal key={loan.id} id={loan.id} userId={user.id} onInstructions={admin ? () => changeView("instructions") : undefined} />
        : key === "customer" || key === "instructions" ? (visibleView === key ? <CustomerPortalSettings key={user.id + loan.id} id={loan.id} userId={user.id} section={key} onInstructions={() => changeView("instructions")} /> : null)
        : key === "rules" ? <LoanCollectionPolicy loan={loan} user={user} />
          : key === "economics" ? <LoanEconomics loan={loan} user={user} marketplaceFocusRequest={marketplaceFocusRequest} />
            : key === "communications" ? <LoanCommunications loan={loan} user={user} />
              : key === "research" ? (visibleView === key ? <LoanMiddeskResearch profileId={loan.profile_id} /> : null)
                : key === "investors" ? <LoanInvestorAccess loanId={loan.id} />
                  : <LoanInvestorDocuments loanId={loan.id} />)}
    </section>)}
  </main>;
}
