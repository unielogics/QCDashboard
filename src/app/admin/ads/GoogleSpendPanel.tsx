"use client";

import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import {
  GOOGLE_SPEND_PATH, googleCpc, googleTotals, isGoogleSpend,
  type GoogleDelivery, type GoogleSpendReport,
} from "@/lib/googleSpend";
import { displayDate, span } from "./metrics";
import s from "./googleSpend.module.css";

const usd = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"});
const stamp = new Intl.DateTimeFormat("en-US", {dateStyle:"medium", timeStyle:"short", timeZone:"America/New_York"});
const money = (cents: number) => usd.format(cents/100);
const number = (n: number) => n.toLocaleString("en-US");
function cpc(row: GoogleDelivery) {
  const cost = googleCpc(row);
  return cost === null ? "Unavailable" : usd.format(cost);
}

function Row({label, row}: {label: string; row: GoogleDelivery}) {
  return <tr><th scope="row">{label}</th><td data-label="Spend">{money(row.spend_cents)}</td>
    <td data-label="Impressions">{number(row.impressions)}</td><td data-label="Clicks">{number(row.clicks)}</td>
    <td data-label="Avg. CPC">{cpc(row)}</td></tr>;
}

function Details({report}: {report: GoogleSpendReport}) {
  const header = (first: string) => <thead><tr>
    <th scope="col">{first}</th><th scope="col">Spend</th><th scope="col">Impressions</th>
    <th scope="col">Clicks</th><th scope="col">Avg. CPC</th>
  </tr></thead>;
  const period = span(report,true);
  return <details className={s.details}>
    <summary>Daily delivery &amp; channels</summary>
    <div className={s.tables}>
      <div>
        <h3>Closed days · {period}</h3>
        <div className={s.scroll} tabIndex={0} role="region" aria-label="Google Ads channel totals">
          <table aria-label="Google Ads closed channels">{header("Channel")}<tbody>
            <Row label="Google Search" row={report.search_delivery}/>
            <Row label="Performance Max" row={report.pmax_delivery}/>
          </tbody><tfoot><Row label="Closed total" row={report}/></tfoot></table>
        </div>
        <p>Average CPC uses Google clicks. Only matched UltraFlex Search spend on closed days can contribute to cost per verified contact.</p>
      </div>
      <div>
        <h3>Daily totals · New York</h3>
        <div className={s.scroll} tabIndex={0} role="region" aria-label="Google Ads daily history">
          <table aria-label="Google Ads daily delivery">{header("Day")}<tbody>
            {report.provisional && <Row label={displayDate(report.provisional.day,true)+" · Provisional"} row={report.provisional}/>}
            {[...report.days].reverse().map(d => <Row key={d.day} label={displayDate(d.day,true)} row={d}/>)}
          </tbody></table>
        </div>
      </div>
    </div>
  </details>;
}

type OpenSearch = (range: FilesOverviewRange) => void;
function VerifiedCost({report, open}: {report: GoogleSpendReport; open?: OpenSearch}) {
  const {search} = report;
  const price = search?.cost_per_verified_usd;
  return <div className={s.cost} role="group" aria-label="UltraFlex Search cost per verified contact">
    <strong>UltraFlex Search · Verified contact CPL</strong>
    <b>{price == null ? "Unavailable" : usd.format(price)}</b>
    <span>{!search ? "Requires a complete match to UltraFlex Search files." :
      search.verified === null ? "Contact count withheld for privacy." :
      search.verified === 0 ? "No verified contacts in this period." :
      price === null ? "Cost withheld for this cohort." :
      money(search.spend_cents)+" ÷ "+number(search.verified)+" files with a verified contact"}</span>
    {search && open && <button type="button" onClick={() => open({from:report.date_from,to:report.date_to})}>
      View Search costs · {span(report,true)} <span aria-hidden>↘</span>
    </button>}
  </div>;
}

export function GoogleSpendPanel({actor,today,open}: {actor:string; today:string; open?:OpenSearch}) {
  const api = useAuthedApi();
  // Re-read QC's saved report, including on New York rollover. Never call an ad platform.
  const query = useQuery({
    queryKey:["google-spend",actor,today], retry:false, staleTime:60_000, gcTime:0, refetchInterval:300_000,
    queryFn:async ({signal}) => {
      const value = await api<unknown>(GOOGLE_SPEND_PATH,{signal,retryDelaysMs:[]});
      if (signal.aborted) throw new DOMException("Staff session changed","AbortError");
      if (!isGoogleSpend(value)) throw new Error("Invalid Google Ads report");
      return value;
    },
  });
  if (query.isPending || (query.error instanceof ApiError && [401,403,404].includes(query.error.status))) return null;
  const feed = query.isError ? undefined : query.data;
  if (feed?.status === "unconfigured") return null;
  const report = feed?.report;
  const reload = <button type="button" className={s.reload} aria-label="Reload Google Ads report"
    title="Reload saved Google Ads report" disabled={query.isFetching} onClick={() => void query.refetch()}>
    <Icon name="refresh" size={15} aria-hidden/>
  </button>;
  if (!report) return <div className={s.warning}>
    <span role="alert">Could not verify Google Ads delivery. Spend and lead costs are unavailable.</span>{reload}
  </div>;
  const total = googleTotals(report);
  const {date_from,date_to,provisional} = report;
  const lag = (Date.parse(today)-Date.parse(date_to))/86_400_000-1;
  const bars = report.days.slice(-21);
  const peak = Math.max(1,...bars.map(d => d.spend_cents));
  return <section aria-label="Google Ads account spend" className={s.panel} aria-busy={query.isFetching}>
    <header className={s.heading}>
      <h2>Google Ads</h2>
      <span className={s.status} data-lag={lag>0}>
        Closed through {displayDate(date_to,true)}{lag>0 && " · "+lag+(lag===1?" day":" days")+" behind"}
      </span>
      <span className={s.observed}>Observed {stamp.format(new Date(report.observed_at_utc))} ET</span>
      {reload}
    </header>
    <div className={s.body}>
      <div className={s.amount}>
        <strong>Account spend · USD</strong>
        <b>{money(total.spend_cents)}</b>
        <span>{span({date_from,date_to:provisional?.day ?? date_to},true)} ET</span>
        {provisional && <span>Includes {money(provisional.spend_cents)} provisional for {displayDate(provisional.day)}</span>}
      </div>
      <div className={s.delivery}>
        <dl>
          <div><dt>Impressions</dt><dd>{number(total.impressions)}</dd></div>
          <div><dt>Clicks</dt><dd>{number(total.clicks)}</dd></div>
          <div><dt>Avg. CPC</dt><dd>{cpc(total)}</dd></div>
        </dl>
        {bars.length>1 && <div className={s.chart} aria-hidden>
          {bars.map(d => <i key={d.day} style={{height:d.spend_cents/peak*100+"%"}}/>)}
        </div>}
        {bars.length>1 && <span>Daily spend · Last {bars.length} closed days</span>}
      </div>
      <VerifiedCost report={report} open={open}/>
    </div>
    <footer><span>Account totals are independent of the filters below.</span>
      <Details report={report}/>
    </footer>
  </section>;
}
