"use client";

import type { KeyboardEvent, ReactNode } from "react";
import styles from "./FundingProgramEditor.module.css";

export const PROGRAM_TABS = [
  { id: "overview", label: "Overview" },
  { id: "availability", label: "Availability" },
  { id: "criteria", label: "Eligibility & documents" },
  { id: "blueprint", label: "Blueprint analysis" },
  { id: "review", label: "Review & publish" },
] as const;
export type ProgramTab = typeof PROGRAM_TABS[number]["id"];
export function isProgramTab(value: string | null): value is ProgramTab { return PROGRAM_TABS.some(tab => tab.id === value); }

export function FundingProgramTabs({ prefix, active, onChange, pending, attention }: {
  prefix: string; active: ProgramTab; onChange: (tab: ProgramTab) => void;
  pending: Partial<Record<ProgramTab, boolean>>; attention: Partial<Record<ProgramTab, number>>;
}) {
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const current = PROGRAM_TABS.findIndex(tab => tab.id === active);
    const next = event.key === "Home" ? 0 : event.key === "End" ? PROGRAM_TABS.length - 1
      : (current + (event.key === "ArrowRight" ? 1 : -1) + PROGRAM_TABS.length) % PROGRAM_TABS.length;
    event.preventDefault(); onChange(PROGRAM_TABS[next].id);
    document.getElementById(`${prefix}-tab-${PROGRAM_TABS[next].id}`)?.focus();
  }
  return <div className={styles.programTabs} role="tablist" aria-label="Selected program settings" onKeyDown={keyboard}>
    {PROGRAM_TABS.map(tab => <button type="button" key={tab.id} role="tab" id={`${prefix}-tab-${tab.id}`}
      aria-controls={`${prefix}-panel-${tab.id}`} aria-selected={active === tab.id} tabIndex={active === tab.id ? 0 : -1}
      onClick={() => onChange(tab.id)}>{tab.label}{attention[tab.id] ? <span className={styles.tabAttention} aria-label={`${attention[tab.id]} items need attention`}>{attention[tab.id]}</span>
        : pending[tab.id] ? <span className={styles.tabPending} aria-label="Unsaved changes">•</span> : null}</button>)}
  </div>;
}
export function FundingProgramTabPanel({ prefix, tab, active, className, children }: {
  prefix: string; tab: ProgramTab; active: ProgramTab; className?: string; children: ReactNode;
}) {
  return <section role="tabpanel" id={`${prefix}-panel-${tab}`} aria-labelledby={`${prefix}-tab-${tab}`} hidden={tab !== active}
    data-program-tab={tab} className={[styles.tabPanel, className].filter(Boolean).join(" ")}>{children}</section>;
}
