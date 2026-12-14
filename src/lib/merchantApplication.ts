export type MerchantApplicationDetails = {
  status: "draft" | "submitted";
  business_status: "existing" | "new";
  report_basis: "annual" | "monthly" | null;
  years_in_business: number | null;
  monthly_volume: number | null;
  pos_software_or_terminals: string | null;
  pos_software_name: string | null;
  number_of_terminals: number | null;
  terminal_brand_model: string | null;
  report_coverage: Array<{ file_id: string; periods: string[] }>;
  submitted_at: string | null;
};

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const amount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/** Read only the staff-facing merchant projection, never upload credentials or arbitrary JSON. */
export function merchantApplicationDetails(intakeState: unknown): MerchantApplicationDetails | null {
  const value = object(object(intakeState)?.merchant_application);
  if (!value || !["existing", "new"].includes(String(value.business_status))) return null;
  return {
    status: value.status === "submitted" ? "submitted" : "draft",
    business_status: value.business_status as "existing" | "new",
    report_basis: value.report_basis === "annual" || value.report_basis === "monthly" ? value.report_basis : null,
    years_in_business: amount(value.years_in_business),
    monthly_volume: amount(value.monthly_volume),
    pos_software_or_terminals: text(value.pos_software_or_terminals),
    pos_software_name: text(value.pos_software_name),
    number_of_terminals: amount(value.number_of_terminals),
    terminal_brand_model: text(value.terminal_brand_model),
    submitted_at: text(value.submitted_at),
    report_coverage: Array.isArray(value.report_coverage) ? value.report_coverage.flatMap(raw => {
      const row = object(raw);
      const fileId = text(row?.file_id);
      if (!fileId || !Array.isArray(row?.periods)) return [];
      const periods = [...new Set(row.periods.filter((period): period is string =>
        typeof period === "string" && /^(?:\d{4}|\d{4}-(?:0[1-9]|1[0-2]))$/.test(period)))];
      return periods.length ? [{ file_id: fileId, periods }] : [];
    }) : [],
  };
}

export function merchantReportPeriodLabel(period: string): string {
  if (/^\d{4}$/.test(period)) return period;
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period)) return "Not specified";
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(period + "-01T12:00:00Z"));
}
