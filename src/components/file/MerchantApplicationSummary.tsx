"use client";

import { Btn, CellChip, Panel } from "@/components/ds";
import { merchantReportPeriodLabel, type MerchantApplicationDetails } from "@/lib/merchantApplication";
import type { LeadRow } from "./leadFile";
import styles from "./MerchantApplicationSummary.module.css";

export function MerchantApplicationSummary({ application, contact, onOpenReports }: {
  application: MerchantApplicationDetails;
  contact: Pick<LeadRow, "full_name" | "business_name" | "email" | "phone" | "industry" | "business_website">;
  onOpenReports: () => void;
}) {
  const value = (input: string | number | null | undefined) => input == null || input === "" ? "Not provided" : String(input);
  const money = (input: number | null) => input === null ? "Not provided" :
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(input);
  const periods = [...new Set(application.report_coverage.flatMap(row => row.periods))].sort();
  const submitted = application.status === "submitted";
  const fields = [
    ["Contact name", contact.full_name], ["Company name", contact.business_name],
    ["Industry", contact.industry], ["Phone", contact.phone], ["Email", contact.email],
    ["Website", contact.business_website], ["Years in business", application.years_in_business],
    [application.business_status === "new" ? "Projected monthly processing volume" : "Monthly processing volume", money(application.monthly_volume)],
  ];
  return <div className={styles.summary}>
    <Panel title="Merchant application" actions={<CellChip tone={submitted ? "ok" : "mut"}>{submitted ? "Submitted" : "Draft"}</CellChip>}>
      <p className="sub">{application.business_status === "new" ? "New business / not processing yet" : "Currently processing payments"}</p>
      <dl className={styles.fields}>{fields.map(([label, content]) => <div key={String(label)}><dt>{label}</dt><dd>{value(content)}</dd></div>)}</dl>
    </Panel>
    <Panel title="Point of sale details">
      <dl className={styles.fields}>{[
        ["POS software or terminals", application.pos_software_or_terminals],
        ["POS software name", application.pos_software_name],
        ["Number of terminals", application.number_of_terminals],
        ["Terminal brand and model", application.terminal_brand_model],
      ].map(([label, content]) => <div key={String(label)}><dt>{label}</dt><dd>{value(content)}</dd></div>)}</dl>
    </Panel>
    <Panel title="Merchant reports" actions={<Btn onClick={onOpenReports}>Open reports</Btn>}>
      <p>{application.business_status === "new" ? "Reports are not required for a new business that is not processing yet." :
        application.report_basis === "annual" ? "Prior-year annual merchant report" :
        application.report_basis === "monthly" ? "Latest two completed monthly merchant reports" : "Report option has not been selected."}</p>
      {application.business_status === "existing" && <p className="sub">{periods.length ? "Declared coverage: " + periods.map(merchantReportPeriodLabel).join(" · ") : "No completed report coverage recorded."}</p>}
      {application.business_status === "existing" && periods.length > 0 && <p className="sub">Coverage was confirmed by the applicant. Review the uploaded reports to verify their contents.</p>}
      <p className="sub">{submitted ? "The application was submitted for merchant services review." : "This is a draft. The applicant has not completed final submission."}</p>
    </Panel>
  </div>;
}
