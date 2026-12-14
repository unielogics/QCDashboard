"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, Callout, Field, Input, Select } from "@/components/ds";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { BUSINESS_STATES } from "@/lib/businessProfile";
import { normalizeEin } from "@/lib/fileEin";
import { draftPath, type PartnerApplicationDraft, type PartnerDraftFields } from "@/lib/partnerApplicationDraft";
import styles from "./PartnerApplicationDraft.module.css";

const businessFields = [
  { key: "business_name", label: "Business name", max: 180 },
  { key: "business_street", label: "Street address", max: 255 },
  { key: "business_city", label: "City", max: 120 },
  { key: "business_state", label: "State", max: 2 },
  { key: "business_zip", label: "ZIP code", max: 10 },
] as const;

type BusinessKey = typeof businessFields[number]["key"];
type BusinessDetails = Record<BusinessKey, string>;

type PrefillResult = {
  status: "matched" | "no_match" | "unavailable";
  suggestions?: {
    legal_name: string;
    dba_name?: string | null;
    address?: { line1: string; line2?: string | null; city: string; state: string; zip: string } | null;
    entity_type?: string | null;
    formation_date?: string | null;
    industry?: { description: string; naics?: string | null } | null;
  } | null;
};

function fromDraft({ fields }: PartnerApplicationDraft): BusinessDetails {
  return {
    business_name: fields.business_name ?? "",
    business_street: fields.business_street ?? "",
    business_city: fields.business_city ?? "",
    business_state: fields.business_state ?? "",
    business_zip: fields.business_zip ?? "",
  };
}

function suggestedDetails(result: PrefillResult | null): Partial<BusinessDetails> {
  const suggestion = result?.suggestions;
  if (!suggestion) return {};
  const { address } = suggestion;
  return {
    business_name: suggestion.legal_name,
    ...(address && {
      business_street: [address.line1, address.line2].filter(Boolean).join(", "),
      business_city: address.city,
      business_state: address.state,
      business_zip: address.zip,
    }),
  };
}

export function PartnerDraftBusinessStep({
  draft,
  visible,
  initialEin,
  continueLabel = "Continue to documents",
  disabled,
  onChanged,
  onContinue,
  onWorking,
  onDirty,
}: {
  draft: PartnerApplicationDraft;
  visible: boolean;
  initialEin?: string;
  continueLabel?: string;
  disabled: boolean;
  onChanged: (result: PartnerApplicationDraft) => Promise<void>;
  onContinue: () => void;
  onWorking: (value: boolean) => void;
  onDirty: (value: boolean) => void;
}) {
  const { call, identity } = usePartnerApi(`application-draft:${draft.id}`);
  const path = draftPath(draft.id);
  const [ein, setEin] = useState(draft.fields.business_ein ?? initialEin ?? "");
  const [details, setDetails] = useState(() => fromDraft(draft));
  const [sourceConfirmed, setSourceConfirmed] = useState(false);
  const [lookupAuthorized, setLookupAuthorized] = useState(false);
  const [result, setResult] = useState<PrefillResult | null>(null);
  const [selection, setSelection] = useState<BusinessKey[]>([]);
  const [operation, setOperation] = useState<"lookup" | "save" | null>(null);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);
  const latch = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onWorking(false);
      onDirty(false);
    };
  }, [onWorking, onDirty]);
  const availability = useQuery({
    queryKey: ["partner-business-prefill", identity],
    enabled: visible && Boolean(identity),
    queryFn: ({ signal }) => call<{ enabled: boolean }>(`${path}/business-prefill`, { signal }),
    retry: false,
    staleTime: 30_000,
  });

  const normalized = normalizeEin(ein);
  const baseline = useRef({ details: fromDraft(draft), ein: normalizeEin(draft.fields.business_ein ?? "") });
  const savedEin = normalizeEin(draft.fields.business_ein ?? "");
  const einChanged = (normalized ?? ein.trim()) !== (baseline.current.ein ?? "");
  const updatedFields: PartnerDraftFields = Object.fromEntries(businessFields.flatMap(({ key }) => {
    const value = details[key].trim();
    return value === baseline.current.details[key] ? [] : [[key, value || null]];
  }));
  const dirty = einChanged || Object.keys(updatedFields).length > 0;
  const latest = fromDraft(draft);
  const conflictingEdit = einChanged && savedEin !== baseline.current.ein && savedEin !== normalized ||
    businessFields.some(({ key }) => key in updatedFields &&
      latest[key] !== baseline.current.details[key] && latest[key] !== details[key].trim());
  const busy = disabled || Boolean(operation);
  const canLookup = availability.data?.enabled === true;
  const candidates = suggestedDetails(result);
  const availableSuggestions = businessFields.filter(({ key }) => candidates[key] && candidates[key] !== details[key].trim());

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  function updateEin(value: string) {
    setEin(value);
    setSourceConfirmed(false);
    setLookupAuthorized(false);
    setResult(null);
    setSelection([]);
    setApplied(false);
    setError("");
  }

  async function lookup() {
    if (!normalized || !canLookup || !sourceConfirmed || !lookupAuthorized || busy || latch.current) return;
    latch.current = true;
    setOperation("lookup");
    onWorking(true);
    setError("");
    setApplied(false);
    setResult(null);
    setSelection([]);
    try {
      const response = await call<PrefillResult>(`${path}/business-prefill`, {
        method: "POST",
        body: JSON.stringify({ ein: normalized, expected_revision: draft.revision, authorized: true }),
      });
      if (!mounted.current) return;
      const values = suggestedDetails(response);
      setResult(response);
      setSelection(businessFields.flatMap(({ key }) => values[key] && !details[key].trim() ? [key] : []));
    } catch (cause) {
      if (mounted.current && !isPartnerAbort(cause)) setError("Business lookup could not be completed. You can continue with your own details.");
    } finally {
      if (mounted.current) {
        latch.current = false;
        setOperation(null);
        onWorking(false);
      }
    }
  }

  function applyDetails() {
    setDetails(current => {
      const next = { ...current };
      for (const key of selection) {
        if (candidates[key]) next[key] = candidates[key];
      }
      return next;
    });
    setSelection([]);
    setApplied(true);
  }

  async function continueToDocuments(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || latch.current) return;
    if (ein.trim() && !normalized) {
      setError("Enter a nine-digit business EIN, or leave the field blank.");
      return;
    }
    if (normalized && einChanged && !sourceConfirmed) {
      setError("Confirm where the business EIN came from before saving it.");
      return;
    }
    if (conflictingEdit) {
      setError("This draft’s business details changed while you were editing. Reload the saved details before applying your changes.");
      return;
    }
    if (!dirty) {
      onContinue();
      return;
    }
    latch.current = true;
    setOperation("save");
    onWorking(true);
    setError("");
    try {
      const result = await call<PartnerApplicationDraft>(path, {
        method: "PATCH",
        body: JSON.stringify({
          expected_revision: draft.revision,
          fields: { ...updatedFields, ...(einChanged ? { business_ein: normalized ?? null } : {}) },
          ...(einChanged && normalized ? { business_ein_confirmed: true } : {}),
        }),
      });
      if (!mounted.current) return;
      await onChanged(result);
      if (!mounted.current) return;
      baseline.current = { details: fromDraft(result), ein: normalizeEin(result.fields.business_ein ?? "") };
      setDetails(baseline.current.details);
      setEin(result.fields.business_ein ?? "");
      setResult(null);
      setSelection([]);
      setApplied(false);
      onContinue();
    } catch (cause) {
      if (mounted.current && !isPartnerAbort(cause)) setError(partnerError(cause));
    } finally {
      if (mounted.current) {
        latch.current = false;
        setOperation(null);
        onWorking(false);
      }
    }
  }

  return (
    <form className={styles.stack} onSubmit={continueToDocuments} data-private="true">
      <section className={styles.panel}>
        <h2>Find the business by EIN</h2>
        <p className={styles.note}>Enter the business EIN to look up its name and address, or enter the details below.</p>
        <div className={styles.einActions}>
          <Field label="Business EIN">
            <Input aria-label="Business EIN" value={ein} placeholder="00-0000000" maxLength={10}
              inputMode="numeric" autoComplete="off" disabled={busy} onChange={event => updateEin(event.target.value)} />
          </Field>
          {canLookup ? (
            <Btn type="button" variant="pri" disabled={busy || !normalized || !sourceConfirmed || !lookupAuthorized}
              aria-busy={operation === "lookup"} onClick={() => void lookup()}>{operation === "lookup" ? "Finding business…" : "Find business"}</Btn>
          ) : null}
        </div>
        {normalized && (canLookup || einChanged) ? (
          <div className={styles.checks}>
            <label><input type="checkbox" checked={sourceConfirmed} disabled={busy}
              onChange={event => setSourceConfirmed(event.target.checked)} /> I confirmed this business EIN from the business or an independently authorized source.</label>
            {canLookup ? (
              <label><input type="checkbox" checked={lookupAuthorized} disabled={busy}
                onChange={event => setLookupAuthorized(event.target.checked)} /> I have permission to send this business EIN to Middesk.</label>
            ) : null}
          </div>
        ) : null}
        {!canLookup && (availability.isError || availability.data?.enabled === false)
          ? <p className={styles.note}>Business lookup is currently unavailable. You can enter the details below.</p> : null}
        {result?.status === "no_match" ? <Callout>No business matched this EIN. Check the number or continue with your own details.</Callout> : null}
        {result?.status === "unavailable" ? <Callout>Business lookup is unavailable. You can enter the details below.</Callout> : null}
        {error ? <Callout tone="bad">{error}</Callout> : null}
        {conflictingEdit ? (
          <div className={styles.actions}><Btn type="button" disabled={busy} onClick={() => {
            baseline.current = { details: latest, ein: savedEin };
            setDetails(latest);
            updateEin(draft.fields.business_ein ?? "");
          }}>Reload saved business details</Btn></div>
        ) : null}
      </section>
      {result?.status === "matched" && result.suggestions ? (
        <section className={styles.panel} aria-label="Middesk suggestions">
          <h2>Review the Middesk match</h2>
          {availableSuggestions.length ? <p className={styles.note}>Choose the details you want to use. Existing answers stay in place unless you select a replacement.</p> : null}
          <div className={styles.checks}>
            {availableSuggestions.map(({ key, label }) => (
              <label key={key}>
                <input type="checkbox" checked={selection.includes(key)} disabled={busy}
                  aria-label={`Use suggested ${label.toLowerCase()}`}
                  onChange={event => setSelection(current => event.target.checked ? [...current, key] : current.filter(item => item !== key))} />
                <span><strong>{label}</strong> {candidates[key]}{details[key] ? <small className={styles.currentAnswer}>Current value: {details[key]}</small> : null}</span>
              </label>
            ))}
          </div>
          {result.suggestions.industry ? <p className={styles.note}>Reported industry: {result.suggestions.industry.description}{result.suggestions.industry.naics ? ` · NAICS ${result.suggestions.industry.naics}` : ""}</p> : null}
          {applied ? <p className={styles.note} role="status">Selected details filled in below.</p>
            : !availableSuggestions.length ? <p className={styles.note}>The matching business name and address are already filled in.</p> : null}
          {availableSuggestions.length ? <div className={styles.actions}><Btn type="button" disabled={busy || !selection.some(key => availableSuggestions.some(item => item.key === key))} onClick={applyDetails}>Use selected details</Btn></div> : null}
        </section>
      ) : null}
      <section className={styles.panel}>
        <h2>Business details</h2>
        <fieldset className={styles.fields} disabled={busy}>
          <div className={styles.grid}>
            {businessFields.map(({ key, label, max }) => (
              <Field key={key} label={label}>
                {key === "business_state" ? (
                  <Select aria-label={label} value={details[key]} onChange={event => setDetails(current => ({ ...current, [key]: event.target.value }))}>
                    <option value="">Select state</option>
                    {BUSINESS_STATES.map(state => <option key={state.code} value={state.code}>{state.name}</option>)}
                  </Select>
                ) : (
                  <Input aria-label={label} value={details[key]} maxLength={max} autoComplete="off"
                    onChange={event => setDetails(current => ({ ...current, [key]: event.target.value }))} />
                )}
              </Field>
            ))}
          </div>
        </fieldset>
        <div className={styles.actions}><Btn type="submit" variant="pri" disabled={busy} aria-busy={operation === "save"}>{operation === "save" ? "Saving business details…" : continueLabel}</Btn></div>
      </section>
    </form>
  );
}
