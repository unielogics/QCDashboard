import type { MiddeskProductionDetails } from "@/lib/middeskProduction";
import type { MiddeskFinding } from "@/lib/middeskSandbox";

export type ReportFinding = MiddeskFinding & { subLabel?: string | null };
export type Result = "flagged" | "review" | "passed" | "unassessed";
export const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s-]+/g, "_");

// Verify returns several different tasks with the same category and label.
// Interpret only known combinations of label, short result and outcome. Never
// infer an outcome from display text, array position or another address record.
type Explanation = [title: string, fact: string, next?: string];
const address: Record<string, Explanation> = {
  passed_verified: ["Office address match", "The submitted address matched business records."],
  passed_deliverable: ["Mail delivery", "USPS can deliver mail to this office."],
  passed_commercial: ["Property type", "The office is a commercial property."],
  passed_low_frequency: ["Address use", "Middesk found few businesses at this location."],
  review_moderate_frequency: ["Shared office address", "21–100 businesses use this location.",
    "Confirm the suite number and whether the business operates there."],
  flagged_high_frequency: ["Shared office address", "More than 100 businesses use this location.",
    "Check whether the applicant uses a shared office or a mailing service."],
  review_residential: ["Property type", "The submitted office is a residential property.",
    "Confirm whether the business operates from home."],
  review_registered_agent: ["Registered agent address", "A registered agent uses this address.",
    "Confirm the business’s operating address with the applicant."],
  review_similar_match: ["Office address match", "Middesk found a similar address.",
    "Compare the street, unit and ZIP code with the application."],
  review_incomplete_match: ["Office address match", "The submitted address is incomplete.",
    "Confirm the missing address details with the applicant."],
  flagged_undeliverable: ["Mail delivery", "USPS cannot deliver mail to the submitted address.",
    "Check the street, unit and ZIP code with the applicant."],
  flagged_mismatch: ["Office address match", "The submitted address differs from the address on file with Middesk.",
    "Compare the application with the operating address on the latest statement."],
  flagged_unverified: ["Office address match", "Middesk could not match the submitted address.",
    "Confirm the operating address against a recent business document."],
};
const registration: Record<string, Explanation> = {
  passed_submitted_active: ["Registration in the office state", "The business is registered and active where the office is located."],
  passed_active: ["State filings", "At least one state filing is active."],
  passed_domestic_active: ["Home state registration", "The registration is active in the state of formation."],
  review_partially_inactive: ["State filings", "Some state filings are inactive.",
    "Check which jurisdictions are inactive and where the business operates."],
  review_partially_unknown: ["State filings", "Some filings have no reported status.",
    "Identify the missing states and confirm their filing status."],
  flagged_submitted_inactive: ["Registration in the office state", "The registration is inactive in the office state.",
    "Check the latest filing in the state of the submitted office."],
  flagged_domestic_inactive: ["Home state registration", "The domestic registration is inactive.",
    "Check the most recent filing in the state of formation."],
  flagged_domestic_missing: ["Home state registration", "Middesk found no domestic filing.",
    "Confirm the legal name and state of formation against the formation documents."],
  flagged_not_registered: ["State filings", "Middesk found no state filings.",
    "Check the legal name and formation state against the application."],
};
const tin: Record<string, Explanation> = {
  passed_found: ["Tax ID and name match", "The IRS has a record for this tax ID and business name."],
  flagged_mismatch: ["Tax ID and name match", "The tax ID may belong to a different business name.",
    "Compare the legal name and tax ID with the IRS confirmation letter."],
  flagged_not_found: ["Tax ID and name match", "The IRS did not find this name and tax ID combination.",
    "Check the legal name and tax ID against the IRS confirmation letter."],
  flagged_not_issued: ["Tax ID issuance", "The IRS has no issuance record for this tax ID.",
    "Check the issuance date and tax ID on the IRS confirmation letter."],
};

export function explanation(finding: ReportFinding, result: Result, details?: MiddeskProductionDetails | null): Explanation | undefined {
  const label = normalize(finding.label);
  const key = result + "_" + normalize(finding.subLabel?.trim() || finding.detail || "");
  switch (label) {
    case "office_address":
    case "business_address":
      return address[key];
    case "address_risk":
      if (key === "review_moderate" || key === "flagged_high") {
        return ["Address risk", key === "review_moderate" ? "Middesk rated the address risk as moderate." : "Middesk rated the address risk as high.",
          "Compare the operating address with a recent bank statement or lease."];
      }
      if (key === "passed_low") return ["Address risk", "Middesk rated the address risk as low."];
      break;
    case "sos_filings":
    case "sos_status":
      return registration[key];
    case "sos_domestic_sub_status":
      if (key === "review_not_provided_by_state") return ["State standing", "The state did not report whether the business is in good standing.",
        "Check the state registry or request a current certificate of good standing."];
      if (key === "passed_good_standing") return ["State standing", "The home state reports the business is in good standing."];
      break;
    case "business_name":
      if (key === "passed_verified") return ["Legal name match", "The submitted name matched business records."];
      if (key === "review_similar_match") return ["Legal name match", "Middesk found a similar business name.",
        "Compare the spelling and entity suffix with the registration."];
      break;
    case "watchlist":
    case "watchlist_screening":
      if (key === "passed_no_hits") return ["Watchlist screening", "This check found no watchlist matches."];
      break;
    case "business_connections":
    case "connections": {
      const count = details?.connections_count;
      if (key === "review_found") return ["Business connections", count && count > 0
        ? "Middesk found " + count + (count === 1 ? " possible business connection." : " possible business connections.")
        : "Middesk found possible links to other businesses.",
        "Compare shared people and addresses before assuming common ownership."];
      break;
    }
    case "tin_match":
    case "tax_id_match":
      return tin[key];
  }
}
