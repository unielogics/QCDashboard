"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Empty, Loading, Panel, Sub, Table, Td, Tr } from "@/components/ds";
import { LoanAch } from "./LoanAch";
import { useAuthedApi } from "@/hooks/useApi";
import { amount, calendarDate, servicingPath, stateLabel, stateTone, type ServicingDetail, type ServicingPayments, type ServicingInstallment } from "@/lib/loanServicing";
import type { User } from "@/lib/types";
import { LoanDocument } from "./LoanDocuments";
import { ManualReceipt } from "./ManualReceipt";
import styles from "@/app/loans/servicing.module.css";

const installmentPageSize = 12;
const paymentPageSize = 15;
type PaymentView = "Schedule" | "Payment history" | "Plaid ACH";

function Pager({page, total, size, onPage}: {page:number; total:number; size:number; onPage:(page:number)=>void}) {
  if (total <= size) return null;
  return <div className={styles.pager}><span>Page {page + 1} of {Math.ceil(total / size)}</span>
    <Btn size="sm" disabled={!page} onClick={() => onPage(page - 1)}>Previous</Btn>
    <Btn size="sm" disabled={(page + 1) * size >= total} onClick={() => onPage(page + 1)}>Next</Btn></div>;
}

export function LoanPayments({loan, user}: {loan:ServicingDetail; user:User}) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const key = ["servicing-payments", user.id, loan.id];
  const payments = useQuery({queryKey:key, queryFn:() => api<ServicingPayments>(servicingPath + "/" + encodeURIComponent(loan.id) + "/payments"), retry:false});
  const [view, setView] = useState<PaymentView>("Schedule");
  const scheduleTab = useRef<HTMLButtonElement>(null);
  const [schedulePage, setSchedulePage] = useState<number | null>(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [selected, setSelected] = useState<ServicingInstallment | null>(null);
  const [confirmation, setConfirmation] = useState("");
  function refresh() {
    void cache.invalidateQueries({queryKey:["servicing-portfolio"]});
    void cache.invalidateQueries({queryKey:["servicing-detail", user.id, loan.id]});
    void cache.invalidateQueries({queryKey:["servicing-economics", user.id, loan.id]});
    void cache.invalidateQueries({queryKey:key});
    void cache.invalidateQueries({queryKey:["payments","private-plan-preview",loan.profile_id]});
  }
  if (payments.isLoading) return <Loading>Loading payment ledger.</Loading>;
  if (payments.isError || !payments.data) return <Callout tone="bad">Could not load the payment ledger. <Btn onClick={() => void payments.refetch()}>Retry</Btn></Callout>;
  const data = payments.data;
  const initialPage = Math.floor(Math.max(0, data.installments.findIndex((item) => item.remaining_cents > 0)) / installmentPageSize);
  const page = Math.min(schedulePage ?? initialPage, Math.max(0, Math.ceil(data.installments.length / installmentPageSize) - 1));
  const selectedRow = data.installments.find((item) => item.id === selected?.id) || selected;
  return <section className={styles.stack} aria-label="Loan payments">
    <Panel title="Payments" sub={"Ledger as of " + calendarDate(data.as_of)}>
      <dl className={styles.pairs}><dt>Scheduled total</dt><dd>{amount(data.summary.scheduled_cents)}</dd>
        <dt>Payments &amp; credits applied</dt><dd>{amount(data.summary.paid_cents)}</dd>
        <dt>Scheduled payments remaining</dt><dd>{amount(data.summary.remaining_scheduled_cents)}</dd>
        <dt>Plaid ACH</dt><dd><CellChip tone={stateTone(data.ach.status || "unavailable")}>{stateLabel(data.ach.status || "unavailable")}</CellChip></dd></dl>
    </Panel>
    {confirmation && <div role="status"><Callout tone="ok">{confirmation}</Callout></div>}
    {selectedRow && <ManualReceipt key={selectedRow.id} loan={loan} installment={selectedRow} today={data.as_of}
      onClose={() => setSelected(null)} onSaved={(updated) => {
        cache.setQueryData(key, updated);
        setConfirmation("Manual payment recorded for installment " + selectedRow.sequence + ".");
        setSelected(null); setHistoryPage(0); setView("Payment history"); refresh();
      }} />}
    <div className={styles.tabs} role="group" aria-label="Payment views">
      {(["Schedule","Payment history","Plaid ACH"] as const).map((name) => <button key={name} ref={name === "Schedule" ? scheduleTab : undefined} type="button" aria-pressed={name === view} onClick={() => setView(name)}>{name}</button>)}
    </div>
    {view === "Schedule" && <Panel title="Installments" noPad>
      {data.installments.length ? <Table keyboardScroll caption="Repayment schedule" cols={[{label:"Due date"},{label:"Scheduled",align:"r"},{label:"Remaining",align:"r"},{label:"Status"},{label:"Receipt"}]}>
        {data.installments.slice(page * installmentPageSize, (page + 1) * installmentPageSize).map((item) => <Tr key={item.id}>
          <Td><span className={styles.dateCell}>{calendarDate(item.due_date)}</span><Sub>Installment {item.sequence}</Sub></Td>
          <Td align="r">{amount(item.amount_cents)}{item.principal_cents != null && <Sub>{amount(item.principal_cents)} principal</Sub>}</Td>
          <Td align="r">{amount(item.remaining_cents)}{item.refinanced_cents > 0 && <Sub>{amount(item.refinanced_cents)} refinanced</Sub>}</Td>
          <Td><CellChip tone={stateTone(item.status)}>{stateLabel(item.status)}</CellChip>{item.days_past_due > 0 && <Sub>{item.days_past_due} days late</Sub>}</Td>
          <Td>{item.can_record_manual && loan.bucket ? <Btn size="sm" disabled={!!selected} aria-label={"Report payment for installment " + item.sequence} onClick={() => {setConfirmation(""); setSelected(item);}}>Report payment</Btn>
            : item.remaining_cents > 0 ? <Sub>{item.manual_blocker || (!loan.bucket ? "Link a document bucket to attach proof." : "Unavailable")}</Sub> : "—"}</Td>
        </Tr>)}
      </Table> : <Empty title="No installments on file">Review the accepted term sheet and payment schedule.</Empty>}
      <Pager page={page} size={installmentPageSize} total={data.installments.length} onPage={setSchedulePage} />
    </Panel>}
    {view === "Payment history" && <Panel title="Payment activity" noPad>
      {data.history.length ? <Table keyboardScroll caption="Recorded payments" cols={[{label:"Date"},{label:"Method / reference"},{label:"Amount",align:"r"},{label:"Status"},{label:"Proof"}]}>
        {data.history.slice(historyPage * paymentPageSize, (historyPage + 1) * paymentPageSize).map((entry) => <Tr key={entry.id}>
          <Td>{calendarDate(entry.date)}</Td>
          <Td>{entry.method === "manual" ? "Manual" : entry.method === "client_credit" ? "Client credit · noncash" : entry.method === "wire" ? "Wire" : entry.method === "external_ach" ? "Bank ACH" : "Plaid ACH"}
            <Sub>{entry.reference}</Sub>
            {entry.component && <Sub>{stateLabel(entry.component)} allocation · Installment {data.installments.find(row => row.id === entry.installment_id)?.sequence ?? "—"}</Sub>}
          </Td>
          <Td align="r">{amount(entry.amount_cents)}{(entry.refunded_cents ?? 0) > 0 && <Sub>{amount(entry.refunded_cents)} refunded</Sub>}</Td><Td><CellChip tone={stateTone(entry.status)}>{stateLabel(entry.status)}</CellChip></Td>
          <Td>{entry.proof_path ? <LoanDocument path={entry.proof_path} title={"Receipt " + (entry.reference || entry.id)} /> : "—"}</Td>
        </Tr>)}
      </Table> : <Empty title="No payment activity">Wire payments, manual receipts, Plaid ACH activity and noncash client credits appear here.</Empty>}
      <Pager page={historyPage} total={data.history.length} size={paymentPageSize} onPage={setHistoryPage} />
    </Panel>}
    {view === "Plaid ACH" && <LoanAch loan={loan} data={data.ach} refresh={refresh}
      onShowSchedule={() => {setView("Schedule"); setSchedulePage(null); scheduleTab.current?.focus();}}
      onLinked={(updated) => {cache.setQueryData(key, updated); refresh();}} />}
  </section>;
}
