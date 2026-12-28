"use client";

import { useId, useState } from "react";
import { availableFields, measureState, type Acquisition, type Metric } from "@/lib/acquisitionReport";
import { definition, display, displayDate, label, span } from "./metrics";
import s from "./cockpit.module.css";

const compact = new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2});
function scale(high: number, cost: boolean) {
  if (!high) return 4;
  const order = Math.pow(10, Math.floor(Math.log10(high / 4)));
  const spacing = [1,1.5,2,2.5,3,4,5,6,8,10].map(i=>i*order).find(v => v*4 >= high) ?? 10*order;
  return 4 * (cost ? Math.ceil(spacing * 100)/100 : Math.ceil(spacing));
}

function Line({ values, max, id, prior }: {
  values: (number | null)[]; max: number; id: string; prior?: boolean;
}) {
  const segments: string[][] = [];
  const points: {x:number;y:number}[] = [];
  for (let i=0; i<values.length; i++) {
    const n=values[i];
    if (n === null) continue;
    const x=values.length === 1 ? 500 : i/(values.length-1)*1000;
    const y=(1-n/max)*200;
    if (i === 0 || values[i-1] === null) segments.push([]);
    segments[segments.length-1].push(x+","+y);
    points.push({x,y});
  }
  return <div className={prior ? s.prior : s.current} aria-hidden>
    <svg width="100%" height="100%" viewBox="0 0 1000 200" preserveAspectRatio="none">
      {!prior && <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop offset="0" stopColor="currentColor" stopOpacity=".21" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
      </linearGradient></defs>}
      {segments.map((part,i)=><g key={i}>
        {!prior && <polygon fill={"url(#"+id+")"} points={part[0].split(",")[0]+",200 "+part.join(" ")+" "+part[part.length-1].split(",")[0]+",200"}/>}
        <polyline points={part.join(" ")} stroke="currentColor" fill="none" strokeLinecap="round"
          strokeLinejoin="round" strokeWidth={prior?2:2.7} strokeDasharray={prior?"5 6":undefined} vectorEffect="non-scaling-stroke" />
      </g>)}
    </svg>
    {points.map(({x,y})=><i key={x} style={{left:x/10+"%",top:y/2+"%"}}/>)}
  </div>;
}

export function Trend({data,metric,change}:{data:Acquisition; metric:Metric; change:(m:Metric)=>void}) {
  const {current,previous,product}=data;
  const [at,setAt]=useState<number|null>(null);
  const id=useId().replace(/:/g,"");
  const now=current.series, prev=previous?.series, n=now.length;
  const values=now.map(b=>b.metrics[metric]??null), old=prev?.map(b=>b.metrics[metric]??null);
  const nums=[...values,...(old??[])].filter((x):x is number=>x!==null);
  const cost=metric.endsWith("_usd"), max=scale(Math.max(...nums,0),cost||metric==="collected_roas");
  const atIndex = at==null ? n-1 : Math.min(n-1,at);
  const x=n===1 ? 50 : atIndex/(n-1)*100;
  const detail=(idx:number) => span(now[idx])+" · "+display(now[idx].metrics,metric)+
    (prev ? " / "+span(prev[idx])+" · "+display(prev[idx].metrics,metric) : "");
  const partial = values.some(v=>v===null) || old?.some(v=>v===null);
  const title=label(product,metric);
  const grain={day:"Daily",week:"7-day",four_weeks:"28-day"}[data.grain];
  return <section className={s.trend} aria-label="Trend">
    <div className={s.flex}>
      <h2>{grain} trend</h2>
      <select className={s.select} aria-label="Chart metric" value={metric} onChange={e=>change(e.target.value as Metric)}>
        {availableFields(data).map(k=><option key={k} value={k}>{label(product,k)}</option>)}
      </select>
    </div>
    <div className={s.legend}>
      <span><i/>{span(current.period,true)}</span>{previous&&<span><i/>{span(previous.period,true)}</span>}
    </div>
    {nums.length ? <div className={s.chart}>
      {[0,1,2,3,4].map(i=><div aria-hidden key={i} className={s.rule} style={{top:25*i+"%"}}>
        <span>{cost?"$":""}{compact.format((4-i)*max/4)}{metric==="collected_roas"?"×":""}</span></div>)}
      <Line values={values} max={max} id={id} />
      {old&&<Line values={old} max={max} prior id={id} />}
      {now.map((b,i)=> {
        const ticks = Math.min(n,5);
        if (!Array.from({length:ticks},(_,j)=>Math.round(j*(n-1)/Math.max(ticks-1,1))).includes(i)) return null;
        return <span key={b.date_from} aria-hidden className={s.tick} style={{ left:(n===1?50:i/(n-1)*100)+"%" }}>{displayDate(b.date_from)}</span>;
      })}
      <input type="range" className={s.cursor} min="0" max={n-1} step="1" value={atIndex}
        aria-label={title+" by period"} aria-valuetext={detail(atIndex)}
        onPointerMove={event=>{const box=event.currentTarget.getBoundingClientRect();
          setAt(Math.max(0,Math.min(n-1,Math.round((event.clientX-box.left)/box.width*(n-1)))));}}
        onPointerLeave={event=>{if(event.pointerType==="mouse"&&event.currentTarget!==document.activeElement)setAt(null);}}
        onFocus={()=>setAt(atIndex)} onBlur={()=>setAt(null)} onChange={event=>setAt(Number(event.target.value))}
        onKeyDown={e=>{if (e.key==="Escape")setAt(null);}}/>
      {at!==null&&<div aria-hidden className={s.guide} style={{left:x+"%"}}>
        <div className={s.tip} style={x<50?{left:6}:{right:6}}>
          <strong>{title}</strong>
          <div><i/>{span(now[atIndex])}<b>{display(now[atIndex].metrics,metric)}</b></div>
          {prev&&<div><i/>{span(prev[atIndex])}<b>{display(prev[atIndex].metrics,metric)}</b></div>}
        </div>
      </div>}
    </div> : <div className={s.noPlot}>
      <strong>{now.some(b=>b.metrics.hidden.includes(metric))?"Small groups are hidden":"No trend available"}</strong>
      <p>{metric.includes("fees")||metric==="funded_volume_usd" ? "Amounts require confirmed funding, complete records and a publishable group." : cost || metric==="collected_roas" ? "Check coverage for the entire period and select a paid source for acquisition costs." : "Try a wider interval or choose another metric."}</p>
    </div>}
    <div className={s.note}>
      {definition(product,metric)}
      {partial&&nums.length>0&&" Gaps indicate hidden or unavailable values."}
    </div>
    {nums.length>0 && <details className={s.dataTable}>
      <summary>View data table</summary>
      <table><caption className={s.sr}>{title}</caption><thead><tr><th>Period</th><th>Current</th>{prev&&<><th>Prior</th><th>Value</th></>}</tr></thead>
        <tbody>{now.map((b,i)=><tr key={b.date_from}><th scope="row">{span(b)}</th>
          <td data-state={measureState(b.metrics,metric)}>{display(b.metrics,metric)}</td>
          {prev&&<><td>{span(prev[i])}</td>
            <td data-state={measureState(prev[i].metrics,metric)}>{display(prev[i].metrics,metric)}</td></>}
        </tr>)}</tbody>
      </table>
    </details>}
  </section>;
}
