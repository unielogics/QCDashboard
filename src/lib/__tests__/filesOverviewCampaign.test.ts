import { describe, it, expect } from "vitest";
import { isFilesOverviewPaidCampaign } from "../filesOverview";
import { campaignLanguage, isPaidCampaign, paidCampaignHint } from "../paidCampaign";
import { acquisitionForDisplay, type FileAcquisition } from "../fileAcquisition";

describe("internal paid campaign report only accepts fixed tags and numeric counts", () => {
  const row = { source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a",
    playbook_signups: 0, playbook_converted: 0, application_starts: 10, application_submissions: 3, funding_confirmations: 1 };
  const google = { ...row, tagged_files: 10, source: "google", medium: "cpc", campaign: "ultraflex_pmax", content: "asset_en" };
  const tags = { utm_source: "google", utm_medium: "cpc", utm_campaign: "ultraflex_pmax", utm_content: "asset_en" };
  it.each([
    ["google","cpc","ultraflex_search","core_es","google_search"],
    ["facebook","paid_social","ultraflex_es","image_a","facebook"],
    ["instagram","paid_social","ultraflex_es","image_a","instagram"],
  ] as const)("preserves only the exact Spanish %s marker on individual UltraFlex files", (source, medium, campaign, content, placement)=>{
    const marker={source,medium,campaign,content};
    expect(isPaidCampaign(marker)).toBe(true);
    expect(paidCampaignHint({utm_source:source,utm_medium:medium,utm_campaign:campaign,utm_content:content})).toContain("click unverified");
    expect(isFilesOverviewPaidCampaign({...google,...marker})).toBe(false);
    expect(campaignLanguage(campaign,content)).toBe("Spanish");
    const item: FileAcquisition={source:placement,utm_campaign:campaign,utm_content:content,evidence:"url_tagged",
      funnel:"ultraflex",acquired_at:null,ad_id:"9123456789012345678",campaign_id:"112",adset_id:"113",ad_group_id:"114"};
    expect(acquisitionForDisplay(item)).toMatchObject({source:placement,utm_campaign:campaign,utm_content:content,
      ad_id:item.ad_id,campaign_id:item.campaign_id,ad_group_id:source==="google"?"114":null,adset_id:source==="google"?null:"113"});
    for(const change of [{content:content+" "},{content:"image_b"},{source:"meta"},{source:"google_pmax"},{medium:"organic"},{campaign:"underwriting_secrets"}])
      expect(isPaidCampaign({...marker,...change})).toBe(false);
    for(const change of [{source:"meta"},{source:"google_pmax"},{evidence:"recorded"},{funnel:"playbook"},{funnel:"unknown"},{utm_content:content+" "}] as const)
      expect(acquisitionForDisplay({...item,...change})).toMatchObject({source:"unknown",evidence:"unknown"});
    expect(campaignLanguage("ultraflex_retarget","image_b")).toBeNull();
  });
  it("accepts the exact Google tuple and allows legacy receipts without a staged start", () => {
    expect(isFilesOverviewPaidCampaign(google)).toBe(true);
    expect(isFilesOverviewPaidCampaign({ ...google, tagged_files: 0, application_starts: 0, application_submissions: 0, funding_confirmations: 0 })).toBe(true);
    expect(isFilesOverviewPaidCampaign({ ...google, application_starts: 0 })).toBe(true);
    expect(paidCampaignHint(tags)).toContain("Google Performance Max · UltraFlex · ultraflex_pmax · asset_en");
    expect(paidCampaignHint(tags)).toContain("click unverified");
  });
  it.each([
    { source: "meta" }, { source: "Google" }, { medium: "paid_social" }, { campaign: "ultraflex_retarget" },
    { content: "video_a" }, { content: "asset_en " }, { content: null }, { playbook_signups: 1 },
    { tagged_files: undefined }, { tagged_files: null }, { tagged_files: -1 }, { tagged_files: 10.5 },
    { tagged_files: "10" }, { tagged_files: Number.MAX_SAFE_INTEGER + 1 },
    { tagged_files: 9 }, { application_submissions: 11 }, { funding_confirmations: 11 },
    { application_starts: -1 }, { application_starts: NaN }, { application_submissions: 1.5 },
    { application_submissions: "3" }, { funding_confirmations: Number.MAX_SAFE_INTEGER + 1 },
  ])("rejects Google rows with invalid fields %j", changes => {
    expect(isFilesOverviewPaidCampaign({ ...google, ...changes })).toBe(false);
  });
  it("accepts only exact Google Search labels in aggregate and file detail", () => {
    const search = { ...google, campaign: "ultraflex_search", content: "core_en" };
    const searchTags = { ...tags, utm_campaign: search.campaign, utm_content: search.content };
    expect(isFilesOverviewPaidCampaign(search)).toBe(true);
    expect(paidCampaignHint(searchTags)).toBe("Google Search · UltraFlex · ultraflex_search · core_en (source tag only, click unverified)");
    for (const [field, value] of [["content", "asset_en"], ["content", "core_en "], ["campaign", "ultraflex_pmax"],
      ["campaign", "UltraFlex_search"], ["source", "meta"], ["medium", "organic"], ["content", "invalid"]]) {
      expect(isFilesOverviewPaidCampaign({ ...search, [field]: value })).toBe(false);
      expect(paidCampaignHint({ ...searchTags, ["utm_" + field]: value })).toBeNull();
    }
    for (const changes of [{ tagged_files: undefined }, { tagged_files: 9 }, { application_submissions: 11 },
      { funding_confirmations: 11 }, { playbook_signups: 1 }, { playbook_converted: 1 }]) {
      expect(isFilesOverviewPaidCampaign({ ...search, ...changes })).toBe(false);
    }
  });
  it("never renders arbitrary tag values or labels an untagged file", () => {
    for (const value of [null, undefined, {}, { ...tags, utm_source: "meta" }, { ...tags, utm_content: "person@example.test" },
      { ...tags, utm_medium: "organic" }, { ...tags, utm_campaign: "ultraflex_retarget" }]) {
      expect(paidCampaignHint(value)).toBeNull();
    }
  });
  it("preserves all four Meta cohorts and their file detail labels", () => {
    for (const [campaign, content] of [["underwriting_secrets", "earnings_gap"], ["underwriting_secrets", "tax_filing"],
      ["ultraflex_retarget", "video_a"], ["ultraflex_retarget", "image_b"]]) {
      expect(isFilesOverviewPaidCampaign({ ...row, campaign, content })).toBe(true);
      expect(paidCampaignHint({ utm_source: row.source, utm_medium: row.medium, utm_campaign: campaign, utm_content: content }))
        .toBe("Campaign tag: " + campaign + " · " + content + " (source hint, not a verified ad click)");
    }
  });
  it("accepts a known cohort", () => expect(isFilesOverviewPaidCampaign(row)).toBe(true));
  it.each([{ content: "unknown@example.com" }, { application_starts: -1 }, { funding_confirmations: "1" },
    { playbook_converted: 1 }, { campaign: "other" }])("rejects malformed fields %j", changes => {
    expect(isFilesOverviewPaidCampaign({ ...row, ...changes })).toBe(false);
  });
});
