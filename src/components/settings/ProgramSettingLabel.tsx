"use client";

import { useId, useState } from "react";
import styles from "./FundingProgramBlueprintSettings.module.css";

export function ProgramSettingLabel({ label, meaning, example, helpOnly = false }: { label: string; meaning: string; example: string; helpOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <span className={[styles.fieldLabel, helpOnly && styles.helpOnly].filter(Boolean).join(" ")} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
    {!helpOnly ? <span>{label}</span> : null}<button type="button" className={styles.helpButton} aria-label={`About ${label}`} aria-describedby={open ? id : undefined}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setOpen(false); } }}>?</button>
    {open ? <span id={id} role="tooltip" className={styles.tooltip}><strong>{label}</strong><span>{meaning}</span><span><b>Example only:</b> {example}</span></span> : null}
  </span>;
}
