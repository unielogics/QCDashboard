"use client";

import { Fragment, useCallback, useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Btn, Callout, Input, Select, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import {
  buildQuidityApplication, hydrateQuidityDraft, mergeQuidityPrefill, quidityChangedPaths, quidityFieldLabel, quidityVendorBlockers, quidityOwnerRefreshConflict, quidityOwnerListChanged,
  QUIDITY_BALANCES, QUIDITY_ENTITIES, QUIDITY_PURPOSES, quidityStatusLabel, validateQuidityDraft,
  type QuidityDraft, type QuidityState, type QuidityInternalEditTarget,
} from "@/lib/quiditySubmission";
import { usePublishQuidityStatus } from "./QuidityStatusBadge";
import { QuidityDeliveryLog } from "./QuidityDeliveryLog";
import { QuidityStatusDetails } from "./QuidityStatusDetails";
import { QuidityApplicationReceipt } from "./QuidityApplicationReceipt";
import { QuidityDocumentsPanel, type QuidityDocumentsControls } from "./QuidityDocumentsPanel";
import { quidityDocumentPending, quidityDocumentTransferPending } from "@/lib/quidityDocuments";
import { QuidityAddressFields } from "./QuidityAddressFields";
import { QuidityOwnersTable } from "./QuidityOwnersTable";
import { UltraFlexCaseReview } from "./UltraFlexCaseReview";
import styles from "./QuiditySubmissionDrawer.module.css";

export function QuiditySubmissionDrawer({ profileId, intakeId, onClose, onSubmitted, onEditInternal, canEditInternalContact = false }: {
  profileId: string; intakeId?: string; onClose: () => void; onSubmitted?: () => void; onEditInternal?: (target: QuidityInternalEditTarget) => void; canEditInternalContact?: boolean;
}) {
  const identity = useCurrentUser();
  const allowed = identity.data?.role === Role.SUPER_ADMIN || identity.data?.role === Role.LOAN_EXEC;
  if (!identity.authReady || !allowed) return null;
  return <ScopedQuiditySubmissionDrawer key={`${identity.authScope}:${identity.data?.role}:${profileId}`} profileId={profileId} intakeId={intakeId} onClose={onClose} onSubmitted={onSubmitted} onEditInternal={onEditInternal} canEditInternalContact={canEditInternalContact} />;
}

function ScopedQuiditySubmissionDrawer({ profileId, intakeId, onClose, onSubmitted, onEditInternal, canEditInternalContact = false }: {
  profileId: string; intakeId?: string; onClose: () => void; onSubmitted?: () => void; onEditInternal?: (target: QuidityInternalEditTarget) => void; canEditInternalContact?: boolean;
}) {
  const call = useAuthedApi();
  const publishStatus = usePublishQuidityStatus(profileId);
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
  const [documentsBusy, setDocumentsBusy] = useState(false);
  const [handoffTarget, setHandoffTarget] = useState<QuidityInternalEditTarget | null>(null);
  const [reconciliation, setReconciliation] = useState(0);
  const documentsControls = useRef<QuidityDocumentsControls | null>(null);
  const documentsBusyRef = useRef(false);
  const readRequest = useRef<AbortController | null>(null);
  const readSequence = useRef(0);
  const saveLock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const dirtyPaths = useRef(new Set<string>());
  const prefillBaseline = useRef<QuidityDraft | null>(null);
  const latestPrefill = useRef<QuidityDraft | null>(null);
  const [ownershipConflict, setOwnershipConflict] = useState(false);
  const active = useRef(true);
  const path = `/application-profiles/${profileId}/quidity`;
  const submission = state?.submission;
  const editing = Boolean(state && (!submission || editingCorrection));
  const canCorrect = Boolean(submission?.can_correct);
  const canRetry = Boolean(submission?.can_retry);
  const canSend = Boolean(state?.configured && draft && !saving && !documentsBusy && !loading && !uncertain && !denied && !ownershipConflict);
  const documentsWaiting = Boolean(state?.documents && (state.documents.items.some(quidityDocumentPending) || state.documents.history.some(quidityDocumentTransferPending)));
  const waiting = submission?.status === "queued" || submission?.status === "sending" || submission?.status === "retry_pending";

  const stopRead = useCallback(() => { readSequence.current += 1; readRequest.current?.abort(); setLoading(false); }, []);
  const documentBusyChanged = useCallback((busy: boolean) => { documentsBusyRef.current = busy; setDocumentsBusy(busy); if (busy) stopRead(); }, [stopRead]);
  const mergeState = useCallback((next: QuidityState) => {
    setState(next); publishStatus(next.status_summary); setError(""); setUncertain(false);
    const incoming = hydrateQuidityDraft(next.draft);
    const baseline = prefillBaseline.current;
    if (baseline && quidityOwnerListChanged(baseline, incoming)) setConsent(false);
    if (baseline && quidityOwnerRefreshConflict(baseline, incoming, dirtyPaths.current)) { dirtyPaths.current.add("owners"); setConsent(false); setOwnershipConflict(true); }
    latestPrefill.current = incoming;
    // Keep conflicting source values visible for review instead of silently changing an address.
    const preserved = new Set([...dirtyPaths.current, ...(next.conflicts ?? []).map(conflict => conflict.field)]);
    setDraft(current => current ? mergeQuidityPrefill(current, incoming, preserved, baseline ?? current) : incoming);
    prefillBaseline.current = incoming;
  }, [publishStatus]);
  const denyDocuments = useCallback(() => { publishStatus(null, true); setDenied(true); setDraft(null); setState(null); setConsent(false); setError("Quidity documents are unavailable for this file or your current permissions."); }, [publishStatus]);
  const documentStateChanged = useCallback((next: QuidityState) => {
    publishStatus(next.status_summary);
    // Document selection/delivery must never rewrite application amounts or source/address choices.
    setState(current => current ? { ...current, documents: next.documents, submission: next.submission,
      configured: next.configured, environment: next.environment, submitted_application: next.submitted_application, status_summary: next.status_summary, delivery_log: next.delivery_log } : next);
  }, [publishStatus]);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); readRequest.current?.abort(); }; }, []);
  useEffect(() => {
    const controller = new AbortController(); readRequest.current = controller;
    const sequence = ++readSequence.current; setLoading(true);
    void call<QuidityState>(path, { signal: controller.signal }).then(next => {
      if (controller.signal.aborted || !active.current || readSequence.current !== sequence) return;
      mergeState(next);
    }).catch(reason => {
      if (controller.signal.aborted || !active.current || readSequence.current !== sequence) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
        publishStatus(null, true); setDenied(true); setDraft(null); setState(null); setConsent(false);
        setError("Quidity submission is unavailable for this file or your current permissions.");
      } else setError("Could not load Quidity submission status. Refresh status to try again.");
    }).finally(() => { if (!controller.signal.aborted && active.current && readSequence.current === sequence) setLoading(false); });
    return () => controller.abort();
  }, [call, path, refresh, mergeState, publishStatus]);
  useEffect(() => {
    if (!(waiting || documentsWaiting) || editingCorrection || saving || loading || documentsBusy || denied) return;
    const timer = window.setTimeout(() => setRefresh(value => value + 1), 7000);
    return () => window.clearTimeout(timer);
  }, [waiting, documentsWaiting, refresh, submission?.status, editingCorrection, saving, loading, documentsBusy, denied]);
  async function refreshStatus() {
    if (saveLock.current || documentsBusyRef.current || denied) return;
    stopRead(); setLoading(true); setError("");
    const controller = new AbortController(); request.current = controller;
    try {
      const next = await call<QuidityState>(`${path}/refresh`, { method: "POST", signal: controller.signal, body: "{}" });
      if (!active.current || controller.signal.aborted) return;
      mergeState(next); setReconciliation(value => value + 1);
    } catch (reason) {
      if (!active.current || controller.signal.aborted) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) { publishStatus(null, true); setDenied(true); setDraft(null); setState(null); setConsent(false); }
      setError("Quidity status could not be refreshed. The last confirmed status and document choices are kept.");
    } finally { if (active.current && !controller.signal.aborted) setLoading(false); }
  }

  function editDraft(next: QuidityDraft) {
    if (!draft) return;
    for (const path of quidityChangedPaths(draft, next)) dirtyPaths.current.add(path);
    setDraft(next);
  }
  function sourceHint(path: string) {
    const edited = [...dirtyPaths.current].some(field => field === path || path.startsWith(field + "."));
    const source = state?.sources?.[path];
    if (/^owners\.\d+\.ssn$/.test(path) && !draft?.owners[Number(path.split(".")[1])]?.ssn_on_file && !draft?.owners[Number(path.split(".")[1])]?.ssn_ref) return null;
    return edited ? <small className={styles.source} aria-hidden="true">Edited for this submission</small>
      : source ? <small className={styles.source} aria-hidden="true">{source.kind === "secure_identifier" ? "Saved securely" : source.label}{source.requires_review ? " · review" : ""}</small> : null;
  }
  const remainingMissing = (state?.missing_fields ?? []).filter(path => {
    const value = path.split(".").reduce<unknown>((value, part) => value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined, draft);
    if (/^owners\.\d+\.ssn$/.test(path)) return !draft?.owners[Number(path.split(".")[1])]?.ssn_ref && !value;
    return value === undefined || value === null || value === "";
  });
  const vendorBlockers = draft ? quidityVendorBlockers(draft) : [];

  function close() { if (!saveLock.current && !documentsBusyRef.current) onClose(); }
  function accept(next: QuidityState) {
    publishStatus(next.status_summary);
    dirtyPaths.current.clear(); setOwnershipConflict(false); prefillBaseline.current = hydrateQuidityDraft(next.draft);
    setState(next); setDraft(hydrateQuidityDraft(next.draft)); setConsent(false); setEditingCorrection(false);
    setValidation([]); setUncertain(false); onSubmitted?.();
  }
  async function openInternalEditor(target: QuidityInternalEditTarget) {
    if (target === "contact" && !canEditInternalContact) return;
    if (!onEditInternal || !submission?.reference_id || submission.status !== "submitted" || saveLock.current || documentsBusyRef.current || loading || denied) return;
    setError(""); setHandoffTarget(target);
    try {
      // Selection-only save: leaving for a canonical editor never queues documents.
      if (state?.documents) {
        if (!documentsControls.current) throw new Error("The document choices are still loading.");
        await documentsControls.current.saveSelection();
      }
      if (active.current) onEditInternal(target);
    } catch { if (active.current) setError("The document selection could not be saved. Your choices are kept here; refresh and review them before opening the internal editor."); }
    finally { if (active.current) setHandoffTarget(null); }
  }
  async function send(retry: boolean) {
    if (saveLock.current || !canSend || !state) return;
    if (!retry && (!draft || !consent)) { setValidation(["Confirm that the applicant authorized this Quidity submission."]); return; }
    const errors = retry || !draft ? [] : validateQuidityDraft(draft);
    setValidation(errors);
    if (errors.length) return;
    saveLock.current = true; stopRead(); setSaving(true); setError("");
    const controller = new AbortController(); request.current = controller;
    try {
      // Persist even unchanged defaults or an empty list before binding initial files.
      const selectionState = await documentsControls.current?.saveSelection();
      if (selectionState?.submission?.reference_id && !state.submission?.reference_id) {
        setError("This application already has a Quidity reference. Use its document controls to continue."); return;
      }
      const next = await call<QuidityState>(path, {
        method: "POST", signal: controller.signal,
        body: JSON.stringify(retry ? {} : { application: buildQuidityApplication(draft!), consent: true }),
      });
      if (active.current && !controller.signal.aborted) accept(next);
    } catch (reason) {
      if (!active.current || controller.signal.aborted) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
        publishStatus(null, true); setDenied(true); setDraft(null); setState(null); setConsent(false);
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
    dirtyPaths.current.clear(); setOwnershipConflict(false); setDraft(hydrateQuidityDraft(state.draft)); setEditingCorrection(true); setConsent(false); setValidation([]); setError("");
  }

  return <Drawer open onClose={close} closeOnBackdrop={!saving && !documentsBusy} title="Submit to Quidity" ariaLabel="Submit application to Quidity"
    sub="Two Year Term Loan · $5,001–$250,000" width="lg"
    headerActions={<Btn disabled={saving || documentsBusy || loading || denied} onClick={() => void refreshStatus()}>{loading ? "Refreshing…" : "Refresh status"}</Btn>}
    footer={<div className={styles.footer}><Btn disabled={saving || documentsBusy} onClick={close}>Close</Btn><span className="sp" />
      {editingCorrection ? <Btn disabled={saving} onClick={() => { dirtyPaths.current.clear(); setOwnershipConflict(false); setEditingCorrection(false); setDraft(hydrateQuidityDraft(state?.draft)); setConsent(false); setValidation([]); }}>Cancel correction</Btn> : null}
      {editing && !denied ? <Btn variant="pri" type="submit" form={formId} disabled={!canSend || !consent}>{saving ? "Submitting…" : vendorBlockers.length ? "Save application" : editingCorrection ? "Save and submit to Quidity" : "Submit to Quidity"}</Btn> : null}
      {!editing && canRetry && !denied ? <Btn variant="pri" disabled={!canSend} onClick={() => void send(true)}>{saving ? "Retrying…" : "Retry Quidity submission"}</Btn> : null}
    </div>}>
    <div className={styles.body} data-private="true">
      <UltraFlexCaseReview profileId={profileId} disabled={saving || documentsBusy} onUpdated={() => { setRefresh(value => value + 1); onSubmitted?.(); }} />
      {loading && !state ? <p role="status">Loading application and Quidity status…</p> : null}
      {error ? <Callout tone="bad"><span role="alert">{error}</span></Callout> : null}
      {state ? <>
        <p className={styles.environment}><strong>{state.environment === "sandbox" ? "Sandbox" : "Live"}</strong>
          {state.environment === "sandbox" ? " · Metadata-only validation. Receipt confirmations do not mean files have been reviewed or that a live human underwriting review has started." : " · Selected information and documents go to Quidity’s live portal."}</p>
        {!state.configured ? <Callout tone="warn">Quidity is not configured for this environment. An administrator must configure the server connection before submission.</Callout> : null}
        {!submission && state.status_summary && <QuidityStatusDetails summary={state.status_summary} />}
        {submission ? <section className={`${styles.status}${state.documents ? ` ${styles.compactStatus}` : ""}`} aria-label="Quidity submission status" aria-live="polite">
          {state.status_summary && <QuidityStatusDetails summary={state.status_summary} />}
          <div className={styles.receiptHeading}><h3>{state.status_summary ? "Application record" : quidityStatusLabel(submission.status)}</h3>{submission.reference_id && <strong>{submission.reference_id}</strong>}</div>
          {submission.provider_status && <p className="sub">Quidity status: {submission.provider_status.replace(/_/g, " ")}</p>}
          {submission.error ? <p role="status">{submission.error}</p> : null}
          {waiting ? <p>The internal file is saved. Delivery status updates here; retries use the same application reference.</p> : null}
          {submission.status === "pending_completion" ? <p>The application is saved in the internal file. Complete the remaining identity information before Quidity receives it.</p> : null}
          {submission.status === "submitted" && !state.documents ? <p>{state.environment === "sandbox" ? "The sandbox received application metadata. Supporting file receipts are separate." : "Quidity received the application."}</p> : null}
          <details><summary>Quidity checklist and request details</summary><dl>
            {submission.reference_id && <><dt>Quidity reference</dt><dd>{submission.reference_id}</dd></>}
            {submission.request_id && <><dt>Request reference</dt><dd>{submission.request_id}</dd></>}
            <dt>Attempts</dt><dd>{submission.attempts}</dd>
          </dl>
          {submission.missing_required?.length ? <div><strong>Required for review</strong><ul>{submission.missing_required.map(item => <li key={item}>{item}</li>)}</ul></div> : null}
          {submission.recommended?.length ? <div><strong>Provider checklist</strong><ul>{submission.recommended.map(item => <li key={item}>{item}</li>)}</ul></div> : null}
          </details>
          {canCorrect && !editingCorrection ? <Btn disabled={saving || loading || documentsBusy} onClick={beginCorrection}>{submission.status === "pending_completion" ? "Complete application" : "Correct application details"}</Btn> : null}
        </section> : null}
        {submission?.status === "submitted" && submission.reference_id && <QuidityApplicationReceipt receipt={state.submitted_application?.reference_id === submission.reference_id && state.submitted_application.environment === state.environment ? state.submitted_application : null} />}
        {submission?.status === "submitted" && submission.reference_id && onEditInternal && <section className={styles.internalEditors} aria-label="Internal application editors" aria-busy={handoffTarget !== null}>
          <h4>Update internal information</h4><p>These editors change our internal file. Quidity’s API does not update an accepted application; the submitted snapshot stays unchanged.</p>
          <div className={styles.reviewActions}>{canEditInternalContact && <Btn disabled={saving || documentsBusy || loading || denied} onClick={() => void openInternalEditor("contact")}>{handoffTarget === "contact" ? "Saving choices…" : "Business/contact"}</Btn>}<Btn disabled={saving || documentsBusy || loading || denied} onClick={() => void openInternalEditor("owners")}>{handoffTarget === "owners" ? "Saving choices…" : "Owners & credit"}</Btn><Btn disabled={saving || documentsBusy || loading || denied} onClick={() => void openInternalEditor("file-details")}>{handoffTarget === "file-details" ? "Saving choices…" : "File details (EIN/funding)"}</Btn></div>
          <p className="sub">Your document choices are saved before opening an editor. This action does not send documents or submit another application.</p>
        </section>}
        {state.documents && <QuidityDocumentsPanel ref={documentsControls} profileId={profileId} intakeId={intakeId} documents={state.documents} environment={state.environment}
          referenceId={submission?.reference_id ?? null} disabled={saving || loading || denied || !state.configured} reconciliation={reconciliation}
          onState={documentStateChanged} onBusyChange={documentBusyChanged} onDenied={denyDocuments} onRefresh={() => { void refreshStatus(); }} />}
        <QuidityDeliveryLog profileId={profileId} initial={state.delivery_log} onDenied={denyDocuments} />
        {editing && draft ? <form id={formId} onSubmit={submit} className={styles.form} autoComplete="off">
          <p>Review the business and owner details before submitting. The application will be linked to this internal file.</p>
          <section className={styles.prefill} aria-label="Application information">
            <h4>Application information</h4>
            <p>Available application details and uploaded document information are filled in below. Confirm imported values before saving.</p>
            {Object.keys(state.sources ?? {}).length > 0 ? <details><summary>View information sources</summary><dl className={styles.sources}>{Object.entries(state.sources ?? {}).map(([field, source]) => <Fragment key={field}><dt>{quidityFieldLabel(field)}</dt><dd>{source.label}{source.requires_review ? " · review imported value" : ""}</dd></Fragment>)}</dl></details> : <p className="sub">No saved source values were found for the remaining fields.</p>}
            {remainingMissing.length ? <div><strong>Still needed</strong><ul>{remainingMissing.map(field => <li key={field}>{quidityFieldLabel(field)}</li>)}</ul></div> : null}
            {ownershipConflict ? <Callout tone="warn"><div role="alert"><strong>The saved ownership list changed while you were editing.</strong><p>Your edited ownership rows are preserved. Review the current application before continuing.</p><div className={styles.reviewActions}>
              <Btn onClick={() => { if (!draft || !latestPrefill.current) return; for (const field of [...dirtyPaths.current]) if (field === "owners" || field.startsWith("owners.") || field === "sole_twenty_percent_owner") dirtyPaths.current.delete(field); setDraft({ ...draft, owners: latestPrefill.current.owners, sole_twenty_percent_owner: latestPrefill.current.sole_twenty_percent_owner }); setOwnershipConflict(false); }}>Load current ownership</Btn>
              <Btn onClick={() => { dirtyPaths.current.add("owners"); setOwnershipConflict(false); }}>Keep edited ownership</Btn>
            </div></div></Callout> : null}
            {state.conflicts?.length ? <Callout tone="warn"><div role="status"><strong>Confirm conflicting information</strong><ul>{state.conflicts.map(conflict => <li key={conflict.field}>{quidityFieldLabel(conflict.field)}: {conflict.message}</li>)}</ul></div></Callout> : null}
          </section>

          <fieldset disabled={saving || denied}><legend>Business</legend><div className={styles.grid}>
            <Text label="Legal business name" hint={sourceHint("business.legal_name")} value={draft.business.legal_name} maxLength={50} onValue={value => editDraft({ ...draft, business: { ...draft.business, legal_name: value } })} />
            <Text label="DBA (optional)" hint={sourceHint("business.dba_name")} value={draft.business.dba_name} maxLength={50} required={false} onValue={value => editDraft({ ...draft, business: { ...draft.business, dba_name: value } })} />
            <Text label="Business EIN" hint={sourceHint("business.tax_id")} value={draft.business.tax_id} inputMode="numeric" maxLength={10} placeholder="12-3456789" onValue={value => editDraft({ ...draft, business: { ...draft.business, tax_id: value } })} />
            <Choice label="Business entity type" hint={sourceHint("business.entity_type")} value={draft.business.entity_type} options={QUIDITY_ENTITIES} onValue={value => editDraft({ ...draft, business: { ...draft.business, entity_type: value } })} />
            <Text label="Business phone" hint={sourceHint("business.phone")} type="tel" value={draft.business.phone} maxLength={32} onValue={value => editDraft({ ...draft, business: { ...draft.business, phone: value } })} />
            <Text label="Business email" hint={sourceHint("business.email")} type="email" value={draft.business.email} maxLength={120} onValue={value => editDraft({ ...draft, business: { ...draft.business, email: value } })} />
            <Text label="Business start month (optional)" hint={sourceHint("business.start_month")} type="number" min={1} max={12} step={1} required={false} value={draft.business.start_month} onValue={value => editDraft({ ...draft, business: { ...draft.business, start_month: value } })} />
            <Text label="Business start year (optional)" hint={sourceHint("business.start_year")} type="number" min={1800} max={new Date().getFullYear()} step={1} required={false} value={draft.business.start_year} onValue={value => editDraft({ ...draft, business: { ...draft.business, start_year: value } })} />
          </div><QuidityAddressFields disabled={saving || denied} label="Business address" value={draft.business.address} onChange={value => editDraft({ ...draft, business: { ...draft.business, address: value } })} /></fieldset>
          <fieldset disabled={saving || denied}><legend>Application contact</legend><div className={styles.grid}>
            <Text label="Contact first name" hint={sourceHint("contact.first_name")} value={draft.contact.first_name} maxLength={40} pattern="[A-Za-z][A-Za-z '\-]*" onValue={value => editDraft({ ...draft, contact: { ...draft.contact, first_name: value } })} />
            <Text label="Contact last name" hint={sourceHint("contact.last_name")} value={draft.contact.last_name} maxLength={80} pattern="[A-Za-z][A-Za-z '\-]*" onValue={value => editDraft({ ...draft, contact: { ...draft.contact, last_name: value } })} />
            <Text label="Contact phone" hint={sourceHint("contact.phone")} type="tel" value={draft.contact.phone} maxLength={32} onValue={value => editDraft({ ...draft, contact: { ...draft.contact, phone: value } })} />
          </div></fieldset>
          <fieldset disabled={saving || denied}><legend>Loan request</legend><div className={styles.grid}>
            <Text label="Requested amount ($)" hint={sourceHint("loan.amount_requested")} type="number" min={5001} max={250000} step="0.01" value={draft.loan.amount_requested} onValue={value => editDraft({ ...draft, loan: { ...draft.loan, amount_requested: value } })} />
            <Text label="Annual business revenue ($)" hint={sourceHint("loan.annual_revenue")} type="number" min={10000} max={50000000} step="0.01" value={draft.loan.annual_revenue} onValue={value => editDraft({ ...draft, loan: { ...draft.loan, annual_revenue: value } })} />
            <Choice label="Use of funds" hint={sourceHint("loan.purpose")} value={draft.loan.purpose} options={QUIDITY_PURPOSES} onValue={value => editDraft({ ...draft, loan: { ...draft.loan, purpose: value } })} />
            <Choice label="Average daily bank balance (optional)" hint={sourceHint("loan.average_daily_balance")} value={draft.loan.average_daily_balance} options={QUIDITY_BALANCES} required={false} onValue={value => editDraft({ ...draft, loan: { ...draft.loan, average_daily_balance: value } })} />
            <label className={styles.full}><span className="lbl">Comments (optional)</span><Textarea rows={3} maxLength={1000} value={draft.loan.comments} onChange={event => editDraft({ ...draft, loan: { ...draft.loan, comments: event.target.value } })} /></label>
          </div></fieldset>
          <QuidityOwnersTable draft={draft} onChange={editDraft} sourceHint={sourceHint} disabled={saving || denied} />
          {vendorBlockers.length ? <Callout tone="acc"><p>Save the complete ownership record now. Additional owner identity can be collected later; Quidity will receive the application when its requirements are complete.</p></Callout> : null}
          <label className={styles.consent}><input type="checkbox" required checked={consent} disabled={saving} onChange={event => setConsent(event.target.checked)} /><span>I authorize Qualified Commercial to submit this application and the business and owners' information, including business EIN, Social Security numbers, dates of birth and home addresses, to Quidity Direct for a two-year term loan review. I confirm that I am authorized to provide this information for each owner. Submission is not a loan approval.</span></label>
          <p className="sub">Quidity may need the last three months of business bank statements, owner driver’s licenses and a voided business check before underwriting.</p>
          {validation.length ? <Callout tone="bad"><div role="alert"><strong>Check these fields</strong><ul>{validation.map(item => <li key={item}>{item}</li>)}</ul></div></Callout> : null}
        </form> : null}
      </> : null}
    </div>
  </Drawer>;
}

function Text({ label, value, onValue, required = true, hint, ...props }: {
  label: string; value: string; onValue: (value: string) => void; hint?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <label className={styles.field}><span className="lbl">{label}</span><Input {...props} aria-label={label} required={required} value={value} onChange={event => onValue(event.target.value)} />{hint}</label>;
}
function Choice({ label, value, onValue, options, required = true, hint }: {
  label: string; value: string; onValue: (value: string) => void; options: readonly (readonly [string, string])[]; required?: boolean; hint?: ReactNode;
}) {
  return <label className={styles.field}><span className="lbl">{label}</span><Select aria-label={label} required={required} value={value} onChange={event => onValue(event.target.value)}><option value="">{required ? "Select…" : "Not provided"}</option>{options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</Select>{hint}</label>;
}
