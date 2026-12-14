"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
import type { FinancialsTab } from "@/lib/financialsNavigation";
import styles from "./FinancialsWorkspace.module.css";

const tabs = [
  { value: "overview", label: "Overview" },
  { value: "coverage", label: "Coverage plan" },
  { value: "earnings", label: "Earnings plan" },
  { value: "statements", label: "Statements and bank" },
  { value: "decision", label: "Decision & closing" },
] as const;

type FinancialsView = { value: FinancialsTab; onChange: (value: FinancialsTab) => void };
const ViewContext = createContext<FinancialsView | null>(null);
export function useFinancialsView() { return useContext(ViewContext); }

/** Both editors retain their state; Decision is downloaded on its first visit. */
export function FinancialsWorkspace({ value, onChange, overview, decision }: {
  value: FinancialsTab;
  onChange: (value: FinancialsTab) => void;
  overview: ReactNode;
  decision: ReactNode;
}) {
  const [decisionVisited, setDecisionVisited] = useState(value === "decision");
  useEffect(() => { if (value === "decision") setDecisionVisited(true); }, [value]);
  return <div className={styles.workspace}>
    <WorkspaceTabs id="financials-workspace" label="Financials views" tabs={tabs} value={value} onChange={next => onChange(next as FinancialsTab)} />
    <div role="tabpanel" id={`financials-workspace-panel-${value}`} aria-labelledby={`financials-workspace-tab-${value}`} className={styles.panel}>
      <ViewContext.Provider value={{ value, onChange }}>{overview}</ViewContext.Provider>
      <div id="financials-recorded-terms" hidden={value !== "decision"} className={styles.recorded}>{decisionVisited || value === "decision" ? decision : null}</div>
    </div>
  </div>;
}
