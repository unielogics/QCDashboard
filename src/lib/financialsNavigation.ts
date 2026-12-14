export type FinancialsTab = "overview" | "coverage" | "earnings" | "statements" | "decision";
export type FinancialDecisionStep = "terms" | "close" | "offer";

export function parseFinancialsTab(value: string | null | undefined): FinancialsTab {
  return value === "coverage" || value === "earnings" || value === "statements" || value === "decision" ? value : "overview";
}

export function parseFinancialDecisionStep(value: string | null | undefined): FinancialDecisionStep {
  return value === "close" || value === "offer" ? value : "terms";
}

/** Switch views on the same file without replacing its retained editors. */
export function financialsNavigationQuery(current: string, tab: FinancialsTab, step: FinancialDecisionStep = "terms"): string {
  const query = new URLSearchParams(current);
  query.set("section", "financials");
  query.set("financial_tab", tab);
  query.delete("financial_action");
  query.delete("workspace");
  if (tab === "decision") query.set("decision_step", step);
  else query.delete("decision_step");
  return query.toString();
}
