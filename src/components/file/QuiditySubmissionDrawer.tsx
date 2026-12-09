"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Btn, Callout, Input, Select, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import {
  buildQuidityApplication, emptyQuidityOwner, hydrateQuidityDraft, latestQuidityBirthDate,
  QUIDITY_BALANCES, QUIDITY_ENTITIES, QUIDITY_PURPOSES, quidityStatusLabel, validateQuidityDraft,
  type QuidityAddress, type QuidityDraft, type QuidityOwner, type QuidityState,
} from "@/lib/quiditySubmission";
import styles from "./QuiditySubmissionDrawer.module.css";

export function QuiditySubmissionDrawer({ profileId, onClose, onSubmitted }: {
  profileId: string; onClose: () => void; onSubmitted?: () => void;
}) {
  const identity = useCurrentUser();
  const allowed = identity.data?.role === Role.SUPER_ADMIN || identity.data?.role === Role.LOAN_EXEC;
  if (!identity.authReady || !allowed) return null;
  return <ScopedQuiditySubmissionDrawer key={`${identity.authScope}:${profileId}`} profileId={profileId} onClose={onClose} onSubmitted={onSubmitted} />;
}

function ScopedQuiditySubmissionDrawer({ profileId, onClose, onSubmitted }: {
  profileId: string; onClose: () => void; onSubmitted?: () => void;
}) {
  const call = useAuthedApi();
  const formId = useId();
  const [state, setState] = useState<QuidityState | null>(null);
  const [draft, setDraft] = useState<QuidityDraft | null>(null);
  const [consent, setConsent] = useState(false);
  const [editingCorrection, setEditingCorrection] = useState(false);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [denied, setDenied] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const saveLock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const hasDraft = useRef(false);
  const active = useRef(true);
  const path = `/application-profiles/${profileId}/quidity`;
  const submission = state?.submission;
  const editing = Boolean(state && (!submission || editingCorrection));
  const canCorrect = Boolean(submission?.can_correct);
  const canRetry = Boolean(submission?.can_retry);
  const canSend = Boolean(state?.configured && draft && !saving && !loading && !uncertain && !denied);
  const waiting = submission?.status === "queued" || submission?.status === "sending" || submission?.status === "retry_pending";

  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void call<QuidityState>(path, { signal: controller.signal }).then(next => {
      if (controller.signal.aborted || !active.current) return;
      setState(next); setError(""); setUncertain(false);
      if (!hasDraft.current) { setDraft(hydrateQuidityDraft(next.draft)); hasDraft.current = true; }
    }).catch(reason => {
      if (controller.signal.aborted || !active.current) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
        setDenied(true); setDraft(null); setState(null); setConsent(false);
        setError("Quidity submission is unavailable for this file or your current permissions.");
      } else setError("Could not load Quidity submission status. Refresh status to try again.");
    }).finally(() => { if (!controller.signal.aborted && active.current) setLoading(false); });
    return () => controller.abort();
  }, [call, path, refresh]);
  useEffect(() => {
    if (!waiting || editingCorrection || saving || denied) return;
    const timer = window.setTimeout(() => setRefresh(value => value + 1), 7000);
    return () => window.clearTimeout(timer);
  }, [waiting, refresh, submission?.status, editingCorrection, saving, denied]);

  function close() { if (!saveLock.current) onClose(); }
  function accept(next: QuidityState) {
    setState(next); setDraft(hydrateQuidityDraft(next.draft)); setConsent(false); setEditingCorrection(false);
    setValidation([]); setUncertain(false); onSubmitted?.();
  }
  async function send(retry: boolean) {
    if (saveLock.current || !canSend || !state) return;
    if (!retry && (!draft || !consent)) { setValidation(["Confirm that the applicant authorized this Quidity submission."]); return; }
    const errors = retry || !draft ? [] : validateQuidityDraft(draft);
    setValidation(errors);
    if (errors.length) return;
    saveLock.current = true; setSaving(true); setError("");
    const controller = new AbortController(); request.current = controller;
    try {
      const next = await call<QuidityState>(path, {
        method: "POST", signal: controller.signal,
        body: JSON.stringify(retry ? {} : { application: buildQuidityApplication(draft!), consent: true }),
      });
      if (active.current && !controller.signal.aborted) accept(next);
    } catch (reason) {
      if (!active.current || controller.signal.aborted) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
        setDenied(true); setDraft(null); setState(null); setConsent(false);
        setError("Quidity submission is unavailable for this file or your current permissions.");
      } else {
        setError(reason instanceof ApiError && [409, 422].includes(reason.status) ? reason.message : "The submission result could not be confirmed. Refresh status before trying again.");
        setUncertain(true);
      }
    } finally {
      if (active.current && !controller.signal.aborted) { saveLock.current = false; setSaving(false); }
    }
  }
  function submit(event: FormEvent) { event.preventDefault(); void send(false); }
  function beginCorrection() {
    if (!state || saving) return;
    setDraft(hydrateQuidityDraft(state.draft)); setEditingCorrection(true); setConsent(false); setValidation([]); setError("");
  }

  return <Drawer open onClose={close} closeOnBackdrop={!saving} title="Submit to Quidity" ariaLabel="Submit application to Quidity"
    sub="Two Year Term Loan · $5,001–$250,000" width="lg"
    headerActions={<Btn disabled={saving || loading || denied} onClick={() => setRefresh(value => value + 1)}>{loading ? "Refreshing…" : "Refresh status"}</Btn>}
    footer={<div className={styles.footer}><Btn disabled={saving} onClick={close}>Close</Btn><span className="sp" />
      {editingCorrection ? <Btn disabled={saving} onClick={() => { setEditingCorrection(false); setDraft(hydrateQuidityDraft(state?.draft)); setConsent(false); setValidation([]); }}>Cancel correction</Btn> : null}
      {editing && !denied ? <Btn variant="pri" type="submit" form={formId} disabled={!canSend || !consent}>{saving ? "Submitting…" : editingCorrection ? "Submit corrected application" : "Submit to Quidity"}</Btn> : null}
      {!editing && canRetry && !denied ? <Btn variant="pri" disabled={!canSend} onClick={() => void send(true)}>{saving ? "Retrying…" : "Retry Quidity submission"}</Btn> : null}
    </div>}>
    <div className={styles.body} data-private="true">
      {loading && !state ? <p role="status">Loading application and Quidity status…</p> : null}
      {error ? <Callout tone="bad"><span role="alert">{error}</span></Callout> : null}
      {state ? <>
        <p className={styles.environment}><strong>{state.environment === "sandbox" ? "Sandbox" : "Live"}</strong>
          {state.environment === "sandbox" ? " · Test applications stay in Quidity’s sandbox." : " · This submits to Quidity’s live portal."}</p>
        {!state.configured ? <Callout tone="warn">Quidity is not configured for this environment. An administrator must configure the server connection before submission.</Callout> : null}
        {submission ? <section className={styles.status} aria-label="Quidity submission status" aria-live="polite">
          <h3>{quidityStatusLabel(submission.status)}</h3>
          <dl>
            {submission.reference_id ? <><dt>Quidity reference</dt><dd>{submission.reference_id}</dd></> : null}
            {submission.provider_status ? <><dt>Portal status</dt><dd>{submission.provider_status.replace(/_/g, " ")}</dd></> : null}
            {submission.request_id ? <><dt>Request reference</dt><dd>{submission.request_id}</dd></> : null}
            <dt>Attempts</dt><dd>{submission.attempts}</dd>
          </dl>
          {submission.error ? <p role="status">{submission.error}</p> : null}
          {waiting ? <p>The internal file is saved. Delivery status updates here; retries use the same application reference.</p> : null}
          {submission.status === "submitted" ? <p>Quidity received the application. Their team reviews the file before sending it to underwriting.</p> : null}
          {submission.missing_required?.length ? <div><strong>Required for review</strong><ul>{submission.missing_required.map(item => <li key={item}>{item}</li>)}</ul></div> : null}
          {submission.recommended?.length ? <div><strong>Supporting documents</strong><ul>{submission.recommended.map(item => <li key={item}>{item}</li>)}</ul></div> : null}
          {canCorrect && !editingCorrection ? <Btn disabled={saving || loading} onClick={beginCorrection}>Correct application details</Btn> : null}
        </section> : null}
        {editing && draft ? <form id={formId} onSubmit={submit} className={styles.form} autoComplete="off">
          <p>Review the business and owner details before submitting. The application will be linked to this internal file.</p>
          {state.missing_fields?.length && !editingCorrection ? <p className="sub">Complete the required fields below. Existing file information has been filled in where available.</p> : null}
          <fieldset disabled={saving || denied}><legend>Business</legend><div className={styles.grid}>
            <Text label="Legal business name" value={draft.business.legal_name} maxLength={50} onValue={value => setDraft({ ...draft, business: { ...draft.business, legal_name: value } })} />
            <Text label="DBA (optional)" value={draft.business.dba_name} maxLength={50} required={false} onValue={value => setDraft({ ...draft, business: { ...draft.business, dba_name: value } })} />
            <Text label="Business EIN" value={draft.business.tax_id} inputMode="numeric" maxLength={10} placeholder="12-3456789" onValue={value => setDraft({ ...draft, business: { ...draft.business, tax_id: value } })} />
            <Choice label="Business entity type" value={draft.business.entity_type} options={QUIDITY_ENTITIES} onValue={value => setDraft({ ...draft, business: { ...draft.business, entity_type: value } })} />
            <Text label="Business phone" type="tel" value={draft.business.phone} maxLength={32} onValue={value => setDraft({ ...draft, business: { ...draft.business, phone: value } })} />
            <Text label="Business email" type="email" value={draft.business.email} maxLength={120} onValue={value => setDraft({ ...draft, business: { ...draft.business, email: value } })} />
            <Text label="Business start month (optional)" type="number" min={1} max={12} step={1} required={false} value={draft.business.start_month} onValue={value => setDraft({ ...draft, business: { ...draft.business, start_month: value } })} />
            <Text label="Business start year (optional)" type="number" min={1800} max={new Date().getFullYear()} step={1} required={false} value={draft.business.start_year} onValue={value => setDraft({ ...draft, business: { ...draft.business, start_year: value } })} />
          </div><AddressFields label="Business address" value={draft.business.address} onChange={value => setDraft({ ...draft, business: { ...draft.business, address: value } })} /></fieldset>
          <fieldset disabled={saving || denied}><legend>Application contact</legend><div className={styles.grid}>
            <Text label="Contact first name" value={draft.contact.first_name} maxLength={40} pattern="[A-Za-z][A-Za-z '\-]*" onValue={value => setDraft({ ...draft, contact: { ...draft.contact, first_name: value } })} />
            <Text label="Contact last name" value={draft.contact.last_name} maxLength={80} pattern="[A-Za-z][A-Za-z '\-]*" onValue={value => setDraft({ ...draft, contact: { ...draft.contact, last_name: value } })} />
            <Text label="Contact phone" type="tel" value={draft.contact.phone} maxLength={32} onValue={value => setDraft({ ...draft, contact: { ...draft.contact, phone: value } })} />
          </div></fieldset>
          <fieldset disabled={saving || denied}><legend>Loan request</legend><div className={styles.grid}>
            <Text label="Requested amount ($)" type="number" min={5001} max={250000} step="0.01" value={draft.loan.amount_requested} onValue={value => setDraft({ ...draft, loan: { ...draft.loan, amount_requested: value } })} />
            <Text label="Annual business revenue ($)" type="number" min={10000} max={50000000} step="0.01" value={draft.loan.annual_revenue} onValue={value => setDraft({ ...draft, loan: { ...draft.loan, annual_revenue: value } })} />
            <Choice label="Use of funds" value={draft.loan.purpose} options={QUIDITY_PURPOSES} onValue={value => setDraft({ ...draft, loan: { ...draft.loan, purpose: value } })} />
            <Choice label="Average daily bank balance (optional)" value={draft.loan.average_daily_balance} options={QUIDITY_BALANCES} required={false} onValue={value => setDraft({ ...draft, loan: { ...draft.loan, average_daily_balance: value } })} />
            <label className={styles.full}><span className="lbl">Comments (optional)</span><Textarea rows={3} maxLength={1000} value={draft.loan.comments} onChange={event => setDraft({ ...draft, loan: { ...draft.loan, comments: event.target.value } })} /></label>
          </div></fieldset>
          <fieldset disabled={saving || denied}><legend>Business owners</legend>
            <p className="sub">Include one to three owners with combined ownership of 50%–100%. EIN and SSNs must be entered for each new or corrected submission.</p>
            {draft.owners.map((owner, index) => <OwnerFields key={index} owner={owner} index={index} canRemove={draft.owners.length > 1}
              onRemove={() => setDraft({ ...draft, owners: draft.owners.filter((_, i) => i !== index) })}
              onChange={value => setDraft({ ...draft, owners: draft.owners.map((existing, i) => i === index ? value : existing) })} />)}
            <div className={styles.ownerFooter}><span>Combined ownership: {draft.owners.reduce((total, owner) => total + (Number(owner.ownership_percentage) || 0), 0)}%</span>
              {draft.owners.length < 3 ? <Btn onClick={() => setDraft({ ...draft, owners: [...draft.owners, emptyQuidityOwner()] })}>Add owner</Btn> : null}</div>
          </fieldset>
          <label className={styles.consent}><input type="checkbox" required checked={consent} disabled={saving} onChange={event => setConsent(event.target.checked)} /><span>I authorize Qualified Commercial to submit this application and the business and owners' information, including business EIN, Social Security numbers, dates of birth and home addresses, to Quidity Direct for a two-year term loan review. I confirm that I am authorized to provide this information for each owner. Submission is not a loan approval.</span></label>
          <p className="sub">Quidity may need the last three months of business bank statements, owner driver’s licenses and a voided business check before underwriting.</p>
          {validation.length ? <Callout tone="bad"><div role="alert"><strong>Check these fields</strong><ul>{validation.map(item => <li key={item}>{item}</li>)}</ul></div></Callout> : null}
        </form> : null}
      </> : null}
    </div>
  </Drawer>;
}

function Text({ label, value, onValue, required = true, ...props }: {
  label: string; value: string; onValue: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <label className={styles.field}><span className="lbl">{label}</span><Input {...props} required={required} value={value} onChange={event => onValue(event.target.value)} /></label>;
}
function Choice({ label, value, onValue, options, required = true }: {
  label: string; value: string; onValue: (value: string) => void; options: readonly (readonly [string, string])[]; required?: boolean;
}) {
  return <label className={styles.field}><span className="lbl">{label}</span><Select required={required} value={value} onChange={event => onValue(event.target.value)}><option value="">{required ? "Select…" : "Not provided"}</option>{options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</Select></label>;
}
function AddressFields({ label, value, onChange }: { label: string; value: QuidityAddress; onChange: (value: QuidityAddress) => void }) {
  return <div className={styles.address}><h4>{label}</h4><div className={styles.grid}>
    <Text label={label + " · street"} value={value.line1} maxLength={100} onValue={line1 => onChange({ ...value, line1 })} />
    <Text label={label + " · suite / unit (optional)"} value={value.line2} required={false} maxLength={100} onValue={line2 => onChange({ ...value, line2 })} />
    <Text label={label + " · city"} value={value.city} maxLength={60} onValue={city => onChange({ ...value, city })} />
    <Text label={label + " · state"} value={value.state} minLength={2} maxLength={2} pattern="[A-Za-z]{2}" placeholder="NJ" onValue={state => onChange({ ...value, state: state.toUpperCase() })} />
    <Text label={label + " · ZIP"} value={value.zip} maxLength={10} pattern="[0-9]{5}(-[0-9]{4})?" inputMode="numeric" onValue={zip => onChange({ ...value, zip })} />
  </div></div>;
}
function OwnerFields({ owner, index, canRemove, onRemove, onChange }: {
  owner: QuidityOwner; index: number; canRemove: boolean; onRemove: () => void; onChange: (owner: QuidityOwner) => void;
}) {
  const label = `Owner ${index + 1}`;
  return <section className={styles.owner} aria-label={label}>
    <div className={styles.ownerHeading}><h4>{label}</h4>{canRemove ? <Btn size="sm" aria-label={`Remove ${label.toLowerCase()}`} onClick={onRemove}>Remove owner</Btn> : null}</div>
    <div className={styles.grid}>
      <Text label={label + " · first name"} value={owner.first_name} maxLength={40} onValue={first_name => onChange({ ...owner, first_name })} />
      <Text label={label + " · last name"} value={owner.last_name} maxLength={80} onValue={last_name => onChange({ ...owner, last_name })} />
      <Text label={label + " · ownership (%)"} type="number" min="0.01" max={100} step="0.01" value={owner.ownership_percentage} onValue={ownership_percentage => onChange({ ...owner, ownership_percentage })} />
      <Text label={label + " · date of birth"} type="date" min="1900-01-01" max={latestQuidityBirthDate()} value={owner.date_of_birth} onValue={date_of_birth => onChange({ ...owner, date_of_birth })} />
      <Text label={label + " · SSN"} type="password" inputMode="numeric" autoComplete="new-password" maxLength={11} value={owner.ssn} onValue={ssn => onChange({ ...owner, ssn })} />
      <Text label={label + " · personal email"} type="email" maxLength={120} value={owner.email} onValue={email => onChange({ ...owner, email })} />
      <Text label={label + " · phone"} type="tel" maxLength={32} value={owner.phone} onValue={phone => onChange({ ...owner, phone })} />
    </div>
    <AddressFields label={label + " home address"} value={owner.home_address} onChange={home_address => onChange({ ...owner, home_address })} />
  </section>;
}
