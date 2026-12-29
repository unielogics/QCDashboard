"use client";

import { useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { Drawer } from "@/components/ds/Drawer";
import { SOURCES } from "@/lib/applicationFunnel";
import { campaignLanguage } from "@/lib/paidCampaign";
import { availableFields, placementKey, type Acquisition, type Dimension, type Metric, type Placement, type Source } from "@/lib/acquisitionReport";
import { cohort, comparison, definition, display, label, numeric, span } from "./metrics";
import s from "./cockpit.module.css";

const groups = {sources:"Sources", campaigns:"Campaigns", ads:"Ad IDs"};
const colors: Record<Source, string> = {
  google_search:"var(--plot)", google_pmax:"var(--other)", meta:"var(--gold)", instagram:"var(--violet)",
  facebook:"var(--sky)", direct:"var(--muted)", organic:"var(--ok)", referral:"var(--warn)", unknown:"var(--faint)",
};
const campaigns: Record<string,string> = {ultraflex_search:"UltraFlex Search",ultraflex_pmax:"UltraFlex PMax",
  ultraflex_es:"UltraFlex Spanish",ultraflex_retarget:"UltraFlex retargeting",underwriting_secrets:"Underwriting secrets"};
const creative: Record<string,string> = {video_a:"Video A", image_b:"Image B", core_en:"English search",
  core_es:"Spanish search",image_a:"Spanish image A",asset_en:"English asset", earnings_gap:"Earnings gap", tax_filing:"Tax filing"};
const bases:Partial<Record<Metric,Metric>> = {
  cost_per_start_usd:"starts",cost_per_submission_usd:"submitted",cost_per_funded_usd:"funded",
};
const nameOf=(r:Placement,dim:Dimension) => dim==="sources" ? SOURCES[r.source] : dim==="campaigns" ?
  campaigns[r.campaign!] : r.ad_id ? "Ad "+r.ad_id : r.adset_id ? "Ad set "+r.adset_id :
    r.ad_group_id ? "Group "+r.ad_group_id : "Campaign "+r.campaign_id;
const rank=(a:number|null,b:number|null,desc:boolean)=> a===null ? b===null?0:1 : b===null?-1 : desc? b-a : a-b;

function Mix({ data, pick }: { data: Acquisition; pick: (r:Placement)=>void }) {
  const key=cohort[data.product].funnel[0];
  const total=data.current.totals[key];
  const rows=data.current.sources.slice().sort((a,b)=>rank(a.metrics[key]??null,b.metrics[key]??null,true));
  // Do not draw a pie with a partial denominator or derive a hidden remainder.
  if (!total || rows.length<2 || rows.some(r=>r.metrics[key]===null) ||
      rows.reduce((sum,r)=>sum+r.metrics[key]!,0)!==total) return null;
  let cursor=0;
  const segments=rows.map(r=> {
    const start=cursor;
    cursor+=100*r.metrics[key]!/total;
    return colors[r.source]+" "+start+"% "+cursor+"%";
  });
  return <div className={s.mix}>
    <h3>{label(data.product,key)} by source</h3>
    <div className={s.ring} aria-hidden style={{background:"conic-gradient("+segments.join(",")+")"}}>
      <div><strong>{numeric(key,total)}</strong> Total</div>
    </div>
    <div>{rows.map(r=><button type="button" key={r.source} onClick={()=>pick(r)}>
      <i style={{background:colors[r.source]}}/>{SOURCES[r.source]}
      <b>{(r.metrics[key]! / total).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1})}</b>
    </button>)}</div>
  </div>;
}

export function Breakdown({ data, filter, columns }: {data: Acquisition; columns?: Metric[]; filter:(source:Source)=>void}) {
  const {current, product, previous}=data;
  const defaultKey=columns?.[0]??cohort[product].funnel[0];
  const [dim,setDim]=useState<Dimension>("sources");
  const [order,setSort]=useState<Metric>(defaultKey), [desc,setDesc]=useState(true);
  const [selection,select]=useState<{dim:Dimension;key:string}>();
  const [q,query]=useState("");
  const [language,setLanguage]=useState("");
  const [limit,setLimit]=useState(10);
  const featured:Metric[]= columns??(product==="offer" ? ["landing_visits","spend_usd","starts","submitted","funded"] :
    product==="ultraflex"? ["starts","verified","bank","submitted","funded"] : cohort[product].overview);
  const sort=featured.includes(order)?order:defaultKey;
  const term=q.trim().toLowerCase();
  const byLanguage=product==="ultraflex"&&dim!=="sources";
  const unitCosts=product==="ultraflex"&&featured.includes("cost_per_start_usd");
  const rows=current[dim].filter(r=>{
    if (byLanguage && language && (campaignLanguage(r.campaign,r.content) ?? "Unknown") !== language) return false;
    if (!term) return true;
    if (dim==="ads" && /^\d+$/.test(term)) {
      return [r.ad_id,r.adset_id,r.ad_group_id,r.campaign_id].includes(term);
    }
    return [dim==="ads"?campaigns[r.campaign!]:nameOf(r,dim),r.campaign,r.content,
      creative[r.content??""],SOURCES[r.source]].join(" ").toLowerCase().includes(term);
  })
    .sort((a,b)=>rank(a.metrics[sort]??null,b.metrics[sort]??null,desc)||nameOf(a,dim).localeCompare(nameOf(b,dim)));
  const selected=selection&&current[selection.dim].find(r=>placementKey(r)===selection.key);
  const matched=selection&&previous?.[selection.dim].find(r=>placementKey(r)===selection.key);
  const search=dim==="ads"?"Search exact IDs or campaign":dim==="sources"?"Find a source":"Find a campaign";
  function choose(next:Dimension) { setDim(next);setLimit(10);query(""); }
  return <section className={s.breakdown} aria-label="Acquisition breakdown">
    <div className={s.flex}>
        <h2>Performance breakdown</h2>
      {product!=="ez_term"&&<div className={s.toggle} role="group" aria-label="Break down by">
        {(Object.keys(groups) as Dimension[]).map(key=><button type="button" key={key}
          aria-pressed={dim===key} onClick={()=>choose(key)}>{groups[key]}</button>)}
      </div>}
    </div>
    <div className={s.breakGrid}>
      {dim==="sources"&&<Mix data={data} pick={r=>select({dim,key:placementKey(r)})}/>}
      <div className={s.gridTable}>
        <div className={s.flex}>
          <div className={s.find}><Icon name="search" size={15} aria-hidden/><input type="search" aria-label={search}
            placeholder={search} value={q} onChange={e=>{query(e.target.value);setLimit(10);}}/></div>
          {byLanguage&&<label>Ad language{" "}
            <select aria-label="Ad language" className={s.select} value={language}
              onChange={e=>{setLanguage(e.target.value);setLimit(10);}}>
              <option value="">All languages</option><option>English</option><option>Spanish</option><option>Unknown</option>
            </select>
          </label>}
          <span>{rows.length} visible {rows.length===1?"group":"groups"}</span>
          <label className={s.mobileSort}>Order by
            <select aria-label="Order groups by" className={s.select} value={sort}
              onChange={e=>{setSort(e.target.value as Metric);setDesc(true);}}>
              {featured.map(k=><option key={k} value={k}>{label(product,k)}</option>)}
            </select>
            <button type="button" aria-label={desc?"Sort ascending":"Sort descending"} className={s.action}
              onClick={()=>setDesc(!desc)}><Icon name={desc?"chevD":"chevU"} aria-hidden/></button>
          </label>
        </div>
        {byLanguage&&<p className={s.note}>Language comes from the campaign tag and filters only this table. Totals, trends and exports keep the full selection.</p>}
        {unitCosts&&<p className={s.note}>
          Cost per eligible application is unavailable. QC has no confirmed eligibility event. Unit costs require matched spend and counts.
        </p>}
        {rows.length>0 ? <table aria-label={groups[dim]+" performance"} data-unit-costs={unitCosts}>
          <thead><tr><th scope="col">{dim==="ads"?"Recorded ID":dim==="campaigns"?"Campaign & creative":"Source"}</th>
            {featured.map(k=><th key={k} scope="col" aria-sort={sort===k?desc?"descending":"ascending":"none"}>
              <button type="button" onClick={()=>{setDesc(sort!==k||!desc);setSort(k);}}>
                {label(product,k)}{sort===k?<Icon name={desc?"chevD":"chevU"} size={13} aria-hidden/>:null}
              </button></th>)}
          </tr></thead>
          <tbody>{rows.slice(0,limit).map(row=>{
            const pct=previous?.[dim].find(x=>placementKey(x)===placementKey(row));
            const delta=pct&&comparison(row.metrics,pct.metrics,sort);
            return <tr key={placementKey(row)}>
              <th scope="row">
                <button type="button" onClick={()=>select({dim,key:placementKey(row)})}>
                  <i style={{background:colors[row.source]}}/><span>{nameOf(row,dim)}
                  {dim!=="sources"&&<small>{SOURCES[row.source]} · {creative[row.content!]}</small>}</span>
                  <Icon name="chevR" size={14} aria-hidden/>
                </button>
              </th>
              {featured.map(k=>{
                const base=product==="ultraflex"?bases[k]:undefined;
                return <td key={k} data-active={sort===k} data-label={label(product,k)}><span>{display(row.metrics,k)}
                {base&&<small>{label(product,base)} · {display(row.metrics,base)}</small>}
                {k===sort&&delta&&<small data-tone={delta.tone}>{delta.text}</small>}</span></td>;
              })}
            </tr>;
          })}</tbody>
        </table> : <p className={s.empty}>{q ? "No matching groups." : byLanguage&&language ? "No matching visible groups." : current.groups_hidden ?
          "Small groups are hidden. Try a wider date range." : dim==="ads"?"No publishable ad identifiers for this view." :
          dim==="campaigns"?"No recognized campaign and creative pairs for this view.":"No sources to report for this period."}</p>}
        {limit<rows.length&&<button className={s.action} onClick={()=>setLimit(x=>x+10)}>Show more</button>}
        <p className={s.note}>{dim==="ads"?"QC keeps identifiers as supplied. Spend needs an exact match at this level. ":
          dim==="campaigns"?"Each row shows a tagged creative on one source. ":"Choose a source to inspect its metrics. "}
          {current.groups_hidden&&"Some groups are hidden. "}Tags alone cannot verify an ad click.</p>
      </div>
    </div>
    <Drawer open={!!selected} width="md" title={selected&&selection?nameOf(selected,selection.dim):"Group details"}
      sub={cohort[product].basis+" · "+span(current.period,true)} onClose={()=>select(undefined)}>
      {selected&&<div className={s.drill}>
        <strong>{SOURCES[selected.source]}</strong>
        {selected.campaign&&<p>{selected.campaign} / {selected.content}</p>}
        {([["Campaign ID",selected.campaign_id],["Ad group ID",selected.ad_group_id],["Ad set ID",selected.adset_id],
          ["Ad ID",selected.ad_id]] as const).map(([name,value])=>value?<p key={name}>{name} · <b>{value}</b></p>:null)}
        {previous&&!matched&&<p>No visible matching group for the prior period.</p>}
        <table><thead><tr><th>Metric</th><th>Current</th>{matched&&<th>Prior</th>}</tr></thead>
          <tbody>{availableFields(data).map(k=><tr key={k}><th scope="row" title={definition(product,k)}>{label(product,k)}</th>
            <td>{display(selected.metrics,k)}</td>{matched&&<td>{display(matched.metrics,k)}</td>}</tr>)}</tbody></table>
        <p>Hidden values protect small groups. Unavailable values lack comparable evidence.</p>
        {data.source!==selected.source&&<button type="button" className={s.action} onClick={()=>{select(undefined);filter(selected.source);}}>
          Filter report to {SOURCES[selected.source]}</button>}
      </div>}
    </Drawer>
  </section>;
}
