"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Btn, Callout, CellChip } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { useFundingOpportunity } from "@/hooks/useFundingOpportunity";
import { ApiError } from "@/lib/api";
import { fileHref } from "@/lib/fileRoutes";
import { fundingOpportunityInlineMetrics, fundingOpportunityLabel, fundingOpportunityStaff, fundingOpportunityTone, fundingOpportunityValue, normalizeFundingOpportunityDetail, opportunityNumber, opportunityObject, opportunityText, type FundingOpportunityChange, type FundingOpportunityRecord, type FundingOpportunitySummary, type FundingOpportunityTarget } from "@/lib/fundingOpportunity";
import styles from "./FundingOpportunity.module.css";

function checkedAt(value: string | null | undefined) {
  if (!value) return "No check recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Check date unavailable" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export function FundingOpportunityCell({ summary, profileId, name, intakeId, href, onOpen }: {
  summary?: FundingOpportunitySummary | null; profileId?: string | null; name: string; intakeId?: string | null; href?: string | null;
  onOpen?: (target: FundingOpportunityTarget) => void;
}) {
  const { data: user, authReady } = useCurrentUser();
  const descriptionId = useId();
  if (!authReady || !fundingOpportunityStaff(user?.role)) return null;
  const id = summary?.profile_id || profileId;
  const description = summary ? [fundingOpportunityLabel(summary), summary.reason, summary.as_of ? `Last checked: ${checkedAt(summary.as_of)}` : null].filter(Boolean).join(". ") : "A funding check has not been recorded.";
  const badges = <span className={styles.badges}><CellChip className={styles.signalBadge} tone={fundingOpportunityTone(summary?.state)}>{fundingOpportunityLabel(summary)}</CellChip>{summary?.is_new && !["pending", "error", "inactive"].includes(summary.state) ? <CellChip className={styles.newBadge} tone="acc">New</CellChip> : null}</span>;
  return <div className={styles.cell} title={description}>
    {id && onOpen ? <button type="button" className={styles.button} aria-label={`Review funding opportunity for ${name}`} aria-describedby={descriptionId} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }} onClick={event => { event.stopPropagation(); onOpen({ profileId: id, name, intakeId, href }); }}>{badges}</button> : badges}
    <dl className={styles.inlineFinancials} aria-label={`Inline financials for ${name}`}>
      {fundingOpportunityInlineMetrics(summary).map(metric => <div key={metric.key} title={metric.description}>
        <dt>{metric.label}</dt><dd>{metric.value}</dd>{metric.hint ? <small>{metric.hint}</small> : null}
      </div>)}
    </dl>
    <span id={descriptionId} className="sr-only">{description}</span>
  </div>;
}

function Changes({ changes, currency }: { changes: FundingOpportunityChange[]; currency?: string | null }) {
  return <div className={styles.changes}>{changes.map((change, index) => <div className={styles.change} key={`${change.metric}-${index}`}><b>{change.label}</b><div><span>{fundingOpportunityValue(change.before, change.unit, currency)}</span><span aria-hidden="true">→</span><strong>{fundingOpportunityValue(change.after, change.unit, currency)}</strong></div><small>{change.comparable ? change.delta == null ? "Comparable source periods" : `Change: ${change.delta > 0 ? "+" : ""}${fundingOpportunityValue(change.delta, change.unit, currency)}` : "Periods or source basis differ; these figures are not a comparable change."}</small></div>)}</div>;
}

const METRICS: Array<{ keys: string[]; label: string; unit?: string }> = [
  { keys: ["dscr", "current_dscr", "dscr_current"], label: "DSCR", unit: "x" },
  { keys: ["ebitda_annual", "annual_ebitda"], label: "Annual EBITDA" },
  { keys: ["income_annual", "annual_earnings", "earnings_annual"], label: "Annual earnings" },
  { keys: ["annual_debt_service", "debt_service_annual"], label: "Annual debt service" },
  { keys: ["monthly_debt_service", "debt_service_monthly"], label: "Monthly debt service" },
  { keys: ["estimated_debt_balance", "debt_balance", "outstanding_balance"], label: "Debt balance" },
  { keys: ["annual_shortfall"], label: "Annual coverage shortfall" },
];
function Evidence({ record }: { record: FundingOpportunityRecord }) {
  const metrics = record.metrics;
  const sources = Array.isArray(metrics.source_refs) ? metrics.source_refs.map(opportunityObject) : [];
  const annualEbitda = opportunityNumber(metrics.ebitda_annual) ?? opportunityNumber(metrics.annual_ebitda);
  const facts = METRICS.map(metric => ({ ...metric, value: metric.keys.map(key => metrics[key]).find(value => value != null && typeof value !== "object") })).filter(metric => metric.value != null && !(metric.label === "Annual earnings" && annualEbitda != null && opportunityNumber(metric.value) === annualEbitda));
  const currency = opportunityText(metrics.currency);
  const basis = opportunityText(metrics.earnings_label) || opportunityText(metrics.basis) || opportunityText(metrics.income_basis) || opportunityText(metrics.earnings_basis) || opportunityText(metrics.earnings_kind);
  const explanations = record.reasons.map(value => opportunityText(value) || opportunityText(opportunityObject(value).message) || opportunityText(opportunityObject(value).label) || opportunityText(opportunityObject(value).reason) || opportunityText(opportunityObject(value).detail)).filter((value): value is string => Boolean(value));
  return <>
    {facts.length ? <section className={styles.section} aria-label="Financial context"><h3>Financial context</h3><dl className={styles.facts}>{facts.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{fundingOpportunityValue(metric.value, metric.unit || currency)}</dd></div>)}</dl>{basis ? <small className={styles.meta}>Earnings basis: {basis}</small> : null}{opportunityText(metrics.period) ? <small className={styles.meta}>Source period: {opportunityText(metrics.period)}</small> : null}{!currency ? <small className={styles.meta}>Monetary amounts retain their recorded source basis; currency is not confirmed here.</small> : null}</section> : null}
    {record.changes.length ? <section className={styles.section} aria-label="Financial changes"><h3>Changes since the prior check</h3><Changes changes={record.changes} currency={currency} /></section> : null}
    {explanations.length ? <section className={styles.section} aria-label="Opportunity reasons"><h3>What changed</h3>{explanations.map((reason, index) => <p key={index}>{reason}</p>)}</section> : null}
    <section className={styles.section} aria-label="Source evidence"><h3>Sources and periods</h3>{sources.length ? <div className={styles.sources}>{sources.map((source, index) => <div className={styles.source} key={`${source.file_id || "source"}-${index}`}><b>{opportunityText(source.file_name) || "Recorded financial source"}</b><small>{[opportunityText(source.period_start), opportunityText(source.period_end)].filter(Boolean).join(" – ") || opportunityText(source.period) || "Source period not recorded"}</small><small>{[opportunityText(source.currency), opportunityText(source.basis), Array.isArray(source.pages) && source.pages.length ? `Pages ${source.pages.filter(page => typeof page === "number").join(", ")}` : null].filter(Boolean).join(" · ")}</small></div>)}</div> : <p className="sub">No source references were recorded for this check. Review the file&apos;s financial evidence.</p>}</section>
    {record.supported_programs.length ? <section className={styles.section}><h3>Potential funding paths</h3>{record.supported_programs.map((program, index) => <p key={index}>{opportunityText(program) || opportunityText(opportunityObject(program).label) || opportunityText(opportunityObject(program).name) || "Review the recorded funding path"}</p>)}</section> : null}
  </>;
}

export function FundingOpportunityDrawer({ target, onClose, onChanged }: { target: FundingOpportunityTarget | null; onClose: () => void; onChanged?: () => void }) {
  const query = useFundingOpportunity(target?.profileId);
  const [busy, setBusy] = useState<"refresh" | "review" | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);
  const active = useRef(query.scope); active.current = query.scope;
  const lastReceipt = useRef<string | null>(null);
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  useEffect(() => { request.current?.abort(); setBusy(""); setError(""); setNotice(""); lastReceipt.current = null; return () => request.current?.abort(); }, [query.scope]);
  const token = query.data ? `${query.data.summary.revision}:${query.data.summary.state}:${query.data.summary.reviewed_at ?? ""}` : null;
  useEffect(() => {
    if (!token) return;
    if (lastReceipt.current && lastReceipt.current !== token) {
      void query.client.invalidateQueries({ queryKey: ["operator-files"] });
      void query.client.invalidateQueries({ queryKey: ["operator-file"] });
      onChangedRef.current?.();
    }
    lastReceipt.current = token;
  }, [token, query.client]);
  async function change(action: "refresh" | "review") {
    if (!target || !query.scope || query.accessRevoked || busy || !query.data) return;
    const scope = query.scope, profileId = target.profileId;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(action); setError(""); setNotice("");
    try {
      await query.client.cancelQueries({ queryKey: query.queryKey, exact: true });
      if (active.current !== scope || controller.signal.aborted) return;
      const result = await query.api<unknown>(`/operator-files/funding-opportunities/${encodeURIComponent(profileId)}/${action}`, { method: "POST", signal: controller.signal, ...(action === "review" ? { body: JSON.stringify({ expected_revision: query.data.summary.revision }) } : {}) });
      if (active.current !== scope || controller.signal.aborted) return;
      await query.client.cancelQueries({ queryKey: query.queryKey, exact: true });
      if (active.current !== scope || controller.signal.aborted) return;
      query.client.setQueryData(query.queryKey, normalizeFundingOpportunityDetail(result, profileId));
      void query.client.invalidateQueries({ queryKey: ["operator-files"] });
      void query.client.invalidateQueries({ queryKey: ["operator-file"] });
      onChangedRef.current?.();
      setNotice(action === "refresh" ? "A new funding check is queued. The status will update when it finishes." : "This funding signal is marked reviewed.");
    } catch (failure) {
      if (active.current !== scope || controller.signal.aborted) return;
      if (failure instanceof ApiError && [401, 403].includes(failure.status)) {
        query.client.removeQueries({ queryKey: query.queryKey, exact: true });
        void query.client.invalidateQueries({ queryKey: ["auth-me"] });
        onClose();
      } else if (failure instanceof ApiError && failure.status === 409) {
        await query.refetch();
        if (active.current === scope) setError("This funding signal changed. Review the latest check, then mark it reviewed again.");
      } else setError(failure instanceof Error ? failure.message : "The funding signal could not be updated. Try again.");
    } finally { if (active.current === scope && !controller.signal.aborted) setBusy(""); }
  }
  if (!query.staff || !target) return null;
  const detail = query.data, summary = detail?.summary;
  const currentCheck = Boolean(summary && !["pending", "error", "inactive"].includes(summary.state));
  const history = detail?.history.filter(record => !currentCheck || record.id !== detail.current?.id) ?? [];
  return <Drawer
    open onClose={onClose} title="Funding opportunity" sub={target.name}
    ariaLabel={`Funding opportunity — ${target.name}`} width="lg"
    footer={<>
      <Btn onClick={onClose}>Close</Btn><span className="sp" />
      <Btn disabled={!detail || Boolean(busy) || summary?.state === "pending" || query.accessRevoked} onClick={() => void change("refresh")}>{busy === "refresh" ? "Queuing…" : "Refresh check"}</Btn>
      <Btn variant="pri" disabled={!detail?.current || !currentCheck || Boolean(busy) || Boolean(summary?.reviewed_at) || query.accessRevoked} onClick={() => void change("review")}>{busy === "review" ? "Saving…" : summary?.reviewed_at && currentCheck ? "Reviewed" : "Mark reviewed"}</Btn>
    </>}
  >
    <div className={styles.detail}>
      {query.isLoading ? <p role="status">Loading funding opportunity…</p> : null}
      {query.accessRevoked ? <Callout tone="bad">Access to this funding signal is no longer available.</Callout> : query.isError ? <Callout tone="bad"><p>The funding check could not be loaded.</p><Btn size="sm" onClick={() => void query.refetch()}>Retry</Btn></Callout> : null}
      {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {summary ? <>
        <div className={styles.badges}>
          <CellChip tone={fundingOpportunityTone(summary.state)}>{fundingOpportunityLabel(summary)}</CellChip>
          {summary.is_new && currentCheck ? <CellChip tone="acc">New</CellChip> : null}
          {summary.reviewed_at && currentCheck ? <CellChip tone="mut">Reviewed {checkedAt(summary.reviewed_at)}</CellChip> : null}
        </div>
        <p>{summary.reason}</p>
        <small className={styles.meta}>Last check: {checkedAt(summary.as_of)} · revision {summary.revision}</small>
        <p className="sub">This signal identifies a potential funding conversation. Review the source periods, earnings basis and debt payments before taking the next step.</p>
        {detail.current && currentCheck ? <Evidence record={detail.current} /> : <p>{detail.current ? "The previous completed check is not current. Review the new status before using its financial figures." : "No completed funding check has been recorded."}</p>}
        {history.length ? <section className={styles.section} aria-label="Funding signal history">
          <h3>Previous checks</h3>
          <div className={styles.history}>{history.map((record, index) => <details key={record.id || `${record.revision}-${index}`}>
            <summary><b>Revision {record.revision}</b><CellChip tone={fundingOpportunityTone(record.state)}>{record.label}</CellChip><small>{checkedAt(record.evaluated_at)}</small></summary>
            <p>{record.reason}</p>
            {record.changes.length ? <Changes changes={record.changes} currency={opportunityText(record.metrics.currency)} /> : null}
          </details>)}</div>
        </section> : null}
        <div className={styles.links}>
          {target.intakeId ? <><Link href={fileHref(target.intakeId, "financials")} className="btn sm">Open financials</Link><Link href={fileHref(target.intakeId, "evidence")} className="btn sm">Review evidence</Link></> : target.href ? <Link href={target.href} className="btn sm">Open file</Link> : null}
        </div>
      </> : null}
    </div>
  </Drawer>;
}
