"use client";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Field, Input, Select, Sub, Textarea } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { factFields, type WorkingCapitalReview } from "./reviews";
import styles from "./page.module.css";

export type Verification = { facts: Record<string, string | number | string[] | null>; note: string; exception_reviewed: boolean; disposition: string };

export function VerificationForm({ row, busy, save }: { row: WorkingCapitalReview; busy: boolean; save: (values: Verification) => Promise<void> }) {
  const api = useAuthedApi();
  const { authScope } = useCurrentUser();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(factFields.map(({ key }) => [key, row[key] == null ? "" : String(row[key])])));
  const [flags, setFlags] = useState<string[]>(row.business_activity_flags ?? []);
  const [note, setNote] = useState("");
  const published = row.criteria_version != null;
  const [disposition, setDisposition] = useState(published && ["outside_guidelines", "ready_for_underwriting"].includes(row.review_status) ? row.review_status : "needs_information");
  const [exceptionReviewed, setExceptionReviewed] = useState(row.industry_review_verified === true);
  const restrictions = useQuery({
    queryKey: ["working-capital-financing-industries", authScope, row.profile_id || undefined],
    enabled: published, retry: false,
    queryFn: () => api<{ restrictions: { id: string; label: string }[]; manualActivityFlags: string[] }>("/admin/working-capital/financing-industries" + (row.profile_id ? "?profile_id=" + encodeURIComponent(row.profile_id) : "")),
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || note.trim().length < 5) return;
    const facts: Verification["facts"] = {};
    for (const { key, type } of factFields) {
      const value = values[key].trim();
      if (value) facts[key] = type === "text" ? value : Number(value);
      else if (row[key] != null) facts[key] = null;
    }
    facts.business_activity_flags = flags;
    await save({ facts, note: note.trim(), exception_reviewed: published && exceptionReviewed, disposition: published ? disposition : "needs_information" });
  }
  return <form onSubmit={(event) => void submit(event)} className={styles.verification}>
    <Sub>Verify the figures against the supporting documents. Record how the proposed guarantors satisfy the ownership requirement and identify any open conditions.</Sub>
    <div className={styles.fields}>{factFields.map(({ key, label, type }) =>
      <Field key={key} label={label + (type === "percent" ? " (%)" : "")}>
        <Input aria-label={label} type={type === "text" ? "text" : "number"} step={type === "integer" ? 1 : "any"}
          max={type === "percent" ? 100 : undefined} min={type === "percent" ? 0 : undefined}
          pattern={key === "sic_code" ? "[0-9]{4}" : key === "naics_code" ? "[0-9]{6}" : undefined}
          maxLength={key === "sic_code" ? 4 : key === "naics_code" ? 6 : 240}
          value={values[key]} disabled={busy} onChange={(event) => {
            setValues({ ...values, [key]: event.target.value });
            if (["sic_code", "naics_code", "industry_description", "average_monthly_nsfs", "negative_days"].includes(key)) setExceptionReviewed(false);
          }} />
      </Field>)}</div>
    {published && <details><summary>Business activities requiring review</summary>
      {restrictions.isLoading && <Sub>Loading activities…</Sub>}
      {restrictions.isError && <Sub>Activity list unavailable. <Btn size="sm" onClick={() => void restrictions.refetch()}>Retry</Btn></Sub>}
      <div className={styles.flags}>{restrictions.data?.restrictions.filter((rule) => restrictions.data.manualActivityFlags?.includes(rule.id)).map((rule) =>
        <label key={rule.id}><input type="checkbox" checked={flags.includes(rule.id)} disabled={busy} onChange={(event) => {
          setFlags(event.target.checked ? [...flags, rule.id] : flags.filter((id) => id !== rule.id));
          setExceptionReviewed(false);
        }} /> {rule.label}</label>)}</div>
    </details>}
    {!published && <Sub>You can record verified facts and request more information while this application awaits published program criteria.</Sub>}
    <Field label="Staff disposition"><Select aria-label="Staff disposition" value={disposition} disabled={busy} onChange={(event) => setDisposition(event.target.value)}>
      <option value="needs_information">Request more information</option><option value="outside_guidelines" disabled={!published}>Outside program guidelines</option>
      <option value="ready_for_underwriting" disabled={!published}>Ready for underwriting</option>
    </Select></Field>
    <Field label="Verification note"><Textarea aria-label="Verification note" rows={3} minLength={5} maxLength={1000} required value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} placeholder="Documents checked and basis for the decision" /></Field>
    {published && <label><input type="checkbox" disabled={busy} checked={exceptionReviewed} onChange={(event) => setExceptionReviewed(event.target.checked)} /> I reviewed the flagged conditions and documented their resolution.</label>}
    <Btn variant="pri" type="submit" disabled={busy || note.trim().length < 5}>Save staff review</Btn>
  </form>;
}
