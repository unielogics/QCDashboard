"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Loading } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { amount, calendarDate, servicingHref, stateLabel } from "@/lib/loanServicing";
import { loanLabel, needsReview, portalError, portalPath, staffPath, wireLabels,
  type LoanPolicy, type ReviewQueueLoan, type StaffPortal, type StaffReport } from "@/lib/loanPortal";
import { ReviewWire } from "./ReviewWire";
import s from "./portal.module.css";

export function PortfolioWires({ userId }: { userId: string }) {
  const api = useAuthedApi();
  const queue = useQuery({
    queryKey: ["portal-review-queue", userId], retry: false, refetchInterval: 60_000,
    queryFn: ({ signal }) => api<{ items: ReviewQueueLoan[] }>(portalPath + "/staff", { signal }),
  });
  if (queue.error) return <Callout tone="warn">Couldn’t load transfer reports. <Btn onClick={() => void queue.refetch()}>Retry</Btn></Callout>;
  const rows = queue.data?.items ?? [];
  if (!rows.length) return null;
  const count = rows.reduce((n, item) => n + item.pending_count, 0);
  return <div className={s.portal}>
    <details className={s.card}>
      <summary>{count} transfer {count === 1 ? "report needs" : "reports need"} review</summary>
      {rows.map(row => <div className={s.row} key={row.id}>
        <div><strong>{loanLabel(row)}</strong><small>{row.pending_count} open · Oldest {calendarDate(row.oldest_submitted_at)}</small></div>
        <Link href={servicingHref(row.id) + "?view=wires"}>Review reports</Link>
      </div>)}
    </details>
  </div>;
}

const allocationOrders = [
  ["fees", "interest", "principal"], ["fees", "principal", "interest"],
  ["interest", "principal", "fees"], ["interest", "fees", "principal"],
  ["principal", "interest", "fees"], ["principal", "fees", "interest"],
];

function PaymentRules({ id, policy, onSaved }: { id: string; policy: LoanPolicy | null; onSaved: (data: LoanPolicy) => void }) {
  const api = useAuthedApi();
  const [order, setOrder] = useState(policy?.allocation_order.join(",") ?? "");
  const [overdue, setOverdue] = useState(policy ? String(policy.overdue_first) : "");
  const [method, setMethod] = useState(policy?.extra_principal_method ?? "");
  const [agreement, setAgreement] = useState(policy?.agreement_reference ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!order || !overdue || !agreement.trim() || !method || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<LoanPolicy>(staffPath(id) + "/policy", {
        method: "PUT", body: JSON.stringify({
          version: policy?.version ?? 0, allocation_order: order.split(","), overdue_first: overdue === "true",
          extra_principal_method: method, agreement_reference: agreement.trim(),
        }),
      });
      onSaved(data);
    } catch (error) {
      setError(portalError(error, "Couldn’t save the allocation policy. Refresh the loan and check the current version."));
    } finally { setBusy(false); }
  }
  return <details className={s.card} open={!policy?.ready}>
    <summary>Payment allocation settings · {policy ? "Version " + policy.version : "Setup required"}</summary>
    <form className={s.stack} onSubmit={save}>
      <p className={s.muted}>Use the signed terms for this loan. Saving new rules preserves all previous allocations.</p>
      {policy && !policy.ready && <p className={s.warning}>Loan terms have changed. Check and save these rules again before applying funds.</p>}
      <fieldset className={s.fields} disabled={busy}>
        <label>Partial payment order
          <select value={order} onChange={e => setOrder(e.target.value)} required>
            <option value="">Select order</option>
            {allocationOrders.map(parts => <option key={parts.join(",")} value={parts.join(",")}>{parts.map(stateLabel).join(" → ")}</option>)}
          </select>
        </label>
        <label>Overdue installments
          <select value={overdue} onChange={e => setOverdue(e.target.value)} required>
            <option value="">Select priority</option>
            <option value="true">Oldest overdue payments first</option>
            <option value="false">Current or upcoming payment first</option>
          </select>
        </label>
        <label>Extra principal on amortizing payments
          <select value={method} onChange={e => setMethod(e.target.value)} required>
            <option value="">Select calculation</option>
            <option value="keep_payment">Keep payment and adjust payoff or balloon</option>
            <option value="recast">Lower payments over remaining schedule</option>
          </select>
        </label>
        <label>Agreement reference<input value={agreement} onChange={e => setAgreement(e.target.value)}
          maxLength={160} placeholder="Signed terms or section" required /></label>
      </fieldset>
      <small>During interest-only periods, extra funds cover future payments without reducing principal.</small>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <div><button className={s.primary} disabled={busy || !agreement.trim() || !order || !method || !overdue}>
        {busy ? "Saving…" : "Save allocation settings"}
      </button></div>
    </form>
  </details>;
}

export function StaffLoanPortal({ id, userId, onInstructions }: { id: string; userId: string; onInstructions?: () => void }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const key = ["loan-portal-review", userId, id];
  const detail = useQuery({
    queryKey: key, retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => api<StaffPortal>(staffPath(id), { signal }),
  });
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  const data = detail.data;
  if (detail.isLoading) return <Loading>Loading transfer reports…</Loading>;
  if (detail.error || !data) return <Callout tone="bad">
    {portalError(detail.error, "Couldn’t load transfer reports.")} <Btn onClick={() => void detail.refetch()}>Retry</Btn>
  </Callout>;
  if (!data.can_review) return <Callout>This account cannot review transfers.</Callout>;
  const open = data.reports.filter(needsReview);
  const reports = [...open, ...data.reports.filter(report => !needsReview(report))];
  const report = reports.find(item => item.id === selected) ?? reports[0];
  function refresh() {
    void detail.refetch();
    for (const name of ["portal-review-queue", "servicing-portfolio", "servicing-payments", "servicing-detail",
      "servicing-economics", "loan-collection-activity", "loan-portal-detail"]) {
      void cache.invalidateQueries({ queryKey: [name] });
    }
  }
  function onSaved(result: StaffReport) {
    setNotice("Report updated · " + wireLabels[result.status]);
    setSelected(result.id);
    cache.setQueryData<StaffPortal>(key, old => old && ({ ...old, reports: old.reports.map(row => row.id === result.id ? result : row) }));
    refresh();
  }
  return <div className={s.portal}>
    <div className={s.row}>
      <h2>Transfer reports · {open.length} open</h2>
      <div className={s.actions}>
        {onInstructions && <button type="button" className={s.textButton} onClick={onInstructions}>Wire &amp; ACH instructions</button>}
        <button type="button" className={s.secondary} onClick={() => void detail.refetch()} disabled={detail.isFetching}>
          {detail.isFetching ? "Refreshing…" : "Refresh reports"}
        </button>
      </div>
    </div>
    {notice && <p className={s.success} role="status">{notice}</p>}
    <PaymentRules key={data.policy?.version ?? 0} id={id} policy={data.policy}
      onSaved={policy => {
        cache.setQueryData<StaffPortal>(key, old => old && ({ ...old, policy }));
        setNotice("Allocation settings saved · Version " + policy.version);
        refresh();
      }} />
    {!report ? <section className={s.card}><p>No customers have reported a transfer on this loan.</p></section> : <>
      <label>Customer transfer
        <select value={report.id} onChange={e => { setSelected(e.target.value); setNotice(""); }}>
          {reports.map(row => <option key={row.id} value={row.id}>
            {row.transfer_method === "ach" ? "Bank ACH" : "Wire"} · {wireLabels[row.status]} · {calendarDate(row.sent_on)} · {amount(row.amount_cents)} · {row.reference}
          </option>)}
        </select>
      </label>
      <ReviewWire key={JSON.stringify([report.id, report.version, report.status, data.policy?.version])}
        id={id} report={report} onSaved={onSaved} asOf={data.as_of.slice(0, 10)} />
    </>}
  </div>;
}
