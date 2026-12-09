"use client";

import { useState } from "react";
import { Btn, WarnLine } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import styles from "./BlueprintTypeChange.module.css";

const TYPES = [
  ["main_street", "Business financing"],
  ["dealer", "Dealer financing"],
  ["real_estate", "Real estate financing"],
  ["mca_refinance", "MCA refinancing"],
  ["foreclosure_rescue", "Commercial foreclosure rescue"],
] as const;

type FileType = typeof TYPES[number][0];

export function BlueprintTypeChange({ intakeId, revision, onChanged }: {
  intakeId: string; revision: number; onChanged: () => Promise<unknown>;
}) {
  const call = useAuthedApi();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FileType>("main_street");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || reason.trim().length < 3) return;
    setBusy(true); setMessage("");
    try {
      await call(`/operator-files/intake/${encodeURIComponent(intakeId)}/change-type`, {
        method: "POST", body: JSON.stringify({ target_type: type, expected_revision: revision, reason: reason.trim() }),
      });
      await onChanged();
      setOpen(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setMessage("This file changed. Reload it and review the latest details before changing its type.");
        await onChanged();
      } else setMessage(error instanceof Error ? error.message : "The file type could not be changed.");
    } finally { setBusy(false); }
  }

  return <section className={styles.card} aria-label="Screening file type">
    <div className={styles.header}>
      <div><strong>Screening · Capital blueprint</strong><p className="sub">Choose the financing workflow when the owner is ready to continue.</p></div>
      <Btn size="sm" onClick={() => setOpen(value => !value)} disabled={busy}>{open ? "Cancel" : "Change file type"}</Btn>
    </div>
    {message && <WarnLine>{message}</WarnLine>}
    {open && <form onSubmit={submit} className={styles.form}>
      <label>File type<select className="inp" value={type} disabled={busy} onChange={event => setType(event.target.value as FileType)}>
        {TYPES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <label>Reason<textarea className="inp" rows={2} value={reason} maxLength={2000} minLength={3} required disabled={busy} onChange={event => setReason(event.target.value)} /></label>
      <p className="sub">The same file, documents, bank connection, blueprint history and secure room continue in the chosen workflow. Its lifecycle remains Screening.</p>
      <div><Btn type="submit" size="sm" disabled={busy || reason.trim().length < 3}>{busy ? "Changing file type…" : "Save file type"}</Btn></div>
    </form>}
  </section>;
}
