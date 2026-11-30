"use client";

import { useEffect, useState } from "react";
import { CellChip, cx } from "@/components/ds";
import { reviewStandingView, type ReviewStanding } from "@/lib/reviewStanding";
import styles from "./ReviewStandingNote.module.css";

/**
 * Where the file's review stands, as a chip and one sentence: up to date, an
 * update on its way, updating now, or left to a person and why.
 *
 * The clock is re-read between answers so "12 minutes ago" and "in about 2
 * minutes" stay true while the page sits open.
 */
export function ReviewStandingNote({ standing, inset = false, className }: {
  standing: ReviewStanding | null | undefined;
  /** Inside a padded panel body, as its own rounded line, rather than flush under a panel heading. */
  inset?: boolean;
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  // A fresh answer is also a fresh moment: do not word it against an old clock.
  useEffect(() => { setNow(Date.now()); }, [standing]);
  const view = reviewStandingView(standing, now);
  if (!view) return null;
  return (
    <div className={cx(styles.note, inset && styles.inset, className)} role="status" data-state={standing?.state}>
      <CellChip tone={view.tone}>
        {view.busy ? <span className="spinner" aria-hidden /> : null}
        {view.label}{view.percent !== null ? ` ${view.percent}%` : ""}
      </CellChip>
      <span className={styles.detail}>{view.detail}</span>
    </div>
  );
}
