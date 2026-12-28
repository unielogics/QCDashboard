"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { PageHeader } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { ReportTabs } from "@/components/operator/ReportTabs";
import { navForRole } from "@/components/shell/nav.config";
import { useAuthedApi, useCurrentUser, useDashboardReport, useLoans } from "@/hooks/useApi";
import { useFilesOverview } from "@/hooks/useFilesOverview";
import { LoanStage, LoanStageOptions, LoanType } from "@/lib/enums.generated";
import { filesOverviewRange, filesOverviewToday } from "@/lib/filesOverview";
import { QC_FMT } from "@/lib/fmt";
import type { DashboardReport } from "@/lib/types";
import { closeHistory } from "./closeHistory";
import { FinancialSummary } from "./FinancialSummary";
import { isExecutiveFinancials, noun, percent, usd, type ExecutiveFinancials } from "./financials";
import styles from "./page.module.css";

const TYPE_LABELS: Record<string, string> = {
  [LoanType.DSCR]: "DSCR",
  [LoanType.FIX_AND_FLIP]: "Fix & Flip",
  [LoanType.GROUND_UP]: "Ground Up",
  [LoanType.BRIDGE]: "Bridge",
  [LoanType.PORTFOLIO]: "Portfolio",
  [LoanType.CASH_OUT_REFI]: "Cash-Out Refi",
};

function FundingChart({ history, ledger, today }: {
  history: ReturnType<typeof closeHistory>;
  ledger?: ExecutiveFinancials;
  today: string;
}) {
  const months = ledger ? ledger.funding.months.map(row => ({
    key: row.month, count: row.profiles, value: row.principal_usd,
    label: new Date(row.month + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
  })) : history.months;
  const title = ledger ? "Confirmed funding" : "Funded loans by close date";
  const unit = ledger ? "confirmation" : "loan";
  const [selected, select] = useState(11);
  const [volume, setVolume] = useState(true);
  const current = months[selected];
  const values = months.map(m => volume ? m.value : m.count);
  const high = Math.max(...values.map(n => n ?? 0));
  const step = 10 ** Math.floor(Math.log10(high || 1));
  const scale = Math.max(2, Math.ceil(high / (2 * step)) * step * 2);
  const tick = (value: number) => volume ? usd(value).replace(/,000,000$/, "M").replace(/,000$/, "k") : QC_FMT.num(value);
  const through = new Date((ledger?.through ?? today) + "T12:00:00Z").toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  });
  return <section aria-label={title} className={styles.panel}>
    <div className={styles.row}>
      <h2>{title}</h2>
      <div role="group" aria-label="Chart measure" className={styles.switcher}>
        <button type="button" aria-pressed={volume} onClick={() => setVolume(true)}>Volume</button>
        <button type="button" aria-pressed={!volume} onClick={() => setVolume(false)}>Count</button>
      </div>
    </div>
    {months.some(m => m.count > 0) ? <>
      <div className={styles.readout} aria-live="polite" aria-atomic="true">
        <strong>{volume ? usd(current.value) : noun(current.count, unit)}</strong>
        <span>{current.label} · {volume ? noun(current.count, unit) : usd(current.value)}{selected === 11 ? " to date" : ""}</span>
      </div>
      <div className={styles.chart} role="group" aria-label="Monthly loan totals">
        <div className={styles.axis} aria-hidden>{[scale, scale / 2, 0].map(n => <span key={n}>{tick(n)}</span>)}</div>
        <div className={styles.plot}>
          {months.map((m, i) => <button key={m.key} type="button" aria-pressed={i === selected}
            aria-label={m.label + ", " + noun(m.count, unit) + ", " + (m.value === null ? "amount unavailable" : usd(m.value))}
            onClick={() => select(i)} onFocus={() => select(i)} onMouseEnter={() => select(i)}
            onKeyDown={e => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const adjacent = e.key === "ArrowRight" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
              if (adjacent instanceof HTMLButtonElement) adjacent.focus();
            }}>
            {values[i] === null ? <b aria-hidden>—</b> : <i aria-hidden style={{ height: ((values[i] ?? 0) / scale * 100) + "%" }} />}
            <span aria-hidden>{m.label[0]}<span>{m.label.slice(1, 3)}</span></span>
          </button>)}
        </div>
      </div>
    </> : <p className={styles.empty}>{ledger ? "No confirmed funding in the past 12 months." : "No funded loans have a recorded close date in the past 12 months."}</p>}
    <p>{months[0].label} – {through} ET · {ledger ? "Principal by actual funding date." : "Loan register · Only loans currently marked funded."}</p>
    {ledger ? <p>{ledger.funding.profiles
      ? "All dates · " + usd(ledger.funding.principal_usd) + " across " + noun(ledger.funding.profiles, "confirmation")
      : "Only actual funding confirmations count here. Register stages are reported separately."}</p>
      : history.omitted > 0 && <p>{noun(history.omitted)} excluded for missing, invalid or future close dates.</p>}
  </section>;
}

function LoanBreakdown({ report }: { report: DashboardReport }) {
  const [types, showTypes] = useState(false);
  const rows = types ? report.by_type.map(r => ({ ...r, label: TYPE_LABELS[r.type] ?? r.type, funded: false }))
    : report.by_stage.map(r => ({
      ...r, label: LoanStageOptions.find(o => o.value === r.stage)?.label ?? r.stage, funded: r.stage === LoanStage.FUNDED,
    }));
  const max = Math.max(1, ...rows.map(row => row.value));
  return <section className={styles.panel} aria-label="Loan mix">
    <div className={styles.row}>
      <h2>Loan mix</h2>
      <div role="group" aria-label="Group loans by" className={styles.switcher}>
        <button type="button" aria-pressed={!types} onClick={() => showTypes(false)}>Stage</button>
        <button type="button" aria-pressed={types} onClick={() => showTypes(true)}>Type</button>
      </div>
    </div>
    {rows.some(r => r.count > 0) ? <table className={styles.table} aria-label={types ? "Loans by type" : "Loans by stage"}>
      <thead><tr><th scope="col">{types ? "Type" : "Stage"}</th><th scope="col">Loans</th><th aria-hidden /><th scope="col">Volume</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.label} data-funded={r.funded || undefined}>
        <th scope="row">{r.label}</th>
        <td>{QC_FMT.num(r.count)}</td>
        <td aria-hidden><div><i style={{ width: (r.value / max * 100) + "%" }} /></div></td>
        <td>{usd(r.value)}</td>
      </tr>)}</tbody>
    </table> : <p className={styles.empty}>No loans in this portfolio.</p>}
    <p>Loan register · Active and funded stages across all dates.</p>
  </section>;
}

export default function ReportsPage() {
  const viewer = useCurrentUser();
  if (!viewer.authReady || viewer.isLoading) return <p role="status">Checking access…</p>;
  const nav = navForRole(viewer.data?.role);
  const operator = ["super_admin", "loan_exec"].includes(viewer.data?.role ?? "");
  if (!viewer.authScope || !viewer.data?.id || viewer.data.account_status !== "active" ||
      (operator && (viewer.data.can_access_funding !== true ||
        (viewer.data.consoles !== undefined && !viewer.data.consoles?.some(c => c.key === "funding")))) ||
      ![...nav.groups, ...nav.tools].some(group => group.items.some(item => item.href === "/reports"))) {
    return <p role="alert">Reports are unavailable for this account.</p>;
  }
  const identity = viewer.authScope + "/" + viewer.data.id + "/" + viewer.data.role;
  return <ExecutiveReport key={identity} identity={identity} operator={operator} />;
}

function ExecutiveReport({ identity, operator }: { identity: string; operator: boolean }) {
  const loanQuery = useLoans();
  const reportQuery = useDashboardReport();
  const today = filesOverviewToday();
  const fees = useFilesOverview({}, filesOverviewRange({ preset: "current_month" }, today));
  const api = useAuthedApi();
  const financials = useQuery({
    queryKey: ["reports", "financials", identity],
    enabled: operator, retry: false, gcTime: 0, staleTime: 0, refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const data = await api<unknown>("/reports/financials", { signal, retryDelaysMs: [] });
      if (signal.aborted || !isExecutiveFinancials(data)) throw new Error("Unable to verify the current ledger.");
      return data;
    },
  });
  const ledger = operator && !financials.isError ? financials.data : undefined;
  const loans = loanQuery.isError ? undefined : loanQuery.data;
  const history = useMemo(() => closeHistory(loans ?? [], today), [loans, today]);
  const inYear = history.months.filter(m => m.key.startsWith(today.slice(0, 4)));
  // Scoped users see register close dates. Never fill a missing confirmation with a register amount.
  const fundedYtd = operator ? ledger?.funding.ytd_principal_usd :
    !loans || inYear.some(m => m.incomplete) ? null : inYear.reduce((sum, m) => sum + m.cents, 0) / 100;
  const report = reportQuery.isError ? undefined : reportQuery.data;
  const [exportReviewOpen, setExportReviewOpen] = useState(false);
  const busy = loanQuery.isFetching || reportQuery.isFetching || fees.isFetching || financials.isFetching;
  const updated = Math.min(loanQuery.dataUpdatedAt, reportQuery.dataUpdatedAt);
  const dscr = loans?.flatMap(l => l.dscr !== null && Number.isFinite(l.dscr) ? [l.dscr] : []);
  const avgDscr = dscr?.length ? dscr.reduce((s, n) => s + n, 0) / dscr.length : null;
  const funded = report?.by_stage.find(r => r.stage === LoanStage.FUNDED)?.count;
  const refresh = () => {
    void loanQuery.refetch();
    void reportQuery.refetch();
    if (fees.allowed) void fees.refetch();
    if (operator) void financials.refetch();
  };

  function exportPipelineCsv() {
    if (!loans?.length || loanQuery.isFetching) return;
    const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const header = ["File", "Property", "Type", "Stage", "Amount", "DSCR"];
    const rows = loans.map((loan) => [loan.deal_id, loan.address, loan.type, loan.stage, loan.amount, loan.dscr]);
    const csv = [header, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `qc-pipeline-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setExportReviewOpen(false);
  }

  return <>
    <ReportTabs active="reports" />
    <div className={styles.overview}>
      <PageHeader title="Reports" lede={loans ? noun(loans.length) : undefined}
        actions={<>
          <ActionIcon icon="refresh" label="Refresh reports" busy={busy} onClick={refresh} />
          <ActionIcon icon="download" label="Export" tone="pri" disabled={!loans?.length || loanQuery.isFetching} onClick={() => setExportReviewOpen(true)} />
          <PageActionMenu items={[{ label: "Open pipeline", href: "/pipeline" }, { label: "Rate sheet", href: "/rates" }]} />
        </>} />
      {reportQuery.isError || loanQuery.isError ? <p role="alert">Some loan figures are unavailable. Refresh reports to try again.</p>
        : !report || !loans ? <p role="status">Loading loan figures…</p> : null}
      <dl className={styles.metrics}>
        <div><dt>Active pipeline</dt><dd>{usd(report?.pipeline_value)}
          <span>{report ? noun(report.pipeline_count, "active loan") : "All dates"}</span></dd></div>
        <div><dt>Funded YTD</dt><dd>{usd(fundedYtd)}<span>{!operator ? "By loan close date" :
          ledger ? noun(ledger.funding.ytd_profiles, "confirmation") : "Confirmed principal"}</span></dd></div>
        <div><dt>Pull-through</dt><dd>{report?.pull_through == null ? "—" : percent(report.pull_through)}
          <span>{funded != null && report ? funded + " of " + noun(funded + report.pipeline_count) + " marked funded" : "Across all dates"}</span></dd></div>
        <div><dt>Average DSCR</dt><dd>{avgDscr == null ? "—" : avgDscr.toFixed(2) + "×"}
          <span>{dscr ? noun(dscr.length) + " with DSCR" : "Debt service coverage"}</span></dd></div>
      </dl>
      {operator && <FinancialSummary report={ledger} loading={financials.isFetching} failed={financials.isError} projections={fees} />}
      <div className={styles.charts}>
        {(ledger || (loans && (!operator || financials.isError))) && <FundingChart key={ledger ? "ledger" : "register"}
          history={history} ledger={ledger} today={today} />}
        {report && <LoanBreakdown report={report} />}
      </div>
      {report && loans && updated > 0 && <p className={styles.stamp}>
        Loan data refreshed {new Date(updated).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET
      </p>}
      <ConfirmDialog
        open={exportReviewOpen && Boolean(loans?.length)}
        onClose={() => setExportReviewOpen(false)}
        onConfirm={exportPipelineCsv}
        title="Review before running"
        body={`Export ${loans?.length} role-scoped funding files to a CSV on this device. The export does not change any records.`}
        confirmLabel="Export CSV"
      />
    </div>
  </>;
}
