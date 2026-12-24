import { describe, it, expect } from "vitest";
import { isFilesOverviewPaidCampaign } from "../filesOverview";

describe("internal paid campaign report only accepts fixed tags and numeric counts", () => {
  const row = { source: "meta", medium: "paid_social", campaign: "ultraflex_retarget", content: "video_a",
    playbook_signups: 0, playbook_converted: 0, application_starts: 10, application_submissions: 3, funding_confirmations: 1 };
  it("accepts a known cohort", () => expect(isFilesOverviewPaidCampaign(row)).toBe(true));
  it.each([{ content: "unknown@example.com" }, { application_starts: -1 }, { funding_confirmations: "1" },
    { playbook_converted: 1 }, { campaign: "other" }])("rejects malformed fields %j", changes => {
    expect(isFilesOverviewPaidCampaign({ ...row, ...changes })).toBe(false);
  });
});
