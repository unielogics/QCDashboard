"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { ApiError } from "@/lib/api";
import { SOURCES } from "@/lib/applicationFunnel";
import { acquisitionPath, canGroupWeeks, isAcquisition, PRODUCTS, sourcesFor, type Filter, type Metric, type Product } from "@/lib/acquisitionReport";
import { cohort } from "./metrics";
import { Workspace, type Panel } from "./Workspace";
import { MetaSpendPanel } from "./MetaSpendPanel";
import { GoogleSpendPanel } from "./GoogleSpendPanel";
import { SearchPanel } from "./SearchPanel";
import s from "./cockpit.module.css";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { ApplicationFunnel } from "@/components/operator/ApplicationFunnel";
import { FilesOverviewPeriodControl } from "@/components/operator/FilesOverview";
import { ReportTabs } from "@/components/operator/ReportTabs";
import { UltraFlexOfferReport, OfferMethod } from "@/components/operator/UltraFlexOfferReport";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { useFilesOverview } from "@/hooks/useFilesOverview";
import { filesOverviewRange, filesOverviewRangeLabel, filesOverviewToday, type FilesOverviewPeriod, type FilesOverviewPaidCampaign, type FilesOverviewRange } from "@/lib/filesOverview";
import { GOOGLE_CAMPAIGN_LABELS } from "@/lib/paidCampaign";
import styles from "./page.module.css";

const CREATIVES = {
  earnings_gap: "Earnings gap", tax_filing: "Tax filing", video_a: "Video A", image_b: "Image B",
  asset_en: "English asset", core_en: "English search",
};

function Campaign({ label, rows }: { label: string; rows: FilesOverviewPaidCampaign[] }) {
  return <section className={styles.campaign} aria-label={label}>
    <h3>{label}</h3>
    {!rows.length && <p>No tagged files for this period.</p>}
    {rows.map(row => <article key={row.campaign + "/" + row.content} className={styles.row}>
      <header>
        <strong>{row.campaign === "underwriting_secrets" ? "Playbook" : "UltraFlex"} · {CREATIVES[row.content]}</strong>
        <span>{row.campaign} / {row.content}</span>
      </header>
      <dl>
        {row.source === "google" ? (
          <div><dt>Tagged files</dt><dd>{row.tagged_files}</dd></div>
        ) : <>
          <div><dt>Playbook signups</dt><dd>{row.playbook_signups}</dd></div>
          <div><dt>Playbook type changes</dt><dd>{row.playbook_converted}</dd></div>
        </>}
        <div><dt>Staged starts</dt><dd>{row.application_starts}</dd></div>
        <div><dt>Applications received</dt><dd>{row.application_submissions}</dd></div>
        <div><dt>Funding confirmations</dt><dd>{row.funding_confirmations}</dd></div>
      </dl>
    </article>)}
  </section>;
}

function OriginalReports({range}: {range:FilesOverviewRange}) {
  const report = useFilesOverview({}, range, "ads");
  const { data } = report;
  return <>
    <ApplicationFunnel range={range} />
    <UltraFlexOfferReport range={range} />
    <section className={styles.report} aria-label="Campaigns" aria-busy={report.isFetching}>
      <h2>Files by campaign</h2>
      <p>{filesOverviewRangeLabel(range)} · New York dates</p>
      {report.isError ? <div role="alert" className={styles.alert}>
        Campaigns could not refresh.
        <ActionIcon icon="refresh" label="Retry campaigns" onClick={() => void report.refetch()} busy={report.isFetching} />
      </div> : !data ? <p role="status">Loading campaigns…</p> : <>
        {data.paid_campaigns && <Campaign label="Meta · Paid social" rows={data.paid_campaigns} />}
        {data.google_search_campaigns && <Campaign label={GOOGLE_CAMPAIGN_LABELS.ultraflex_search} rows={data.google_search_campaigns} />}
        {data.google_campaigns && <Campaign label={GOOGLE_CAMPAIGN_LABELS.ultraflex_pmax} rows={data.google_campaigns} />}
        {!data.paid_campaigns && !data.google_search_campaigns && !data.google_campaigns && <p>Campaign reporting is unavailable.</p>}
        <footer>
          <p>URL tags indicate the source. They cannot verify ad clicks or identify unique people. Each file counts once per stage.</p>
          <p>Starts exclude older drafts. Applications include submitted Playbook files and UltraFlex receipts. Funding requires a current confirmation.</p>
        </footer>
      </>}
    </section>
  </>;
}

export default function AdsPage() {
  const viewer = useCurrentUser();
  if (!viewer.authReady || viewer.isLoading) return <p role="status">Checking access…</p>;
  const {id,role,account_status:status} = viewer.data ?? {};
  if (!viewer.authScope || !id || (role!=="super_admin" && role!=="loan_exec") || status!=="active" ||
      viewer.data?.can_access_funding!==true || (viewer.data.consoles!==undefined&&!viewer.data.consoles?.some(c=>c.key==="funding")))
    return <p role="alert">Only authorized staff can view Ads.</p>;
  const actor=[viewer.authScope,id,role].join("/");
  return <Ads actor={actor}/>;
}

function Ads({actor}:{actor:string}) {
  const acquisitionHeading=useRef<HTMLHeadingElement>(null);
  const [period,setPeriod]=useState<FilesOverviewPeriod>({preset:"current_month"});
  const [today,setToday]=useState(filesOverviewToday);
  const [product,setProduct]=useState<Product>("ultraflex");
  const [metric,changeMetric]=useState<Metric>("starts");
  const [panel,setPanel]=useState<Panel>("Activity");
  const [source,setSource]=useState<Filter>("all");
  const [compare,setCompare]=useState(true);
  const [weekly,setWeekly]=useState(false);
  const [original,setOriginal]=useState(false);
  const range=filesOverviewRange(period,today);
  const scope={product,source,range,compare,weekly};
  const path=acquisitionPath(scope);
  const api=useAuthedApi(),client=useQueryClient();
  const report=useQuery({
    queryKey:["acquisition-report",actor,path],enabled:Boolean(path)&&!original,retry:false,staleTime:60_000,
    refetchInterval:300_000, gcTime:300_000,
    queryFn:async({signal})=>{
      if (!path) throw new Error("Select a shorter period");
      try {
        const data=await api<unknown>(path,{signal,retryDelaysMs:[]});
        if (signal.aborted) throw new DOMException("Scope changed","AbortError");
        if (!isAcquisition(data,scope)) throw new Error("Invalid report");
        return data;
      } catch(error) {
        // The previous server can still serve its scoped reports during a rollout.
        // Do not fall back on a denied, malformed or partially hidden response.
        if (!signal.aborted && error instanceof ApiError && error.status===404) return null;
        throw error;
      }
    },
  });
  useEffect(()=>{
    const refresh=()=>setToday(filesOverviewToday());
    const timer=window.setInterval(refresh,60_000);
    window.addEventListener("focus",refresh);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  const data=report.isError?undefined:report.data;
  const windowData=data?.current;
  const hidden=windowData&&(windowData.groups_hidden||windowData.totals.hidden.length>0||
    [...windowData.sources,...windowData.campaigns].some(r=>r.metrics.hidden.length>0));
  useEffect(()=>{ if(data===null) setOriginal(true); },[data]);
  const legacy=original||data===null;
  function viewSearchCosts(closed: FilesOverviewRange) {
    const target=acquisitionPath({product:"ultraflex",source:"google_search",range:closed,compare:false});
    if (!target) return;
    void client.invalidateQueries({queryKey:["acquisition-report",actor,target],exact:true});
    setPeriod({preset:"custom",...closed});
    setProduct("ultraflex");setSource("google_search");setCompare(false);setWeekly(false);
    setPanel("Costs");changeMetric("spend_usd");
    acquisitionHeading.current?.focus();
    acquisitionHeading.current?.scrollIntoView({block:"center"});
  }
  function refresh() {
    void report.refetch();
    for (const prefix of ["application-funnel","ultraflex-offer","ultraflex-search"])
      void client.refetchQueries({queryKey:[prefix],type:"active"});
  }
  return <>
    <ReportTabs active="ads" />
    <div className={s.root}>
      <h1>Ads</h1>
      {!(report.error instanceof ApiError && [401, 403].includes(report.error.status)) &&
        <>
          <GoogleSpendPanel actor={actor} today={today} open={!legacy&&data ? viewSearchCosts : undefined}/>
          <MetaSpendPanel key={actor} actor={actor}/>
        </>}
      <div className={s.heading}>
        <h2 ref={acquisitionHeading} tabIndex={-1}>QC acquisition</h2>
        <div className={s.tools}>
          {!legacy&&data?.delivery?.origin==="reviewed_snapshot"&&range.to>=today&&<button type="button" className={s.action}
            onClick={()=>{
              const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
              setPeriod({preset:"custom",from:range.from<yesterday?range.from:yesterday,to:yesterday});
            }}>Through yesterday</button>}
          <FilesOverviewPeriodControl value={period} today={today} onChange={setPeriod} />
          {!legacy&&<button type="button" className={s.action} onClick={refresh} disabled={!path||report.isFetching}
            aria-label="Refresh acquisition report" title="Refresh acquisition report"><Icon name="refresh" aria-hidden /></button>}
        </div>
      </div>
      {legacy ? <>
        <p role="status" className={s.message}>The trend service is unavailable. Showing the original staff reports. Legacy campaign tables exclude Spanish campaigns.
          <button className={s.action} type="button" disabled={report.isFetching}
            onClick={()=>void report.refetch().then(r=>{if(r.data)setOriginal(false);})}>Check for trends</button>
        </p>
        <OriginalReports range={range}/>
      </> : <>
        <div className={s.filters}>
          <div role="group" aria-label="Reporting population" className={s.toggle}>
            {(Object.keys(PRODUCTS) as Product[]).map(k=><button type="button" key={k} aria-pressed={product===k}
              onClick={()=>{if(k!==product){setProduct(k);setSource("all");changeMetric(cohort[k].overview[0]);setPanel("Activity");}}}>{PRODUCTS[k]}</button>)}
          </div>
          <div className={s.tools}>
            {product!=="ez_term"&&<select aria-label="Acquisition source" className={s.select} value={source}
              onChange={e=>setSource(e.target.value as Filter)}>
              <option value="all">All sources</option>
              {sourcesFor(product).map(k=><option key={k} value={k}>{SOURCES[k]}</option>)}
            </select>}
            {canGroupWeeks(range)&&<select className={s.select} value={weekly?"week":"day"}
              aria-label="Trend interval" onChange={e=>setWeekly(e.target.value==="week")}>
              <option value="day">Daily</option><option value="week">7 days</option>
            </select>}
            <label className={s.compare}><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>
              Compare prior period</label>
          </div>
        </div>
        {!path ? <p role="alert" className={s.message}>Choose a range of up to 366 days.</p> :
          report.isError ? <div className={s.message} role="alert">Could not verify the selected report. <button
            type="button" className={s.action} onClick={refresh}>Retry</button></div> :
          !data ? <div role="status" className={s.message}>Loading acquisition metrics…</div> :
          <>
            <Workspace key={actor+path} data={data} filter={setSource} metric={metric} change={changeMetric}
              panel={panel} setPanel={setPanel}/>
            {product==="ultraflex"&&(source==="all"||source==="google_search")&&
              <SearchPanel actor={actor} period={data.current.period} today={today}/>}
            {(product==="ultraflex"||product==="ez_term")&&<ApplicationFunnel key={product+source} range={range} product={product} source={source}/>}
            {product==="offer"&&(!data.delivery||data.delivery.origin==="unconfigured")&&(hidden ? <section className={s.coverage}><OfferMethod/></section> :
              <UltraFlexOfferReport range={range} source={source} minimum={data.minimum}/>)}
          </>}
      </>}
    </div>
  </>;
}
