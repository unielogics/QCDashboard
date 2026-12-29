import type { GoogleSpendReport } from "../../src/lib/googleSpend";
import { demo } from "./acquisition";

// Synthetic account control. Match the same seven closed days to the
// Google Search file fixture and deliberately include other delivery.
export function syntheticGoogle(): GoogleSpendReport {
  const date_from = "2026-12-21", date_to = "2026-12-27";
  const {current} = demo(new URLSearchParams({date_from,date_to,source:"google_search",product:"ultraflex",compare:"false"}),"finance");
  const search_delivery = {
    spend_cents: current.totals.spend_usd! * 100, clicks: current.totals.ad_clicks!, impressions: current.totals.impressions!,
  };
  const pmax_delivery = {spend_cents:9800,clicks:49,impressions:1050};
  const days = current.series.map(p => ({
    day:p.date_from,spend_cents:p.metrics.spend_usd!*100 + 1400,
    clicks:p.metrics.ad_clicks!+7,impressions:p.metrics.impressions!+150,
  }));
  const verified = current.totals.verified!;
  return {
    source:"google_ads",observed_at_utc:"2026-12-28T15:05:00Z",date_from,date_to,
    spend_cents:search_delivery.spend_cents+pmax_delivery.spend_cents,
    clicks:search_delivery.clicks+pmax_delivery.clicks,impressions:search_delivery.impressions+pmax_delivery.impressions,
    days, search_delivery, pmax_delivery,
    provisional:{day:"2026-12-28",spend_cents:5000,clicks:15,impressions:200},
    search:{spend_cents:search_delivery.spend_cents,verified,
      cost_per_verified_usd:Math.round(search_delivery.spend_cents/verified)/100},
  };
}
