import type { CampaignCostsRead } from "../../src/lib/campaignCosts";

export type CostFixture = "not_connected" | "ready" | "stale" | "incomplete" | "error" | "unmapped";

export function campaignCostFixture(params: URLSearchParams, mode: CostFixture = "not_connected"): CampaignCostsRead {
  const data: CampaignCostsRead = {
    status: "not_connected", date_from: params.get("date_from")!, date_to: params.get("date_to")!,
    timezone: null, currency: null, coverage_from: null, coverage_to: null, last_synced_at: null,
    account_spend: null, account_link_clicks: null, account_outbound_clicks: null,
    account_cost_per_click: null, unmapped_spend: null, unmapped_ads: null, rows: [],
  };
  if (mode === "not_connected" || mode === "error") return data;
  data.timezone = "America/New_York";
  data.currency = "USD";
  data.last_synced_at = "2026-12-05T14:00:00Z";
  data.coverage_from = mode === "incomplete" ? "2026-12-02" : data.date_from;
  data.coverage_to = data.date_to;
  data.status = mode === "unmapped" ? "ready" : mode;
  if (mode === "incomplete") return data;
  data.account_spend = 385;
  data.account_link_clicks = 175;
  data.account_outbound_clicks = 120;
  data.account_cost_per_click = 2.2;
  data.unmapped_spend = mode === "unmapped" ? 385 : 25;
  data.unmapped_ads = mode === "unmapped" ? 5 : 1;
  if (mode === "unmapped") return data;
  const row = {
    campaign: "underwriting_secrets", content: "earnings_gap", ad_ids: ["456", "457"], spend: 120,
    link_clicks: 60, outbound_clicks: 45, cost_per_click: 2, website_leads: 5, cost_per_lead: 24,
    playbook_signups: 5, application_starts: 0, application_submissions: 2, funding_confirmations: 1,
    cost_per_submission: 60, cost_per_funded: 120, cohort_matched: true,
  } as const;
  const flex = {
    ...row, campaign: "ultraflex_retarget", playbook_signups: 0, application_starts: 5,
    link_clicks: 45, outbound_clicks: 30, cost_per_click: 2.67,
  } as const;
  data.rows = [
    { ...row, ad_ids: [...row.ad_ids] },
    { ...row, content: "tax_filing", ad_ids: [], spend: null, cost_per_lead: null, cohort_matched: false,
      link_clicks: null, outbound_clicks: null, cost_per_click: null, cost_per_submission: null, cost_per_funded: null },
    { ...flex, content: "video_a", ad_ids: ["458"], cohort_matched: false, cost_per_lead: null,
      cost_per_submission: null, cost_per_funded: null },
    { ...flex, content: "image_b", ad_ids: ["459"], website_leads: 0, application_starts: 0, cost_per_lead: null,
      application_submissions: 0, funding_confirmations: 0, cost_per_submission: null, cost_per_funded: null },
  ];
  return data;
}
