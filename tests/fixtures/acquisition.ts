// Synthetic, self-contained New York report. Independent of any signed-in organization.
import { fields, prior, seriesFor, type Acquisition, type Filter, type Measures, type Placement, type Product, type Source } from "../../src/lib/acquisitionReport";
const channels: Source[] = ["google_search","facebook","instagram","google_pmax","organic","referral","unknown"];
const cycle=[44,51,46,55,52,35,30,54,59,56,80,64,50,41,62,68,60,76,66,50,43,64,79,68,86,75,53,60,74,81,72];
const ids = {
  google_search:["ultraflex_search","core_en"],google_pmax:["ultraflex_pmax","asset_en"],
  facebook:["ultraflex_retarget","video_a"], instagram:["ultraflex_retarget","image_b"],
};
export type Mode = "normal"|"empty"|"missing"|"small"|"private"|"malformed"|"denied"|"finance"|"noFeed"|"spanish";
export function demo(params: URLSearchParams, mode: Mode="normal"): Acquisition {
  const spanish=mode==="spanish"&&params.get("product")==="ultraflex";
  if (mode==="spanish") mode="finance";
  const range={from:params.get("date_from")!,to:params.get("date_to")!};
  const source=params.get("source") as Filter, product=params.get("product") as Product;
  const weekly=params.get("grain")==="week";
  const enhanced=mode==="finance"||mode==="noFeed";
  function measures(samples:{n:number;old:boolean;paid:boolean}[],through:string):Measures {
    const n=samples.reduce((a,b)=>a+b.n,0);
    const value:Measures={starts:null,verified:null,bank:null,owner_ids:null,submitted:null,reviewed:null,
      funded:null,landing_visits:null,apply_clicks:null,signups:null,converted:null,spend_usd:null,
      cost_per_start_usd:null,cost_per_submission_usd:null,cost_per_funded_usd:null,hidden:[]};
    for(const k of fields[product]) {
      if(k.endsWith("_usd")) continue;
      const weight:Record<string,number>={starts:1,verified:product==="ez_term"?1:.79,bank:.62,owner_ids:.47,submitted:.34,reviewed:.23,funded:.135,
        landing_visits:5,apply_clicks:2,signups:1,converted:.48};
      value[k]=samples.reduce((total,sample)=>total+Math.round((k==="submitted"&&sample.old ? .25 : weight[k])*sample.n),0);
      if(mode==="small" || (value[k]!>0&&value[k]!<5)) { value[k]=null;value.hidden.push(k); }
    }
    if(product==="offer"&&mode==="normal"&&n>0) {
      value.spend_usd=n*14;
      for (const [ratio,m] of [["cost_per_start_usd","starts"],["cost_per_submission_usd","submitted"],["cost_per_funded_usd","funded"]] as const)
        if(value[m])value[ratio]=Math.floor((200*value.spend_usd+value[m]!)/(2*value[m]!))/100;
    }
    if(enhanced){
      const funded=value.funded;
      Object.assign(value,{funded_volume_usd:funded?funded*80000:null,earned_fees_usd:funded?funded*2300:null,
        collected_fees_usd:funded?funded*1500:null,collected_roas:null,impressions:null,ad_clicks:null,cpc_usd:null});
      const paid=samples.filter(s=>s.paid).reduce((sum,s)=>sum+s.n,0);
      if(mode==="finance"&&paid&&through<"2026-12-28"){
        value.spend_usd=paid*14;
        value.impressions=paid*160;
        value.ad_clicks=paid*8;
        value.cpc_usd=1.75;
        if(paid===n){
          for(const [cost,metric] of [["cost_per_start_usd","starts"],["cost_per_submission_usd","submitted"],["cost_per_funded_usd","funded"]] as const){
            const count=value[metric];
            if(count)value[cost]=Math.floor((200*value.spend_usd+count)/(2*count))/100;
          }
          if(value.collected_fees_usd)value.collected_roas=Math.floor((200*value.collected_fees_usd+value.spend_usd)/(2*value.spend_usd))/100;
        }
      }
    }
    return value;
  }
  function period(r:typeof range) {
    const period={date_from:r.from,date_to:r.to,timezone:"America/New_York",starts_at:r.from+"T05:00:00Z",ends_before:new Date(Date.parse(r.to+"T05:00:00Z")+86400000).toISOString()};
    const {buckets}=seriesFor(r,weekly);
    const sources:Placement[]=[],campaigns:Placement[]=[],ads:Placement[]=[];
    const available=product==="ez_term"?["unknown" as const]:product==="offer"?channels.slice(0,4):
      product==="playbook"?channels.filter(s=>!s.startsWith("google_")):channels;
    const selected=available.filter(s=>source==="all"||source===s);
    const scale=(s:Source)=>mode==="empty"?0: Math.max(.08,[1,.74,.47,.35,.24,.16,.09][channels.indexOf(s)]??0);
    // Keep each synthetic day and placement fixed across grain, date and source changes.
    const parts=buckets.map(bucket=>selected.map(s=>Array.from({
      length:(Date.parse(bucket.date_to)-Date.parse(bucket.date_from))/86400000+1,
    },(_,i)=>{
      const day=(Date.parse(bucket.date_from)-Date.parse("2026-12-01"))/86400000+i;
      const old=day<0;
      const n=cycle[((day+(old?33:0))%cycle.length+cycle.length)%cycle.length];
      return {n:Math.round(n*(old ? .76:1)*scale(s)),old,paid:s in ids};
    })));
    const series=buckets.map((b,i)=>({...b,metrics:measures(parts[i].flat(),r.to)}));
    const totals=measures(parts.flat(2),r.to);
    if (mode==="malformed") totals.starts=3;
    if (mode!=="small"&&mode!=="empty") selected.forEach((key,index)=>{
      const row:Placement={source:key,campaign:null,content:null,campaign_id:null,ad_group_id:null,adset_id:null,ad_id:null,
        metrics:measures(parts.flatMap(p=>p[index]),r.to)};
      const stableIndex=channels.indexOf(key);
      sources.push(row);
      if (!(key in ids))return;
      const [campaign,content]=product==="playbook"?["underwriting_secrets",key==="facebook"?"earnings_gap":"tax_filing"]:
        spanish&&key==="google_search"?["ultraflex_search","core_es"]:
        spanish&&(key==="facebook"||key==="instagram")?["ultraflex_es","image_a"]:ids[key as keyof typeof ids];
      const creative={...row,campaign,content};
      campaigns.push(creative);
      const google=key.startsWith("google");
      ads.push({...creative,campaign_id:"909423716851484000"+stableIndex,ad_group_id:google?"6004":null,adset_id:google?null:"7003",
        ad_id:mode==="private"?"unknown@example.test":"9007199254740993"+stableIndex,
        metrics:enhanced?{...row.metrics}:{...row.metrics,spend_usd:null,cost_per_start_usd:null,cost_per_submission_usd:null,cost_per_funded_usd:null}});
    });
    return {period,totals,series,sources,campaigns,ads,groups_hidden:mode==="small"};
  }
  const stamp="2026-12-28T13:00:00Z";
  const meta:Acquisition["delivery"]=product==="ez_term"?{origin:"not_applicable",source_as_of:{}}:mode==="noFeed"?
    {origin:"unconfigured",source_as_of:{}}:{origin:"reviewed_snapshot",source_as_of:{google_search:stamp,google_pmax:stamp,facebook:stamp,instagram:stamp}};
  return {product,source,minimum:5,generated_at:"2026-12-28T16:15:00Z",grain:seriesFor(range,weekly).grain as Acquisition["grain"],
    ...(enhanced?{delivery:meta}:{}),
    current:period(range), previous:params.get("compare")==="true" ? period(prior(range)):null};
}
