"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useFinancialCockpit } from "@/hooks/useApi";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Callout, CellChip } from "@/components/ds";
import { useFileWorkspace } from "@/components/file/FileWorkspaceContext";
import { ApiError } from "@/lib/api";
import { buildFinancialIntelligence, type FinancialIntelligence as Intelligence, type FinancialIntelligenceMetric, type FinancialIntelligenceObservation, type FinancialIntelligenceFormAction } from "@/lib/financialIntelligence";
import type { FileWorkspaceRequest } from "@/lib/fileWorkspace";
import type { IntelligenceModel, IntakeResponse } from "@/lib/intake";
import type { LeadCockpitReadiness } from "@/lib/leadCockpitDocuments";
import type { MetricSourceRef } from "@/lib/financialMetrics";
import type { PlanSummary } from "@/lib/financialsOverview";
import type { SheetKind } from "@/components/sheet/types";
import { operatingGoalReady } from "@/lib/operatingGoal";
import { earningsPlanRequest } from "@/lib/earningsPlan/request";
import { requirementStatusLabel } from "@/lib/applicationProfile";
import { evidenceRequirementIdentity } from "@/lib/leadCockpitDocuments";
import { loadFinancialSourcePreview, restoreFinancialSourceFocus } from "@/lib/financialSourcePreview";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import styles from "./FinancialIntelligence.module.css";

const FinancialWorkspace = dynamic(() => import("@/components/application/FinancialWorkspace").then(m => m.FinancialWorkspace));
const RequestFilesDialog = dynamic(() => import("@/components/application/RequestFilesDialog").then(m => m.RequestFilesDialog));
const BucketFileReviewPanel = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(m => m.BucketFileReviewPanel));
const TABS = [{ id: "financials", label: "Financials" }, { id: "observations", label: "Observations" }, { id: "forms", label: "Forms & evidence" }] as const;
type Tab = typeof TABS[number]["id"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortMonth = (month: string, label: string) => /^\d{4}-\d{2}/.test(month) ? MONTHS[Number(month.slice(5, 7)) - 1] || label : label;
const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);
function amount(value: number | null | undefined, currency: string | null = null, ratio = false) {
  if (!finite(value)) return "—";
  if (ratio) return `${value.toFixed(2)}x`;
  if (!currency) return `${value.toLocaleString("en-US", { maximumFractionDigits: 0 })} · currency unconfirmed`;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${value.toLocaleString("en-US")} ${currency}`; }
}
function SourceNotes({ sources, onPreview }: { sources: MetricSourceRef[]; onPreview?: (source: MetricSourceRef) => void }) {
  const refs = [...new Map(sources.map(source => [source.file_id ?? source.version_id ?? source.file_name, source])).values()];
  if (!refs.length) return null;
  return <details className={styles.sources}><summary>{refs.length} source{refs.length === 1 ? "" : "s"}</summary>{refs.map((source, index) => <div key={`${source.file_id ?? source.version_id}:${index}`}><span>{source.file_name || (source.version_id ? "Saved financial form" : "File evidence")}{source.pages?.length ? ` · p. ${source.pages.join(", ")}` : ""}</span>{onPreview && source.file_id ? <ActionIcon icon="eye" label={`Preview ${source.file_name || "source"}`} onClick={() => onPreview(source)} /> : null}</div>)}</details>;
}
function Metric({ metric, onOpen }: { metric: FinancialIntelligenceMetric; onOpen?: () => void }) {
  return <article className={styles.metric} data-state={metric.status}><div className={styles.metricLabel}><span>{metric.label}</span>{onOpen ? <ActionIcon icon="pencil" label={`Review ${metric.label}`} onClick={onOpen} /> : null}</div><strong data-negative={finite(metric.value) && metric.value < 0 || undefined}>{amount(metric.value, metric.currency, metric.unit === "ratio")}</strong><small>{[metric.period, metric.status === "provisional" ? "Provisional" : null].filter(Boolean).join(" · ")}</small><p>{metric.detail}</p></article>;
}
function CoverageVisual({ model }: { model: Intelligence }) {
  const current = model.metrics.dscr.value, after = model.metrics.plannedDscr.value;
  const scale = Math.max(1.5, ...(finite(current) ? [current] : []), ...(finite(after) ? [after] : []));
  return <section className={styles.figure} aria-label="DSCR comparison"><div className={styles.sectionHead}><h3>Debt coverage</h3><span>1.00x covers scheduled debt</span></div>{finite(current) || finite(after) ? <><div className={styles.coverageRows}>{[["Current", current], ["Saved plan", after]].map(([label, value]) => <div key={String(label)}><span>{label}</span><div className={styles.track}><i style={{ left: `${100 / scale}%` }} /><b data-tone={typeof value === "number" && value >= 1.25 ? "ok" : typeof value === "number" && value >= 1 ? "warn" : "bad"} style={{ width: `${typeof value === "number" ? Math.max(0, Math.min(100, value / scale * 100)) : 0}%` }} /></div><strong>{amount(typeof value === "number" ? value : null, null, true)}</strong></div>)}</div>{finite(current) && current < 0 ? <p className={styles.note}>Negative earnings leave debt uncovered; the signed ratio is shown above.</p> : null}{finite(after) ? <p className={styles.note}>{model.metrics.plannedDscr.detail}</p> : <p className={styles.note}>A comparison appears when saved terms and reviewed plan inputs support it.</p>}</> : <p className={styles.empty}>Coverage needs usable earnings and debt service. Review the existing financial forms.</p>}</section>;
}
function MonthlyVisual({ model }: { model: Intelligence }) {
  const id = useId();
  const chartRoot = useRef<HTMLElement | null>(null), [chartWidth, setChartWidth] = useState(560);
  useEffect(() => {
    const node = chartRoot.current;
    if (!node) return;
    const measure = () => { const width = node.getBoundingClientRect().width; if (width > 0) setChartWidth(Math.max(240, Math.min(560, width))); };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const months = model.bank.months.slice(-12);
  const max = Math.max(1, ...months.flatMap(row => [Math.abs(row.deposits ?? 0), Math.abs(row.withdrawals ?? 0), Math.abs(row.net ?? 0)]));
  const bankAmount = (value: number | null) => amount(value, model.metrics.monthlyDeposits.currency).replace(" · currency unconfirmed", "");
  const width = chartWidth, step = months.length ? (width - 40) / months.length : 1;
  return <section ref={chartRoot} className={styles.figure} aria-label="Monthly bank activity"><div className={styles.sectionHead}><h3>Monthly activity</h3><span>Bank cash movement</span></div>{months.length ? <><div className={styles.legend}><span data-tone="deposit">Deposits</span><span data-tone="withdrawal">Withdrawals</span><span data-tone="net">Net</span></div><svg className={styles.monthChart} viewBox={`0 0 ${width} 176`} role="img" aria-labelledby={id}><title id={id}>Monthly deposits, withdrawals and net cash movement. Exact values are in the activity table.</title><line x1="20" y1="95" x2={width - 12} y2="95" className={styles.axis} />{months.map((row, index) => { const x = 24 + index * step, barWidth = Math.max(4, Math.min(16, step / 4)); return <g key={row.month} opacity={row.accepted ? 1 : 0.5}><title>{row.label}: deposits {bankAmount(row.deposits)}, withdrawals {bankAmount(row.withdrawals)}, net {bankAmount(row.net)}{row.accepted ? "" : " · under review"}</title>{[[row.deposits, "deposit"], [row.withdrawals, "withdrawal"]].map(([value, kind], at) => typeof value === "number" ? <rect key={String(kind)} x={x + at * (barWidth + 2)} y={95 - Math.abs(value) / max * 60} width={barWidth} height={Math.abs(value) / max * 60} rx="2" className={kind === "deposit" ? styles.deposit : styles.withdrawal} /> : null)}{finite(row.net) ? <circle cx={x + barWidth} cy={95 - row.net / max * 60} r="3" className={styles.net} /> : null}<text x={x + barWidth} y="159" textAnchor="middle">{shortMonth(row.month, row.label || row.month)}</text></g>; })}</svg><details className={styles.activityTable}><summary>Activity figures · {months.length} months</summary><div><table><thead><tr><th>Month</th><th>Deposits</th><th>Withdrawals</th><th>Net</th></tr></thead><tbody>{months.map(row => <tr key={row.month}><th>{row.label}{row.accepted ? "" : " · in review"}</th><td>{bankAmount(row.deposits)}</td><td>{bankAmount(row.withdrawals)}</td><td>{bankAmount(row.net)}</td></tr>)}</tbody></table></div></details><p className={styles.note}>Deposits include cash movements and are not a revenue or EBITDA measure. Faded months still need acceptance.{!model.metrics.monthlyDeposits.currency ? " Source currency is unconfirmed; amounts are shown without a currency symbol." : ""}</p></> : <p className={styles.empty}>No usable monthly bank series is available yet. Existing statements may still be processing; financial forms can supply earnings and debt inputs.</p>}</section>;
}
function EarningsVisual({ model }: { model: Intelligence }) {
  const years = model.earnings.years.slice(-4);
  if (!years.length) return null;
  const currencies = new Set(years.map(row => row.currency));
  const comparable = currencies.size === 1 && !currencies.has(null);
  const max = Math.max(1, ...years.map(row => Math.abs(row.value ?? 0)));
  return <section className={styles.figure} aria-label="EBITDA source trend"><div className={styles.sectionHead}><h3>Earnings on filed returns</h3><span>Tax-derived EBITDA estimate</span></div><div className={styles.earningsBars}>{years.map((row, index) => <div key={`${row.label}:${index}`}><span title={row.label}>{/\b(?:19|20)\d{2}\b/.exec(row.label)?.[0] || row.label}{row.accepted ? "" : " · review"}</span><div className={styles.earningsTrack}>{comparable && finite(row.value) ? <b data-negative={row.value < 0 || undefined} style={{ width: `${Math.abs(row.value) / max * 50}%`, left: `${row.value < 0 ? 50 - Math.abs(row.value) / max * 50 : 50}%` }} /> : null}</div><strong>{amount(row.value, row.currency)}</strong></div>)}</div><p className={styles.note}>{model.earnings.detail}{!comparable ? " Currency comparability is unconfirmed; source figures are shown without a shared scale." : ""}</p></section>;
}
function Observations({ title, rows, tone, onOpen, onPreview }: { title: string; rows: FinancialIntelligenceObservation[]; tone: string; onOpen?: (action: FileWorkspaceRequest) => void; onPreview?: (source: MetricSourceRef) => void }) {
  return <section className={styles.observationGroup} data-tone={tone}><div className={styles.sectionHead}><h3>{title}</h3><span>{rows.length}</span></div>{rows.length ? <ul>{rows.map(row => <li key={row.id}><div className={styles.sectionHead}><strong>{row.title}</strong>{row.action && onOpen ? <ActionIcon icon="pencil" label={`Review ${row.title}`} onClick={() => onOpen(row.action!)} /> : null}</div><p>{row.detail}</p><SourceNotes sources={row.sourceRefs} onPreview={onPreview} /></li>)}</ul> : <p className={styles.empty}>No supported {title.toLowerCase()} identified in the available data.</p>}</section>;
}

/** Compact presentation only. Parent-owned callbacks keep staff and broker permissions separate. */
export function FinancialIntelligenceView({ model, onOpenAction, onRequestForm, onPreviewSource, onRefresh, refreshing, error, evidence = [], onOpenEvidence }: {
  model: Intelligence; onOpenAction?: (action: FileWorkspaceRequest) => void; onRequestForm?: (form: FinancialIntelligenceFormAction) => void;
  onPreviewSource?: (source: MetricSourceRef) => void; onRefresh?: () => void; refreshing?: boolean; error?: string;
  evidence?: Array<{ id: string; label: string; status: string; detail: string }>; onOpenEvidence?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("financials"), id = useId(), tabs = useRef<Array<HTMLButtonElement | null>>([]);
  return <div className={styles.root} data-source={model.source}>
    <div className={styles.toolbar}><span className={styles.sourceStatus}>{model.source === "current" ? "Current financial workspace" : model.source === "snapshot" ? "Review snapshot · current data unavailable" : model.status === "pending" ? "Reading financial workspace…" : "Financial inputs needed"}</span>{onRefresh ? <ActionIcon icon="refresh" label="Refresh financial intelligence" busy={refreshing} onClick={onRefresh} /> : null}</div>
    {error ? <Callout tone="warn">{error}</Callout> : null}
    <div role="tablist" aria-label="Financial intelligence" className={styles.tabs}>{TABS.map((item, index) => <button key={item.id} ref={element => { tabs.current[index] = element; }} id={`${id}-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls={`${id}-${item.id}-panel`} tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)} onKeyDown={event => { let next: number | null = null; if (event.key === "ArrowRight") next = (index + 1) % TABS.length; if (event.key === "ArrowLeft") next = (index + TABS.length - 1) % TABS.length; if (event.key === "Home") next = 0; if (event.key === "End") next = TABS.length - 1; if (next !== null) { event.preventDefault(); setTab(TABS[next].id); tabs.current[next]?.focus(); } }}>{item.label}</button>)}</div>
    <div id={`${id}-financials-panel`} role="tabpanel" aria-labelledby={`${id}-financials`} hidden={tab !== "financials"} className={styles.tabPanel}>
      <div className={styles.metrics}>{[model.metrics.dscr, model.metrics.annualEbitda, model.metrics.monthlyDebt, model.metrics.debtBalance].map((metric, index) => <Metric key={index} metric={metric} onOpen={onOpenAction ? () => onOpenAction(index === 1 ? { tool: "forms", kind: "p_and_l" } : index > 1 ? { tool: "forms", kind: "debt_schedule" } : { tool: "coverage" }) : undefined} />)}</div>
      <CoverageVisual model={model} />
      <EarningsVisual model={model} />
      <MonthlyVisual model={model} />
      <section className={styles.figure} aria-label="Debt schedule overview"><div className={styles.sectionHead}><h3>Debt schedule</h3>{onOpenAction ? <ActionIcon icon="pencil" label="Edit debt schedule form" onClick={() => onOpenAction({ tool: "forms", kind: "debt_schedule" })} /> : null}</div>{model.debt.rows.length ? <div className={styles.debtList}>{model.debt.rows.map(row => <div key={row.id}><div><strong>{row.lender || "Unnamed obligation"}</strong><small>{row.category}{row.inDscr ? " · counted in coverage" : " · outside coverage"}</small>{model.debt.currency && row.currency === model.debt.currency && finite(row.monthly) ? <div className={styles.debtTrack} aria-hidden="true"><b style={{ width: `${Math.max(0, row.monthly) / Math.max(1, ...model.debt.rows.map(item => Math.max(0, item.monthly ?? 0))) * 100}%` }} /></div> : null}</div><div><strong>{amount(row.monthly, row.currency)}<small>/ mo</small></strong><span>{amount(row.balance, row.currency)} balance</span></div></div>)}</div> : <p className={styles.empty}>No usable debt rows are available. Open the debt schedule form to confirm obligations or record no debt.</p>}<p className={styles.note}>{model.debt.complete ? "Monthly obligations and balances follow the saved schedule and documented sources." : "The debt total is incomplete or needs review; unknown balances are not treated as zero."}</p></section>
    </div>
    <div id={`${id}-observations-panel`} role="tabpanel" aria-labelledby={`${id}-observations`} hidden={tab !== "observations"} className={styles.tabPanel}>
      <Observations title="Strengths" rows={model.strengths} tone="ok" onOpen={onOpenAction} onPreview={onPreviewSource} />
      <Observations title="Risks" rows={model.risks} tone="warn" onOpen={onOpenAction} onPreview={onPreviewSource} />
      <section className={styles.observationGroup}><div className={styles.sectionHead}><h3>Add-backs & one-time activity</h3><span>{model.addbacks.length}</span></div><p className={styles.note}>Review candidates against source records and the earnings baseline. A candidate changes no calculation until supported and reviewed.</p>{model.addbacks.length ? <ul>{model.addbacks.map(row => <li key={row.id}><div className={styles.sectionHead}><strong>{row.title}</strong>{row.action && onOpenAction ? <ActionIcon icon="pencil" label={`Review ${row.title}`} onClick={() => onOpenAction(row.action!)} /> : null}</div>{finite(row.amount) ? <b>{amount(row.amount, row.currency)}</b> : null}<CellChip tone={row.status === "already_included" ? "mut" : "warn"}>{row.status === "already_included" ? row.includedIn === "saved_plan" ? "Already in saved plan" : "Already in baseline" : "Needs review"}</CellChip><p>{row.detail}</p><small>{row.disclaimer}</small><SourceNotes sources={row.sourceRefs} onPreview={onPreviewSource} /></li>)}</ul> : <p className={styles.empty}>No evidence-backed candidates identified. Use the earnings plan to clarify one-time costs, owner expenses and non-recurring activity.</p>}</section>
      <Observations title="Clarifications to obtain" rows={model.clarifications} tone="acc" onOpen={onOpenAction} onPreview={onPreviewSource} />
    </div>
    <div id={`${id}-forms-panel`} role="tabpanel" aria-labelledby={`${id}-forms`} hidden={tab !== "forms"} className={styles.tabPanel}><p className={styles.note}>Use the file’s existing forms first. Saved drafts remain distinct from submitted or published versions.</p>{model.forms.map(form => <article key={form.id} className={styles.form}><div><strong>{form.label}</strong><span>{form.state.replaceAll("_", " ")}</span><p>{form.detail}</p></div><div className={styles.formActions}>{onOpenAction ? <ActionIcon icon="pencil" label={`Open ${form.label} form`} onClick={() => onOpenAction(form.action)} /> : null}{form.canRequest && onRequestForm ? <ActionIcon icon="send" label={`Request ${form.label} form`} onClick={() => onRequestForm(form)} /> : null}</div></article>)}{!model.forms.length ? <p className={styles.empty}>Open financial forms to check saved inputs and any outstanding clarifications.</p> : null}{evidence.length ? <details className={styles.evidence}><summary>Other file evidence · {evidence.length}</summary><div className={styles.sectionHead}><span>Current evidence decisions</span>{onOpenEvidence ? <ActionIcon icon="eye" label="Open file evidence" onClick={onOpenEvidence} /> : null}</div>{evidence.map(row => <div key={row.id}><strong>{row.label}</strong><span>{requirementStatusLabel(row.status)}</span>{row.detail ? <p>{row.detail}</p> : null}</div>)}</details> : null}</div>
  </div>;
}

/** Mounted only when the authorized file parent supplies a profile id. */
export function FinancialIntelligence({ profileId, response, legacy, readiness, canEdit = false, onReload, onOpenFinancialAction, onOpenEvidence }: {
  profileId: string; response: IntakeResponse; legacy: IntelligenceModel | null; readiness: LeadCockpitReadiness | null; canEdit?: boolean; onReload?: () => void; onOpenFinancialAction?: (action: FileWorkspaceRequest) => void; onOpenEvidence?: () => void;
}) {
  const query = useFinancialCockpit(profileId), api = useAuthedApi(), queryClient = useQueryClient(), workspace = useFileWorkspace();
  const summary = useQuery({ queryKey: ["operating-plan-summary", profileId], queryFn: ({ signal }) => api<PlanSummary>(`/application-profiles/${encodeURIComponent(profileId)}/operating-plan/summary`, { signal }), staleTime: 15_000, retry: false });
  const [editor, setEditor] = useState<{ profileId: string; kind: SheetKind } | null>(null), [request, setRequest] = useState<{ profileId: string; form: FinancialIntelligenceFormAction; key: string } | null>(null);
  const [source, setSource] = useState<{ profileId: string; reference: MetricSourceRef; sequence: number } | null>(null);
  const sourceSequence = useRef(0), sourceFocus = useRef<HTMLElement | null>(null);
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status) || summary.error instanceof ApiError && [401, 403].includes(summary.error.status);
  const data = !denied && query.data?.profile_id === profileId ? query.data : null;
  const model = useMemo(() => {
    const current = buildFinancialIntelligence(data, { legacy: denied ? null : legacy, response: denied ? null : response, readiness: denied ? null : readiness, planSummary: denied ? null : summary.data, pending: query.isPending });
    if (!operatingGoalReady(summary.data?.goal)) current.forms = current.forms.map(form => form.requestKind === "operating_plan" && form.canRequest ? { ...form, canRequest: false, detail: `${form.detail} Set the annual NOI goal in the earnings plan before requesting the client’s input.` } : form);
    return current;
  }, [data, legacy, response, readiness, summary.data, denied, query.isPending]);
  useEffect(() => { setEditor(null); setRequest(null); setSource(null); sourceSequence.current += 1; }, [profileId, denied]);
  const scope = useRef(profileId); scope.current = profileId;
  useEffect(() => () => { if (scope.current === profileId) scope.current = ""; }, [profileId]);
  const refresh = async (reloadFile = true) => { const captured = profileId; await Promise.all([queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] }), queryClient.invalidateQueries({ queryKey: ["operating-plan-summary", profileId] })]); if (scope.current === captured && reloadFile) onReload?.(); };
  const open = (action: FileWorkspaceRequest) => { if (!canEdit || denied) return; if (workspace?.navigate) { void workspace.navigate(action); return; } if (action.tool === "forms" || action.tool === "operating-plan") setEditor({ profileId, kind: action.tool === "operating-plan" ? "operating_plan" : action.kind ?? "debt_schedule" }); else onOpenFinancialAction?.(action); };
  const preview = (reference: MetricSourceRef) => { if (denied || !reference.file_id) return; sourceFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setSource({ profileId, reference, sequence: ++sourceSequence.current }); };
  const loadSource = useCallback(async (): Promise<BucketFileReview> => {
    if (!source?.reference.file_id || source.profileId !== profileId || denied) throw new Error("This source is no longer available in the active file.");
    const loaded = await loadFinancialSourcePreview({ profileId, fileId: source.reference.file_id, expectedContentHash: source.reference.content_hash ?? undefined }, api, () => sourceSequence.current === source.sequence ? scope.current : null);
    return loaded.review;
  }, [api, denied, profileId, source]);
  const evidence = denied ? [] : (readiness?.requirements ?? []).filter(row => !["operating plan", "earnings plan", "debt schedule", "profit and loss", "balance sheet"].includes(evidenceRequirementIdentity(row.label))).map(row => ({ id: row.requirement_key, label: row.label, status: row.status, detail: row.state_reason || "" }));
  const form = request?.profileId === profileId ? request.form : null;
  const prefill = form ? form.requestKind === "operating_plan" ? { ...earningsPlanRequest(response.intake.business_name || response.intake.full_name), collection_mode: "form" as const } : { collection_mode: "form" as const, document_type: form.requestKind === "p_and_l" ? "profit_and_loss" : form.requestKind ?? "debt_schedule", name: form.label, quantity: 1, unit: "files" as const, subject: form.requestKind === "pfs" ? response.intake.full_name : response.intake.business_name || response.intake.full_name, period: "current", instructions: `Complete or update the online ${form.label} form. ${form.detail}` } : undefined;
  return <><FinancialIntelligenceView model={model} evidence={evidence} onOpenEvidence={!denied ? onOpenEvidence : undefined} onPreviewSource={!denied ? preview : undefined} onOpenAction={canEdit && !denied ? open : undefined} onRequestForm={canEdit && !denied ? form => { if (form.requestKind === "pfs") { open({ tool: "forms", kind: "pfs" }); return; } if (form.requestKind === "operating_plan" && !operatingGoalReady(summary.data?.goal)) { open({ tool: "operating-plan" }); return; } setRequest({ profileId, form, key: crypto.randomUUID() }); } : undefined} onRefresh={() => void refresh()} refreshing={query.isFetching || summary.isFetching} error={denied ? "Financial access is unavailable for this file." : query.isError ? "Current financial data could not be refreshed. Review snapshot figures are not a current credit assessment." : undefined} />{!denied && source?.profileId === profileId && source.reference.file_id ? <BucketFileReviewPanel key={`${profileId}:${source.reference.file_id}:${source.sequence}`} title="Intelligence source evidence" activeFileId={source.reference.file_id} initialPage={source.reference.pages?.[0]} reviewKey={`${profileId}:${source.reference.file_id}:${source.sequence}`} loadReview={loadSource} annotationsEnabled={false} onClose={() => { sourceSequence.current += 1; setSource(null); requestAnimationFrame(() => restoreFinancialSourceFocus(sourceFocus.current)); }} /> : null}{canEdit && !denied && editor?.profileId === profileId ? <FinancialWorkspace open profileId={profileId} initialKind={editor.kind} businessName={response.intake.business_name || response.intake.full_name} onClose={() => { setEditor(null); void refresh(false); }} onPublished={refresh} /> : null}{canEdit && !denied && form ? <RequestFilesDialog profileId={profileId} open onClose={() => setRequest(null)} prefill={prefill} prefillKey={request?.key} onRequested={() => void refresh()} /> : null}</>;
}
