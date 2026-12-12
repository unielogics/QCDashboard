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
import { formatEin } from "@/lib/fileEin";
import { partnerDate, partnerMoney } from "@/lib/partnerWorkspace";
import { partnerDraftTaskCall } from "@/lib/partnerDraftTask";
import { changedDraftFields, draftApplicationProblem, draftPath, rebaseDraftFields, type PartnerApplicationDraft, type PartnerDraftFields } from "@/lib/partnerApplicationDraft";
import { PartnerDraftAuthorityForm, type PartnerDraftCreate } from "./PartnerDraftAuthorityForm";
import { PartnerDraftBusinessStep } from "./PartnerDraftBusinessStep";
import { PartnerDraftDocuments, PartnerDraftSourcePreview } from "./PartnerDraftDocuments";
import { PartnerDraftApplicationFields } from "./PartnerDraftApplicationFields";
import { PartnerRoomAccess } from "./PartnerRoomAccess";
import styles from "./PartnerApplicationDraft.module.css";

export function PartnerApplicationWorkspace({
  initialId, campaign, startAtBusiness = false,
}: { initialId: string | null; campaign?: string | null; startAtBusiness?: boolean }) {
  const [id, setId] = useState(initialId), [step, setStep] = useState(initialId ? startAtBusiness ? "business" : "documents" : "authorize"), [base, setBase] = useState<PartnerApplicationDraft | null>(null), [fields, setFields] = useState<PartnerDraftFields>({});
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [pin, setPin] = useState(""), [pinConfirm, setPinConfirm] = useState(""), [reviewed, setReviewed] = useState(false), [selected, setSelected] = useState<string[]>([]), [previewFile, setPreviewFile] = useState<string | null>(null), [documentsBusy, setDocumentsBusy] = useState(false), [cancelOpen, setCancelOpen] = useState(false), [clock, setClock] = useState(Date.now);
  const [businessBusy, setBusinessBusy] = useState(false);
  const [businessDirty, setBusinessDirty] = useState(false);
  const { call, identity } = usePartnerApi(`application-draft:${id || "new"}`), rawApi = useAuthedApi(), viewer = useCurrentUser(), client = useQueryClient(), background = useBackgroundSaves(), router = useRouter();
  const createId = useRef(crypto.randomUUID()), submitId = useRef(crypto.randomUUID()), mounted = useRef(false), submitLatch = useRef(false), activeIdentity = useRef(identity); activeIdentity.current = identity;
  const local = useRef({ base, fields }); local.current = { base, fields };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const queryKey = ["partner-application-draft", identity, id] as const;
  const query = useQuery({ queryKey, enabled: Boolean(id && identity), retry: false, staleTime: 0, refetchOnWindowFocus: false, queryFn: ({ signal }) => call<PartnerApplicationDraft>(draftPath(id!), { signal }), refetchInterval: query => { const read = query.state.data; return read?.status === "draft" && (["queued", "running"].includes(read.prefill.status) || read.files.some(file => file.upload_status === "uploading")) ? 2000 : false; }, refetchIntervalInBackground: false });
  const read = !query.isError && query.data?.id === id ? query.data : undefined;
  const pendingId = id || `new-draft:${createId.current}`, pending = background.isPendingProfile(pendingId), busy = pending || documentsBusy || businessBusy;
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
  const taskCall = partnerDraftTaskCall(rawApi, client, viewer);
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
  function continueToDocuments() {
    setStep("documents");
    if (id && startAtBusiness) router.replace(`/broker/applications/new?draft=${encodeURIComponent(id)}${campaign ? `&campaign=${encodeURIComponent(campaign)}` : ""}`);
  }
  function create(value: PartnerDraftCreate) {
    if (background.isPendingProfile(pendingId)) return;
    setError("");
    const body = JSON.stringify({ ...value, idempotency_key: createId.current });
    try {
      background.start<PartnerApplicationDraft, null>({ id: createId.current, entityKey: `partner-application-create:${identity}`, profileId: pendingId, label: "Client draft", context: null, reviewHref: "/broker/ai-underwriter-leads?drafts=1", save: signal => taskCall(draftPath(), { method: "POST", signal, body }), onAcknowledged: result => { if (mounted.current && activeIdentity.current === identity) { setId(result.id); setBase(result); setFields(result.fields); setStep("business"); router.replace(`/broker/applications/new?draft=${encodeURIComponent(result.id)}&step=business${campaign ? `&campaign=${encodeURIComponent(campaign)}` : ""}`); } }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); await client.invalidateQueries({ queryKey: ["partner-workspace"] }); } });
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
      const handle = background.start<PartnerApplicationDraft, { fields: PartnerDraftFields }>({ id: operation, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Application answers", context: { fields: Object.fromEntries(Object.entries(fields).filter(([key]) => key !== "business_ein")) }, reviewHref: `/broker/applications/new?draft=${encodeURIComponent(id)}`, save: async signal => { await client.cancelQueries({ queryKey, exact: true }); return taskCall(draftPath(id), { method: "PATCH", signal, body }); }, onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } });
      void handle.completion.then(result => { if (!mounted.current || activeIdentity.current !== identity) return; if (result.status === "save_error") setError(partnerError(result.error)); submitLatch.current = false; });
    } catch (cause) { submitLatch.current = false; setError(partnerError(cause)); }
  }
  function submit() {
    const issue = draftApplicationProblem(fields);
    if (issue) { setError(issue); return; }
    if (!id || !read || !active || dirty || businessDirty || busy || submitLatch.current || !reviewed || !/^\d{6}$/.test(pin) || pin !== pinConfirm) return;
    const body = JSON.stringify({ idempotency_key: submitId.current, expected_revision: read.revision, reviewed: true, secure_room_pin: pin });
    submitLatch.current = true; setError("");
    try {
      const handle = background.start<PartnerApplicationDraft, null>({ id: submitId.current, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Client application", context: null, reviewHref: `/broker/applications/new?draft=${encodeURIComponent(id)}`, save: async signal => { await client.cancelQueries({ queryKey, exact: true }); const result = await taskCall<PartnerApplicationDraft>(`${draftPath(id)}/submit`, { method: "POST", signal, body }); if (result.status !== "submitted" || !result.submission?.intake_id || !result.submission?.profile_id) throw new Error("Submission was not confirmed. Reopen this draft to verify the actual receipt."); return result; }, onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-workspace"] }); await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } });
      void handle.completion.then(result => { if (!mounted.current || activeIdentity.current !== identity) return; if (result.status === "save_error") setError(partnerError(result.error)); submitLatch.current = false; });
    } catch (cause) { submitLatch.current = false; setError(partnerError(cause)); }
  }
  function cancelDraft() {
    if (!id || !active || busy) return;
    const operation = crypto.randomUUID();
    try { background.start<PartnerApplicationDraft, null>({ id: operation, entityKey: `partner-application:${identity}:${id}`, profileId: id, label: "Private draft cancellation", context: null, reviewHref: `/broker/applications/new?draft=${encodeURIComponent(id)}`, save: signal => taskCall(`${draftPath(id)}/cancel`, { method: "POST", signal }), onAcknowledged: async result => { await install(result, true); }, refresh: async () => { await client.invalidateQueries({ queryKey: ["partner-application-drafts"] }); } }); setCancelOpen(false); }
    catch (cause) { setError(partnerError(cause)); }
  }
  const validReview = Boolean(read && (!read.files.some(file => file.upload_status === "received" && file.analysis_status !== "archive" && !file.excluded) || read.review?.source_revision === read.source_revision && read.review?.business_name === fields.business_name && (read.authority?.snapshot?.tax_information_included === true || read.review?.non_tax_confirmed === true)));
  const applicationProblem = read ? draftApplicationProblem(fields) : null;
  const preview = read?.files.find(file => file.id === previewFile);
  return <div className={styles.workspace}>
    <header className={styles.heading}><div className={styles.brand}><div><span className={styles.kicker}>Funding files</span><h1>{read?.submission ? "Application submitted" : "New file"}</h1><p>{read ? `${read.client.full_name} · ${read.status === "draft" ? `Private draft · expires ${partnerDate(read.expires_at)}` : read.status}` : "Prepare a funding application for one client."}</p></div></div><div className={styles.actions}>{id ? <PageActionMenu label="Application actions" items={[{ label: "Reload application draft", onSelect: () => { if (!busy) void reload(); }, hidden: busy }, { label: "Cancel private draft", tone: "danger", onSelect: () => setCancelOpen(true), hidden: !active || busy }]} /> : null}<ActionIcon icon="x" label="Close application draft" onClick={() => router.push("/broker/ai-underwriter-leads")} /></div></header>
    {error || query.error ? <Callout tone="bad">{error || "This draft could not be loaded. Check your current firm access and refresh."}</Callout> : null}{notice ? <Callout>{notice}</Callout> : null}
    {read?.submission ? <>
      <section className={`${styles.panel} ${styles.receipt}`} aria-label="Application submission receipt"><h2>Initial application submitted</h2><p>The server confirmed the canonical client application. It was prepared by a partner; the client has not signed by this action.</p><div className={styles.summary}><div><small>Submitted</small><strong>{partnerDate(read.submission.submitted_at)}</strong></div><div><small>Application reference</small><strong>{read.submission.intake_id}</strong></div><div><small>Prepared by</small><strong>{read.submission.prepared_by_user_id}</strong></div></div>{read.submission.analysis_pending ? <Callout>Document analysis is still processing. This does not change the confirmed application submission.</Callout> : null}<div className={styles.actions}><a className="btn pri" href={`/broker/ai-underwriter-leads?lead=${encodeURIComponent(read.submission.intake_id)}`}>Open submitted file</a></div></section><PartnerRoomAccess profileId={read.submission.profile_id} />
    </> : <>
      <WorkspaceTabs id="partner-application" label="Application preparation" variant="workflow" value={step} onChange={setStep}
        disabled={businessBusy} tabs={[
          { value: "authorize", label: "Client authorization", disabled: Boolean(id) },
          { value: "business", label: "Business & EIN", disabled: !active },
          { value: "documents", label: "Documents", disabled: !active || businessDirty },
          { value: "review", label: "Review & submit", disabled: !active || businessDirty },
        ]} />
      <div role="tabpanel" id="partner-application-panel-authorize" aria-labelledby="partner-application-tab-authorize" hidden={step !== "authorize"}>{!id ? <PartnerDraftAuthorityForm busy={pending} onCreate={create} /> : null}</div>
      {id && !read && query.isPending ? <p role="status">Loading the saved application draft…</p> : null}
      {read && read.status !== "draft" ? <Callout tone="warn">This draft is {read.status}. Start a new authorized draft to prepare another application.</Callout> : null}
      {read?.status === "draft" ? <>
        {!active ? <Callout tone="warn">Current client authorization is missing, expired or revoked. Uploads and application submission are blocked. Record current evidence in a new draft.</Callout> : null}
        {active ? <><details className={styles.panel}><summary>Recorded authorization · preparer evidence</summary><p className={styles.note}>{read.authority?.disclosure}</p><div className={styles.summary}><div><small>Purpose</small><strong>{read.authority?.snapshot?.purpose || "Recorded"}</strong></div><div><small>Recipient</small><strong>{read.authority?.snapshot?.recipient || "Recorded"}</strong></div><div><small>Obtained</small><strong>{partnerDate(read.authority?.snapshot?.consent_obtained_at)}</strong></div></div><p className={styles.note}>Client acknowledgement: not recorded by this preparer action.</p></details>
        <div role="tabpanel" id="partner-application-panel-business" aria-labelledby="partner-application-tab-business" hidden={step !== "business"}>
          {step === "business" && <PartnerDraftBusinessStep draft={read} visible disabled={pending || documentsBusy}
            onChanged={saveBusiness} onContinue={continueToDocuments} onDirty={setBusinessDirty} onWorking={setBusinessBusy} />}
        </div>
        <div role="tabpanel" id="partner-application-panel-documents" aria-labelledby="partner-application-tab-documents" hidden={step !== "documents"}><PartnerDraftDocuments read={read} disabled={pending || !active} onBusy={setDocumentsBusy} onChanged={value => void install(value)} /><div className={styles.actions}><Btn disabled={busy} onClick={() => setStep("business")}>Back to business details</Btn><Btn variant="pri" disabled={busy} onClick={() => setStep("review")}>Review application</Btn></div></div>
        <div role="tabpanel" id="partner-application-panel-review" aria-labelledby="partner-application-tab-review" hidden={step !== "review"} className={styles.stack}>
          <section className={styles.panel}><div className={styles.toolbar}><h2>Review application answers</h2><ActionIcon icon="save" label="Save application draft answers" busy={pending} disabled={!active || !dirty || busy} onClick={() => saveFields()} /></div><p className={styles.note}>Enter missing answers manually while analysis runs. Suggestions remain provisional until you choose and save them. The intended client identity stays fixed; start a new draft to correct their name, email or phone.</p><div className={styles.summary}><div><small>Client</small><strong>{read.client.full_name}</strong></div><div><small>Email</small><strong>{read.client.email}</strong></div><div><small>Phone</small><strong>{read.client.phone}</strong></div>{read.fields.business_ein ? <div data-private="true"><small>Business EIN</small><strong>{formatEin(read.fields.business_ein)}</strong><button className="btnreset" type="button" onClick={() => setStep("business")}>Edit business EIN</button></div> : null}</div><PartnerDraftApplicationFields read={read} fields={fields} disabled={pending || !active} onPreview={setPreviewFile} onChange={patch => { setFields(old => ({ ...old, ...patch })); setReviewed(false); }} />{dirty ? <p className={styles.note}>Unsaved answers · save before submitting</p> : <p className={styles.note}>Answers saved · version {base?.revision}</p>}<div className={styles.actions}><Btn disabled={!active || !dirty || busy} onClick={() => saveFields()}>Save answers</Btn></div></section>
          {Object.keys(read.prefill.suggestions || {}).some(key => !["full_name", "email", "phone", "business_ein"].includes(key)) ? <section className={styles.panel}><div className={styles.toolbar}><h2>Document suggestions</h2><Btn disabled={!selected.length || dirty || busy || !active} onClick={() => saveFields(selected)}>Apply selected suggestions</Btn></div><p className={styles.note}>Selecting a suggestion explicitly replaces that answer with the shown value. Review conflicting sources before applying them. Save manual answers first.</p>{Object.entries(read.prefill.suggestions).filter(([key]) => !["full_name", "email", "phone", "business_ein"].includes(key)).map(([key, value]) => <label className={styles.suggestion} key={key}><input type="checkbox" aria-label={`Apply suggestion for ${key.replaceAll("_", " ")}`} checked={selected.includes(key)} disabled={busy || dirty || !active} onChange={event => setSelected(old => event.target.checked ? [...old, key] : old.filter(item => item !== key))} /><span><strong>{key.replaceAll("_", " ")}: {typeof value.value === "object" ? JSON.stringify(value.value) : String(value.value)}</strong><small>{value.conflict ? "Conflicting source values · review required. " : ""}{value.quote}</small></span><ActionIcon icon="eye" label={`View suggestion source for ${key.replaceAll("_", " ")}`} onClick={event => { event.preventDefault(); setPreviewFile(value.file_id); }} /></label>)}</section> : null}
          <section className={styles.panel}><h2>Submit the initial application</h2><p className={styles.note}>Uploads and AI analysis do not submit an application. Submission creates the actual client file and records you as its preparer. No client invitation is sent automatically.</p>{!validReview ? <Callout tone="warn">Review or exclude the current document set before submission. <Btn onClick={() => setStep("documents")}>Review sources</Btn></Callout> : null}{applicationProblem ? <p className={styles.note}>{applicationProblem}</p> : null}<div className={styles.grid}><Field label="New six-digit client room PIN"><Input aria-label="Draft client room PIN" type="password" inputMode="numeric" maxLength={6} value={pin} disabled={busy || !active} onChange={event => setPin(event.target.value.replace(/\D/g, ""))} /></Field><Field label="Confirm client room PIN"><Input aria-label="Confirm draft room PIN" type="password" inputMode="numeric" maxLength={6} value={pinConfirm} disabled={busy || !active} onChange={event => setPinConfirm(event.target.value.replace(/\D/g, ""))} /></Field></div><label className={styles.note}><input type="checkbox" checked={reviewed} disabled={busy || !active} onChange={event => setReviewed(event.target.checked)} /> I reviewed the saved application answers and included sources for the intended client. I am submitting as the preparer, not signing as the client.</label><div className={styles.toolbar}><span className={styles.note}>Requested: {partnerMoney(fields.requested_amount)} · {read.prefill.status === "running" || read.prefill.status === "queued" ? "AI processing continues separately" : `AI ${read.prefill.status}`}</span><Btn variant="pri" disabled={!active || busy || dirty || businessDirty || !reviewed || !validReview || Boolean(applicationProblem) || !/^\d{6}$/.test(pin) || pin !== pinConfirm || read.files.some(file => file.upload_status === "uploading")} onClick={submit}>Submit initial application</Btn></div></section>
        </div></> : null}
      </> : null}
    </>}
    {cancelOpen ? <Drawer open width="md" title="Cancel private application draft" onClose={() => setCancelOpen(false)} footer={<><Btn onClick={() => setCancelOpen(false)}>Keep draft</Btn><span className="sp" /><Btn disabled={busy} onClick={cancelDraft}>Confirm cancellation</Btn></>}><p>This draft will no longer accept uploads or application submission. It does not cancel a submitted client application or send a message.</p></Drawer> : null}
    {preview && id && active ? <PartnerDraftSourcePreview key={`${identity}:${preview.id}:${preview.content_hash}`} draftId={id} file={preview} onClose={() => setPreviewFile(null)} /> : null}
  </div>;
}
