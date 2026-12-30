"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { META_SPEND_PATH, isMetaSpend, missingMetaDays, type MetaSpend, type MetaSpendReport } from "@/lib/metaSpend";
import { displayDate, span } from "./metrics";
import s from "./metaSpend.module.css";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const amount = (cents: number) => usd.format(cents / 100);
const stamp = (date: string) => new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
}).format(new Date(date)) + " ET";
const sourceText = {
  reported: "Reported totals · Ad rows pending verification",
  verified_csv: "Verified daily export",
  ads_manager: "Ads Manager daily totals",
  meta_api: "Verified daily delivery from Meta",
};
const syncErrors = {
  authorization: "Check read-only Meta access.",
  rate_limit: "Meta limited requests.",
  unavailable: "Meta was unavailable.",
  invalid_response: "The latest update failed validation.",
};

function Sync({ feed }: { feed: MetaSpend }) {
  const warning = feed.error || feed.automation === "attention";
  const manager = feed.report?.source === "ads_manager" ? feed.report : null;
  const lag = manager ? missingMetaDays(manager.date_to) : 0;
  return <div className={s.sync}>
    {manager ? <>
      <strong className={lag ? s.warning : undefined}>
        Through {displayDate(manager.date_to, true)}{lag > 0 && ` · ${lag} ${lag === 1 ? "day" : "days"} behind`}
      </strong>
      {manager.ads_manager_from > manager.date_from &&
        <span>Ads Manager from {displayDate(manager.ads_manager_from, true)}</span>}
      <span className={warning ? s.warning : undefined}>
        {warning ? "API refresh needs attention" : feed.automation === "scheduled" ?
          "API refresh scheduled" : "API refresh off"}
      </span>
    </> : <strong className={warning ? s.warning : undefined}>
      {warning ? "Sync needs attention" : feed.automation === "scheduled" ?
        "Daily refresh scheduled" : "Daily refresh awaits a read-only Meta connection"}
    </strong>}
    {feed.error && <span>{syncErrors[feed.error]}{feed.report && " Showing the saved report."}</span>}
    {feed.last_attempt_at && <span>Last attempt {stamp(feed.last_attempt_at)}</span>}
    {feed.report && <span>QC recorded {stamp(feed.report.recorded_at)}</span>}
  </div>;
}

function CampaignShare({ report }: { report: MetaSpendReport }) {
  if (!report.spend_cents || !report.campaigns.length) return null;
  const largest = report.campaigns.reduce((a, b) => a.spend_cents >= b.spend_cents ? a : b);
  const share = largest.spend_cents / report.spend_cents;
  return <div className={s.share}>
    <div className={s.range}>
      <span>Largest campaign</span>
      <strong>{share.toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 })} of spend</strong>
    </div>
    <div className={s.track} aria-hidden><i style={{ width: share * 100 + "%" }}/></div>
    <div className={s.range}><span>{largest.label}</span><strong>{amount(largest.spend_cents)}</strong></div>
  </div>;
}

function Daily({ report }: { report: MetaSpendReport }) {
  const [range, setRange] = useState(0);
  const [index, choose] = useState<number | null>(null);
  const { days } = report;
  const length = (Date.parse(report.date_to) - Date.parse(report.date_from)) / 86400000 + 1;
  if (days.length !== length) return <div className={s.sync}>
    <strong>{days.length} of {length} dates reported</strong>
    <span>Missing daily amounts are unknown.{days.length > 0 && " See the breakdown."}</span>
  </div>;
  const slice = days.slice(-range);
  const max = Math.max(1, ...slice.map(d => d.spend_cents));
  const dateRange = span({ date_from: slice[0].day, date_to: slice[slice.length - 1].day }, true);
  const selected = slice[index ?? slice.length - 1];
  const point = displayDate(selected.day, true) + " · " + amount(selected.spend_cents);
  return <div className={s.chart}>
    <div className={s.range}>
      {days.length > 7 ? <select aria-label="Meta chart period" value={range}
        onChange={e => { setRange(Number(e.target.value)); choose(null); }}>
        <option value={0}>All {days.length} days</option>
        {[30, 7].filter(n => days.length > n).map(n => <option key={n} value={n}>Last {n} days</option>)}
      </select> : <strong>Daily spend</strong>}
      <strong>{index !== null ? point : amount(slice.reduce((total, d) => total + d.spend_cents, 0))}</strong>
    </div>
    <div className={s.bars} data-dense={slice.length > 90}>
      {slice.map((d, i) => <i key={d.day} data-selected={index === i} aria-hidden
        style={{ height: d.spend_cents / max * 100 + "%" }}/>)}
      {slice.length > 1 && <input type="range" aria-label="Meta daily spend" min={0} max={slice.length - 1}
        value={index ?? slice.length - 1} aria-valuetext={point}
        onFocus={() => choose(index ?? slice.length - 1)}
        onChange={e => choose(e.target.valueAsNumber)} onBlur={() => choose(null)}
        onKeyDown={e => { if (e.key === "Escape") e.currentTarget.blur(); }}/>}
    </div>
    <span>Chart · {dateRange} ET</span>
  </div>;
}

function Campaigns({ report }: { report: MetaSpendReport }) {
  const sorted = [...report.campaigns].sort((a, b) => b.spend_cents - a.spend_cents);
  return <details className={s.breakdown}>
    <summary><Icon name="chevD" size={16} aria-hidden/>Campaign breakdown ({sorted.length})</summary>
    <div className={s.info}>
      <p>All Meta campaigns · {span(report, true)} ET · USD</p>
      <p>Education and follower campaigns are separate from direct loan costs. This account total cannot determine a product’s cost per lead or a Facebook and Instagram split.</p>
    </div>
    {sorted.length > 0 ? <table aria-label="Meta spend by campaign">
      <thead><tr><th scope="col">Campaign</th><th scope="col">Spend</th></tr></thead>
      <tbody>{sorted.map(c => <tr key={c.campaign_id ?? c.label}>
        <th scope="row">{c.label || "ID " + c.campaign_id}
          <i aria-hidden style={{ width: (report.spend_cents ? 100 * c.spend_cents / report.spend_cents : 0) + "%" }}/>
        </th>
        <td>{amount(c.spend_cents)}</td>
      </tr>)}</tbody>
    </table> : <p>No campaigns in this report.</p>}
    {report.days.length > 0 && <details className={s.daily}>
      <summary>Daily amounts ({report.days.length})</summary>
      <table aria-label="Meta daily amounts">
        <thead><tr><th scope="col">New York date</th><th scope="col">Spend</th></tr></thead>
        <tbody>{report.days.map(d => <tr key={d.day}><th scope="row">{displayDate(d.day, true)}</th>
          <td>{amount(d.spend_cents)}</td></tr>)}</tbody>
      </table>
    </details>}
  </details>;
}

export function MetaSpendPanel({ actor }: { actor: string }) {
  const api = useAuthedApi();
  const query = useQuery({
    queryKey: ["meta-spend", actor], retry: false, staleTime: 60_000, gcTime: 0, refetchInterval: 300_000,
    queryFn: async ({ signal }) => {
      const value = await api<unknown>(META_SPEND_PATH, { signal, retryDelaysMs: [] });
      if (signal.aborted) throw new DOMException("Staff session changed", "AbortError");
      if (!isMetaSpend(value)) throw new Error("Invalid Meta account report");
      return value;
    },
  });
  if (query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return null;
  const feed = query.isError ? undefined : query.data;
  const report = feed?.report;
  if (query.isPending) return null;
  const reload = <button type="button" className={s.refresh} aria-label="Reload Meta report"
    title="Reload the saved Meta report" disabled={query.isFetching} onClick={() => void query.refetch()}>
    <Icon name="refresh" size={15} aria-hidden/>
  </button>;
  return <section aria-label="Meta account spend" className={s.meta} aria-busy={query.isFetching}>
    {report && feed ? <>
      <div className={s.top}>
        <h2>Meta-reported spend</h2>
        <span className={s.source} data-pending={report.source === "reported"}>
          {report.source === "ads_manager" && report.ads_manager_from > report.date_from ?
            "Verified export + Ads Manager" : sourceText[report.source]}
        </span>
        {reload}
      </div>
      <div className={s.summary}>
        <div className={s.stat}>
          <strong>{amount(report.spend_cents)}</strong>
          <span>{span(report, true)} ET · USD</span>
          {(report.source === "ads_manager" || report.clicks !== null || report.impressions !== null) && <span className={s.counts}>
            {report.clicks !== null ? <span>{report.clicks.toLocaleString("en-US")} clicks (all)</span>
              : report.source === "ads_manager" && <span>Clicks unavailable</span>}
            {report.impressions !== null ? <span>{report.impressions.toLocaleString("en-US")} impressions</span>
              : report.source === "ads_manager" && <span>Impressions unavailable</span>}
          </span>}
        </div>
        {report.source === "reported" ? <CampaignShare report={report}/> :
          <Daily key={report.recorded_at} report={report}/>}
        <Sync feed={feed}/>
      </div>
      <div className={s.footer}>
        <span>All campaigns · Independent of the QC filters below</span>
        <Campaigns report={report}/>
      </div>
    </> : <div className={s.empty}>
      <h2>Meta account spend</h2>
      {feed ? <><span>No spend report available yet.</span><Sync feed={feed}/></> :
        <span role="alert">Could not verify Meta account spend.</span>}
      {reload}
    </div>}
  </section>;
}
