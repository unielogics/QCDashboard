"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useCampaignCosts } from "@/hooks/useCampaignCosts";
import { CREATIVES, campaignMoney, campaignUnitCost, type CampaignCostRow, type CampaignCostsRead } from "@/lib/campaignCosts";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import styles from "./CampaignCosts.module.css";

const STATUS_COPY: Record<CampaignCostsRead["status"], string> = {
  not_connected: "Meta ad costs are not connected.",
  configuration_error: "Check the Meta reporting configuration.",
  pending: "Waiting for the first Meta report.",
  authorization: "Meta reporting access needs attention.",
  rate_limit: "Meta limited the latest update.",
  unavailable: "Meta reporting is temporarily unavailable.",
  stale: "The latest Meta update is overdue.",
  incomplete: "The selected dates extend beyond available Meta reports.",
  ready: "",
};

function dateLabel(date: string) {
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function count(n: number | null) {
  return n === null ? "Unknown" : n.toLocaleString("en-US");
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function Creative({ row, currency }: { row: CampaignCostRow; currency: string | null }) {
  const { program, title } = CREATIVES[row.content];
  const name = program + " · " + title;
  const cost = (amount: number | null, total: number) => campaignUnitCost(currency, row.spend, amount, total, row.cohort_matched);
  return <article aria-label={name} className={styles.creative}>
    <h3><span>{program}</span> {title}</h3>
    <dl className={styles.metrics}>
      <Metric label="Cost per website lead" value={cost(row.cost_per_lead, row.website_leads)} />
      <Metric label="Spend" value={campaignMoney(row.spend, currency)} />
      <Metric label="Website leads" value={count(row.website_leads)} />
      <Metric label="Link clicks" value={count(row.link_clicks)} />
    </dl>
    {!row.cohort_matched && <p className={styles.warning}>Some tagged file dates have no matching ad data.</p>}
    <details>
      <summary>Clicks and outcomes</summary>
      <dl className={styles.breakdown}>
        <Metric label="Cost per link click" value={campaignUnitCost(currency, row.spend, row.cost_per_click, row.link_clicks)} />
        <Metric label="Outbound clicks" value={count(row.outbound_clicks)} />
        {row.campaign === "underwriting_secrets" && <Metric label="Playbook signups" value={count(row.playbook_signups)} />}
        <Metric label="Staged starts" value={count(row.application_starts)} />
        <Metric label="Applications received" value={count(row.application_submissions)} />
        <Metric label="Cost per submission" value={cost(row.cost_per_submission, row.application_submissions)} />
        <Metric label="Funding confirmations" value={count(row.funding_confirmations)} />
        <Metric label="Cost per funding" value={cost(row.cost_per_funded, row.funding_confirmations)} />
      </dl>
      <p>Mapped ad IDs</p>
      {row.ad_ids.length ? <ul>{row.ad_ids.map(id => <li key={id}>{id}</li>)}</ul> : <p>None</p>}
    </details>
  </article>;
}

function Report({ data }: { data: CampaignCostsRead }) {
  const { currency, timezone, status, last_synced_at: synced, coverage_from: first, coverage_to: last } = data;
  const hasTotals = data.rows.length > 0 || data.account_spend !== null || data.account_link_clicks !== null || data.account_outbound_clicks !== null;
  const visible = status !== "incomplete" && (status === "ready" || hasTotals);
  const syncedLabel = synced && new Date(synced).toLocaleString("en-US", { timeZone: timezone ?? "UTC", timeZoneName: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = clock.format(new Date());
  const provisional = data.date_from <= today && today <= data.date_to;
  return <>
    <header>
      <div><h2>Meta ad costs</h2><p>Account-wide · Only the dates follow Files. Other filters do not apply.</p></div>
      <div className={styles.timing}>
        <b>{dateLabel(data.date_from)} – {dateLabel(data.date_to)}</b> · {timezone ?? "Time zone unknown"}{currency && " · " + currency}
        {synced && syncedLabel && <p>Last sync <time dateTime={synced}>{syncedLabel}</time></p>}
      </div>
    </header>
    {status !== "ready" && <p className={styles.warning} role="status">
      {STATUS_COPY[status]} {visible && "Showing the last complete report."}
      {!visible && first && last && <> Available dates run from {dateLabel(first)} through {dateLabel(last)}.</>}
    </p>}
    {visible && <>
      <dl className={styles.account} aria-label="All Meta ads">
        <Metric label="Account spend" value={campaignMoney(data.account_spend, currency)} />
        <Metric label="Link clicks" value={count(data.account_link_clicks)} />
        <Metric label="Outbound clicks" value={count(data.account_outbound_clicks)} />
        <Metric label="Cost per link click" value={campaignUnitCost(currency, data.account_spend, data.account_cost_per_click, data.account_link_clicks)} />
      </dl>
      {provisional && <p>Today’s figures are provisional through the latest hourly sync.</p>}
      {Boolean(data.unmapped_ads || data.unmapped_spend) && <p className={styles.warning}>
        Unmapped ads ({count(data.unmapped_ads)}) account for {campaignMoney(data.unmapped_spend, currency)} in account spend. Creative costs exclude these ads.
      </p>}
      {data.rows.length > 0 && <>
        <div className={styles.creatives}>{data.rows.map(row => <Creative key={row.content} row={row} currency={currency} />)}</div>
        <p>Each website lead is one tagged QC file created in this period. Playbook leads count signups. UltraFlex files count once, including those submitted. Meta instant forms are excluded. Tag-based spend allocation does not verify who clicked an ad.</p>
      </>}
    </>}
  </>;
}

export function CampaignCosts({ range }: { range: FilesOverviewRange }) {
  const query = useCampaignCosts(range);
  if (!query.allowed) return null;
  const data = query.data;
  const disconnected = data?.status === "not_connected" && !data.rows.length && data.account_spend === null;
  return <section aria-label="Meta ad costs" className={styles.panel} aria-busy={query.isFetching}>
    {data && !disconnected ? <Report data={data} /> : (
      <div className={styles.notice} role="status">
        {!query.rangeSupported ? "Select up to 366 days to see Meta ad costs." :
          query.isError ? "Meta ad costs could not load." :
          disconnected ? STATUS_COPY.not_connected : "Loading Meta ad costs…"}
        {query.isError && query.rangeSupported && <ActionIcon icon="refresh" label="Retry Meta ad costs" onClick={() => void query.refetch()} busy={query.isFetching} />}
      </div>
    )}
  </section>;
}
