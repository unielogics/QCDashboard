"use client";

import { useEffect, useState, type ReactNode } from "react";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
import type { FinancialsTab } from "@/lib/financialsNavigation";
import styles from "./FinancialsWorkspace.module.css";

const tabs = [{ value: "overview", label: "Overview" }, { value: "decision", label: "Decision & closing" }] as const;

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
    <div role="tabpanel" id="financials-workspace-panel-overview" aria-labelledby="financials-workspace-tab-overview" hidden={value !== "overview"} className={styles.panel}>{overview}</div>
    <div role="tabpanel" id="financials-workspace-panel-decision" aria-labelledby="financials-workspace-tab-decision" hidden={value !== "decision"} className={styles.panel}>{decisionVisited || value === "decision" ? decision : null}</div>
  </div>;
}
