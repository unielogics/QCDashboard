import { measureState, type Product, type Metric, type Measures } from "@/lib/acquisitionReport";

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
    spend_usd: "Reviewed USD spend for the exact offer destination, source, campaign, creative and New York dates. Gaps in coverage leave spend unavailable.",
    cost_per_start_usd: "Matched spend divided by linked starts. A start alone does not establish qualification.",
    cost_per_submission_usd: "Matched spend divided by applications with a submission receipt from these visits.",
    cost_per_funded_usd: "Matched spend divided by confirmed funded deals from these visits.",
    signups: "Playbook signups by original creation date. A later change in file type keeps the same signup.",
    converted: "Playbook files that changed type. Submission and funding each require separate evidence.",
  })[key];
}
const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"});
export const numeric = (k: Metric, value: number) => k.endsWith("_usd") ? usd.format(value) : value.toLocaleString("en-US");
export const display = (m: Measures, k: Metric) => m[k] == null ? measureState(m,k) : numeric(k,m[k]);
export const displayDate = (date: string, year = false) => new Date(date+"T12:00:00Z").toLocaleDateString("en-US", {
  month: "short", day: "numeric", ...(year ? {year:"numeric"} : {}), timeZone:"UTC",
});
export const span = (w: {date_from:string;date_to:string}, year = false) =>
  (w.date_from === w.date_to ? "" : displayDate(w.date_from,year && w.date_from.slice(0,4) !== w.date_to.slice(0,4))+" – ")+displayDate(w.date_to,year);
export function comparison(m: Measures, prev: Measures, k: Metric) {
  const n = m[k], old = prev[k];
  if (n === null || old === null) return { tone:"flat", text:"No comparison" };
  if (n === old) return { tone:"flat", text:"No change" };
  if (old === 0) return { tone:"flat", text:"From zero" };
  const raise = n > old;
  const delta = Math.abs((n-old)/old*100);
  return {
    tone: k === "spend_usd" ? "flat" : (k.startsWith("cost_") ? !raise : raise) ? "gain" : "loss",
    text: (raise ? "+" : "−")+(delta < .1 ? "<0.1" : delta.toLocaleString("en-US",{maximumFractionDigits:1}))+"%",
  };
}
