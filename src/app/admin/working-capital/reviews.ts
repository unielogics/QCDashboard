export interface WorkingCapitalReview {
  id: string;
  revision: number;
  program_key: string;
  criteria_version: number | null;
  business_name: string;
  full_name: string;
  phone: string;
  email: string;
  industry_id: string | null;
  sic_code: string | null;
  naics_code: string | null;
  industry_description: string | null;
  industry_intelligence?: {
    sic: string | null;
    naics: string | null;
    financing: {
      status: string; label: string | null; candidates: { code: string; label: string }[];
      review_note: string | null; restrictions: { label: string; policy: string; note: string }[];
    };
    processing: { label: string; sic: string; insight: string; question: string } | null;
  };
  intake_id?: string | null;
  profile_id?: string | null;
  requested_amount?: number | null;
  state?: string | null;
  annual_revenue: number | null;
  monthly_revenue: number | null;
  average_daily_balance: number | null;
  years_in_business: number | null;
  credit_score: number | null;
  guarantor_ownership_pct: number | null;
  guarantor_count: number | null;
  competitor_payoff_positions: number | null;
  net_proceeds_pct: number | null;
  average_monthly_nsfs: number | null;
  negative_days: number | null;
  business_activity_flags: string[];
  locale: string;
  email_consent: boolean;
  sms_consent: boolean;
  screen: string;
  reasons: string[];
  created_at: string;
  consent_at: string | null;
  status: string;
  review_status: string;
  review_blockers: string[];
  verified_at?: string | null;
  verification_note?: string | null;
  industry_review_verified?: boolean;
  disposition?: string | null;
}
export interface WorkingCapitalQueue {
  items: WorkingCapitalReview[];
  has_more: boolean;
}
export const reviewPath = "/admin/working-capital/reviews";
export const factFields = [
  { key: "sic_code", label: "SIC", type: "text" },
  { key: "naics_code", label: "NAICS", type: "text" },
  { key: "industry_description", label: "Principal business activity", type: "text" },
  { key: "annual_revenue", label: "Annual revenue", type: "money" },
  { key: "monthly_revenue", label: "Monthly revenue", type: "money" },
  { key: "average_daily_balance", label: "Average daily balance", type: "money" },
  { key: "years_in_business", label: "Years in business", type: "number" },
  { key: "credit_score", label: "Personal credit score", type: "integer" },
  { key: "guarantor_ownership_pct", label: "Ownership covered by proposed guarantors", type: "percent" },
  { key: "guarantor_count", label: "Guarantors", type: "integer" },
  { key: "competitor_payoff_positions", label: "Competitor payoff positions", type: "integer" },
  { key: "net_proceeds_pct", label: "Net proceeds to the merchant", type: "percent" },
  { key: "average_monthly_nsfs", label: "Average monthly NSFs", type: "number" },
  { key: "negative_days", label: "Days with a negative balance", type: "integer" },
] as const;
const displayLabels: Record<string, string> = {
  full_name: "Contact", business_name: "Business", email: "Email", phone: "Phone", industry_id: "Industry",
  business_activity_flags: "Activity flags", requested_amount: "Requested amount", state: "State",
  consent_at: "Contact consent recorded", locale: "Language",
  ...Object.fromEntries(factFields.map((field) => [field.key, field.label])),
};
export function fieldLabel(key: string) { return displayLabels[key] ?? key.replaceAll("_", " "); }
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
export function fieldValue(row: WorkingCapitalReview, key: string): string {
  const value = row[key as keyof WorkingCapitalReview];
  if (value == null || value === "") return "Not provided";
  if (Array.isArray(value)) return value.length ? value.map((item) => item.replaceAll("_", " ")).join(", ") : "None reported";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key === "industry_id") return String(value).replace(/[-_]/g, " ");
  if (key === "consent_at") return new Date(String(value)).toLocaleString();
  const type = factFields.find((field) => field.key === key)?.type;
  if (typeof value === "number" && (type === "money" || key === "requested_amount")) return money.format(value);
  if (type === "percent") return value + "%";
  return String(value);
}
export function statusLabel(status: string) {
  return ({ received: "Awaiting review", needs_information: "Needs information", outside_guidelines: "Outside guidelines", ready_for_underwriting: "Ready for underwriting" } as Record<string, string>)[status] ?? status.replaceAll("_", " ");
}
export function screenLabel(screen: string) {
  return ({ potential_fit: "Potential fit", review: "Review needed", outside_guidelines: "Outside guidelines" } as Record<string, string>)[screen] ?? "Unclassified";
}
