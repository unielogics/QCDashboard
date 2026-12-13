"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import styles from "./WorkspaceTabs.module.css";

export type WorkspaceTab = {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

/** Small, keyboard-accessible tabs for switching a retained workspace view. */
export function WorkspaceTabs({ id, label, tabs, value, onChange, disabled = false, variant = "compact" }: {
  id: string; label: string; tabs: readonly WorkspaceTab[]; value: string;
  onChange: (value: string) => void; disabled?: boolean; variant?: "compact" | "workflow" | "intake";
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const selectedIndex = tabs.findIndex(tab => tab.value === value);
  const focusValue = tabs.find(tab => tab.value === value && !tab.disabled)?.value ?? tabs.find(tab => !tab.disabled)?.value;
  function keyDown(event: KeyboardEvent<HTMLButtonElement>, current: string) {
    if (disabled || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const enabled = tabs.filter(tab => !tab.disabled);
    if (!enabled.length) return;
    event.preventDefault();
    const index = enabled.findIndex(tab => tab.value === current);
    const next = enabled[event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length];
    buttons.current.get(next.value)?.focus(); onChange(next.value);
  }
  return <div className={[styles.tabs, variant !== "compact" && styles[variant]].filter(Boolean).join(" ")} role="tablist" aria-label={label} aria-orientation="horizontal" aria-busy={disabled || undefined}>
    {tabs.map((tab, index) => <button key={tab.value} ref={element => { if (element) buttons.current.set(tab.value, element); else buttons.current.delete(tab.value); }}
      type="button" role="tab" id={`${id}-tab-${tab.value}`} aria-controls={`${id}-panel-${tab.value}`}
      aria-label={tab.label} aria-describedby={tab.description ? `${id}-description-${tab.value}` : undefined}
      data-completed={variant === "intake" && index < selectedIndex || undefined}
      aria-selected={value === tab.value} tabIndex={!disabled && focusValue === tab.value ? 0 : -1} disabled={disabled || tab.disabled}
      onKeyDown={event => keyDown(event, tab.value)} onClick={() => onChange(tab.value)}>
      {variant !== "compact" && <span className={styles.step} aria-hidden="true">{variant === "intake" && index < selectedIndex ? "✓" : index + 1}</span>}
      <span className={styles.content}>
        <span className={styles.label}>{tab.icon && <span className={styles.icon} aria-hidden="true">{tab.icon}</span>}{tab.label}</span>
        {tab.description && <span className={styles.description} id={`${id}-description-${tab.value}`}>{tab.description}</span>}
      </span>
    </button>)}
  </div>;
}
