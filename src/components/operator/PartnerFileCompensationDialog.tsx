"use client";

import { useEffect, useRef, useState } from "react";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Btn, Callout, Field, Input, Select, Textarea } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { compensationBasisLabel } from "@/lib/partnerCompensationInput";
import { partnerMoney } from "@/lib/partnerWorkspace";
import { fileCompensationDirty, fileCompensationDraft, fileCompensationIntent, fileCompensationSource, partnerTermsLabel, type FileCompensationDraft, type FileCompensationRead } from "@/lib/partnerFileCompensation";
import styles from "./PartnerFileCompensationDialog.module.css";

type Props = { intakeId: string; companyId: string; businessName: string; onClose: () => void; commit: (body: Record<string, unknown>, amend: boolean) => Promise<FileCompensationRead> };
const message = (error: unknown) => error instanceof Error ? error.message : "The file terms could not be updated.";
const aborted = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export function PartnerFileCompensationDialog(props: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.authReady && viewer.authScope && viewer.data?.id && ["super_admin", "loan_exec"].includes(viewer.data.role);
  const scope = allowed ? JSON.stringify([viewer.authScope, viewer.data?.id, viewer.data?.role, props.companyId, props.intakeId]) : null;
  const active = useRef(scope); active.current = scope;
  return scope ? <FileTermsEditor key={scope} {...props} isCurrent={() => active.current === scope} /> : null;
}

function FileTermsEditor({ intakeId, companyId, businessName, onClose, commit, isCurrent }: Props & { isCurrent: () => boolean }) {
  const api = useAuthedApi(), apiRef = useRef(api); apiRef.current = api;
  const lifetime = useRef<AbortController | null>(null), write = useRef(false), readSequence = useRef(0);
  const retry = useRef<{ signature: string; key: string } | null>(null);
  const [base, setBase] = useState<FileCompensationRead | null>(null), [draft, setDraft] = useState<FileCompensationDraft | null>(null);
  const draftRef = useRef(draft); draftRef.current = draft;
  const baseRef = useRef(base); baseRef.current = base;
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ signature: string; read: FileCompensationRead } | null>(null), [previewError, setPreviewError] = useState("");
  const [confirm, setConfirm] = useState(false), [amendReason, setAmendReason] = useState("");
  const path = `/partner-workspace/leads/${encodeURIComponent(intakeId)}/compensation`;
  const validRead = (result: FileCompensationRead) => { if (result.intake_id !== intakeId || result.company_id !== companyId) throw new Error("The file or firm changed. Close this editor and try again."); return result; };
  const current = (controller: AbortController) => isCurrent() && lifetime.current === controller && !controller.signal.aborted;
  async function load(preserve = true) {
    const controller = lifetime.current;
    if (!controller || !current(controller) || write.current) return;
    const sequence = ++readSequence.current;
    setLoading(true); setError("");
    try {
      const result = validRead(await apiRef.current<FileCompensationRead>(path, { signal: controller.signal }));
      if (!current(controller) || sequence !== readSequence.current) return;
      const keep = preserve && baseRef.current && draftRef.current && fileCompensationDirty(baseRef.current, draftRef.current);
      setBase(result); setPreview(null);
      if (keep) setNotice("Current terms reloaded. Your unsaved inputs are retained; review the new preview before saving.");
      else { setDraft(fileCompensationDraft(result)); setNotice(""); }
    } catch (cause) { if (current(controller) && sequence === readSequence.current && !aborted(cause)) setError(message(cause)); }
    finally { if (current(controller) && sequence === readSequence.current) setLoading(false); }
  }
  useEffect(() => {
    const controller = new AbortController(); lifetime.current = controller; void load(false);
    return () => { controller.abort(); if (lifetime.current === controller) lifetime.current = null; };
    // Every editor is remounted for the actor, firm and file identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const intent = base && draft ? fileCompensationIntent(base, draft) : null;
  const signature = intent ? JSON.stringify(intent) : "";
  useEffect(() => {
    setPreview(null); setPreviewError("");
    const owner = lifetime.current;
    if (!intent || !base?.can_edit || loading || saving || !owner || !current(owner)) return;
    const controller = new AbortController();
    const abort = () => controller.abort(); owner.signal.addEventListener("abort", abort);
    const timer = setTimeout(() => {
      void apiRef.current<FileCompensationRead>(`${path}/preview`, { method: "POST", body: signature, signal: controller.signal })
        .then(result => { if (!controller.signal.aborted && current(owner)) setPreview({ signature, read: validRead(result) }); })
        .catch(cause => { if (!controller.signal.aborted && current(owner) && !aborted(cause)) setPreviewError(message(cause)); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); owner.signal.removeEventListener("abort", abort); };
    // The serialized intent includes every preview field and concurrency context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, loading, saving, base?.can_edit]);
  useEffect(() => {
    if (!notice.startsWith("Working file terms saved.") && !notice.startsWith("Recorded earnings updated.") && !notice.startsWith("Earlier file-terms save confirmed.")) return;
    const timer = setTimeout(() => setNotice(""), 3000); return () => clearTimeout(timer);
  }, [notice]);
  const dirty = Boolean(base && draft && fileCompensationDirty(base, draft));
  const priced = preview?.signature === signature ? preview.read : null;
  const change = (patch: Partial<FileCompensationDraft>) => setDraft(value => value ? { ...value, ...patch } : value);
  async function save(amend = false) {
    const controller = lifetime.current;
    if (!controller || !current(controller) || write.current || !base || !draft || !base.can_edit || loading) return;
    if (amend ? dirty || !base.earning_eligible || !base.requires_amendment || base.amendment_target_cents == null || amendReason.trim().length < 5 : !dirty || !intent || !priced || draft.reason.trim().length < 5) return;
    write.current = true; ++readSequence.current; setSaving(true); setError("");
    const body = amend ? { apply_current_terms: true, expected_terms_version: base.expected_version, expected_terms_context: base.expected_context, reason: amendReason.trim() }
      : { ...intent, expected_version: base.expected_version, reason: draft.reason.trim() };
    const fingerprint = JSON.stringify([amend, body]);
    if (retry.current?.signature !== fingerprint) retry.current = { signature: fingerprint, key: crypto.randomUUID() };
    try {
      const result = validRead(await commit({ ...body, idempotency_key: retry.current.key }, amend));
      if (!current(controller)) return;
      retry.current = null;
      if (amend) {
        // Reconciliation returns a ledger response; reload the exact terms and financial context.
        setConfirm(false); setAmendReason("");
        setBase(result); setDraft(fileCompensationDraft(result));
      } else { const fresh = validRead(result); setBase(fresh); setDraft(fileCompensationDraft(fresh)); }
      const earlier = !amend && result.deduplicated === true && result.saved_version != null && result.saved_version < result.expected_version;
      setPreview(null); setNotice(amend ? "Recorded earnings updated. Paid amounts are unchanged." : earlier ? "Earlier file-terms save confirmed. Newer current terms have been loaded; review them before making another change." : "Working file terms saved. Recorded earnings and paid amounts are unchanged.");
    } catch (cause) { if (current(controller) && !aborted(cause)) setError(`${message(cause)}${amend ? " If the new amount is below payments already recorded, review and reverse the affected payment before retrying." : " Your inputs have been retained. Refresh current terms if the file changed."}`); }
    finally { if (current(controller)) { write.current = false; setSaving(false); } }
  }
  return <Drawer open width="md" title="File compensation terms" sub={businessName} onClose={onClose} headerActions={<ActionIcon icon="refresh" label="Refresh file compensation terms" busy={loading} disabled={saving} onClick={() => void load()} />} footer={<div className={`${styles.actions} ${styles.footer}`}><Btn onClick={onClose}>Close</Btn><Btn variant="pri" disabled={!base?.can_edit || !dirty || !priced || !draft || draft.reason.trim().length < 5 || saving || loading} onClick={() => void save()}>{saving ? "Saving…" : draft?.mode === "firm_default" ? "Reset to firm defaults" : "Save working terms"}</Btn></div>}>
    <div className={styles.form}>
      {error ? <Callout tone="bad">{error}</Callout> : null}{notice ? <Callout>{notice}</Callout> : null}
      {loading ? <p role="status">Loading current file terms…</p> : null}
      {base && draft ? <>
        <div className={styles.source}><span>{fileCompensationSource(base.source, base.expected_version)}</span><div className={styles.actions}>{base.source === "firm_default" && !dirty ? <ActionIcon icon="pencil" label="Use per-file terms" disabled={saving || loading || !base.can_edit} onClick={() => { change({ pin: true, mode: "file_override" }); setNotice("Current terms are staged as an independent file override. Save to pin these terms for this file."); }} /> : null}<ActionIcon icon="history" label="Use firm defaults" disabled={saving || loading || base.source !== "file_override" || !base.can_edit} onClick={() => { change({ mode: "firm_default" }); setNotice("Firm defaults are staged for preview. Save to replace the file override."); }} />{base.requires_amendment && base.earning_eligible ? <ActionIcon icon="check" label="Apply saved terms to earnings" disabled={dirty || saving || loading || base.amendment_target_cents == null} disabledReason={dirty ? "Save or discard working inputs first." : base.amendment_target_cents == null ? "Verified funding or collection basis is not available." : undefined} onClick={() => setConfirm(true)} /> : null}</div></div>
        <div className={styles.hero} aria-label="Working compensation projection"><span>Projected payout</span><strong>{partnerMoney(priced?.projected_cents, true)}</strong><small>{loading || saving || (intent && !priced && !previewError) ? "Calculating preview…" : priced?.basis_amount_cents != null ? `${partnerMoney(priced.basis_amount_cents, true)} · ${priced.amount_basis?.replaceAll("_", " ") || compensationBasisLabel(priced.basis)}` : "Amount basis not yet confirmed"}</small></div>
        {previewError ? <Callout tone="bad">{previewError}</Callout> : null}
        <p className={styles.note}>{saving ? "Saving continues if you close this editor. Completion appears in Alerts. " : ""}Working terms change the projection only. Earning compensation still requires an eligible signed agreement and verified funding / collection. Existing earned and paid entries stay recorded separately.</p>
        {base.program_keys.length > 1 ? <Field label="Compensation program"><Select aria-label="Compensation program" disabled={saving || loading || !base.can_edit} value={draft.program} onChange={event => change({ program: event.target.value })}><option value="">Choose a program</option>{base.program_keys.map(key => <option key={key} value={key}>{key.replaceAll("_", " ")}</option>)}</Select></Field> : <p className={styles.note}>Program: {base.program_keys[0]?.replaceAll("_", " ") || "Select a program on the client file before configuring compensation."}</p>}
        {draft.mode === "firm_default" ? <Callout>Previewing firm defaults: {priced ? partnerTermsLabel(priced) : "Calculating current firm terms…"}. <Btn disabled={saving} onClick={() => change({ mode: "file_override" })}>Keep file terms</Btn></Callout> : <fieldset disabled={saving || loading || !base.can_edit} className={styles.fields}><legend>Per-file compensation</legend><div className={styles.methods} role="group" aria-label="Compensation fee method"><Btn aria-pressed={draft.method === "ratio"} onClick={() => change({ method: "ratio", numerator: "1", denominator: "3" })}>Origination share</Btn><Btn aria-pressed={draft.method === "percent"} onClick={() => change({ method: "percent", value: "" })}>Percentage</Btn><Btn aria-pressed={draft.method === "fixed"} onClick={() => change({ method: "fixed", value: "" })}>Flat fee</Btn></div><div className={styles.grid}>{draft.method === "ratio" ? <><Field label="Share numerator"><Input aria-label="Origination share numerator" inputMode="numeric" value={draft.numerator ?? "1"} onChange={event => change({ numerator: event.target.value })} /></Field><Field label="Share denominator"><Input aria-label="Origination share denominator" inputMode="numeric" value={draft.denominator ?? "3"} onChange={event => change({ denominator: event.target.value })} /></Field></> : <Field label={draft.method === "percent" ? "Partner percentage" : "Partner flat fee, USD"}><Input inputMode="decimal" aria-label={draft.method === "percent" ? "Partner percentage" : "Partner flat fee, USD"} value={draft.value} onChange={event => change({ value: event.target.value })} /></Field>}{draft.method === "percent" ? <Field label="Percentage basis"><Select aria-label="Percentage basis" value={draft.basis} onChange={event => change({ basis: event.target.value as FileCompensationDraft["basis"] })}><option value="funded_principal">Funded principal</option><option value="qc_collected_fees">QC collected fees</option></Select></Field> : null}</div>{!intent && (draft.method === "ratio" || draft.value) ? <p className={styles.note}>{draft.method === "ratio" ? "Enter whole share numbers up to 1,000,000; the denominator must be at least one." : `Enter a nonnegative amount with at most ${draft.method === "percent" ? "four decimal places and no more than 100%" : "two decimal places"}.`}</p> : null}{draft.method === "ratio" ? <p className={styles.note}>Share of QC’s actual origination charge only. Consulting and pass-through costs are excluded. A working preview is separate from verified earned and paid amounts.</p> : <label className={styles.check}><input type="checkbox" checked={draft.requireCollected || base.firm_requires_qc_collected === true} disabled={base.firm_requires_qc_collected === true} onChange={event => change({ requireCollected: event.target.checked })} />Require QC fee collection before earning</label>}{base.firm_requires_qc_collected ? <small className={styles.note}>Required by the signed firm agreement.</small> : null}</fieldset>}
        <Field label="Reason for file terms"><Textarea aria-label="Reason for file terms" rows={2} maxLength={2000} disabled={saving || loading || !base.can_edit} value={draft.reason} onChange={event => change({ reason: event.target.value })} /></Field>
        <div className={styles.recorded} aria-label="Recorded compensation"><span>Earned<strong>{partnerMoney(base.earned_cents, true)}</strong></span><span>Paid<strong>{partnerMoney(base.paid_cents, true)}</strong></span><span>Outstanding<strong>{partnerMoney(base.outstanding_cents, true)}</strong></span></div>
        {base.requires_amendment ? <p className={styles.note}>The saved working terms differ from recorded earnings.{base.earning_eligible ? " Apply saved terms separately to append an earnings adjustment." : " Agreement, funding or collection review is required before an earnings adjustment can be recorded."}</p> : null}
      </> : null}
    </div>
    {confirm && base ? <Drawer open width="md" title="Apply saved terms to earnings" sub={businessName} onClose={() => setConfirm(false)} footer={<div className={`${styles.actions} ${styles.footer}`}><Btn onClick={() => setConfirm(false)}>Cancel</Btn><Btn variant="pri" disabled={saving || amendReason.trim().length < 5 || base.amendment_target_cents == null} onClick={() => void save(true)}>Record earnings adjustment</Btn></div>}><div className={styles.form}><p>This appends an earnings adjustment under the saved terms. It does not record or transfer a payment.</p><dl className={styles.comparison}><dt>Recorded earned</dt><dd>{partnerMoney(base.earned_cents, true)}</dd><dt>Earned under saved terms</dt><dd>{partnerMoney(base.amendment_target_cents, true)}</dd><dt>Earnings adjustment</dt><dd>{partnerMoney(base.amendment_delta_cents, true)}</dd><dt>Paid, unchanged</dt><dd>{partnerMoney(base.paid_cents, true)}</dd></dl>{error ? <Callout tone="bad">{error}</Callout> : null}<Field label="Reason for earnings adjustment"><Textarea aria-label="Reason for earnings adjustment" rows={3} maxLength={2000} value={amendReason} disabled={saving} onChange={event => setAmendReason(event.target.value)} /></Field></div></Drawer> : null}
  </Drawer>;
}
