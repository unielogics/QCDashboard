"use client";

import Link from "next/link";
import { PortfolioWires } from "@/components/loan-portal/StaffPortal";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Empty, Input, Kpi, KpiRow, Loading, PageHeader, Panel, Select, Sub, Table, Td, Tr } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { amount, calendarDate, servicingHref, servicingPath, stateLabel, stateTone, type LoanPortfolio } from "@/lib/loanServicing";
import styles from "./servicing.module.css";

const pageSize = 40;

export default function LoanPortfolioPage() {
  const { data: user, isLoading, error: userError } = useCurrentUser();
  const api = useAuthedApi();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [offset, setOffset] = useState(0);
  const staff = user?.role === Role.SUPER_ADMIN || user?.role === Role.LOAN_EXEC;
  const portfolio = useQuery({
    queryKey: ["servicing-portfolio", user?.id, status, query, offset], enabled: staff, retry: false,
    queryFn: () => {
      const params = new URLSearchParams({limit: String(pageSize), offset: String(offset)});
      if (status !== "all") params.set("status", status);
      if (query) params.set("q", query);
      return api<LoanPortfolio>(servicingPath + "?" + params);
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault(); setQuery(search.trim()); setOffset(0);
  }
  if (isLoading) return <Loading>Loading loans…</Loading>;
  if (userError) return <Callout tone="bad">Your account could not be loaded. Refresh to try again.</Callout>;
  if (!staff) return <Callout>Loan servicing is available to underwriting staff.</Callout>;
  const data = portfolio.data;
  return <main className={styles.page}>
    <PageHeader title="Loans" lede="Serviced loan portfolio" actions={<BtnLink href="/payments">Payments</BtnLink>} />
    {data && <KpiRow className={styles.metrics}>
      <Kpi label="Loans" value={data.summary.loan_count} sub={data.summary.active_loan_count + " active · " + data.summary.client_count + (data.summary.client_count === 1 ? " client" : " clients")} />
      <Kpi label="Outstanding principal" value={amount(data.summary.outstanding_principal_cents ?? data.summary.known_outstanding_principal_cents)}
        sub={data.summary.unallocated_principal_count > 0 ? "Excludes " + data.summary.unallocated_principal_count + " awaiting payment allocation" : undefined} />
      <Kpi label="Due this month" value={amount(data.summary.due_this_month_cents)} sub={calendarDate(data.as_of) !== "—" ? "As of " + calendarDate(data.as_of) : undefined} />
      <Kpi label="Past due" value={amount(data.summary.past_due_cents)} tone={data.summary.past_due_cents ? "bad" : "mut"} sub={data.summary.overdue_count + (data.summary.overdue_count === 1 ? " overdue loan" : " overdue loans")} />
    </KpiRow>}
    {user && <PortfolioWires userId={user.id} />}
    <Panel title="Loan register" noPad>
      <form className={styles.filters} onSubmit={submit}>
        <Input maxLength={180} value={search} aria-label="Search loans" placeholder="Search business or borrower" onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Loan status" value={status} onChange={(e) => {setStatus(e.target.value); setOffset(0);}}>
          <option value="all">All statuses</option><option value="current">Current</option><option value="overdue">Overdue</option><option value="paid_in_full">Paid in full</option><option value="needs_schedule">Needs schedule</option><option value="refinanced">Refinanced</option>
        </Select>
        <Btn type="submit">Search</Btn>
      </form>
      {portfolio.isLoading && <Loading>Loading portfolio…</Loading>}
      {portfolio.isError && <Callout tone="bad">The portfolio could not be loaded. <Btn onClick={() => void portfolio.refetch()}>Retry</Btn></Callout>}
      {data && (data.items.length ? <>
        <Table keyboardScroll caption="Serviced loans" cols={[{label:"Borrower"},{label:"Outstanding principal",align:"r"},{label:"Next payment"},{label:"Past due",align:"r"},{label:"Maturity"},{label:"Status"}]}>
          {data.items.map((loan) => <Tr key={loan.id}>
            <Td><Link className={styles.primaryLink} href={servicingHref(loan.id)}>{loan.business_name || loan.borrower_name || "Open loan"}</Link>
              <Sub>{[loan.closing_reference || loan.id.slice(0, 8), loan.borrower_name !== loan.business_name && loan.borrower_name].filter(Boolean).join(" · ")}</Sub></Td>
            <Td align="r">{loan.outstanding_principal_cents == null ? "Awaiting allocation" : amount(loan.outstanding_principal_cents)}<Sub>{amount(loan.original_principal_cents)} · {calendarDate(loan.closed_on)}</Sub></Td>
            <Td>{loan.next_due_on ? <>{calendarDate(loan.next_due_on)}<Sub>{amount(loan.next_due_cents)}</Sub></> : "—"}</Td>
            <Td align="r">{amount(loan.past_due_cents)}{loan.days_past_due > 0 && <Sub>{loan.days_past_due} days</Sub>}</Td>
            <Td>{calendarDate(loan.maturity_date)}</Td><Td><CellChip tone={stateTone(loan.status)}>{stateLabel(loan.status)}</CellChip></Td>
          </Tr>)}
        </Table>
      </> : <Empty title={query || status !== "all" ? "No matching loans" : "No serviced loans yet"}>{query || status !== "all" ? "Try a different borrower or status." : "Loans appear here when staff completes a closing."}</Empty>)}
      {data && (offset > 0 || data.total > pageSize) && <div className={styles.pager}>
        <span>{Math.min(offset + 1, data.total)}–{Math.min(offset + data.items.length, data.total)} of {data.total}</span>
        <Btn disabled={!offset} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</Btn>
        <Btn disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>Next</Btn>
      </div>}
    </Panel>
  </main>;
}
