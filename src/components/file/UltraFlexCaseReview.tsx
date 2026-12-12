"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Btn, Callout, CellChip, Input, Select, Textarea } from "@/components/ds";
import { useConfirmAction } from "@/components/design-system/ConfirmationProvider";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { ultraFlexDateTime, ultraFlexDecisionIssues, ultraFlexMoney, type UltraFlexStaffCase } from "@/lib/ultraflexStaff";
import styles from "./UltraFlexCaseReview.module.css";

const STATUS: Record<string, string> = { approved: "Lender approved", declined: "Lender declined", enhanced: "Enhanced application", submitted: "Received by Quidity", manual_review: "Staff review needed", queued: "Delivery pending", not_submitted: "Not submitted" };
const BANK: Record<string, string> = { prequalified: "Bank screen passed", not_matched: "Bank minimums not met", review_needed: "Bank evidence needs review", pending: "Bank screen pending" };

export function UltraFlexCaseReview({ profileId, disabled = false, onUpdated }: { profileId: string; disabled?: boolean; onUpdated?: () => void }) {
  const identity = useCurrentUser();
  if (!identity.authReady || identity.data?.role !== Role.SUPER_ADMIN) return null;
  return <ScopedCaseReview key={`${identity.authScope}:${profileId}`} profileId={profileId} disabled={disabled} onUpdated={onUpdated} />;
}

function ScopedCaseReview({ profileId, disabled, onUpdated }: { profileId: string; disabled: boolean; onUpdated?: () => void }) {
  const call = useAuthedApi(), confirmAction = useConfirmAction();
  const path = `/admin/funding-programs/ultraflex-cases/${profileId}`;
  const [state, setState] = useState<UltraFlexStaffCase | null>(null);
  const [busy, setBusy] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [decision, setDecision] = useState("");
  const [amount, setAmount] = useState("");
  const [evidenceFileId, setEvidenceFileId] = useState("");
  const [validation, setValidation] = useState<string[]>([]);
  const active = useRef(true), lock = useRef(false), readSequence = useRef(0);
  const readRequest = useRef<AbortController | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; readSequence.current += 1; readRequest.current?.abort(); }; }, []);
  const load = useCallback(async () => {
    readRequest.current?.abort();
    const controller = new AbortController(); readRequest.current = controller;
    const sequence = ++readSequence.current; setBusy("load"); setError("");
    try {
      const next = await call<UltraFlexStaffCase>(path, { signal: controller.signal });
      if (!active.current || controller.signal.aborted || sequence !== readSequence.current) return;
      setState(next); setUnavailable(false); setUncertain(false);
      setEvidenceFileId(current => next.evidence_files.some(file => file.id === current) ? current : "");
    } catch (cause) {
      if (!active.current || controller.signal.aborted || sequence !== readSequence.current) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) { setUnavailable(true); setState(null); }
      else setError("The UltraFlex case could not be refreshed. The last confirmed assessment is kept.");
    } finally { if (active.current && !controller.signal.aborted && sequence === readSequence.current) setBusy(""); }
  }, [call, path]);
  useEffect(() => { void load(); return () => readRequest.current?.abort(); }, [load]);

  async function mutate(action: "release" | "decision") {
    if (!state || busy || disabled || lock.current || uncertain) return;
    const issues = action === "release"
      ? releaseReason.trim().length < 8 || releaseReason.trim().length > 500 ? ["Enter a release reason between 8 and 500 characters."] : []
      : ultraFlexDecisionIssues(decision, amount, evidenceFileId, state.evidence_files);
    setValidation(issues); setError(""); setNotice("");
    if (issues.length || (action === "release" ? !state.can_release : !state.can_record_decision)) return;
    const evidenceName = state.evidence_files.find(file => file.id === evidenceFileId)?.name;
    const confirmed = await confirmAction(action === "release" ? {
      title: "Release this application to Quidity?",
      body: "This sends the saved authorized application and eligible selected documents to Quidity in the server's configured environment. Confirm the bank evidence and the client's authorization before continuing.",
      confirmLabel: "Release to Quidity",
    } : {
      title: "Record the lender's decision?",
      body: <p>Record {decision === "approved" ? `an approval for ${ultraFlexMoney(amount)}` : "a decline"} supported by <strong>{evidenceName}</strong>. Confirm this document contains Quidity's actual decision for this application receipt. This result becomes visible to the applicant.</p>,
      confirmLabel: "Record lender decision",
    });
    if (!confirmed || !active.current || lock.current) return;
    lock.current = true; readSequence.current += 1; readRequest.current?.abort(); setBusy(action);
    const body = action === "release" ? { reason: releaseReason.trim() } : { decision, ...(decision === "approved" ? { approved_amount: amount } : {}), evidence_file_id: evidenceFileId };
    try {
      await call(path + "/" + action, { method: "POST", body: JSON.stringify(body) });
      if (!active.current) return;
      // The mutation returns a compact status. Only a fresh full case enables actions again.
      setUncertain(true);
      setState(current => current ? { ...current, can_release: false, can_record_decision: false } : current);
      setNotice(action === "release" ? "Application released. Refreshing the confirmed case status…" : "Lender decision recorded. Refreshing the confirmed case status…");
      setValidation([]); setReleaseReason(""); setDecision(""); setAmount(""); setEvidenceFileId("");
      onUpdated?.();
      await load();
    } catch (cause) {
      if (!active.current) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) { setUnavailable(true); setState(null); }
      else if (cause instanceof ApiError && cause.status < 500) { setError(cause.message); if (cause.status === 409) setUncertain(true); }
      else { setUncertain(true); setError("The action could not be confirmed. Refresh the case status before taking another action."); }
    } finally { lock.current = false; if (active.current) setBusy(""); }
  }
  if (unavailable) return null;
  if (!state && !error) return <p className={styles.loading} role="status">Checking for a staged UltraFlex application…</p>;
  const assessment = state?.bank_evidence?.assessment;
  const selectedAccount = assessment?.account_choices?.find(account => account.key === assessment.selected_account_key);
  const blocked = Boolean(busy) || disabled || uncertain;
  return <section className={styles.panel} aria-label="UltraFlex case review" aria-busy={Boolean(busy)}>
    <header className={styles.header}><div><span className="lbl">Staged application</span><h3>UltraFlex review</h3></div><Btn disabled={Boolean(busy) || disabled} onClick={() => void load()}>{busy === "load" ? "Refreshing…" : "Refresh case"}</Btn></header>
    {state ? <>
      <div className={styles.chips}><CellChip tone={state.result?.decision === "approved" ? "ok" : state.status === "manual_review" || state.overdue ? "warn" : "mut"}>{STATUS[state.status] || state.status.replaceAll("_", " ")}</CellChip><CellChip tone={state.bank_outcome === "prequalified" ? "ok" : "warn"}>{BANK[state.bank_outcome || "pending"] || "Bank screen pending"}</CellChip></div>
      <dl className={styles.meta}><div><dt>Assessment policy</dt><dd>{state.bank_evidence?.policy_version ? `Bank criteria v${state.bank_evidence.policy_version}` : "Not recorded"}</dd></div><div><dt>Assessed</dt><dd>{ultraFlexDateTime(state.bank_evidence?.checked_at)}</dd></div><div><dt>Operating account</dt><dd>{selectedAccount?.label || (assessment?.selected_account_key ? "Selected account · see Financials" : "Needs selection in Financials")}</dd></div><div><dt>Distinct active MCA obligations</dt><dd>{assessment?.active_mca_count ?? "Not verified"}</dd></div>{state.target_at ? <div><dt>Review target</dt><dd>{ultraFlexDateTime(state.target_at)}{state.overdue ? " · Overdue" : ""}</dd></div> : null}</dl>
      <p className={styles.note}>The bank screen is an evidence assessment. Only an actual lender decision is recorded as an approval or decline.</p>
      {state.result ? <Callout tone={state.result.decision === "approved" ? "ok" : "mut"}><strong>{state.result.decision === "approved" ? `Lender approved ${ultraFlexMoney(state.result.approved_amount)}` : "Lender declined this application"}</strong></Callout> : null}
      {assessment?.reasons?.length ? <ul className={styles.reasons}>{assessment.reasons.map((reason, index) => <li key={`${index}:${reason}`}>{reason}</li>)}</ul> : null}
      {assessment ? <details className={styles.details}><summary>Bank periods and evidence checks</summary><div className={styles.periods}>{assessment.periods.map((period, index) => <div className={styles.period} key={`${period.period_start}:${index}`}><strong>{period.period_start} – {period.period_end}</strong><dl><div><dt>Qualifying deposits</dt><dd>{ultraFlexMoney(period.qualifying_deposits)}</dd></div><div><dt>Operating deposit count</dt><dd>{period.qualifying_deposit_count ?? "Not verified"}</dd></div><div><dt>True average daily balance</dt><dd>{ultraFlexMoney(period.true_adb)}</dd></div></dl></div>)}</div>{assessment.checks.length ? <ul className={styles.checks}>{assessment.checks.map((check, index) => <li key={`${check.key}:${index}`}><CellChip tone={check.status === "pass" ? "ok" : "warn"}>{check.status === "pass" ? "Verified" : check.status === "enhanced" ? "Below minimum" : "Needs review"}</CellChip><div><p>{check.reason}</p>{check.period_start ? <small>{check.period_start} – {check.period_end}</small> : null}{check.evidence?.length ? <small>Evidence: {check.evidence.map(ref => `${ref.file_id}${ref.document_version != null ? ` · document v${ref.document_version}` : ""}${ref.analysis_version != null ? ` · analysis v${ref.analysis_version}` : ""}`).join("; ")}</small> : null}</div></li>)}</ul> : <p className={styles.note}>No verified period checks have been recorded.</p>}</details> : null}
      {state.can_release ? <section className={styles.action} aria-label="Release held UltraFlex application"><h4>Release after staff review</h4><p>Review the evidence and complete the required application and documents before sending this held application to Quidity.</p><label><span className="lbl">Release reason</span><Textarea aria-label="UltraFlex release reason" rows={2} minLength={8} maxLength={500} value={releaseReason} disabled={blocked} onChange={event => setReleaseReason(event.target.value)} /></label><Btn variant="pri" disabled={blocked || releaseReason.trim().length < 8} onClick={() => void mutate("release")}>{busy === "release" ? "Releasing…" : "Review and release to Quidity"}</Btn></section> : null}
      {state.can_record_decision ? <section className={styles.action} aria-label="Record actual lender decision"><h4>Record lender decision</h4><p>Upload the actual Quidity decision to this file first, then select that document as proof. Confirm it belongs to this application receipt.</p><fieldset disabled={blocked}><div className={styles.fields}><label><span className="lbl">Lender decision</span><Select aria-label="UltraFlex lender decision" value={decision} onChange={event => { setDecision(event.target.value); setValidation([]); }}><option value="">Select actual decision…</option><option value="approved">Approved</option><option value="declined">Declined</option></Select></label>{decision === "approved" ? <label><span className="lbl">Actual approved amount ($)</span><Input aria-label="UltraFlex approved amount" type="number" min={0.01} max={250000} step="0.01" value={amount} onChange={event => setAmount(event.target.value)} /></label> : null}<label className={styles.full}><span className="lbl">Staff-uploaded decision evidence</span><Select aria-label="UltraFlex decision evidence" value={evidenceFileId} onChange={event => setEvidenceFileId(event.target.value)}><option value="">Select lender decision document…</option>{state.evidence_files.map(file => <option key={file.id} value={file.id}>{file.name}</option>)}</Select></label></div></fieldset>{!state.evidence_files.length ? <Callout tone="warn">No staff-uploaded documents are available. Upload the lender decision in the file's documents area, then refresh this case.</Callout> : null}<Btn variant="pri" disabled={blocked || !decision || !evidenceFileId || (decision === "approved" && !amount)} onClick={() => void mutate("decision")}>{busy === "decision" ? "Recording…" : "Review and record decision"}</Btn></section> : null}
    </> : null}
    {validation.length ? <Callout tone="bad"><ul role="alert">{validation.map(issue => <li key={issue}>{issue}</li>)}</ul></Callout> : null}
    {error ? <Callout tone="bad"><span role="alert">{error}</span></Callout> : null}
    {uncertain ? <Callout tone="warn">Refresh the case to confirm its saved status before continuing.</Callout> : null}
    {notice ? <Callout tone="ok"><span role="status">{notice}</span></Callout> : null}
  </section>;
}
