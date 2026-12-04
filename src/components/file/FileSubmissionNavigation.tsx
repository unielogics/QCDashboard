"use client";

import { Icon } from "@/components/design-system/Icon";
import styles from "./FileSubmissionNavigation.module.css";

type SubmissionStep = {
  id: number;
  label: string;
  sub: string;
  status: "complete" | "partial" | "not-started";
};

const statusLabel = { complete: "Complete", partial: "In progress", "not-started": "Not started" };

/** A file's three existing submission stages, with current location separate from completion. */
export function FileSubmissionNavigation({ steps, value, onChange }: {
  steps: SubmissionStep[];
  value: number;
  onChange: (id: number) => void;
}) {
  const current = Math.max(0, steps.findIndex(step => step.id === value));
  return <aside className={styles.rail} aria-label="Submission sequence"><section className={styles.root}>
    <header className={styles.header}>
      <h3>Submission sequence</h3>
      <span>Step {current + 1} of {steps.length}</span>
    </header>
    <nav className={styles.steps} aria-label="Submission steps">
      {steps.map((step, index) => <button
        key={step.id}
        type="button"
        className={styles.step}
        aria-current={step.id === value ? "step" : undefined}
        data-status={step.status}
        onClick={() => onChange(step.id)}
      >
        <span className={styles.number} aria-hidden="true">{step.status === "complete" && step.id !== value ? <Icon name="check" size={14} /> : index + 1}</span>
        <span className={styles.copy}>
          <strong>{step.label}</strong>
          <span className={styles.status}>{statusLabel[step.status]}</span>
          <small>{step.sub}</small>
        </span>
        <Icon className={styles.arrow} name="chevR" size={14} aria-hidden="true" />
      </button>)}
    </nav>
  </section></aside>;
}
