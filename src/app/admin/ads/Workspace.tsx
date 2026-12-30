"use client";

import { useState, useRef, type RefObject } from "react";
import { Icon } from "@/components/design-system/Icon";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { SOURCES } from "@/lib/applicationFunnel";
import { campaignLanguage } from "@/lib/paidCampaign";
import { acquisitionCsv, availableFields, money, delivery, ledger, type Acquisition, type Metric, type Source } from "@/lib/acquisitionReport";
import { cohort, label, definition, comparison, display, searchContactCost, span } from "./metrics";
import { Trend } from "./Trend";
import { Breakdown } from "./Breakdown";
import s from "./cockpit.module.css";

export type Panel="Activity"|"Delivery"|"Costs"|"Revenue";
const et=(time:string)=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"}).format(new Date(time))+" ET";
function evidence({delivery:info,current,source}: Acquisition) {
  if(!info) return "";
  if(info.origin==="legacy_offer") return "Offer spend only · no publisher click or exact ad export";
  if(info.origin==="unconfigured") return "No reviewed ad export connected to this cohort";
  if(info.origin==="invalid") return "Import failed validation · costs withheld";
  if(info.origin==="not_applicable") return "No verified ad mapping for EZ Term";
  if(source!=="all" && !info.source_as_of[source]) return "No ad export for this source";
  if(current.totals.spend_usd==null) return "Export available · no complete match for this period";
  return "Reviewed daily delivery · USD";
}
function figure(data:Acquisition,k:Metric) {
  const value=data.current.totals[k];
  if (value!=null && k.endsWith("_usd") && value>=100000)
    return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",notation:"compact",maximumFractionDigits:2}).format(value);
  return display(data.current.totals,k);
}
const native = [
  ["Impressions", "The platform’s count of served ads."],
  ["Ad clicks", "The platform’s click count. QC records Apply clicks separately."],
  ["CPC", "Native spend divided by native ad clicks for the same campaign and dates."],
  ["Qualified leads", "No independent qualification event is defined. A bank screen alone is insufficient."],
  ["CPL", "Requires a defined lead and spend matched to that population. Cost per start is separate."],
];
function Coverage({data,element}:{data:Acquisition; element: RefObject<HTMLDetailsElement>}) {
  const [index,choose]=useState(0);
  return <details className={s.coverage} ref={element}>
    <summary>Data coverage <span>Native ads & qualification</span></summary>
    {!data.delivery&&<p>QC measures on-site activity. This report has no native impressions or ad-click feed.
      {data.product==="offer"?" Spend and unit costs require complete, reviewed USD records for the offer.":" For matched spend, select Offer visits."}</p>}
    {data.delivery&&<>
      <p>{evidence(data)}. Costs require a reviewed export for every finished New York day and every paid placement, including days with no activity. Select one paid source to isolate its acquisition costs.</p>
      {Object.entries(data.delivery.source_as_of).map(([key,time])=><p key={key}><b>{SOURCES[key as Source]}</b> · exported {et(time)}</p>)}
      <p>Operations can validate the private daily USD export with <code>scripts.check_acquisition_spend</code>. Keep platform totals, IDs and destinations aligned. Never include applicant details.</p>
      <p>Google clicks and Meta clicks (all) can differ. Spend covers paid placements only. Costs per outcome and cash ROAS require a matched paid cohort. UltraFlex files and offer visits may overlap.</p>
      {(data.product==="ultraflex"||data.product==="offer")&&<p>UltraFlex counts staged applications by start date. Offer visits group applications by landing date and can include older submission receipts. Keep these totals separate.</p>}
      <p>Only confirmed funded files with complete evidence contribute fee totals. Net receipts include posted collections less completed refunds on current obligations. Later payments update the original cohort. See Executive Reports for cash by posting date.</p>
    </>}
    <div>{native.map(([name],i)=><button type="button" key={name} aria-pressed={i===index} onClick={()=>choose(i)}>
      {name}<b>{i<3&&data.delivery?display(data.current.totals,delivery[i]):"Unavailable"}</b></button>)}</div>
    <p role="status">{native[index][1]}</p>
  </details>;
}

function Performance({data,metric,change}:{data:Acquisition;metric:Metric;change:(k:Metric)=>void}) {
  const {product,current,previous}=data;
  const {title,funnel}=cohort[product];
  const max=Math.max(0,...funnel.map(k=>current.totals[k]??0));
  const base=current.totals[funnel[0]], end=current.totals.submitted;
  const percent=product!=="offer"&&base&&end!=null ? (end/base).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1}):null;
  return <section className={s.progress} aria-label={title}>
    <div className={s.flex}><h2>{title}</h2>{percent&&<strong>{percent} submitted</strong>}</div>
    <div className={s.steps}>{funnel.map(k=>{
      const value=current.totals[k];
      return <button type="button" key={k} aria-pressed={k===metric} onClick={()=>change(k)} title={definition(product,k)}>
        <span>{label(product,k)}</span>
        <i aria-hidden>{value!=null&&max>0&&<i style={{width:value/max*100+"%"}}/>}</i>
        <b data-blank={value==null}>{display(current.totals,k)}</b>
      </button>;
    })}</div>
    <p className={s.note}>{product==="offer"?"A visit can lead to multiple files. Apply clicks count once per visit.":
      product==="ez_term"?"Only verified saves enter this view. Direct submissions without a save are excluded.":
      "A file can reach multiple stages. Each stage counts it once."}
      {previous&&" Later outcomes can change earlier totals."}</p>
    {product==="ultraflex" && data.source==="google_search" && data.delivery &&
      <div className={s.evidence} role="group" aria-label="Search cost per verified contact">
        <strong>Cost per verified contact · {searchContactCost(data,current.totals)}</strong>
        {current.campaigns.map(row => <span key={row.content}>
          {campaignLanguage(row.campaign,row.content)} · {searchContactCost(data,row.metrics)}
        </span>)}
        <p className={s.note}>Matched Search spend per file with a verified channel. Requires complete spend and a visible count.</p>
      </div>}
  </section>;
}

function Export({data,metric}:{data:Acquisition;metric:Metric}) {
  const [snapshot,review]=useState<Acquisition>();
  function save() {
    const uri=URL.createObjectURL(new Blob([acquisitionCsv(data,metric)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=uri;
    a.download=["qc",data.product,data.source,metric,data.current.period.date_from,data.current.period.date_to].join("-")+".csv";
    a.click();review(undefined);
    window.setTimeout(()=>URL.revokeObjectURL(uri),1000);
  }
  return <>
    <button type="button" className={s.action} onClick={()=>review(data)} disabled={!data.current.series.some(b=>b.metrics[metric]!=null)}>
      <Icon name="download" size={15} aria-hidden/>Export trend
    </button>
    <ConfirmDialog open={snapshot===data} title="Download aggregate metrics" onConfirm={save}
      body={label(data.product,metric)+" · "+(data.source==="all"?"All sources":SOURCES[data.source])+" · "+span(data.current.period,true)+
        (data.previous?" and the prior period.":".")+" This CSV includes period values and coverage only. Hidden amounts stay blank. No file, ad or applicant IDs are included."}
      confirmLabel="Download CSV" onClose={()=>review(undefined)} />
  </>;
}

export function Workspace({data,filter,metric,change,panel,setPanel}:{
  data:Acquisition;filter:(source:Source)=>void;metric:Metric;change:(metric:Metric)=>void;
  panel:Panel;setPanel:(value:Panel)=>void;
}) {
  const {product,current,previous}=data;
  const coverage=useRef<HTMLDetailsElement>(null);
  const groups: Partial<Record<Panel,Metric[]>>={Activity:cohort[product].overview};
  if(data.delivery&&product!=="ez_term") groups.Delivery=["spend_usd",...delivery];
  if(product==="offer" || (data.delivery && product!=="ez_term"))
    groups.Costs=product==="playbook"?["spend_usd","cost_per_submission_usd","cost_per_funded_usd","cpc_usd"]:[...money];
  if(data.delivery) groups.Revenue=product==="ez_term"?["funded",...ledger.slice(0,3)]:[...ledger];
  const selected=groups[panel]?panel:"Activity";
  const featured=groups[selected]!;
  const supported=availableFields(data);
  const plotted=supported.includes(metric)?metric:featured[0];
  function chooseChart(key:Metric) {
    if(!featured.includes(key))setPanel((Object.keys(groups) as Panel[]).find(group=>groups[group]!.includes(key))??"Activity");
    change(key);
  }
  const allHidden=supported.every(k=>current.totals[k]==null);
  const empty=supported.every(k=>current.totals[k]===0||current.totals[k]==null)&&!current.totals.hidden.length;
  return <>
    <div className={s.context}>
      <div><strong>{cohort[product].basis}</strong> · {span(current.period,true)} · New York</div>
      <div className={s.tools}>
        {Object.keys(groups).length>1&&<div className={s.toggle} role="group" aria-label="Card group">
          {(Object.keys(groups) as Panel[]).map(tab=><button type="button" key={tab} aria-pressed={selected===tab}
            onClick={()=>{setPanel(tab);change(groups[tab]![0]);}}>{tab}</button>)}
        </div>}
        <span>Updated {et(data.generated_at)}</span>
        <Export key={plotted} data={data} metric={plotted}/>
      </div>
    </div>
    {(current.groups_hidden||allHidden||empty||current.totals.hidden.length>0)&&<div className={s.message} role="status">
      {empty?"No recorded activity in this period.": "QC hides small groups and related counts to protect privacy. Try a longer period."}
    </div>}
    {data.delivery&&selected!=="Activity"&&<div className={s.evidence}>
      {selected==="Revenue"?<><strong>Confirmed funded files</strong><span>Fees reflect cumulative outcomes for this cohort.{product!=="ez_term"&&" Cash ROAS uses net fees collected per dollar spent."}</span></>:
        <><strong>{evidence(data)}</strong><span>{current.totals.spend_usd==null?"Missing coverage stays unavailable. Check Data coverage below.":"Platform clicks differ from clicks on QC’s Apply button. Select a paid source for unit costs."}</span></>}
    </div>}
    <div className={s.board}>
      <div className={s.cards} role="group" aria-label="Select a metric">
        {featured.map(k=>{
          const diff=previous&&comparison(current.totals,previous.totals,k);
          const missing=current.totals[k]==null;
          return <button type="button" key={k} aria-pressed={plotted===k} onClick={()=>change(k)}
              title={display(current.totals,k)+" · "+definition(product,k)}>
            <span>{label(product,k)}</span><strong data-blank={missing} aria-label={display(current.totals,k)}>{figure(data,k)}</strong>
            {diff?<span className={s.delta}><b data-tone={diff.tone}>{diff.text}</b>
              {diff.text!=="No comparison"&&<span>vs prior</span>}</span>:null}
          </button>;
        })}
      </div>
      <div className={s.plots}>
        <Trend key={plotted} data={data} metric={plotted} change={chooseChart}/>
        <Performance data={data} metric={plotted} change={chooseChart}/>
      </div>
    </div>
    {(data.delivery||product==="ultraflex"||product==="offer")&&<div className={s.underPlot}>
      <span>{data.delivery?evidence(data):product==="offer"?"Spend requires a complete daily match.":"For matched spend and acquisition costs, select Offer visits."}</span>
      <button type="button" onClick={()=>{
        if(coverage.current){
          coverage.current.open=true;
          coverage.current.querySelector("summary")?.focus();
          coverage.current.scrollIntoView({block:"nearest"});
        }
      }}>Ad clicks, CPC &amp; CPL</button>
    </div>}
    <Breakdown data={data} filter={filter} columns={data.delivery&&selected!=="Activity"?featured:undefined}/>
    <Coverage data={data} element={coverage}/>
  </>;
}
