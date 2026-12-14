"use client";

import { useState, type FormEvent } from "react";
import { Btn, Callout, Field, Input } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Icon } from "@/components/design-system/Icon";
import { formatEin, normalizeEin } from "@/lib/fileEin";
import { draftFileProblem } from "@/lib/partnerApplicationDraft";
import styles from "./PartnerApplicationDraft.module.css";

export const partnerPacketFileTypes = ".pdf,.png,.jpg,.jpeg,.webp,.csv,.tsv,.xlsx,.xls,.txt,.docx,.zip";

function fileKey(file: File) { return `${file.name}:${file.size}:${file.lastModified}`; }

export function PartnerPacketPicker({ files, onFiles, onAccepted, onSample, label = "Browse files", title = "Drop the client’s documents here" }: {
  files: File[];
  onFiles: (files: File[]) => void;
  onAccepted?: () => void;
  onSample?: () => void;
  label?: string;
  title?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  function addFiles(picked: File[]) {
    const accepted = new Map(files.map(file => [fileKey(file), file]));
    const rejected: string[] = [];
    for (const file of picked) {
      const problem = draftFileProblem(file);
      if (problem) rejected.push(`${file.name}: ${problem}`);
      else accepted.set(fileKey(file), file);
    }
    const next = Array.from(accepted.values());
    onFiles(next);
    setError(rejected.join(" "));
    if (!rejected.length && next.length > files.length) onAccepted?.();
  }

  return <>
    <div className={`${styles.drop} ${styles.startDrop}`} data-drag={dragging} onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)} onDrop={event => {
        event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files));
      }}>
      <span className={styles.uploadMark}><Icon name="upload" size={32} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p className={styles.note}>Bank statements, returns, and supporting documents for one client.</p>
      <div className={styles.browseActions}>
        <label className={styles.packetBrowse}>
          <input type="file" aria-label={label} accept={partnerPacketFileTypes} multiple onChange={event => {
            addFiles(Array.from(event.target.files || [])); event.target.value = "";
          }} />
          <span>{label}</span>
        </label>
        {onSample ? <Btn type="button" onClick={onSample}>Try with sample files</Btn> : null}
      </div>
    </div>
    {files.length ? <ul className={styles.localPacket} aria-label="Selected files">
      {files.map(file => <li key={fileKey(file)}>
        <span>{file.name}</span><ActionIcon icon="x" label={`Remove ${file.name}`} onClick={() => onFiles(files.filter(item => fileKey(item) !== fileKey(file)))} />
      </li>)}
    </ul> : null}
    {error ? <Callout tone="warn">{error}</Callout> : null}
  </>;
}

export function PartnerIntakeStart({ ein, files, onEin, onFiles, onContinue, onSample, advanceOnEntry = false }: {
  ein: string;
  files: File[];
  onEin: (value: string) => void;
  onFiles: (files: File[]) => void;
  onContinue: (enteredEin: string) => void;
  onSample?: () => void;
  advanceOnEntry?: boolean;
}) {
  const normalized = normalizeEin(ein);

  function continueIntake(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ein && !normalized && !files.length) return;
    onContinue(normalized ? formatEin(normalized) : "");
  }

  const hasEntry = Boolean(normalized || files.length);
  return (
    <form className={styles.intakeStart} onSubmit={continueIntake} data-private="true">
      <div className={styles.startBody}>
        <div className={styles.startHeading}>
          <h1>Start a funding file</h1>
          <p>Drop the client’s documents or enter their business EIN. Both start the same funding file.</p>
        </div>
        <PartnerPacketPicker files={files} onFiles={onFiles} onSample={onSample}
          onAccepted={advanceOnEntry ? () => onContinue(normalized ? formatEin(normalized) : "") : undefined} />
        <div className={styles.startDivider}><span>or enter the EIN / TIN</span></div>
        <div className={styles.einStart}>
          <Field label="EIN / TIN">
            <Input aria-label="EIN or TIN" value={ein} autoComplete="off" inputMode="numeric" maxLength={10}
              placeholder="00-0000000" onChange={event => {
                const value = event.target.value.replace(/\D/g, "").slice(0, 9);
                const formatted = formatEin(value);
                onEin(formatted || value);
                if (advanceOnEntry && formatted) onContinue(formatted);
              }} />
          </Field>
          <p className={styles.note}>{advanceOnEntry ? "Enter nine digits to continue to Documents." : "Enter all nine digits of the business tax ID."}</p>
        </div>
      </div>
      <div className={styles.workflowActions}>
        <p className={styles.note}>{hasEntry ? "Your funding file is ready to start." : "Drop the documents or enter the EIN to begin."}</p>
        <Btn variant="pri" type="submit" disabled={advanceOnEntry ? !hasEntry : Boolean(ein && !normalized)}>
          {advanceOnEntry ? <>Continue to documents <span aria-hidden="true">→</span></> : "Continue"}
        </Btn>
      </div>
    </form>
  );
}
