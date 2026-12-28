// Synthetic, self-contained New York report. Independent of any signed-in organization.
import { fields, prior, seriesFor, type Acquisition, type Filter, type Measures, type Placement, type Product, type Source } from "../../src/lib/acquisitionReport";
const channels: Source[] = ["google_search","facebook","instagram","google_pmax","organic","referral","unknown"];
const cycle=[44,51,46,55,52,35,30,54,59,56,80,64,50,41,62,68,60,76,66,50,43,64,79,68,86,75,53,60,74,81,72];
const ids = {
  google_search:["ultraflex_search","core_en"],google_pmax:["ultraflex_pmax","asset_en"],
  facebook:["ultraflex_retarget","video_a"], instagram:["ultraflex_retarget","image_b"],
};
export type Mode = "normal"|"empty"|"missing"|"small"|"private"|"malformed"|"denied";
export function demo(params: URLSearchParams, mode: Mode="normal"): Acquisition {
  const range={from:params.get("date_from")!,to:params.get("date_to")!};
  const source=params.get("source") as Filter, product=params.get("product") as Product;
  const weekly=params.get("grain")==="week";
  function measures(n:number, old:boolean):Measures {
    const value:Measures={starts:null,verified:null,bank:null,owner_ids:null,submitted:null,reviewed:null,
      funded:null,landing_visits:null,apply_clicks:null,signups:null,converted:null,spend_usd:null,
      cost_per_start_usd:null,cost_per_submission_usd:null,cost_per_funded_usd:null,hidden:[]};
    for(const k of fields[product]) {
      if(k.endsWith("_usd")) continue;
      const weight:Record<string,number>={starts:1,verified:product==="ez_term"?1:.79,bank:.62,owner_ids:.47,submitted:old ? .25:.34,reviewed:.23,funded:.135,
        landing_visits:5,apply_clicks:2,signups:1,converted:.48};
      value[k]=n===0?0:Math.round(weight[k]*n);
      if(mode==="small" || (value[k]!>0&&value[k]!<5)) { value[k]=null;value.hidden.push(k); }
    }
    if(product==="offer"&&mode==="normal"&&n>0) {
      value.spend_usd=n*14;
      for (const [ratio,m] of [["cost_per_start_usd","starts"],["cost_per_submission_usd","submitted"],["cost_per_funded_usd","funded"]] as const)
        if(value[m])value[ratio]=Math.round(value.spend_usd/value[m]!*100)/100;
    }
    return value;
  }
  function period(r:typeof range,old:boolean) {
    const period={date_from:r.from,date_to:r.to,timezone:"America/New_York",starts_at:r.from+"T05:00:00Z",ends_before:new Date(Date.parse(r.to+"T05:00:00Z")+86400000).toISOString()};
    const {buckets}=seriesFor(r,weekly);
    const sources:Placement[]=[],campaigns:Placement[]=[],ads:Placement[]=[];
    const selected=source==="all" ? product==="ez_term"?["unknown" as const]:product==="offer"?channels.slice(0,4):channels : [source];
    const scale=(s:Source)=>mode==="empty"?0: Math.max(.08,[1,.74,.47,.35,.24,.16,.09][channels.indexOf(s)]??0);
    const parts=buckets.map((bucket,i)=>selected.map(s=>{
      const n=cycle[(i+(old?5:0))%cycle.length];
      return Math.round(n * (old ? .76:1)*scale(s)*((Date.parse(bucket.date_to)-Date.parse(bucket.date_from))/86400000+1));
    }));
    const sum=(list:number[])=>list.reduce((a,b)=>a+b,0);
    const series=buckets.map((b,i)=>({...b,metrics:measures(sum(parts[i]),old)}));
    const totals=measures(sum(parts.flat()),old);
    if (mode==="malformed") totals.starts=3;
    if (mode!=="small"&&mode!=="empty") selected.forEach((key,index)=>{
      const row:Placement={source:key,campaign:null,content:null,campaign_id:null,ad_group_id:null,adset_id:null,ad_id:null,
        metrics:measures(sum(parts.map(p=>p[index])),old)};
      sources.push(row);
      if (!(key in ids))return;
      const [campaign,content]=ids[key as keyof typeof ids];
      const creative={...row,campaign,content};
      campaigns.push(creative);
      const google=key.startsWith("google");
      ads.push({...creative,campaign_id:"909423716851484000"+index,ad_group_id:google?"6004":null,adset_id:google?null:"7003",
        ad_id:mode==="private"?"unknown@example.test":"9007199254740993"+index,
        metrics:{...row.metrics,spend_usd:null,cost_per_start_usd:null,cost_per_submission_usd:null,cost_per_funded_usd:null}});
    });
    return {period,totals,series,sources,campaigns,ads,groups_hidden:mode==="small"};
  }
  return {product,source,minimum:5,generated_at:"2026-12-28T16:15:00Z",grain:seriesFor(range,weekly).grain as Acquisition["grain"],
    current:period(range,false), previous:params.get("compare")==="true" ? period(prior(range),true):null};
}
