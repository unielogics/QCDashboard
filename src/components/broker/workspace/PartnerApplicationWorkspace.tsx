"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { useBackgroundSaves } from "@/components/shell/BackgroundSaveProvider";
import { Btn, Callout, Field, Input } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { Drawer } from "@/components/ds/Drawer";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
import { partnerDate, partnerMoney } from "@/lib/partnerWorkspace";
import { formatEin } from "@/lib/fileEin";
import { partnerDraftTaskCall } from "@/lib/partnerDraftTask";
import { partnerCockpitPath } from "@/lib/partnerCockpit";
import type { ApiOptions } from "@/lib/api";
import { changedDraftFields, draftApplicationProblem, draftPath, rebaseDraftFields, type PartnerApplicationDraft, type PartnerDraftFields } from "@/lib/partnerApplicationDraft";
import { PartnerDraftAuthorityForm, type PartnerDraftCreate } from "./PartnerDraftAuthorityForm";
import { PartnerDraftBusinessStep } from "./PartnerDraftBusinessStep";
import { PartnerDocumentChecklist, PartnerDraftDocuments, PartnerDraftSourcePreview } from "./PartnerDraftDocuments";
import { PartnerDraftApplicationFields } from "./PartnerDraftApplicationFields";
import { PartnerIntakeStart, PartnerPacketPicker } from "./PartnerIntakeStart";
import { PartnerIntakeReview } from "./PartnerIntakeReview";
import { PartnerRoomAccess } from "./PartnerRoomAccess";
import styles from "./PartnerApplicationDraft.module.css";

export function PartnerApplicationWorkspace({
  initialId, campaign, startAtBusiness = false, startAtReview = false, carriedEin, carriedFiles, compactSubmittedFile,
  onDraftCreated, onEinHandled, onStagedFilesChanged, cockpit,
}: {
  initialId: string | null;
  campaign?: string | null;
  startAtBusiness?: boolean;
  startAtReview?: boolean;
  carriedEin?: string;
  carriedFiles?: File[];
  compactSubmittedFile?: boolean;
  cockpit?: { firmId: string; firmName: string; filesHref: string; newFileHref: string };
  onDraftCreated: (id: string, ein: string, files: File[]) => void;
  onEinHandled: () => void;
  onStagedFilesChanged: (files: File[]) => void;
}) {
  const [entryEin, setEntryEin] = useState(carriedEin ?? "");
  const [stagedFiles, setStagedFiles] = useState<File[]>(carriedFiles ?? []);
  const documentFirst = Boolean(compactSubmittedFile);
  const [packetStarted, setPacketStarted] = useState(Boolean(initialId));
  const [authorityOpen, setAuthorityOpen] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(documentFirst && startAtBusiness);
  const [id, setId] = useState(initialId), [step, setStep] = useState(initialId
    ? startAtReview && documentFirst ? "review" : startAtBusiness && !documentFirst ? "business" : "documents" : "entry"), [base, setBase] = useState<PartnerApplicationDraft | null>(null), [fields, setFields] = useState<PartnerDraftFields>({});
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [pin, setPin] = useState(""), [pinConfirm, setPinConfirm] = useState(""), [reviewed, setReviewed] = useState(false), [selected, setSelected] = useState<string[]>([]), [previewFile, setPreviewFile] = useState<string | null>(null), [documentsBusy, setDocumentsBusy] = useState(false), [cancelOpen, setCancelOpen] = useState(false), [clock, setClock] = useState(Date.now);
  const [businessBusy, setBusinessBusy] = useState(false);
  const [businessDirty, setBusinessDirty] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [handoffAuthorized, setHandoffAuthorized] = useState(false);
  const [handoffPending, setHandoffPending] = useState(false);
  const [handoffDone, setHandoffDone] = useState(false);
  const { call, identity } = usePartnerApi(`application-draft:${id || "new"}`), rawApi = useAuthedApi(), viewer = useCurrentUser(), client = useQueryClient(), background = useBackgroundSaves(), router = useRouter();
  const createId = useRef(crypto.randomUUID()), submitId = useRef(crypto.randomUUID()), mounted = useRef(false), submitLatch = useRef(false), activeIdentity = useRef(identity); activeIdentity.current = identity;
  const local = useRef({ base, fields }); local.current = { base, fields };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const queryKey = ["partner-application-draft", identity, id] as const;
  const query = useQuery({ queryKey, enabled: Boolean(id && identity), retry: false, staleTime: 0, refetchOnWindowFocus: false, queryFn: ({ signal }) => call<PartnerApplicationDraft>(draftPath(id!), { signal }), refetchInterval: query => { const read = query.state.data; return read?.status === "draft" && (["queued", "running"].includes(read.prefill.status) || read.files.some(file => file.upload_status === "uploading")) ? 2000 : false; }, refetchIntervalInBackground: false });
  const read = !query.isError && query.data?.id === id ? query.data : undefined;
  const pendingId = id || `new-draft:${createId.current}`, pending = background.isPendingProfile(pendingId), busy = pending || documentsBusy || businessBusy || handoffPending;
  const dirty = Boolean(base && Object.keys(changedDraftFields(base.fields, fields)).length);
  const expiry = read?.authority?.snapshot?.expires_at, obtained = read?.authority?.snapshot?.consent_obtained_at;
  const authorityCurrent = Boolean(read?.authority?.snapshot && !read.authority.revoked_at && obtained && Number.isFinite(Date.parse(obtained)) && Date.parse(obtained) <= clock && (!expiry || Number.isFinite(Date.parse(expiry)) && Date.parse(expiry) > clock));
  const active = read?.status === "draft" && Number.isFinite(Date.parse(read.expires_at)) && Date.parse(read.expires_at) > clock && authorityCurrent;
  useEffect(() => { if (!read || read.status !== "draft") return; const times = [read.expires_at, expiry].filter((value): value is string => Boolean(value)).map(Date.parse).filter(value => Number.isFinite(value) && value > Date.now()); if (!times.length) return; const timer = setTimeout(() => setClock(Date.now()), Math.min(2147483647, Math.max(1, Math.min(...times) - Date.now() + 10))); return () => clearTimeout(timer); }, [read?.expires_at, read?.status, expiry, read]);
  useEffect(() => {
    if (!read) return;
    const current = local.current;
    if (!current.base || (!Object.keys(changedDraftFields(current.base.fields, current.fields)).length)) { setBase(read); setFields(read.fields); }
    else if (!Object.keys(changedDraftFields(current.base.fields, read.fields)).length && !Object.keys(changedDraftFields(read.fields, current.base.fields)).length) setBase(read);
  }, [read]);
  const filesHref = cockpit?.filesHref ?? "/broker/ai-underwriter-leads";
  function applicationHref(params: URLSearchParams) {
    return cockpit ? cockpit.newFileHref + "&" + params : "/broker/applications/new?" + params;
  }
  function existingDraftHref(draftId: string) {
    return applicationHref(new URLSearchParams({ draft: draftId }));
  }
  const taskCall = partnerDraftTaskCall(
    <T,>(path: string, options?: ApiOptions) => rawApi<T>(cockpit ? partnerCockpitPath(path, cockpit.firmId) : path, options),
    client, viewer,
  );
  async function install(result: PartnerApplicationDraft, adopt = false) {
    if (result.id !== id || !mounted.current || activeIdentity.current !== identity) return;
    await client.cancelQueries({ queryKey, exact: true });
    if (!mounted.current || activeIdentity.current !== identity) return;
    const prior = client.getQueryData<PartnerApplicationDraft>(queryKey);
    if (prior && prior.revision > result.revision) return;
    client.setQueryData(queryKey, result);
    if (adopt) { setBase(result); setFields(result.fields); setSelected([]); }
    return true;
  }
  async function saveBusiness(result: PartnerApplicationDraft) {
    const previous = local.current;
    if (!await install(result)) return;
    const businessEdits = changedDraftFields(read?.fields ?? {}, result.fields);
    const pendingEdits = Object.fromEntries(
      Object.entries(changedDraftFields(previous.base?.fields ?? {}, previous.fields))
        .filter(([key]) => !(key in businessEdits)),
    );
    setBase(result);
    setFields({ ...result.fields, ...pendingEdits });
    setReviewed(false);
    setSelected([]);
    void client.invalidateQueries({ queryKey: ["partner-workspace"] });
  }
  function openDocuments(enteredEin: string) {
    if (documentFirst) {
      setEntryEin(enteredEin);
      setPacketStarted(true);
      setStep("documents");
    } else setStep("authorize");
  }
  function editBusiness() {
    if (documentFirst) setBusinessOpen(true);
    else setStep("business");
  }
  function continueToDocuments() {
    setEntryEin("");
    onEinHandled();
    if (documentFirst) setBusinessOpen(false);
    else setStep("documents");
    if (id && startAtBusiness) {
      const params = new URLSearchParams({ draft: id });
      if (campaign) params.set("campaign", campaign);
      router.replace(applicationHref(params));
    }
  }
  function updateStagedFiles(files: File[]) {
    setStagedFiles(files);
    onStagedFilesChanged(files);
  }
  function create(value: PartnerDraftCreate) {
    if (background.isPendingProfile(pendingId)) return;
    setError("");
    const body = JSON.stringify({ ...value, idempotency_key: createId.current, ...(cockpit ? { company_id: cockpit.firmId } : {}) });
    try {
      const resume = documentFirst ? step === "review" ? "review" : "documents" : "business";
      background.start<PartnerApplicationDraft, null>({
        id: createId.current, entityKey: `partner-application-create:${identity}`, profileId: pendingId,
        label: "Client draft", context: null, reviewHref: cockpit ? filesHref : "/broker/ai-underwriter-leads?drafts=1",
        save: signal => taskCall(draftPath(), { method: "POST", signal, body }),
        onAcknowledged: result => {
          if (!mounted.current || activeIdentity.current !== identity) return;
          onDraftCreated(result.id, entryEin, stagedFiles);
          setAuthorityOpen(false);
          setId(result.id);
          setBase(result);
          setFields(result.fields);
          setStep(resume);
          const next = new URLSearchParams({ draft: result.id });
          if (resume !== "documents") next.set("step", resume);
          if (campaign) next.set("campaign", campaign);
          router.replace(applicationHref(next));
        },
        refresh: async () => {
          await client.invalidateQueries({ queryKey: ["partner-application-drafts"] });
          await client.invalidateQueries({ queryKey: ["partner-workspace"] });
        },
      });
    } catch (cause) { setError(partnerError(cause)); }
  }
  async function reload() {
    if (busy || !id) return;
    const scope = identity; setError("");
    const result = await query.refetch();
    if (!mounted.current || activeIdentity.current !== scope || !result.data) return;
    const merged = base ? rebaseDraftFields(base.fields, fields, result.data.fields) : { fields: result.data.fields, conflicts: [] };
    setBase(result.data); setFields(merged.fields);
    setNotice(merged.conflicts.length ? `Latest version loaded. Review your retained edits to: ${merged.conflicts.map(key => key.replaceAll("_", " ")).join(", ")}. Save explicitly to apply them.` : "Latest version loaded. Your unsaved answers have been retained for review.");
  }
  function saveFields(accept: string[] = []) {
    if (!id || !base || !active || busy || submitLatch.current || (!dirty && !accept.length)) return;
    if (accept.length && dirty) { setError("Save your manual answers before applying document suggestions."); return; }
    const operation = crypto.randomUUID(), body = JSON.stringify({ expected_revision: base.revision, fields: changedDraftFields(base.fields, fields), accepted_suggestions: accept });
    setError(""); submitLatch.current = true;
    try {
      const handle = background.start<PartnerApplicationDraft, { fields: PartnerDraftFields }>({ id: operation, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Application answers", context: { fields: Object.fromEntries(Object.entries(fields).filter(([key]) => key !== "business_ein")) }, reviewHref: existingDraftHref(id), save: async signal => { await client.cancelQueries({ queryKey, exact: true }); return taskCall(draftPath(id), { method: "PATCH", signal, body }); }, onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } });
      void handle.completion.then(result => { if (!mounted.current || activeIdentity.current !== identity) return; if (result.status === "save_error") setError(partnerError(result.error)); submitLatch.current = false; });
    } catch (cause) { submitLatch.current = false; setError(partnerError(cause)); }
  }
  async function handoffToFirm() {
    if (!cockpit || !id || !read || !canHandoff || !handoffAuthorized) return;
    const currentIdentity = identity;
    setHandoffPending(true);
    setError("");
    try {
      const result = await call<{ id: string; handed_off_to_firm_at?: string }>(draftPath(id) + "/handoff", {
        method: "POST",
        body: JSON.stringify({ expected_revision: read.revision, firm_handoff_authorized: true }),
      });
      if (!mounted.current || activeIdentity.current !== currentIdentity) return;
      if (result.id !== id || !result.handed_off_to_firm_at) throw new Error("The firm handoff could not be confirmed.");
      setHandoffDone(true);
      setHandoffOpen(false);
      void client.invalidateQueries({ queryKey: ["partner-workspace"] });
      void client.invalidateQueries({ queryKey: ["partner-application-drafts"] });
    } catch (cause) {
      if (mounted.current && activeIdentity.current === currentIdentity && !isPartnerAbort(cause)) {
        setError(partnerError(cause));
      }
    } finally {
      if (mounted.current && activeIdentity.current === currentIdentity) setHandoffPending(false);
    }
  }

  function submit() {
    if (cockpit) return;
    const issue = draftApplicationProblem(fields);
    if (issue) { setError(issue); return; }
    if (!id || !read || !active || pendingPacket || pendingEin || dirty || businessDirty || busy || submitLatch.current || !reviewed || !/^\d{6}$/.test(pin) || pin !== pinConfirm) return;
    const body = JSON.stringify({ idempotency_key: submitId.current, expected_revision: read.revision, reviewed: true, secure_room_pin: pin });
    submitLatch.current = true; setError("");
    try {
      const handle = background.start<PartnerApplicationDraft, null>({ id: submitId.current, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Client application", context: null, reviewHref: existingDraftHref(id), save: async signal => { await client.cancelQueries({ queryKey, exact: true }); const result = await taskCall<PartnerApplicationDraft>(`${draftPath(id)}/submit`, { method: "POST", signal, body }); if (result.status !== "submitted" || !result.submission?.intake_id || !result.submission?.profile_id) throw new Error("Submission was not confirmed. Reopen this draft to verify the actual receipt."); return result; }, onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-workspace"] }); await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } });
      void handle.completion.then(result => { if (!mounted.current || activeIdentity.current !== identity) return; if (result.status === "save_error") setError(partnerError(result.error)); submitLatch.current = false; });
    } catch (cause) { submitLatch.current = false; setError(partnerError(cause)); }
  }
  function cancelDraft() {
    if (!id || !active || busy) return;
    const operation = crypto.randomUUID();
    try { background.start<PartnerApplicationDraft, null>({ id: operation, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Private draft cancellation", context: null, reviewHref: existingDraftHref(id), save: signal => taskCall(`${draftPath(id)}/cancel`, { method: "POST", signal }), onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } }); setCancelOpen(false); }
    catch (cause) { setError(partnerError(cause)); }
  }
  const validReview = Boolean(read && (!read.files.some(file => file.upload_status === "received" && file.analysis_status !== "archive" && !file.excluded) || read.review?.source_revision === read.source_revision && read.review?.business_name === fields.business_name && (read.authority?.snapshot?.tax_information_included === true || read.review?.non_tax_confirmed === true)));
  const applicationProblem = read ? draftApplicationProblem(fields) : null;
  const pendingPacket = documentFirst && stagedFiles.length > 0;
  const pendingEin = documentFirst && Boolean(formatEin(entryEin)) && !read?.fields.business_ein;
  const canHandoff = Boolean(active && read && !busy && !dirty && !businessDirty && !pendingPacket && !pendingEin
    && !read.files.some(file => file.upload_status === "uploading"));
  const stepClose = <ActionIcon icon="x" label="Close application draft" onClick={() => router.push(filesHref)} />;
  const draftActions = id ? <PageActionMenu label="Application actions" items={[
    { label: "Reload application draft", onSelect: () => { if (!busy) void reload(); }, hidden: busy },
    { label: "Cancel private draft", tone: "danger", onSelect: () => setCancelOpen(true), hidden: !active || busy },
  ]} /> : null;
  const preview = read?.files.find(file => file.id === previewFile);
  const nameSource = read?.field_sources.business_name;
  const nameFile = !dirty && nameSource && typeof nameSource === "object" && "file_id" in nameSource
    ? read?.files.find(file => file.id === nameSource.file_id) : undefined;
  const nameEvidence = nameFile && nameSource && typeof nameSource === "object"
    ? [nameFile.file_name, "page" in nameSource && typeof nameSource.page === "number" ? `Page ${nameSource.page}` : null].filter(Boolean).join(" · ")
    : undefined;
  const sourceSections = [
    { id: "cash", title: "Cash flow", types: ["bank_statement"] },
    { id: "tax", title: "Tax returns", types: ["business_tax_return", "personal_tax_return"] },
    { id: "debt", title: "Debt", types: ["debt_schedule"] },
    { id: "guarantor", title: "Guarantor", types: ["personal_financial_statement"] },
  ].map(section => ({ ...section, files: read?.files.filter(file => file.upload_status === "received" && !file.excluded && section.types.includes(file.document_category ?? "")) ?? [] }));
  if (handoffDone && cockpit) {
    return <div className={styles.workspace}>
      <section className={styles.panel} aria-label="Firm handoff receipt">
        <h1>Draft handed off to {cockpit.firmName}</h1>
        <p>A firm administrator can open the draft from My files, review it, and submit it to Qualified Commercial.</p>
        <a className="btn pri" href={filesHref}>Back to My files</a>
      </section>
    </div>;
  }
  return <div className={`${styles.workspace} ${documentFirst ? styles.prototypeWorkspace : ""}`}>
    {(!documentFirst || read?.submission) && step !== "entry" ? <header className={styles.heading}>
      <div className={styles.brand}><div><span className={styles.kicker}>Funding files</span><h1>{read?.submission ? "Application submitted" : "New file"}</h1>
        {read ? <p>{read.client.full_name} · {read.status === "draft" ? `Private draft · expires ${partnerDate(read.expires_at)}` : read.status}</p> : null}
      </div></div>
      <div className={styles.actions}>{draftActions}{stepClose}</div>
    </header> : null}
    {error || query.error ? <Callout tone="bad">{error || "This draft could not be loaded. Check your current firm access and refresh."}</Callout> : null}{notice ? <Callout>{notice}</Callout> : null}
    {read?.submission ? <>
      <WorkspaceTabs id="partner-receipt" label="Funding file progress" variant="intake" value="submitted" onChange={() => {}} tabs={[
        { value: "start", label: "Start", disabled: true }, { value: "documents", label: "Documents", disabled: true },
        { value: "review", label: "Review and contact", disabled: true }, { value: "submitted", label: "Submitted" },
      ]} />
      <section id="partner-receipt-panel-submitted" className={`${styles.panel} ${styles.receipt}`} aria-label="Application submission receipt"><h2>Initial application submitted</h2><p>The server confirmed the canonical client application. It was prepared by a partner; the client has not signed by this action.</p><div className={styles.summary}><div><small>Submitted</small><strong>{partnerDate(read.submission.submitted_at)}</strong></div><div><small>Application reference</small><strong>{read.submission.intake_id}</strong></div><div><small>Documents submitted</small><strong>{read.submission.document_count ?? "—"}</strong></div></div>{read.submission.analysis_pending ? <Callout>Document analysis is still processing. This does not change the confirmed application submission.</Callout> : null}<div className={styles.actions}><a className="btn pri" href={`${filesHref}${cockpit ? "&" : "?"}${compactSubmittedFile ? "submitted" : "lead"}=${encodeURIComponent(read.submission.intake_id)}`}>Open submitted file</a></div></section>{!cockpit && <PartnerRoomAccess profileId={read.submission.profile_id} />}
    </> : <>
      <div className={documentFirst ? styles.intakeProgress : undefined}><WorkspaceTabs id="partner-application" label="Funding file progress" variant="intake"
        value={step === "entry" || step === "authorize" || step === "business" ? "start" : step}
        onChange={next => {
          if (next === "start" && documentFirst && id) editBusiness();
          else setStep(next === "start" ? id ? "business" : "entry" : next);
        }}
        disabled={busy} tabs={[
          { value: "start", label: "Start", disabled: Boolean(id) && !active },
          { value: "documents", label: "Documents", disabled: (id ? !active : !documentFirst || !packetStarted) || businessDirty },
          { value: "review", label: "Review and contact", disabled: (id ? !active : !documentFirst || !packetStarted) || businessDirty },
          { value: "submitted", label: "Submitted", disabled: true },
        ]} />
        {documentFirst ? <div className={styles.intakeControls}>{draftActions}{stepClose}</div> : null}
      </div>
      {!id && (step === "entry" || step === "authorize") ? <div role="tabpanel" id="partner-application-panel-start" aria-labelledby="partner-application-tab-start">
        {step === "entry" ? <PartnerIntakeStart ein={entryEin} files={stagedFiles} onEin={setEntryEin} onFiles={setStagedFiles} onContinue={openDocuments} advanceOnEntry={documentFirst} /> : null}
        {step === "authorize" ? <div className={styles.stack}>
          <div className={styles.toolbar}><h2>Client authorization</h2><Btn disabled={busy} onClick={() => setStep("entry")}>Back to EIN / TIN</Btn></div>
          <PartnerDraftAuthorityForm busy={pending} onCreate={create} />
        </div> : null}
      </div> : null}
      {documentFirst && !id && step === "documents" ? <div role="tabpanel" id="partner-application-panel-documents" aria-labelledby="partner-application-tab-documents" className={styles.stack}>
        <div className={styles.toolbar}>
          <div className={styles.stepHeading}><span className={styles.kicker}>Step 2 of 3</span><h2>Documents</h2></div>
          {formatEin(entryEin) ? <span className={styles.fileIdentity} data-private="true">EIN {formatEin(entryEin)}</span> : null}
        </div>
        <section className={styles.panel}>
          <PartnerPacketPicker files={stagedFiles} onFiles={setStagedFiles} label="Browse documents" title="Drop files anywhere in this box" />
          <div className={styles.toolbar}>
            <p className={styles.note}>Record client authorization to upload and sort this packet.</p>
            <Btn disabled={busy} onClick={() => setAuthorityOpen(true)}>Record client authorization</Btn>
          </div>
        </section>
        <PartnerDocumentChecklist files={[]} local />
        <div className={styles.workflowActions}><Btn disabled={busy} onClick={() => setStep("entry")}>Back</Btn>
          <Btn variant="pri" disabled={busy} onClick={() => setStep("review")}>Continue to review</Btn></div>
      </div> : null}
      {documentFirst && !id && step === "review" ? <div role="tabpanel" id="partner-application-panel-review" aria-labelledby="partner-application-tab-review" className={styles.stack}>
        <div className={styles.stepHeading}><span className={styles.kicker}>Step 3 of 3</span><h2>Review the file, then add a contact</h2></div>
        <PartnerIntakeReview ein={entryEin} documents={stagedFiles.map((file, index) => ({ id: String(index), name: file.name, status: "Selected" }))}
          onEditBusiness={() => setStep("entry")} onReviewDocuments={() => setStep("documents")} />
        <PartnerDraftAuthorityForm busy={pending} onCreate={create} />
        <div className={styles.workflowActions}><Btn disabled={busy} onClick={() => setStep("documents")}>Back to documents</Btn></div>
      </div> : null}
      {id && !read && query.isPending ? <p role="status">Loading the saved application draft…</p> : null}
      {read && read.status !== "draft" ? <Callout tone="warn">This draft is {read.status}. Start a new authorized draft to prepare another application.</Callout> : null}
      {read?.status === "draft" ? <>
        {!active ? <Callout tone="warn">Current client authorization is missing, expired or revoked. Uploads and application submission are blocked. Record current evidence in a new draft.</Callout> : null}
        {active ? <><details hidden={documentFirst && step !== "review"} className={styles.panel} id="recorded-authority"><summary>Recorded authorization · preparer evidence</summary><p className={styles.note}>{read.authority?.disclosure}</p><div className={styles.summary}><div><small>Purpose</small><strong>{read.authority?.snapshot?.purpose || "Recorded"}</strong></div><div><small>Recipient</small><strong>{read.authority?.snapshot?.recipient || "Recorded"}</strong></div><div><small>Obtained</small><strong>{partnerDate(read.authority?.snapshot?.consent_obtained_at)}</strong></div></div><p className={styles.note}>Client acknowledgement: not recorded by this preparer action.</p></details>
        {!documentFirst ? <div role="tabpanel" id="partner-application-panel-start" aria-labelledby="partner-application-tab-start" hidden={step !== "business"}>
          {step === "business" && <PartnerDraftBusinessStep draft={read} visible initialEin={entryEin} disabled={pending || documentsBusy}
            onChanged={saveBusiness} onContinue={continueToDocuments} onDirty={setBusinessDirty} onWorking={setBusinessBusy} />}
        </div> : null}
        <div role="tabpanel" id="partner-application-panel-documents" aria-labelledby="partner-application-tab-documents" hidden={step !== "documents"} className={styles.stack}>
          <div className={styles.toolbar}><div className={styles.stepHeading}><span className={styles.kicker}>Step 2 of 3</span><h2>Documents</h2></div>
            <div className={styles.actions}>
              {read.fields.business_name || entryEin ? <span className={styles.fileIdentity} data-private="true">{[read.fields.business_name, formatEin(read.fields.business_ein || entryEin) && `EIN ${formatEin(read.fields.business_ein || entryEin)}`].filter(Boolean).join(" · ")}</span> : null}
              {documentFirst ? <Btn disabled={busy} onClick={editBusiness}>{pendingEin ? "Review business EIN" : "Business details"}</Btn> : null}
            </div>
          </div>
          <PartnerDraftDocuments read={read} stagedFiles={stagedFiles} onStagedFilesAccepted={() => updateStagedFiles([])} onRemoveStagedFile={file => updateStagedFiles(stagedFiles.filter(source => source !== file))} disabled={pending || !active} onBusy={setDocumentsBusy} onChanged={value => void install(value)} /><div className={styles.workflowActions}>{!documentFirst ? <Btn disabled={busy} onClick={editBusiness}>Back to business details</Btn> : null}<Btn variant="pri" disabled={busy} onClick={() => setStep("review")}>Continue to review</Btn></div></div>
        <div role="tabpanel" id="partner-application-panel-review" aria-labelledby="partner-application-tab-review" hidden={step !== "review"} className={styles.stack}>
          <div className={styles.stepHeading}><span className={styles.kicker}>Step 3 of 3</span><h2>{documentFirst ? "Review the file, then add a contact" : "Review the file and client contact"}</h2></div>
          <div className={styles.reviewLayout}>
            <div className={styles.stack}>
          <div id="review-business"><PartnerIntakeReview businessName={fields.business_name} ein={read.fields.business_ein || entryEin}
            businessSource={nameEvidence} amount={fields.requested_amount} purpose={fields.loan_purpose}
            documents={read.files.filter(file => file.analysis_status !== "archive").map(file => ({
              id: file.id,
              name: file.file_name,
              status: file.excluded ? "Excluded" : file.upload_status === "received"
                ? read.review?.source_revision === read.source_revision && read.review.reviewed_file_ids.includes(file.id) ? "Included" : "Needs review"
                : file.upload_status.replaceAll("_", " "),
              onPreview: file.preview_path ? () => setPreviewFile(file.id) : undefined,
            }))}
            onEditBusiness={editBusiness} onReviewDocuments={() => setStep("documents")} /></div>
          {sourceSections.filter(section => section.files.length).map((section) => (
            <section className={styles.panel} id={`review-${section.id}`} key={section.id}>
              <div className={styles.toolbar}>
                <h2>{section.title}</h2>
                <button type="button" className={styles.reviewLink} onClick={() => setStep("documents")}>Review sources</button>
              </div>
              <ul className={styles.reviewDocumentList}>
                {section.files.map(file => <li key={file.id}>
                  <strong>{file.file_name}</strong>
                  {file.preview_path ? <ActionIcon icon="eye" label={`Open ${file.file_name}`} onClick={() => setPreviewFile(file.id)} /> : null}
                </li>)}
              </ul>
            </section>
          ))}
          <section className={styles.panel} id="review-contact">
            <h2>Client contact</h2>
            <div className={`${styles.summary} ${styles.reviewFacts}`}>
              <div><small>Client</small><strong>{read.client.full_name}</strong></div>
              <div><small>Email</small><strong>{read.client.email}</strong></div>
              <div><small>Phone</small><strong>{read.client.phone}</strong></div>
            </div>
          </section>
          <section className={styles.panel}>
            <div className={styles.toolbar}>
              <h2>Review application answers</h2>
              <ActionIcon icon="save" label="Save application draft answers" busy={pending} disabled={!active || !dirty || busy} onClick={() => saveFields()} />
            </div>
            <PartnerDraftApplicationFields read={read} fields={fields} disabled={pending || !active} onPreview={setPreviewFile} onChange={patch => { setFields(old => ({ ...old, ...patch })); setReviewed(false); }} />
            <div className={styles.toolbar}>
              <p className={styles.note}>{dirty ? "Save your edits before submitting." : "Application answers saved."}</p>
              <Btn disabled={!active || !dirty || busy} onClick={() => saveFields()}>Save answers</Btn>
            </div>
          </section>
          {Object.keys(read.prefill.suggestions || {}).some(key => !["full_name", "email", "phone", "business_ein"].includes(key)) ? <section className={styles.panel}><div className={styles.toolbar}><h2>Document suggestions</h2><Btn disabled={!selected.length || dirty || busy || !active} onClick={() => saveFields(selected)}>Apply selected suggestions</Btn></div><p className={styles.note}>Selecting a suggestion explicitly replaces that answer with the shown value. Review conflicting sources before applying them. Save manual answers first.</p>{Object.entries(read.prefill.suggestions).filter(([key]) => !["full_name", "email", "phone", "business_ein"].includes(key)).map(([key, value]) => <label className={styles.suggestion} key={key}><input type="checkbox" aria-label={`Apply suggestion for ${key.replaceAll("_", " ")}`} checked={selected.includes(key)} disabled={busy || dirty || !active} onChange={event => setSelected(old => event.target.checked ? [...old, key] : old.filter(item => item !== key))} /><span><strong>{key.replaceAll("_", " ")}: {typeof value.value === "object" ? JSON.stringify(value.value) : String(value.value)}</strong><small>{value.conflict ? "Conflicting source values · review required. " : ""}{value.quote}</small></span><ActionIcon icon="eye" label={`View suggestion source for ${key.replaceAll("_", " ")}`} onClick={event => { event.preventDefault(); setPreviewFile(value.file_id); }} /></label>)}</section> : null}
          {cockpit ? <section className={styles.panel} id="review-submit">
            <h2>Review for firm submission</h2>
            <p className={styles.note}>Save your work, then hand off the draft to {cockpit.firmName} for review and submission.</p>
            {pendingPacket ? <Callout tone="warn">Upload the selected documents to save them to the draft. <Btn onClick={() => setStep("documents")}>Open documents</Btn></Callout> : null}
            {pendingEin ? <Callout tone="warn">Confirm the business EIN before handing off the draft. <Btn onClick={editBusiness}>Review business details</Btn></Callout> : null}
            <div className={styles.actions}><Btn variant="pri" disabled={!canHandoff} onClick={() => {
              setError("");
              setHandoffAuthorized(false);
              setHandoffOpen(true);
            }}>Hand off to firm</Btn></div>
          </section> : <section className={styles.panel} id="review-submit"><h2>Submit to Qualified Commercial</h2><p className={styles.note}>Submitting creates the client file and records you as its preparer.</p>{pendingPacket ? <Callout tone="warn">Upload the selected files before submitting. <Btn onClick={() => setStep("documents")}>Open documents</Btn></Callout> : null}{pendingEin ? <Callout tone="warn">Confirm the EIN you entered. <Btn onClick={editBusiness}>Review business details</Btn></Callout> : null}{!validReview ? <Callout tone="warn">Review or exclude the current document set before submission. <Btn onClick={() => setStep("documents")}>Review sources</Btn></Callout> : null}{applicationProblem ? <p className={styles.note}>{applicationProblem}</p> : null}<div className={styles.grid}><Field label="New six-digit client room PIN"><Input aria-label="Draft client room PIN" type="password" inputMode="numeric" maxLength={6} value={pin} disabled={busy || !active} onChange={event => setPin(event.target.value.replace(/\D/g, ""))} /></Field><Field label="Confirm client room PIN"><Input aria-label="Confirm draft room PIN" type="password" inputMode="numeric" maxLength={6} value={pinConfirm} disabled={busy || !active} onChange={event => setPinConfirm(event.target.value.replace(/\D/g, ""))} /></Field></div><label className={styles.note}><input type="checkbox" checked={reviewed} disabled={busy || !active} onChange={event => setReviewed(event.target.checked)} /> I reviewed the saved application answers and included sources for the intended client. I am submitting as the preparer, not signing as the client.</label><div className={styles.toolbar}><span className={styles.note}>Requested: {partnerMoney(fields.requested_amount)} · {read.prefill.status === "running" || read.prefill.status === "queued" ? "AI processing continues separately" : `AI ${read.prefill.status}`}</span><Btn variant="pri" disabled={!active || busy || pendingPacket || pendingEin || dirty || businessDirty || !reviewed || !validReview || Boolean(applicationProblem) || !/^\d{6}$/.test(pin) || pin !== pinConfirm || read.files.some(file => file.upload_status === "uploading")} onClick={submit}>Submit to QC</Btn></div></section>}
            </div>
            <aside className={`${styles.panel} ${styles.liveChecklist}`} aria-label="Review checklist">
              <h2>Review checklist</h2>
              <a href="#review-business">Business</a>
              {sourceSections.filter(section => section.files.length).map(section => <a key={section.id} href={`#review-${section.id}`}>{section.title}</a>)}
              <a href="#review-contact">Client contact</a>
              <a href="#recorded-authority">Client authorization</a>
              <button type="button" className={styles.reviewLink} onClick={() => setStep("documents")}>Document review</button>
              <a href="#review-submit">{cockpit ? "Firm submission" : "Confirm and submit"}</a>
              {applicationProblem ? <p className={styles.note}>{applicationProblem}</p> : null}
            </aside>
          </div>
        </div></> : null}
      </> : null}
    </>}
    {authorityOpen && !id ? <Drawer open width="lg" onClose={() => setAuthorityOpen(false)} title="Client contact and authorization">
      <PartnerDraftAuthorityForm busy={pending} onCreate={create} />
    </Drawer> : null}
    {documentFirst && businessOpen && active && read ? <Drawer open width="lg" title="Business details" onClose={() => setBusinessOpen(false)}>
      <PartnerDraftBusinessStep draft={read} visible initialEin={entryEin} disabled={pending || documentsBusy}
        onChanged={saveBusiness} onContinue={continueToDocuments} onDirty={setBusinessDirty} onWorking={setBusinessBusy} continueLabel="Save business details" />
    </Drawer> : null}
    {handoffOpen && cockpit ? <Drawer open width="md" title="Hand off funding draft"
      onClose={() => { if (!handoffPending) setHandoffOpen(false); }}
      footer={<><Btn disabled={handoffPending} onClick={() => setHandoffOpen(false)}>Cancel</Btn><span className="sp" />
        <Btn variant="pri" disabled={!handoffAuthorized || !canHandoff} onClick={() => void handoffToFirm()}>{handoffPending ? "Handing off…" : "Confirm handoff"}</Btn></>}>
      <div className={styles.stack}>
        {error ? <Callout tone="bad">{error}</Callout> : null}
        <p>The draft and its saved documents will become available to authorized firm administrators at {cockpit.firmName}.</p>
        <label className={styles.note}><input type="checkbox" checked={handoffAuthorized} disabled={handoffPending}
          onChange={event => setHandoffAuthorized(event.target.checked)} /> I have the client’s authorization to share this draft and its documents with this firm.</label>
      </div>
    </Drawer> : null}
    {cancelOpen ? <Drawer open width="md" title="Cancel private application draft" onClose={() => setCancelOpen(false)} footer={<><Btn onClick={() => setCancelOpen(false)}>Keep draft</Btn><span className="sp" /><Btn disabled={busy} onClick={cancelDraft}>Confirm cancellation</Btn></>}><p>This draft will no longer accept uploads or application submission. It does not cancel a submitted client application or send a message.</p></Drawer> : null}
    {preview && id && active ? <PartnerDraftSourcePreview key={`${identity}:${preview.id}:${preview.content_hash}`} draftId={id} file={preview} onClose={() => setPreviewFile(null)} /> : null}
  </div>;
}
