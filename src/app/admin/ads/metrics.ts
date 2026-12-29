import { measureState, type Acquisition, type Product, type Metric, type Measures } from "@/lib/acquisitionReport";

export const cohort: Record<Product, {title: string; basis: string; overview: Metric[]; funnel: Metric[]}> = {
  ultraflex: {
    title: "Application progress", basis: "UltraFlex files by start date",
    overview: ["starts", "verified", "submitted", "funded"],
    funnel: ["starts", "verified", "bank", "owner_ids", "submitted", "reviewed", "funded"],
  },
  offer: {
    title: "Offer activity", basis: "UltraFlex offer by landing date",
    overview: ["landing_visits", "starts", "spend_usd", "cost_per_submission_usd"],
    funnel: ["landing_visits", "apply_clicks", "starts", "submitted", "funded"],
  },
  ez_term: {
    title: "Saved applications", basis: "EZ Term by first verified save",
    overview: ["starts", "submitted", "reviewed", "funded"],
    funnel: ["starts", "submitted", "reviewed", "funded"],
  },
  playbook: {
    title: "Playbook progress", basis: "Playbook by signup date",
    overview: ["signups", "converted", "submitted", "funded"],
    funnel: ["signups", "converted", "submitted", "funded"],
  },
};
const labels = {
  starts: "Application starts", verified: "Verified contacts", bank: "Bank evidence", owner_ids: "Owner IDs received",
  submitted: "Submissions", reviewed: "Staff reviews", funded: "Funded deals", landing_visits: "Landing visits",
  apply_clicks: "QC Apply clicks", spend_usd: "Ad spend", cost_per_start_usd: "Cost per start",
  cost_per_submission_usd: "Cost per submission", cost_per_funded_usd: "Cost per funding",
  impressions:"Impressions", ad_clicks:"Ad clicks", cpc_usd:"CPC",
  funded_volume_usd:"Funded volume", earned_fees_usd:"Earned fees",
  collected_fees_usd:"Collected fees", collected_roas:"Cash ROAS",
  signups: "Signups", converted: "File type changes",
};
export const label = (product: Product, key: Metric) =>
  key === "starts" && product === "ez_term" ? "Verified saves" : labels[key];

export function definition(product: Product, key: Metric) {
  if (product === "ez_term" && key === "starts")
    return "Each private EZ Term worksheet counts on its first verified save. Unsaved visits and direct submissions without a save are excluded.";
  return ({
    starts: product === "offer" ? "Applications linked to these visits. More than one file may follow a visit, even without a recorded Apply click." :
      "Each retained UltraFlex file counts once on its original start date. Resuming a draft adds no start.",
    verified: "Files with at least one verified contact channel. A verified contact may be helping the business owner.",
    bank: "Files with an active Plaid connection or at least one current statement. The two paths can overlap.",
    owner_ids: "All current owners have an ID upload. A separate review determines whether an identity has been verified.",
    submitted: "Applications with a submission receipt. Drafts and incomplete files are excluded.",
    reviewed: "Files with a recorded review, release or decision after a submission receipt.",
    funded: "Deals with a current positive funding confirmation. Approvals alone are excluded.",
    landing_visits: "Visits to the UltraFlex offer page. Returning visitors can contribute multiple visits.",
    apply_clicks: "Visits with at least one Apply Now click on QC’s offer. This is an on-site action.",
    spend_usd: "Reviewed USD spend across paid placements for this product and New York period. Gaps in daily or campaign coverage withhold totals.",
    cost_per_start_usd: "Matched spend divided by linked starts. A start alone does not establish qualification.",
    cost_per_submission_usd: "Matched spend divided by applications with a submission receipt in this paid cohort.",
    cost_per_funded_usd: "Matched spend divided by confirmed funded deals in this paid cohort.",
    impressions: "Ads served according to the platform export. One person can see several impressions.",
    ad_clicks: "Publisher clicks, including all Meta clicks. QC Apply clicks are a separate on-site action.",
    cpc_usd: "Total reviewed spend divided by publisher clicks. Google and Meta define clicks differently.",
    funded_volume_usd: "Confirmed principal for the original cohort. This money funds borrowers and is separate from QC fees.",
    earned_fees_usd: "Current collectible fees for funded files with signed agreements and documented earning milestones.",
    collected_fees_usd: "Posted QC receipts on current obligations for funded files, net of completed refunds, through the report refresh.",
    collected_roas: "Net collected fees on confirmed funded files divided by spend on the same paid cohort. Excludes principal and future fees.",
    signups: "Playbook signups by original creation date. A later change in file type keeps the same signup.",
    converted: "Playbook files that changed type. Submission and funding each require separate evidence.",
  })[key];
}
const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"});
// The server withholds cost per start on unmatched spend. Never substitute
// opt-in visits, anonymous events or an all-platform total for this cohort.
export function searchContactCost(data: Acquisition, measures: Measures) {
  const {spend_usd: spend, verified, starts} = measures;
  if (data.product !== "ultraflex" || data.source !== "google_search" ||
      data.delivery?.origin !== "reviewed_snapshot" || !data.delivery.source_as_of.google_search ||
      measures.cost_per_start_usd == null || spend == null || !verified || !starts ||
      verified < data.minimum || verified > starts || measures.hidden.includes("verified") ||
      (verified < starts && starts - verified < data.minimum)) return "Unavailable";
  // Round half up in cents using the same rule as the validated spend rates.
  const cents = BigInt(Math.round(spend * 100)), count = BigInt(verified);
  return usd.format(Number((2n * cents + count) / (2n * count)) / 100);
}
export const numeric = (k: Metric, value: number) => k.endsWith("_usd") ? usd.format(value) : k==="collected_roas"?value.toFixed(2)+"×":value.toLocaleString("en-US");
export const display = (m: Measures, k: Metric) => m[k] == null ? measureState(m,k) : numeric(k,m[k]);
export const displayDate = (date: string, year = false) => new Date(date+"T12:00:00Z").toLocaleDateString("en-US", {
  month: "short", day: "numeric", ...(year ? {year:"numeric"} : {}), timeZone:"UTC",
});
export const span = (w: {date_from:string;date_to:string}, year = false) =>
  (w.date_from === w.date_to ? "" : displayDate(w.date_from,year && w.date_from.slice(0,4) !== w.date_to.slice(0,4))+" – ")+displayDate(w.date_to,year);
export function comparison(m: Measures, prev: Measures, k: Metric) {
  const n = m[k], old = prev[k];
  if (n == null || old == null) return { tone:"flat", text:"No comparison" };
  if (n === old) return { tone:"flat", text:"No change" };
  if (old === 0) return { tone:"flat", text:"From zero" };
  const raise = n > old;
  const delta = Math.abs((n-old)/old*100);
  return {
    tone: k === "spend_usd" ? "flat" : ((k.startsWith("cost_") || k==="cpc_usd") ? !raise : raise) ? "gain" : "loss",
    text: (raise ? "+" : "−")+(delta < .1 ? "<0.1" : delta.toLocaleString("en-US",{maximumFractionDigits:1}))+"%",
  };
}
