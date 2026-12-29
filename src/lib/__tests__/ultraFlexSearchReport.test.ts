import { describe, expect, it } from "vitest";
import { demo } from "../../../tests/fixtures/acquisition";
import { searchContactCost } from "../../app/admin/ads/metrics";
import { acquisitionPath, isAcquisition, type Scope } from "../acquisitionReport";
import { isSearchReport, searchReportPath } from "../ultraFlexSearchReport";

const range = {from:"2026-12-01",to:"2026-12-27"};
const scope: Scope = {product:"ultraflex",source:"google_search",compare:false,range};
const params = new URLSearchParams(acquisitionPath(scope)!.split("?")[1]);
const period = demo(params,"finance").current.period;
const entry = {
  content:"core_en", page:"direct", locale:"es", device:"wide", campaign_id:"100", ad_group_id:"301",
  ad_id:"90071992547409930001", visits:42, apply:30, amount:35, init:20, contact:null,
};
const pooled = {
  ...entry, content:"core_es", page:null, locale:null, device:null,
  campaign_id:null,ad_group_id:null,ad_id:null,
};
const report = {period, minimum:5, groups_hidden:true, rows:[entry,pooled]};
describe("Anonymous Search activity", () => {
  it("accepts distinct ad and landing languages, numeric labels and optional suppressed stages", () => {
    expect(searchReportPath(range,"2026-12-28")).toBe("/admin/ai-underwriter-leads/ultraflex-search?date_from=2026-12-01&date_to=2026-12-27&timezone=America%2FNew_York");
    expect(isSearchReport(report,period)).toBe(true);
    expect(isSearchReport({...report,rows:[]},period)).toBe(true);
    for (const page of ["loan_basics","application_checklist","approval_readiness"])
      expect(isSearchReport({...report,rows:[{...entry,page,apply:0,amount:null}]},period)).toBe(true);
  });
  it("retains 366 New York days inclusive and never truncates an older range", () => {
    const path = (from:string,to = "2026-12-28") => searchReportPath({from,to},"2026-12-28");
    expect(path("2025-12-28")).toContain("date_from=2025-12-28");
    expect(path("2025-12-27","2025-12-28")).toBeNull();
    expect(path("2026-12-28","2026-12-29")).toBeNull();
    expect(path("2026-02-29")).toBeNull();
    expect(searchReportPath({from:"2024-02-29",to:"2025-02-28"},"2025-02-28")).not.toBeNull();
    expect(searchReportPath({from:"2024-02-28",to:"2025-02-28"},"2025-02-28")).toBeNull();
  });
  it("rejects mixed granularity, stale dates and unapproved fields", () => {
    expect(isSearchReport(report,{...period,date_to:"2026-12-26"})).toBe(false);
    expect(isSearchReport(report,{...period,ends_before:period.starts_at})).toBe(false);
    for (const fields of [{minimum:1},{groups_hidden:false},{url:"unknown"},{rows:[entry,entry]},
      {rows:[pooled,{...entry,content:"core_es"}]},{rows:[{...pooled,device:"wide"}]}])
      expect(isSearchReport({...report,...fields},period)).toBe(false);
  });
  it("blocks malformed IDs, counts, labels, hidden complements and tiny differences", () => {
    for (const fields of [{page:"offer"},{content:"asset_en"},{ad_id:123},{campaign_id:"01"},{ad_group_id:"private@example.test"},
      {locale:null},{device:"unknown"},{email:"private@example.test"},{contact:4},{amount:41},{init:28},{visits:4},
      {contact:7.2},{apply:-1},{apply:60},{init:undefined}])
      expect(isSearchReport({...report,rows:[{...entry,...fields}]},period)).toBe(false);
  });
});

describe("Google Search retained files", () => {
  it("requires matched spend with visible verified files and rounds USD half up", () => {
    const data = demo(params,"finance");
    expect(isAcquisition(data,scope)).toBe(true);
    const m = {...data.current.totals,starts:20,verified:10,spend_usd:120.05,cost_per_start_usd:6};
    expect(searchContactCost(data,m)).toBe("$12.01");
    for (const change of [{verified:null},{verified:0},{verified:4},{verified:19},{verified:21},{cost_per_start_usd:null},{spend_usd:null}])
      expect(searchContactCost(data,{...m,...change})).toBe("Unavailable");
    expect(searchContactCost(data,{...m,hidden:["verified"]})).toBe("Unavailable");
    expect(searchContactCost({...data,delivery:{origin:"reviewed_snapshot",source_as_of:{facebook:data.generated_at}}},m)).toBe("Unavailable");
    expect(searchContactCost({...data,source:"google_pmax"},m)).toBe("Unavailable");
    expect(searchContactCost({...data,source:"all"},m)).toBe("Unavailable");
    expect(searchContactCost({...data,product:"offer"},m)).toBe("Unavailable");
    expect(searchContactCost(demo(params,"noFeed"),m)).toBe("Unavailable");
  });
});
