"use client";

import { useState, type FormEvent } from "react";
import { Btn, Callout, Field, Input } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { formatEin, normalizeEin } from "@/lib/fileEin";
import { draftFileProblem } from "@/lib/partnerApplicationDraft";
import styles from "./PartnerApplicationDraft.module.css";

export const partnerPacketFileTypes = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.tsv,.xlsx,.xls,.txt,.docx,.zip";

export function PartnerIntakeStart({ ein, files, onEin, onFiles, onContinue, onSample }: {
  ein: string;
  files: File[];
  onEin: (value: string) => void;
  onFiles: (files: File[]) => void;
  onContinue: () => void;
  onSample?: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const normalized = normalizeEin(ein);

  function addFiles(picked: File[]) {
    const accepted = new Map(files.map(file => [`${file.name}:${file.size}:${file.lastModified}`, file]));
    const rejected: string[] = [];
    for (const file of picked) {
      const problem = draftFileProblem(file);
      if (problem) rejected.push(`${file.name}: ${problem}`);
      else accepted.set(`${file.name}:${file.size}:${file.lastModified}`, file);
    }
    onFiles(Array.from(accepted.values()));
    setError(rejected.join(" "));
  }

  function continueIntake(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ein && !normalized) return;
    onContinue();
  }

  return (
    <form className={styles.intakeStart} onSubmit={continueIntake} data-private="true">
      <div className={styles.startHeading}>
        <h1>Start a funding file</h1>
        <p>Enter the client’s business tax ID or add their documents.</p>
      </div>
      <div className={styles.einStart}>
        <Field label="EIN / TIN">
          <Input aria-label="EIN or TIN" value={ein} autoComplete="off" inputMode="numeric" maxLength={10}
            placeholder="00-0000000" onChange={event => {
              const value = event.target.value.replace(/[^\d-]/g, "");
              onEin(formatEin(value) || value);
            }} />
        </Field>
        {ein && !normalized ? <p className={styles.note}>Enter all nine digits of the business tax ID.</p> : null}
      </div>
      <div className={styles.startDivider}><span>or add documents</span></div>
      <div className={[styles.drop, styles.startDrop].join(" ")} data-drag={dragging} onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={event => {
          event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files));
        }}>
        <span className={styles.uploadMark}><Icon name="upload" size={24} aria-hidden="true" /></span>
        <strong>Drop the client’s documents here</strong>
        <p className={styles.note}>Statements, returns or one ZIP for this client.</p>
        <input className={styles.uploadInput} type="file" aria-label="Browse files" accept={partnerPacketFileTypes} multiple
          onChange={event => { addFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        {onSample ? <Btn onClick={onSample}>Try with sample files</Btn> : null}
      </div>
      {files.length ? <ul className={styles.localPacket} aria-label="Selected files">
        {files.map((file, index) => <li key={`${file.name}:${file.size}:${file.lastModified}`}>
          <span>{file.name}</span><button type="button" className={styles.reviewLink} aria-label={`Remove ${file.name}`}
            onClick={() => onFiles(files.filter((_, fileIndex) => fileIndex !== index))}>Remove</button>
        </li>)}
      </ul> : null}
      {error ? <Callout tone="warn">{error}</Callout> : null}
      <div className={styles.workflowActions}>
        <p className={styles.note}>You’ll confirm client authorization before lookup or upload.</p>
        <Btn variant="pri" type="submit" disabled={Boolean(ein && !normalized)}>Continue</Btn>
      </div>
    </form>
  );
}
