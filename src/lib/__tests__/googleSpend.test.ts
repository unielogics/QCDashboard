import {describe,expect,it} from "vitest";
import {googleCpc, googleTotals, isGoogleSpend} from "../googleSpend";
import {syntheticGoogle} from "../../../tests/fixtures/googleSpend";

const report = syntheticGoogle();
const now = new Date("2026-12-28T16:00:00Z");
const valid = (fields:object) => isGoogleSpend({status:"ready",report:{...report,...fields}},now);
const zero = {spend_cents:0,clicks:0,impressions:0};

describe("Google Ads delivery controls",()=>{
  it("supports matched, unmapped, unavailable and no-export states",()=>{
    expect(valid({})).toBe(true);
    expect(valid({provisional:null,search:null,observed_at_utc:"2026-12-28T15:05:00+00:00"})).toBe(true);
    expect(valid({provisional:null,search:null,observed_at_utc:"2026-12-28T05:00:00Z"})).toBe(true);
    expect(valid({observed_at_utc:"2026-12-28T04:59:59Z"})).toBe(false);
    for (const status of ["unconfigured","invalid"]) {
      expect(isGoogleSpend({status,report:null},now)).toBe(true);
      expect(isGoogleSpend({status,report},now)).toBe(false);
    }
    expect(isGoogleSpend({status:"ready",report:null},now)).toBe(false);
    expect(isGoogleSpend({status:"ready",report,account_id:"example"},now)).toBe(false);
  });
  it("adds the open day once for account metrics only and handles zero clicks",()=>{
    const total = googleTotals(report);
    expect(total).toEqual({spend_cents:report.spend_cents+5000,clicks:report.clicks+15,impressions:report.impressions+200});
    expect(googleCpc({...zero,spend_cents:2001,clicks:2})).toBe(10.01);
    expect(googleCpc(zero)).toBeNull();
    expect(googleCpc({...zero,clicks:9})).toBe(0);
    expect(valid({...zero,search:null,search_delivery:zero,pmax_delivery:zero,provisional:null,
      days:report.days.map(({day})=>({day,...zero}))})).toBe(true);
  });
  it("requires contiguous New York calendar days and exact closed account and channel sums",()=>{
    const first = report.days[0];
    for(const fields of [
      {source:"other"}, {email:"nobody@example.test"}, {days:[]}, {date_to:"2026-12-26"},
      {observed_at_utc:"2026-12-28T23:59:59Z"},{observed_at_utc:"2026-12-29T14:05:00Z"},
      {days:[first,...report.days.slice(0,-1)]},{days:[{...first,clicks:first.clicks+1},...report.days.slice(1)]},
      {provisional:{...report.provisional,day:report.date_to}}, {provisional:{...report.provisional,spend_cents:-1}},
      {spend_cents:report.spend_cents+5000}, {clicks:report.clicks-1}, {pmax_delivery:zero},
      {search_delivery:{...report.search_delivery,clicks:"25"}},{pmax_delivery:{...report.pmax_delivery,id:"ad"}},
      {provisional:{...report.provisional,impressions:Number.MAX_SAFE_INTEGER}},
    ]) expect(valid(fields)).toBe(false);
  });
  it("rejects hidden or tiny denominator leaks and CPL from overall, provisional or partially covered spend",()=>{
    const exact = report.search!;
    for(const verified of [null,0,6]) expect(valid({search:{...exact,verified,cost_per_verified_usd:null}})).toBe(true);
    for(const change of [
      {verified:null},{verified:0},{verified:4,cost_per_verified_usd:null},{verified:10.3},
      {cost_per_verified_usd:exact.cost_per_verified_usd!+0.01},{spend_cents:report.spend_cents},
      {spend_cents:exact.spend_cents-1,cost_per_verified_usd:null},{campaign_id:"private"},
    ]) expect(valid({search:{...exact,...change}})).toBe(false);
  });
  it("keeps closed dates aligned across the New York DST change",()=>{
    const days = ["2026-03-07","2026-03-08"].map(day=>({day,...zero}));
    expect(valid({...zero,days,date_from:days[0].day,date_to:days[1].day,
      observed_at_utc:"2026-03-09T04:00:00Z",provisional:null,
      pmax_delivery:zero,search_delivery:zero,search:null})).toBe(true);
  });
});
