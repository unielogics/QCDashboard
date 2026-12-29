import { describe, expect, it } from "vitest";
import {
  acquisitionCsv, acquisitionPath, isAcquisition, prior, seriesFor, type Scope,
} from "../acquisitionReport";
import { demo } from "../../../tests/fixtures/acquisition";
import { comparison } from "../../app/admin/ads/metrics";

const scope:Scope={product:"ultraflex",source:"all",compare:true,range:{from:"2026-12-01",to:"2026-12-28"}};
const get=(s:Scope=scope)=>demo(new URLSearchParams(acquisitionPath(s)!.split("?")[1]));

const closed: Scope={...scope,source:"google_search",range:{from:"2026-12-01",to:"2026-12-27"}};
const financial=(s=closed, mode:"finance"|"noFeed"="finance")=>
  demo(new URLSearchParams(acquisitionPath(s)!.split("?")[1]),mode);

describe("reviewed delivery and confirmed outcomes",()=>{
  it("keeps Spanish campaigns in UltraFlex and rejects unsupported product, platform or spend claims",()=>{
    const options:Scope={...closed,source:"all"};
    const spanish=()=>demo(new URLSearchParams(acquisitionPath(options)!.split("?")[1]),"spanish");
    const data=spanish();
    expect(isAcquisition(data,options)).toBe(true);
    expect(data.current.campaigns.map(row=>row.content)).toEqual(["core_es","image_a","image_a","asset_en"]);
    expect(data.current.campaigns[0].metrics.cost_per_start_usd).toBe(14);
    const stale=spanish();
    delete stale.delivery!.source_as_of.facebook;
    expect(isAcquisition(stale,options)).toBe(false);
    const unpriced=financial(options,"noFeed");
    unpriced.current.campaigns[0].content="core_es";
    expect(isAcquisition(unpriced,options)).toBe(true);
    expect(unpriced.current.campaigns[0].metrics.cost_per_start_usd).toBeNull();
    for(const change of [{source:"meta"},{source:"google_pmax"},{content:"image_b"},{campaign:"ultraflex_retarget"}]){
      const bad=spanish();Object.assign(bad.current.campaigns[1],change);
      expect(isAcquisition(bad,options)).toBe(false);
    }
    for(const product of ["offer","playbook"] as const){
      const scope={...options,product};
      const wrong=financial(scope);
      Object.assign(wrong.current.campaigns[0],product==="offer"?{content:"core_es"}:{campaign:"ultraflex_es",content:"image_a"});
      expect(isAcquisition(wrong,scope)).toBe(false);
    }
  });
  it.each(["ultraflex","offer","ez_term","playbook"] as const)("retains independent series for %s",product=>{
    const s:Scope={...closed,source:"all",product};
    const r=financial(s);
    expect(isAcquisition(r,s)).toBe(true);
    expect(r.current.totals.funded_volume_usd).toBeGreaterThan(0);
    if(product!=="offer")expect(r.current.totals.collected_roas).toBeNull();
    expect(isAcquisition(financial(s,"noFeed"),s)).toBe(true);
  });
  it("rejects premature delivery, fabricated revenue, bad rates and ID-less ad rows",()=>{
    let a=financial();
    expect(isAcquisition(a,closed)).toBe(true);
    expect(a.current.ads[0].metrics.cpc_usd).toBe(1.75);
    a.delivery!.source_as_of.google_search="2026-12-28T04:59:59Z";
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();a.current.totals.collected_roas=99;
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();a.current.totals.cpc_usd=1.74;
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();a.current.totals.ad_clicks=null;
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();a.current.totals.collected_fees_usd=null;
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();Object.assign(a.current.ads[0],{ad_id:null,ad_group_id:null,campaign_id:null});
    expect(isAcquisition(a,closed)).toBe(false);
    a=financial();Object.assign(a.delivery!.source_as_of,{private:"2026-12-28T08:00:00Z"});
    expect(isAcquisition(a,closed)).toBe(false);
  });
  it("isolates fee suppression and rejects values inferred from a hidden funded count",()=>{
    const a=financial();
    const m=a.current.series[0].metrics;
    m.funded=null;m.hidden=["funded"];m.cost_per_funded_usd=null;
    expect(isAcquisition(a,closed)).toBe(false);
    m.funded_volume_usd=m.collected_fees_usd=m.earned_fees_usd=m.collected_roas=null;
    m.hidden.push("collected_fees_usd");
    expect(isAcquisition(a,closed)).toBe(true);
    const csv=acquisitionCsv(a,"collected_fees_usd");
    expect(csv).toContain("collected_fees_usd,,Hidden");
    expect(csv).not.toMatch(/900719|profile|@|campaign_id/);
    expect(isAcquisition(financial(scope),scope)).toBe(true);
    expect(financial(scope).current.totals.spend_usd).toBeNull();
  });
});

describe("acquisition date and product scopes",()=>{
  it.each(["ultraflex","offer","ez_term","playbook"] as const)("accepts %s in the matching scope",product=>{
    const opts={...scope,product};
    const response=get(opts);
    expect(isAcquisition(response,opts)).toBe(true);
    expect(isAcquisition(response,{...opts,source:"instagram"})).toBe(false);
    expect(isAcquisition(response,{...opts,compare:false})).toBe(false);
    expect(isAcquisition(response,{...opts,product:product==="playbook"?"offer":"playbook"})).toBe(false);
  });
  it("anchors weeks on the first selected date and clips the last week",()=>{
    const range={from:"2026-03-05",to:"2026-03-14"};
    expect(prior(range)).toEqual({from:"2026-02-23",to:"2026-03-04"});
    expect(seriesFor(range,true).buckets).toEqual([
      {date_from:"2026-03-05",date_to:"2026-03-11"},{date_from:"2026-03-12",date_to:"2026-03-14"},
    ]);
    expect(prior({from:"2026-11-01",to:"2026-11-02"})).toEqual({from:"2026-10-30",to:"2026-10-31"});
    expect(seriesFor({from:"2024-01-01",to:"2024-12-31"}).grain).toBe("four_weeks");
    expect(acquisitionPath({...scope,range:{from:"2024-01-01",to:"2025-01-01"}})).toBeNull();
  });
  it("rejects mixed sources, mismatched dates, duplicate ads and out-of-scope counts",()=>{
    let r=get();r.previous!.period.date_from="2025-12-01";
    expect(isAcquisition(r,scope)).toBe(false);
    r=get();r.current.series[1].date_to=r.current.series[2].date_to;
    expect(isAcquisition(r,scope)).toBe(false);
    r=get();r.current.campaigns[0].source="google_pmax";
    expect(isAcquisition(r,scope)).toBe(false);
    r=get();r.current.ads.push(r.current.ads[0]);
    expect(isAcquisition(r,scope)).toBe(false);
    r=get();r.current.totals.signups=123;
    expect(isAcquisition(r,scope)).toBe(false);
  });
  it("keeps IDs and totals stable under filters and excludes campaigns from another product",()=>{
    const a=get().current,fb=get({...scope,source:"facebook",weekly:true}).current;
    expect(fb.ads[0]).toEqual(a.ads.find(row=>row.source==="facebook"));
    expect(fb.totals).toEqual(a.sources.find(row=>row.source==="facebook")!.metrics);
    expect(get({...scope,source:"direct"}).current.totals.starts).toBe(0);
    expect(get({...scope,weekly:true}).current.totals).toEqual(a.totals);
    const playbook:Scope={...scope,product:"playbook"}, data=get(playbook);
    Object.assign(data.current.ads[0],{campaign:"ultraflex_retarget",content:"video_a"});
    expect(isAcquisition(data,playbook)).toBe(false);
  });
  it("requires a real, unsuppressed denominator and matched spend",()=>{
    const opts:Scope={...scope,product:"offer"};
    let r=get(opts);
    r.current.totals.cost_per_start_usd=1;
    expect(isAcquisition(r,opts)).toBe(false);
    r=get(opts);r.current.totals.starts=null;r.current.totals.hidden=["starts"];
    expect(isAcquisition(r,opts)).toBe(false);
    r=get(opts);r.current.ads[0].metrics.spend_usd=123;
    expect(isAcquisition(r,opts)).toBe(false);
    r=get(opts);r.current.totals.spend_usd=123.45;r.current.totals.starts=10;r.current.totals.cost_per_start_usd=12.34;
    expect(isAcquisition(r,opts)).toBe(false);
    r=get(opts); r.current.totals.apply_clicks=r.current.totals.landing_visits!+1;
    expect(isAcquisition(r,opts)).toBe(false);
  });
  it("preserves long string IDs but rejects number coercion and arbitrary labels",()=>{
    const a=get();
    expect(a.current.ads[0].ad_id).toBe("90071992547409930");
    for (const invalid of [90071992547409930,"0","=SUM(A2)"," 123","demo@example.test",null]) {
      const b=get();Object.assign(b.current.ads[0],{ad_id:invalid,campaign_id:null,ad_group_id:null});
      expect(isAcquisition(b,scope)).toBe(false);
    }
    const b=get();Object.assign(b.current.campaigns[0],{name:"unexpected"});
    expect(isAcquisition(b,scope)).toBe(false);
  });
  it("keeps suppressed, unavailable and zero values distinct even in CSV",()=>{
    const r=get(), [a,b,c]=r.current.series;
    a.metrics.funded=null;a.metrics.hidden=["funded"];b.metrics.funded=null;c.metrics.funded=0;
    expect(isAcquisition(r,scope)).toBe(true);
    const csv=acquisitionCsv(r,"funded");
    expect(csv).toContain("funded,,Hidden");
    expect(csv).toContain("funded,,Unavailable");
    expect(csv).toContain("funded,0,Recorded");
    expect(csv).not.toContain("90071992547409930");
    expect(comparison(r.current.totals,c.metrics,"funded").text).toBe("From zero");
    expect(comparison(a.metrics,c.metrics,"funded").text).toBe("No comparison");
    a.metrics.funded=3;
    expect(isAcquisition(r,scope)).toBe(false);
  });
});
