"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Btn, Input, Select } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { GOOGLE_CAMPAIGN_LABELS } from "@/lib/paidCampaign";
import { formatFeeMoney } from "@/lib/dealEconomics";
import { FILES_OVERVIEW_PRESETS, filesOverviewDateError, filesOverviewRange, filesOverviewRangeLabel, type FilesOverviewEarnings, type FilesOverviewPeriod, type FilesOverviewPreset, type FilesOverviewRange, type FilesOverviewRead } from "@/lib/filesOverview";
import styles from "./FilesOverview.module.css";
import { fileStatusDrilldown, type FileStatusDrilldown } from "@/lib/fileStatusDrilldown";

export function FilesOverviewPeriodControl({ value, today, onChange }: { value: FilesOverviewPeriod; today: string; onChange: (value: FilesOverviewPeriod) => void }) {
  const [mode, setMode] = useState<FilesOverviewPreset>(value.preset);
  const applied = filesOverviewRange(value, today);
  const [from, setFrom] = useState(applied.from), [to, setTo] = useState(applied.to), [attempted, setAttempted] = useState(false);
  const id = useId();
  useEffect(() => { setMode(value.preset); if (value.preset === "custom") { setFrom(value.from); setTo(value.to); } setAttempted(false); }, [value]);
  const error = filesOverviewDateError({ from, to });
  const unchanged = value.preset === "custom" && from === value.from && to === value.to;
  function apply(event: FormEvent) { event.preventDefault(); setAttempted(true); if (!error) onChange({ preset: "custom", from, to }); }
  return <div className={styles.period}>
    <Select aria-label="Overview reporting period" value={mode} onChange={event => { const next = event.target.value as FilesOverviewPreset; setMode(next); setAttempted(false); if (next !== "custom") onChange({ preset: next }); else { setFrom(applied.from); setTo(applied.to); } }}>
      {FILES_OVERVIEW_PRESETS.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
    </Select>
    {mode === "custom" ? <form className={styles.custom} aria-label="Custom overview dates" onSubmit={apply} noValidate>
      <label>From<Input type="date" value={from} onChange={event => setFrom(event.target.value)} aria-label="Overview from date" aria-invalid={attempted && Boolean(error)} aria-describedby={attempted && error ? `${id}-error` : undefined} /></label>
      <label>Through<Input type="date" value={to} onChange={event => setTo(event.target.value)} aria-label="Overview through date" aria-invalid={attempted && Boolean(error)} aria-describedby={attempted && error ? `${id}-error` : undefined} /></label>
      <Btn type="submit" variant="pri" size="sm" disabled={unchanged}>Apply</Btn>
      {attempted && error ? <span id={`${id}-error`} role="alert" className={styles.dateError}>{error}</span> : null}
    </form> : null}
  </div>;
}

export function FilesOverview({ data, range, busy, error, onRetry, selectedStatus = null, onSelectStatus }: { data?: FilesOverviewRead; range: FilesOverviewRange; busy: boolean; error: boolean; onRetry: () => void; selectedStatus?: FileStatusDrilldown | null; onSelectStatus?: (status: FileStatusDrilldown) => void }) {
  const files = data?.files, requests = data?.requested_loan, missing = data?.missing_items;
  const caption = filesOverviewRangeLabel(range);
  const statuses = [
    ["Active", files?.active], ["Approved", files?.approved], ["Denied", files?.denied], ["Archived", files?.archived],
    ...(files?.funded ? [["Funded", files.funded]] : []), ...(files?.closed ? [["Closed", files.closed]] : []),
  ] as Array<[string, number | undefined]>;
  const coverage = (unknown = 0, currencies = 0) => [unknown ? `${unknown} unavailable` : null, currencies ? `${currencies} excluded for currency` : null].filter(Boolean).join(" · ");
  const fallback = error ? "Overview unavailable" : "Loading overview…";
  return <section className={styles.overview} aria-label="Files overview" aria-busy={busy}>
    <div className={styles.caption}><span title={`Current figures for files created in this inclusive New York date range. ${selectedStatus ? "The selected table status uses the same reporting dates. " : ""}Pipeline potential earnings includes all matching active and approved files across all creation dates.`}>{caption}</span><small>Current figures · {selectedStatus ? "selected table status uses these dates · " : ""}Pipeline: all dates · New York dates</small></div>
    {error ? <div className={styles.error} role="alert"><span>The overview could not refresh. The file table remains available.</span><ActionIcon icon="refresh" label="Retry Files overview" onClick={onRetry} busy={busy} /></div> : null}
    <div className={styles.grid}>
      <article className={styles.card} aria-label="Files"><h2>Files</h2><strong className={styles.value}>{files ? files.total.toLocaleString("en-US") : "—"}</strong><dl className={styles.statuses}>{statuses.map(([label, count]) => { const status = fileStatusDrilldown(label.toLowerCase()); return <div key={label} className={status && onSelectStatus ? styles.selectableStatus : undefined} data-selected={status && status === selectedStatus || undefined}><dt>{label}</dt><dd>{count == null ? "—" : count.toLocaleString("en-US")}</dd>{status && onSelectStatus ? <button type="button" className={styles.statusButton} data-overview-status={status} aria-label={`Filter ${label} files: ${count == null ? "unavailable" : count.toLocaleString("en-US")}`} aria-pressed={selectedStatus === status} disabled={count == null} onClick={() => onSelectStatus(status)} /> : null}</div>; })}</dl></article>
      <article className={styles.card} aria-label="Avg request" title="Average of known positive current USD loan requests across all statuses in this creation cohort."><h2>Avg request</h2><strong className={styles.value}>{requests?.average_amount == null ? "—" : formatFeeMoney(requests.average_amount, "USD")}</strong><p>{requests ? requests.known_count ? `${requests.known_count} positive current requests` : "No confirmed positive requests" : fallback}</p>{requests && coverage(requests.unknown_count, requests.excluded_currency_count) ? <small>{coverage(requests.unknown_count, requests.excluded_currency_count)}</small> : null}</article>
      <article className={styles.card} aria-label="Potential earnings" title="Current projected fees on active and approved files only. Pipeline includes all creation dates; Selected period follows the reporting dates. These figures are not collected revenue.">
        <h2>Potential earnings</h2>
        <EarningsFigure label="Pipeline" earnings={data?.pipeline_earnings} fallback={fallback} unavailable={Boolean(data && !data.pipeline_earnings)} />
        <EarningsFigure label="Selected period" earnings={data?.potential_earnings} fallback={fallback} />
      </article>
      <article className={styles.card} aria-label="Missing items" title="Unresolved requirements on active and approved files only."><h2>Missing items</h2><strong className={styles.value}>{missing ? missing.total.toLocaleString("en-US") : "—"}</strong><p>{missing ? `${missing.files_with_missing} files with missing items` : fallback}</p>{missing ? <small>Across {missing.open_file_count} open files</small> : null}</article>
    </div>
    {data?.paid_campaigns !== undefined ? <section className={styles.card} aria-label="QC paid campaign attribution">
      <h2>QC paid campaign attribution</h2>
      {data.google_campaigns !== undefined || data.google_search_campaigns !== undefined ? <strong className={styles.network}>Meta · Paid social</strong> : null}
      <p>Tagged files created during the selected period, using current file milestones. Source tags are not verified Meta ad clicks. No client details are exported.</p>
      {data.paid_campaigns.length ? <div style={{ overflowX: "auto" }}><table style={{ width: "100%", textAlign: "left" }}>
        <thead><tr><th>Campaign / creative</th><th>Playbook signups</th><th>Playbook type changes</th><th>Staged starts</th><th>Applications received</th><th>Funding confirmations</th></tr></thead>
        <tbody>{data.paid_campaigns.map(row => <tr key={row.campaign + ":" + row.content}>
          <td>{row.campaign} / {row.content}</td>
          <td>{row.playbook_signups}</td><td>{row.playbook_converted}</td><td>{row.application_starts}</td><td>{row.application_submissions}</td><td>{row.funding_confirmations}</td>
        </tr>)}</tbody>
      </table></div> : <p>No recognized pilot-tagged files in this cohort.</p>}
      <small>Staged starts exclude legacy drafts. Applications received include explicit same-intake Playbook submissions and staged or legacy UltraFlex receipts. Funding counts require a current actual confirmation record, not an approval, and historical records without tags remain unattributed. Do not add Playbook and UltraFlex cohorts as unique business owners.</small>
    </section> : null}
    {data?.google_campaigns !== undefined && <GoogleOverview campaign="ultraflex_pmax" rows={data.google_campaigns} caption={caption} />}
    {data?.google_search_campaigns !== undefined && <GoogleOverview campaign="ultraflex_search" rows={data.google_search_campaigns} caption={caption} />}
  </section>;
}

function GoogleOverview({ campaign, rows, caption }: { caption: string } & (
  | { campaign: "ultraflex_pmax"; rows: NonNullable<FilesOverviewRead["google_campaigns"]> }
  | { campaign: "ultraflex_search"; rows: NonNullable<FilesOverviewRead["google_search_campaigns"]> }
)) {
  const label = GOOGLE_CAMPAIGN_LABELS[campaign];
  return <section className={styles.google} aria-label={label}>
    <div className={styles.campaignHeading}>
      <h2>{label}</h2>
      <span>UltraFlex · CPC</span>
    </div>
    <p>{caption} · New York dates</p>
    {rows.length ? rows.map(row => (
      <div className={styles.cohort} key={row.content}>
        <div><span>Campaign / asset</span><strong>{row.campaign} / {row.content}</strong></div>
        <dl>
          <div><dt>Tagged files</dt><dd>{row.tagged_files}</dd></div>
          <div><dt>Staged starts</dt><dd>{row.application_starts}</dd></div>
          <div><dt>Applications received</dt><dd>{row.application_submissions}</dd></div>
          <div><dt>Funding confirmations</dt><dd>{row.funding_confirmations}</dd></div>
        </dl>
      </div>
    )) : <p>No UltraFlex files tagged for {label} in this period.</p>}
    <p>Each tagged file counts once and may reach several milestones. Tags cannot verify ad clicks or identify unique people. Funding requires a current confirmation.</p>
  </section>;
}

function EarningsFigure({ label, earnings, fallback, unavailable = false }: { label: "Pipeline" | "Selected period"; earnings?: FilesOverviewEarnings; fallback: string; unavailable?: boolean }) {
  const partial = earnings?.total_amount == null && Boolean(earnings?.known_count);
  const amount = !earnings ? unavailable ? "Not available" : "—" : earnings.total_amount != null ? formatFeeMoney(earnings.total_amount, "USD") : partial ? formatFeeMoney(earnings.known_subtotal, "USD") : "Not available";
  const coverage = earnings ? [earnings.unknown_count ? `${earnings.unknown_count} unavailable` : null, earnings.excluded_currency_count ? `${earnings.excluded_currency_count} excluded for currency` : null].filter(Boolean).join(" · ") : "";
  return <section className={styles.earningsFigure} aria-label={`${label} potential earnings`}>
    <h3>{label}</h3>
    <strong className={label === "Pipeline" ? styles.value : styles.periodValue}>{amount}{partial ? <small className={styles.known}>known</small> : null}</strong>
    <p>{earnings ? label === "Pipeline" ? `${earnings.open_file_count} open files · all creation dates` : `Projected fees · ${earnings.open_file_count} open files` : unavailable ? "Pipeline total unavailable" : fallback}</p>
    {coverage ? <small>{coverage}</small> : null}
  </section>;
}
