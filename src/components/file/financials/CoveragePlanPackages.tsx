"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Input, Select, cx } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import actionStyles from "@/components/ds/DocumentActions.module.css";
import { Drawer } from "@/components/ds/Drawer";
import { QCMark } from "@/components/QCMark";
import { useCurrentUser } from "@/hooks/useApi";
import { useCoveragePlanPackages } from "@/hooks/useCoveragePlanPackages";
import { ApiError } from "@/lib/api";
import { checkedCoveragePlanDetail, checkedCoveragePlanPackage, checkedCoveragePlanShare, coveragePlanMoney, coveragePlanPackageStaff, coveragePlanPackagesPath, coveragePlanPdfName, coveragePlanRatio, type CoveragePlanPackage, type CoveragePlanPackageDetail, type CoveragePlanPackageShare, type CoveragePlanSnapshot } from "@/lib/coveragePlanPackages";
import type { BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import styles from "./CoveragePlanPackages.module.css";

const PdfReader = dynamic(() => import("@/components/buckets/BucketFileReviewPanel").then(module => module.BucketFileReviewPanel), { ssr: false });
type Props = { open: boolean; onClose: () => void; profileId: string; businessName?: string; dirty: boolean; busy: boolean; saveBlocker?: string | null; canSave: boolean; onSave: () => Promise<unknown> };
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable";

export function CoveragePlanPackages(props: Props) {
  const user = useCurrentUser();
  if (!props.open || !user.authReady || !coveragePlanPackageStaff(user.data?.role)) return null;
  return <PackageWorkspace key={`${user.authScope}:${props.profileId}`} {...props} />;
}

function PackageWorkspace({ onClose, profileId, businessName, dirty, busy: planBusy, saveBlocker, canSave, onSave }: Props) {
  const [revoked, setRevoked] = useState(false);
  const query = useCoveragePlanPackages(profileId, !revoked);
  const api = query.api;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [operation, setOperation] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<CoveragePlanPackage | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [email, setEmail] = useState("");
  const [ttl, setTtl] = useState("7");
  const [canDownload, setCanDownload] = useState(true);
  const [share, setShare] = useState<CoveragePlanPackageShare | null>(null);
  const request = useRef<AbortController | null>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const resources = useRef(new Set<string>());
  const mounted = useRef(true);
  const active = useRef({ scope: query.scope, selectedId }); active.current = { scope: query.scope, selectedId };
  const generation = useRef<{ digest: string; key: string } | null>(null);
  const selected = query.data?.items.find(row => row.id === selectedId) ?? null;
  const detailKey = [...query.queryKey, selectedId ?? ""];
  const detail = useQuery({ queryKey: detailKey, enabled: Boolean(selected && query.scope && !revoked && !query.accessRevoked), retry: false, staleTime: Infinity, queryFn: async ({ signal }) => {
    const result = await query.api<CoveragePlanPackageDetail>(coveragePlanPackagesPath(profileId, selected!.id), { signal });
    if (!mounted.current || active.current.scope !== query.scope || signal.aborted) throw new Error("The active file changed.");
    return checkedCoveragePlanDetail(result, selected!);
  } });
  const detailDenied = detail.error instanceof ApiError && [401, 403].includes(detail.error.status);
  const denied = revoked || query.accessRevoked || detailDenied;
  const snapshot = !denied && !detail.isError && selected && detail.data?.id === selected.id ? detail.data.snapshot : null;
  useEffect(() => { if (!selectedId && query.data?.items.length) setSelectedId(query.data.items[0].id); }, [query.data, selectedId]);
  useEffect(() => {
    mounted.current = true;
    const urls = resources.current;
    return () => { mounted.current = false; request.current?.abort(); previewRequest.current?.abort(); for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  }, []);
  useEffect(() => {
    if (!denied) return;
    setRevoked(true);
    request.current?.abort(); previewRequest.current?.abort(); setPreview(null); setShare(null);
    for (const url of resources.current) URL.revokeObjectURL(url);
    resources.current.clear();
    void query.client.cancelQueries({ queryKey: query.queryKey });
    query.client.removeQueries({ queryKey: query.queryKey });
    void query.client.invalidateQueries({ queryKey: ["auth-me"] });
  // The scope is fixed for this mounted workspace; never preserve a previous scope's contents.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [denied]);
  function choose(row: CoveragePlanPackage) {
    request.current?.abort(); request.current = null; previewRequest.current?.abort();
    setSelectedId(row.id); setPreview(null); setOperation(""); setError(""); setNotice(""); setShare(null); setSharing(false);
  }
  function failure(reason: unknown, fallback: string) {
    if (reason instanceof ApiError && [401, 403].includes(reason.status)) { setRevoked(true); return; }
    setError(reason instanceof Error ? reason.message : fallback);
  }
  async function savePlan() {
    if (request.current || operation || !canSave || planBusy) return;
    setOperation("save"); setError(""); setNotice("");
    try { await onSave(); if (mounted.current) { await query.refetch(); if (mounted.current) setNotice("Plan saved. Review the saved figures, then generate a new PDF version."); } }
    catch (reason) { if (mounted.current) failure(reason, "The plan could not be saved."); }
    finally { if (mounted.current) setOperation(""); }
  }
  async function generate() {
    const data = query.data;
    if (request.current || operation || dirty || planBusy || query.isFetching || !data?.can_generate || !data.current_source_digest || !data.saved_plan_updated_at || denied) return;
    const controller = new AbortController(); request.current = controller;
    const scope = query.scope;
    const digest = `${data.current_source_digest}:${data.saved_plan_updated_at}`;
    if (generation.current?.digest !== digest) generation.current = { digest, key: crypto.randomUUID() };
    setOperation("generate"); setError(""); setNotice("");
    try {
      await query.client.cancelQueries({ queryKey: query.queryKey });
      if (!mounted.current || active.current.scope !== scope || controller.signal.aborted) return;
      const result = checkedCoveragePlanPackage(await query.api<CoveragePlanPackage>(coveragePlanPackagesPath(profileId), { method: "POST", signal: controller.signal, body: JSON.stringify({ expected_source_digest: data.current_source_digest, expected_saved_plan_updated_at: data.saved_plan_updated_at, idempotency_key: generation.current.key }) }), profileId);
      if (!mounted.current || active.current.scope !== scope || controller.signal.aborted) return;
      await query.client.cancelQueries({ queryKey: query.queryKey });
      if (!mounted.current || controller.signal.aborted) return;
      query.client.setQueryData(query.queryKey, { ...data, items: [result, ...data.items.filter(row => row.id !== result.id).map(row => ({ ...row, is_latest: false }))] });
      setSelectedId(result.id); setSharing(false); setShare(null); generation.current = null;
      setNotice(`Version ${result.version} is saved to the attached bucket. Earlier PDFs stay unchanged.`);
      void query.refetch();
    } catch (reason) {
      if (!mounted.current || controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 409) { await query.refetch(); if (mounted.current) setError("The saved plan or source figures changed. Review the current saved state, then generate again."); }
      else failure(reason, "The PDF could not be generated. Retry when ready.");
    } finally { if (request.current === controller) { request.current = null; if (mounted.current) setOperation(""); } }
  }
  const readPdf = useCallback(async (row: CoveragePlanPackage, download: boolean, signal: AbortSignal) => {
    const pdf = await api<Blob>(`${coveragePlanPackagesPath(profileId, row.id)}/pdf?download=${download}`, { signal, responseType: "blob", headers: { Accept: "application/pdf" } });
    if (signal.aborted || !mounted.current) throw new Error("PDF request cancelled.");
    const bytes = await pdf.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map(value => value.toString(16).padStart(2, "0")).join("");
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-" || hash !== row.pdf_sha256) throw new Error("The PDF does not match this saved version. Reload the history and retry.");
    if (signal.aborted || !mounted.current) throw new Error("PDF request cancelled.");
    const url = URL.createObjectURL(pdf); resources.current.add(url); return url;
  }, [profileId, api]);
  const loadReview = useCallback(async (): Promise<BucketFileReview> => {
    if (!preview) throw new Error("Choose a saved coverage plan PDF.");
    previewRequest.current?.abort(); const controller = new AbortController(); previewRequest.current = controller;
    try { const url = await readPdf(preview, false, controller.signal); return { file: { id: preview.bucket_file_id, file_name: preview.file_name, content_type: "application/pdf" }, preview_url: url, annotations: [] }; }
    catch (reason) { if (!controller.signal.aborted && mounted.current && reason instanceof ApiError && [401, 403].includes(reason.status)) setRevoked(true); throw reason; }
  }, [preview, readPdf]);
  async function download() {
    if (!selected?.download_available || request.current || operation || denied) return;
    const row = selected, controller = new AbortController(); request.current = controller;
    setOperation("download"); setError("");
    try {
      const url = await readPdf(row, true, controller.signal);
      if (controller.signal.aborted || active.current.selectedId !== row.id) return;
      const link = document.createElement("a"); link.href = url; link.download = coveragePlanPdfName(row); document.body.appendChild(link); link.click(); link.remove();
      setNotice(`Version ${row.version} PDF download started.`);
    } catch (reason) { if (!controller.signal.aborted && mounted.current) failure(reason, "The PDF could not be downloaded."); }
    finally { if (request.current === controller) { request.current = null; if (mounted.current) setOperation(""); } }
  }
  async function createShare(event: FormEvent) {
    event.preventDefault();
    if (!selected?.share_available || !recipient.trim() || request.current || operation || denied) return;
    const row = selected, controller = new AbortController(); request.current = controller;
    setOperation("share"); setError(""); setNotice(""); setShare(null);
    try {
      const result = await query.api<CoveragePlanPackageShare>(`${coveragePlanPackagesPath(profileId, row.id)}/share`, { method: "POST", signal: controller.signal, body: JSON.stringify({ recipient_name: recipient.trim(), recipient_email: email.trim() || null, can_download: canDownload, ttl_days: Number(ttl) }) });
      if (!mounted.current || controller.signal.aborted || active.current.selectedId !== row.id) return;
      setShare(checkedCoveragePlanShare(result, row, window.location.origin)); setNotice(`Secure link created for version ${row.version}. No message has been sent.`);
    } catch (reason) { if (!controller.signal.aborted && mounted.current) failure(reason, "The secure share could not be created."); }
    finally { if (request.current === controller) { request.current = null; if (mounted.current) setOperation(""); } }
  }
  async function copy(value: string, label: string) { try { await navigator.clipboard.writeText(value); if (mounted.current) setNotice(`${label} copied.`); } catch { if (mounted.current) setError("Copy was unavailable. Select and copy the value shown below."); } }
  const unavailable = dirty ? saveBlocker || "Save your plan changes before generating a PDF. Saved versions below remain available." : planBusy ? "Wait for the financial save to finish before generating." : query.data?.unavailable_reason;
  return <>
    <Drawer open onClose={onClose} title="Coverage plan PDF" sub={businessName || "Saved financial plan"} ariaLabel="Coverage plan PDF packages" width="lg" footer={<div className={styles.footerActions} role="group" aria-label="Coverage PDF actions"><Btn onClick={onClose}>Close</Btn><Btn variant="pri" disabled={Boolean(operation) || planBusy || dirty || query.isFetching || !query.data?.can_generate || !query.data.current_source_digest || !query.data.saved_plan_updated_at || denied} onClick={() => void generate()}>{operation === "generate" ? "Generating PDF…" : "Generate new version"}</Btn></div>}>
      <div className={styles.content}>
        <div className={styles.brand}><QCMark size={34} /><div><b>QUALIFIED COMMERCIAL</b><small>Coverage plan · saved PDF versions</small></div></div>
        {query.isLoading ? <p role="status">Loading saved coverage plan PDFs…</p> : null}
        {denied ? <Callout tone="bad">Access to this file’s PDF packages is no longer available.</Callout> : query.isError ? <Callout tone="bad"><p>Saved PDFs could not be loaded.</p><ActionIcon icon="refresh" label={"Retry history"} onClick={() => void query.refetch()} /></Callout> : null}
        {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
        {notice ? <p role="status">{notice}</p> : null}
        {!denied && query.data ? <>
          {unavailable ? <Callout tone="warn"><p>{unavailable}</p>{dirty && canSave ? <Btn size="sm" disabled={Boolean(operation) || planBusy} onClick={() => void savePlan()}>{operation === "save" ? "Saving plan…" : "Save plan before generating"}</Btn> : null}</Callout> : <p className={styles.muted}>Generates from the saved plan and saved source figures. Each PDF is kept unchanged in the attached bucket.</p>}
          {selected ? <section className={styles.section} aria-label="Selected saved PDF">
            <div className={styles.version}><div><h3>Version {selected.version} {selected.is_latest ? <CellChip tone="mut">Latest</CellChip> : null}</h3><p className={styles.muted}>{date(selected.created_at)}{selected.created_by_name ? ` · ${selected.created_by_name}` : ""}</p></div><CellChip tone={selected.source_status === "current" ? "ok" : "warn"}>{selected.source_status === "current" ? "Matches saved source" : selected.source_status === "stale" ? "Source changed" : "Source cannot be verified"}</CellChip></div>
            {selected.source_status !== "current" ? <p className={styles.muted}>This PDF preserves its original figures. Review current sources before relying on or sharing this earlier snapshot.</p> : null}
            <div className={styles.actions} role="group" aria-label="Saved PDF actions" aria-busy={Boolean(operation)}><ActionIcon className={actionStyles.action} icon="eye" label={`Preview version ${selected.version}`} disabled={Boolean(operation) || !selected.download_available} onClick={() => { setPreview({ ...selected }); setPreviewAttempt(value => value + 1); }} /><ActionIcon className={actionStyles.action} icon="download" label={`Download version ${selected.version}`} busy={operation === "download"} disabled={Boolean(operation) || !selected.download_available} onClick={() => void download()} /><ActionIcon className={actionStyles.action} icon={sharing ? "x" : "link"} label={sharing ? "Close sharing" : `Share version ${selected.version}`} pressed={sharing} disabled={Boolean(operation) || !selected.share_available} onClick={() => { setSharing(value => !value); setShare(null); }} /><ActionIcon className={actionStyles.action} icon="external" label="Open bucket" href={`/admin/buckets?bucket=${encodeURIComponent(selected.bucket_id)}`} target="_blank" /></div>
            <p className={styles.muted}>Saved to the attached bucket · {selected.file_name}</p><p className={styles.muted}>Plan saved {date(selected.saved_plan_updated_at)}. This version’s figures are kept unchanged.</p>
          </section> : <div className={styles.empty}><h3>No saved coverage plan PDF yet</h3><p>Generate the first version from the saved plan. It will be saved to the attached bucket.</p></div>}
          {selected && detail.isLoading ? <p role="status">Loading version {selected.version} snapshot…</p> : null}
          {selected && detail.isError ? <Callout tone="bad"><p>This saved snapshot could not be loaded.</p><ActionIcon icon="refresh" label={"Retry snapshot"} onClick={() => void detail.refetch()} /></Callout> : null}
          {snapshot ? <CoveragePlanPackageComparison snapshot={snapshot} /> : null}
          {selected && sharing ? <section className={styles.section} aria-label={`Share saved version ${selected.version}`}><h3>Share this exact PDF</h3><p className={styles.muted}>Only version {selected.version} is included. The client can preview this PDF with a passcode; no other bucket files are shared.</p>{selected.source_status === "stale" ? <Callout tone="warn">You are sharing an earlier snapshot whose source has changed.</Callout> : null}<form className={styles.share} onSubmit={event => void createShare(event)}>
            <div className={styles.form}><label>Recipient name<Input required maxLength={180} value={recipient} disabled={Boolean(operation)} onChange={event => setRecipient(event.target.value)} /></label><label>Recipient email (optional)<Input type="email" value={email} disabled={Boolean(operation)} onChange={event => setEmail(event.target.value)} /></label><label>Link expires after<Select value={ttl} disabled={Boolean(operation)} onChange={event => setTtl(event.target.value)}>{[1, 7, 14, 30].map(days => <option key={days} value={days}>{days} day{days === 1 ? "" : "s"}</option>)}</Select></label><label><span><input type="checkbox" checked={canDownload} disabled={Boolean(operation)} onChange={event => setCanDownload(event.target.checked)} /> Allow PDF download</span></label></div>
            <div className={styles.actions}><Btn type="submit" variant="pri" disabled={Boolean(operation) || !recipient.trim()}>{operation === "share" ? "Creating link…" : "Create secure link"}</Btn></div>
          </form>{share ? <div className={styles.share} style={{ marginTop: 16 }} role="group" aria-label={`Secure link for version ${share.version}`}><p className={styles.shareLink}>{share.url}</p><div className={styles.actions}><ActionIcon className={actionStyles.action} icon="copy" label="Copy link" onClick={() => void copy(share.url, "Link")} /><span className={styles.muted}>Expires {date(share.expires_at)}</span></div><div><small className={styles.muted}>Access code · shown for this session</small><div className={styles.code}>{share.passcode}</div></div><div className={styles.actions}><ActionIcon className={actionStyles.action} icon="copy" label="Copy access code" onClick={() => void copy(share.passcode, "Access code")} /></div><p className={styles.muted}>Send the link and access code separately when possible. No message has been sent.</p></div> : null}</section> : null}
          <section className={styles.section} aria-label="Saved PDF history"><h3>Version history</h3><p className={styles.muted}>Choose a saved version. Generating a new version never replaces an earlier PDF.</p><div className={styles.history}>{query.data.items.map(row => <button type="button" key={row.id} aria-pressed={row.id === selectedId} onClick={() => choose(row)}><span><b>Version {row.version}{row.is_latest ? " · Latest" : ""}</b><small>{date(row.created_at)}</small></span><CellChip tone={row.source_status === "current" ? "ok" : "mut"}>{row.source_status === "current" ? "Matches source" : row.source_status === "stale" ? "Source changed" : "Unverified"}</CellChip></button>)}</div></section>
        </> : null}
      </div>
    </Drawer>
    {preview && !denied ? <PdfReader title={`Coverage plan · version ${preview.version}`} reviewKey={`${query.scope}:${preview.id}:${previewAttempt}`} loadReview={loadReview} onClose={() => { previewRequest.current?.abort(); setPreview(null); }} annotationsEnabled={false} onDownload={() => void download()} headerActions={<ActionIcon className={actionStyles.action} icon="refresh" label="Retry preview" onClick={() => setPreviewAttempt(value => value + 1)} />} reviewContext={<p className={styles.muted} style={{ padding: "8px 16px" }}>Saved version {preview.version} · {date(preview.created_at)}. This PDF is kept unchanged.</p>} /> : null}
  </>;
}

export function CoveragePlanPackageComparison({ snapshot }: { snapshot: CoveragePlanSnapshot }) {
  const { monthly, balances, coverage } = snapshot;
  const afterCurrency = coverage.after_currency === undefined ? coverage.currency : coverage.after_currency;
  const money = (value: number | null | undefined) => coveragePlanMoney(value, monthly.currency);
  const relief = monthly.complete ? monthly.relief : null;
  const tone = snapshot.status !== "complete" ? styles.heroWarn : relief == null || relief === 0 ? styles.heroNeutral : relief < 0 ? styles.heroBad : undefined;
  const maximum = Math.max(monthly.before ?? 0, monthly.after ?? 0, 1);
  const width = (value: number | null) => value == null ? 0 : Math.max(0, Math.min(100, value / maximum * 100));
  return <section aria-label="Saved plan financial comparison">
    <div className={cx(styles.hero, tone)}><div><small>{relief != null && relief < 0 ? "Monthly payment increase" : "Monthly payment relief"}</small><strong>{money(relief == null ? null : Math.abs(relief))}</strong><p>{snapshot.status !== "complete" ? "Some inputs need review. Read the snapshot warnings before sharing." : relief === 0 ? "No change in regular monthly responsibility." : relief == null ? "A complete monthly comparison is not available." : relief < 0 ? "Regular monthly responsibility increases with this saved plan." : "Less regular monthly responsibility with this saved plan."}</p>{monthly.complete && monthly.relief_pct != null && monthly.relief_pct > 0 ? <p>{monthly.relief_pct.toLocaleString("en-US", { maximumFractionDigits: 1 })}% lower monthly payments</p> : null}</div><div className={styles.compare}>{[{ label: "At snapshot", value: monthly.before }, { label: "With the plan", value: monthly.after }].map((row, index) => <div className={styles.barRow} key={row.label}><div className={styles.barLabels}><span>{row.label}</span><b>{money(row.value)}</b></div><div className={cx(styles.bar, index === 1 && styles.barAfter)} aria-hidden="true"><i style={{ width: `${width(row.value)}%` }} /></div></div>)}</div></div>
    <div className={styles.metrics}><div className={styles.metric}><small>{coverage.comparison.has_nonpositive_earnings ? "Annual coverage shortfall" : "Coverage at snapshot → with plan"}</small><strong>{coverage.comparison.has_nonpositive_earnings ? `${coveragePlanMoney(coverage.before.cash_shortfall_annual, coverage.currency)} → ${coveragePlanMoney(coverage.after.cash_shortfall_annual, afterCurrency)}` : `${coveragePlanRatio(coverage.before.dscr)} → ${coveragePlanRatio(coverage.after.dscr)}`}</strong></div><div className={styles.metric}><small>Reported debt balance</small><strong>{coveragePlanMoney(balances.before, balances.currency)}</strong></div><div className={styles.metric}><small>New loan principal</small><strong>{coveragePlanMoney(balances.new_principal, balances.currency)}</strong></div></div>
    <div className={styles.breakdown}><div><span>Payments removed</span><b>{money(monthly.removed)} / mo</b></div><div><span>Payments retained</span><b>{money(monthly.retained)} / mo</b></div><div><span>New loan payment</span><b>{money(monthly.new_loan)} / mo</b></div><div><span>Other recurring costs</span><b>{money(monthly.other)} / mo</b></div></div>
    {monthly.complete && monthly.annualized_run_rate_relief != null ? <p className={styles.muted}>{money(monthly.annualized_run_rate_relief)} annualized run-rate relief. Actual first-year payments depend on repayment phases and funding dates.</p> : null}
    <p className={styles.muted}>{coverage.earnings_label || "Earnings basis not available"}{coverage.basis ? ` · ${coverage.basis}` : ""}. Saved regular payments are shown; interest-only phases, balloons and payoff details are retained in the PDF.</p>
    {coverage.months_covered != null && coverage.months_covered > 0 && coverage.months_covered < 12 ? <p className={styles.muted}>Source earnings are annualized from {coverage.months_covered} months; they are not a reported full-year result.</p> : null}
    {coverage.comparison.note ? <p className={styles.muted}>{coverage.comparison.note}</p> : null}
    {snapshot.warnings.length ? <ul className={styles.warnings} aria-label="Snapshot warnings">{snapshot.warnings.map((warning, index) => <li key={`${warning.code}:${index}`}>{warning.message}</li>)}</ul> : null}
    {snapshot.sources.length ? <details><summary>Sources captured in this version</summary><ul className={styles.sources}>{snapshot.sources.map((source, index) => <li key={index}>{typeof source.file_name === "string" ? source.file_name : typeof source.label === "string" ? source.label : "Recorded financial source"}{typeof source.period_start === "string" ? ` · ${source.period_start}${typeof source.period_end === "string" ? ` – ${source.period_end}` : ""}` : ""}</li>)}</ul></details> : null}
  </section>;
}
