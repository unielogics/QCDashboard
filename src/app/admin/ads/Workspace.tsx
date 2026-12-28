"use client";

import { useState, useRef, type RefObject } from "react";
import { Icon } from "@/components/design-system/Icon";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { SOURCES } from "@/lib/applicationFunnel";
import { acquisitionCsv, fields, type Acquisition, type Metric, type Source } from "@/lib/acquisitionReport";
import { cohort, label, definition, comparison, display, span } from "./metrics";
import { Trend } from "./Trend";
import { Breakdown } from "./Breakdown";
import s from "./cockpit.module.css";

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
    <p>QC measures on-site activity. This report has no native impressions or ad-click feed.
      {data.product==="offer"?" Spend and unit costs require complete, reviewed USD records for the offer.":" For matched spend, select Offer visits."}</p>
    <div>{native.map(([name],i)=><button type="button" key={name} aria-pressed={i===index} onClick={()=>choose(i)}>
      {name}<b>Unavailable</b></button>)}</div>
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
    <button type="button" className={s.action} onClick={()=>review(data)} disabled={!data.current.series.some(b=>b.metrics[metric]!==null)}>
      <Icon name="download" size={15} aria-hidden/>Export trend
    </button>
    <ConfirmDialog open={snapshot===data} title="Download aggregate metrics" onConfirm={save}
      body={label(data.product,metric)+" · "+(data.source==="all"?"All sources":SOURCES[data.source])+" · "+span(data.current.period,true)+
        (data.previous?" and the prior period.":".")+" This CSV includes period values and coverage only. Hidden amounts stay blank. No file, ad or applicant IDs are included."}
      confirmLabel="Download CSV" onClose={()=>review(undefined)} />
  </>;
}

export function Workspace({data,filter,metric,change,costs,showCosts}:{
  data:Acquisition;filter:(source:Source)=>void;metric:Metric;change:(metric:Metric)=>void;
  costs:boolean;showCosts:(value:boolean)=>void;
}) {
  const {product,current,previous}=data;
  const coverage=useRef<HTMLDetailsElement>(null);
  const featured: Metric[]=product==="offer"&&costs?
    ["spend_usd","cost_per_start_usd","cost_per_submission_usd","cost_per_funded_usd"]:cohort[product].overview;
  const allHidden=fields[product].every(k=>current.totals[k]===null);
  const empty=fields[product].every(k=>current.totals[k]===0||current.totals[k]===null)&&!current.totals.hidden.length;
  return <>
    <div className={s.context}>
      <div><strong>{cohort[product].basis}</strong> · {span(current.period,true)} · New York</div>
      <div className={s.tools}>
        {product==="offer"&&<div className={s.toggle} role="group" aria-label="Card group">
          <button type="button" aria-pressed={!costs} onClick={()=>{showCosts(false);change("landing_visits");}}>Activity</button>
          <button type="button" aria-pressed={costs} onClick={()=>{showCosts(true);change("spend_usd");}}>Costs</button>
        </div>}
        <span>Updated {new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"}).format(new Date(data.generated_at))} ET</span>
        <Export key={metric} data={data} metric={metric}/>
      </div>
    </div>
    {(current.groups_hidden||allHidden||empty||current.totals.hidden.length>0)&&<div className={s.message} role="status">
      {empty?"No recorded activity in this period.": "QC hides small groups and related counts to protect privacy. Try a longer period."}
    </div>}
    <div className={s.board}>
      <div className={s.cards} role="group" aria-label="Select a metric">
        {featured.map(k=>{
          const diff=previous&&comparison(current.totals,previous.totals,k);
          const missing=current.totals[k]===null;
          return <button type="button" key={k} aria-pressed={metric===k} onClick={()=>change(k)}
              title={definition(product,k)}>
            <span>{label(product,k)}</span><strong data-blank={missing}>{display(current.totals,k)}</strong>
            {diff?<span className={s.delta}><b data-tone={diff.tone}>{diff.text}</b>
              {diff.text!=="No comparison"&&<span>vs prior</span>}</span>:null}
          </button>;
        })}
      </div>
      <div className={s.plots}>
        <Trend key={metric} data={data} metric={metric} change={change}/>
        <Performance data={data} metric={metric} change={change}/>
      </div>
    </div>
    {(product==="ultraflex"||product==="offer")&&<div className={s.underPlot}>
      <span>{product==="offer"?"Spend requires a complete daily match.":"For matched spend and acquisition costs, select Offer visits."}</span>
      <button type="button" onClick={()=>{
        if(coverage.current){
          coverage.current.open=true;
          coverage.current.querySelector("summary")?.focus();
          coverage.current.scrollIntoView({block:"nearest"});
        }
      }}>Ad clicks, CPC &amp; CPL</button>
    </div>}
    <Breakdown data={data} filter={filter}/>
    <Coverage data={data} element={coverage}/>
  </>;
}
