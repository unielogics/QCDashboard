"use client";

import { useRef, useState } from "react";
import { Btn, Callout, Field, Input, Sub, Table, Td, Tr } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useConfirmAction } from "@/components/design-system/ConfirmationProvider";
import { ApiError } from "@/lib/api";
import { messageForImport, parseConfiguration, previewPath, publishPath, type ConfigurationEnvelope, type ImportPreview } from "./fundingProgramImport";
import styles from "./FundingProgramEditor.module.css";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
export function FundingProgramImportDrawer({ call, onClose, onOpen }: {
  call: Call; onClose: () => void; onOpen: (key: string) => Promise<void>;
}) {
  const confirm = useConfirmAction();
  const [file, setFile] = useState<File | null>(null);
  const [configuration, setConfiguration] = useState<ConfigurationEnvelope | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [committedKey, setCommittedKey] = useState("");
  const [uncertain, setUncertain] = useState(false);
  function replace(next: File | null) {
    setFile(next); setPreview(null); setConfiguration(null); setError(""); setCommittedKey(""); setUncertain(false);
  }
  async function check() {
    if (!file || lock.current) return;
    setBusy(true); lock.current = true; setError(""); setPreview(null);
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("Choose a configuration under 4 MiB.");
      const body = configuration ?? parseConfiguration(await file.text());
      const result = await call<ImportPreview>(previewPath, { method: "POST", body: JSON.stringify(body) });
      setConfiguration(body); setPreview(result); setUncertain(false);
    } catch (cause) { setError(messageForImport(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  async function open(key: string) {
    // A committed result survives a readback error so Retry only performs a GET.
    setCommittedKey(key);
    await onOpen(key);
  }
  async function apply() {
    if (!preview || !configuration || lock.current) return;
    if (preview.exists && preview.changed) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (committedKey || preview.exists) {
        await open(committedKey || preview.program_key);
        return;
      }
      if (!await confirm({
        title: "Publish " + preview.name + "?",
        body: "The validated configuration will create an active program and publish its screening criteria, checklist and commercial terms.",
        confirmLabel: "Publish configuration",
      })) return;
      let result: ImportPreview;
      try {
        result = await call<ImportPreview>(publishPath(preview), { method: "POST", body: JSON.stringify(configuration) });
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) {
          setPreview(null); setError("The catalog or configuration changed. Preview again to check the current version.");
        } else if (!(cause instanceof ApiError) || cause.status >= 500) {
          setPreview(null); setUncertain(true); setError("The publication response was interrupted. Check the saved state before publishing again.");
        } else setError(messageForImport(cause));
        return;
      }
      if (!result.published || result.program_key !== preview.program_key) {
        setPreview(null); setUncertain(true); setError("Publication was not confirmed. Check the saved state.");
        return;
      }
      await open(result.program_key);
    } catch (cause) { setError(messageForImport(cause)); }
    finally { setBusy(false); lock.current = false; }
  }
  const existingConflict = Boolean(preview?.exists && preview.changed);
  const existingPublished = Boolean(preview?.exists && !preview.changed && preview.criteria_version > 0 && preview.terms_version > 0);
  return <Drawer open title="Import program configuration" ariaLabel="Import program configuration" width="md"
    closeOnBackdrop={!busy} onClose={() => { if (!busy) onClose(); }} footer={<>
      <Btn disabled={busy} onClick={onClose}>Close</Btn>
      {committedKey ? <Btn variant="pri" disabled={busy} onClick={() => void apply()}>Open saved program</Btn> :
        preview ? <Btn variant="pri" disabled={busy || existingConflict || (preview.exists && !existingPublished)} onClick={() => void apply()}>
          {busy ? "Working…" : preview.exists ? "Open existing program" : "Publish configuration"}</Btn> :
        <Btn variant="pri" disabled={busy || !file} onClick={() => void check()}>{busy ? "Checking…" : uncertain ? "Check saved state" : "Preview configuration"}</Btn>}
    </>}>
    <div className={styles.stack}>
      <Field label="Program configuration" hint="Choose the JSON file for the program you want to add.">
        <Input aria-label="Program configuration JSON" type="file" accept=".json,application/json" disabled={busy || Boolean(committedKey)} onChange={(event) => replace(event.target.files?.[0] ?? null)} />
      </Field>
      {error && <div role="alert"><Callout tone="warn">{error}</Callout></div>}
      {committedKey && <Sub>The program is published. Open it to review the saved version.</Sub>}
      {preview && <section className={styles.stack} aria-label="Validated configuration">
        <div><h3>{preview.name}</h3><Sub>{preview.program_key}</Sub></div>
        {existingConflict ? <Callout tone="warn">A different configuration already exists for this program. Open it in Funding programs to edit its criteria.</Callout> :
          preview.exists && <Callout tone="acc">{existingPublished ? "This configuration is already published." : "This program already exists. Review its status in Funding programs."}</Callout>}
        <Table caption="Validated program configuration" cols={[{ label: "Configuration" }, { label: preview.exists ? "Current" : "On publication" }]}>
          <Tr><Td>Eligibility criteria version</Td><Td>v{preview.criteria_version + (!preview.exists && preview.criteria_changed ? 1 : 0)}</Td></Tr>
          <Tr><Td>Commercial terms version</Td><Td>v{preview.terms_version + (!preview.exists && preview.commercial_terms_changed ? 1 : 0)}</Td></Tr>
          <Tr><Td>Eligibility checks</Td><Td>{preview.rule_count}</Td></Tr>
          <Tr><Td>Checklist items</Td><Td>{preview.requirement_count}</Td></Tr>
          <Tr><Td>Availability routes</Td><Td>{preview.scope_count}</Td></Tr>
        </Table>
      </section>}
    </div>
  </Drawer>;
}
