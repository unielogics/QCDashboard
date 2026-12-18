"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Btn, Callout, CellChip, Input, Panel, cx } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { Icon } from "@/components/design-system/Icon";
import {
  useClientAccessDetail,
  useInviteClientAccess,
  useResendClientInvite,
  useRevokeClientSessions,
  useUpdateClientAccess,
} from "@/hooks/useApi";
import type { AccessMutationResult, AuditBusinessScope, ClientAccessDetail, ClientAccessDirectoryRow, ProductAccountType } from "@/lib/types";
import { accessLabel, clientAccessRowId, formatDate, HISTORY_LABEL, labelize, LOGIN_TONE, passcodeSummary, shortId } from "./clientAccessLabels";
import styles from "./ClientAccessDrawer.module.css";

type Target = Pick<ClientAccessDirectoryRow, "subject_kind" | "subject_id">;
type Action = "save" | "resend" | "sessions";

const PRODUCTS: ProductAccountType[] = ["funding", "audit"];
const productLabel = (products: ProductAccountType[]) => PRODUCTS.filter(p => products.includes(p)).map(labelize).join(" + ") || "None";
const scopeKey = (scope: AuditBusinessScope) => scope.profile_id ? "profile:" + scope.profile_id : "dealer:" + scope.dealer_id;
const scopeLabel = (scope: AuditBusinessScope) => scope.business_name + " · " + shortId(scope.profile_id ?? scope.dealer_id ?? "");
const toggle = <T,>(items: T[], value: T) => items.includes(value) ? items.filter(item => item !== value) : [...items, value];

function matchesTarget(row: Target, subject: ClientAccessDirectoryRow) {
  if (!subject) return false;
  const anonymous = subject.login_state === "no_login" || subject.login_state === "passcode";
  if (anonymous !== !subject.user_id) return false;
  // A standalone Audit login can gain a client record after a Funding grant.
  if (row.subject_kind === "user") return subject.user_id === row.subject_id;
  return clientAccessRowId(row) === clientAccessRowId(subject);
}

// A sign-in, activity timestamp or history refresh does not change the grant.
// A new login, assignment, or recipient must be reviewed again before writing.
function accessVersion(detail: ClientAccessDetail) {
  const s = detail.subject;
  return JSON.stringify([
    clientAccessRowId(s), s.user_id, s.client_id, s.email, s.client_name, s.account_status,
    s.login_state, productLabel(s.account_types),
    detail.audit_scopes.map(scope => [scopeKey(scope), scope.dealer_id, scope.business_name, scope.enabled_for_user]).sort(),
  ]);
}

function opensIn(products: ProductAccountType[], suspended: boolean) {
  if (suspended) return "Sign-in blocked while suspended";
  if (products.includes("audit")) return products.includes("funding")
    ? "Capital OS first. The client can switch to loan files and applications."
    : "Capital OS for the selected businesses only.";
  return products.includes("funding") ? "Funding for loan files and applications." : "Choose at least one workspace.";
}

export function ClientAccessDrawer({ row, onClose }: { row: Target | null; onClose: () => void }) {
  return row ? <AccessRecord key={clientAccessRowId(row)} row={row} onClose={onClose} /> : null;
}

function AccessRecord({ row, onClose }: { row: Target; onClose: () => void }) {
  const detail = useClientAccessDetail(row.subject_kind, row.subject_id);
  // The detail query always refetches on mount. Never enable editing from
  // a cached record before resolving the current login.
  const { refetch, isFetchedAfterMount, isFetching } = detail;
  const [initial, setInitial] = useState<ClientAccessDetail | null>(null);
  const [revision, setRevision] = useState(0);
  const fresh = detail.data && matchesTarget(row, detail.data.subject) ? detail.data : null;
  useEffect(() => {
    if (!initial && isFetchedAfterMount && fresh && !detail.error) setInitial(fresh);
  }, [initial, isFetchedAfterMount, fresh, detail.error]);

  if (!initial) {
    const error = detail.error?.message || (isFetchedAfterMount && !fresh ? "The selected access record could not be verified." : "");
    return <Drawer open title="Manage client access" onClose={onClose} width="md">
      {error ? <div className="grid"><div role="alert">{error}</div><Btn disabled={isFetching} onClick={() => void refetch()}>Retry</Btn></div>
        : <div role="status">Loading access record…</div>}
    </Drawer>;
  }

  return <AccessEditor key={revision} initial={initial} detail={detail} row={row} onClose={onClose}
    reload={() => {
      if (fresh && !detail.error) { setInitial(fresh); setRevision(v => v + 1); }
      else void refetch();
    }} />;
}

function AccessEditor({ row, initial, detail, onClose, reload }: {
  row: Target;
  initial: ClientAccessDetail;
  detail: ReturnType<typeof useClientAccessDetail>;
  onClose: () => void;
  reload: () => void;
}) {
  const invite = useInviteClientAccess();
  const update = useUpdateClientAccess();
  const resend = useResendClientInvite();
  const revokeSessions = useRevokeClientSessions();
  const subject = initial.subject;
  const isNew = !subject.user_id;
  const assigned = initial.audit_scopes.filter(scope => scope.enabled_for_user);
  const [email, setEmail] = useState(subject.email ?? "");
  const [name, setName] = useState(subject.client_name);
  const [products, setProducts] = useState(subject.account_types);
  const [selection, setSelection] = useState(() => assigned.map(scopeKey));
  const initiallySuspended = subject.account_status === "suspended" || subject.login_state === "suspended";
  const [suspended, setSuspended] = useState(initiallySuspended);
  const [reason, setReason] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const [result, setResult] = useState<AccessMutationResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const descriptionId = useId();
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const hasAudit = products.includes("audit");
  // The API retains the associations while Audit or the login is disabled.
  // Only an active Audit grant can replace the remembered business list.
  const editingScopes = hasAudit && !suspended;
  const selected = editingScopes ? initial.audit_scopes.filter(scope => selection.includes(scopeKey(scope))) : assigned;
  const removed = assigned.filter(scope => !selected.includes(scope));
  const changed = productLabel(products) !== productLabel(subject.account_types) || suspended !== initiallySuspended
    || removed.length > 0 || selected.some(scope => !scope.enabled_for_user);
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 500;
  const identityValid = !isNew || (subject.subject_kind !== "user" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !!name.trim());
  const scopeValid = !editingScopes || (selected.length > 0 && selected.every(scope => scope.profile_id || (!isNew && scope.dealer_id)));
  const canReview = reasonValid && identityValid && scopeValid && (suspended || products.length > 0) && (isNew || changed);
  const stale = !detail.data || !matchesTarget(row, detail.data.subject) || accessVersion(initial) !== accessVersion(detail.data);
  const locked = busy || stale || Boolean(detail.error);
  const canResend = subject.login_state === "invited" || subject.login_state === "invite_failed";
  const canConfirm = action === "save" ? canReview : reasonValid && !isNew && (action === "sessions" || (action === "resend" && canResend));
  const actionText = action === "sessions" ? "Revoke sessions" : action === "resend" ? "Resend invitation"
    : isNew ? "Create and invite" : suspended && !initiallySuspended ? "Suspend login" : "Apply changes";

  function review(next: Action | null) {
    setError("");
    setAction(next);
  }

  async function confirm() {
    if (running.current || !action || !canConfirm || locked || result) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      // Re-read after review. A new invitation can link a previously anonymous
      // intake, and another operator may have changed an existing assignment.
      const latest = await detail.refetch({ throwOnError: true });
      if (!mounted.current) return;
      const current = latest.data;
      if (!current || !matchesTarget(row, current.subject) || accessVersion(current) !== accessVersion(initial)) return;
      const { user_id: userId, subject_kind, subject_id } = current.subject;
      const note = reason.trim();
      const grants = {
        account_types: PRODUCTS.filter(product => products.includes(product)),
        audit_profile_ids: hasAudit ? selected.flatMap(scope => scope.profile_id ? [scope.profile_id] : []) : [],
        reason: note,
      };
      let response: AccessMutationResult;
      if (action === "resend" && userId) {
        response = await resend.mutateAsync({ userId, reason: note });
      } else if (action === "sessions" && userId) {
        response = await revokeSessions.mutateAsync({ userId, reason: note });
      } else if (action === "save" && userId) {
        response = await update.mutateAsync({
          userId, ...grants, account_status: suspended ? "suspended" : "active",
          audit_dealer_ids: hasAudit ? selected.flatMap(scope => !scope.profile_id && scope.dealer_id ? [scope.dealer_id] : []) : [],
        });
      } else if (action === "save" && subject_kind !== "user") {
        response = await invite.mutateAsync({ ...grants, subject_kind, subject_id, email: email.trim(), name: name.trim() });
      } else {
        throw new Error("This login is no longer available. Reopen the access record.");
      }
      if (mounted.current) setResult(response);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : "Unable to confirm the access change. Check the login before retrying.");
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const footer = result ? <><span className="sp" /><Btn variant="pri" onClick={onClose}>Done</Btn></> : action ? <>
    <Btn onClick={() => review(null)} disabled={busy}>Back</Btn>
    <span className="sp" />
    <Btn variant="pri" onClick={event => { if (event.detail <= 1) void confirm(); }} disabled={locked || !canConfirm}>{busy ? "Saving…" : actionText}</Btn>
  </> : <>
    <Btn onClick={onClose}>Cancel</Btn>
    <span className="sp" />
    <Btn variant="pri" onClick={() => review("save")} disabled={locked || !canReview}>Review changes</Btn>
  </>;

  const showDraft = action === "save";
  const reviewedProducts = showDraft ? products : subject.account_types;
  const reviewedScopes = showDraft ? selected : assigned;
  const reviewedSuspension = showDraft ? suspended : initiallySuspended;
  const current = !stale && detail.data ? detail.data : initial;

  const partial = result && ((action === "sessions" && !result.sessions_revoked) ||
    (action === "resend" && !result.invitation_sent) || (isNew && result.login_state === "invite_failed"));
  return <Drawer open title={partial ? "Check access results" : result ? "Access updated" : action ? "Review before running" : "Manage client access"}
    sub={[subject.client_name, subject.email || "No email"].join(" · ")}
    onClose={() => { if (!running.current) onClose(); }} closeOnBackdrop={!busy} width="lg"
    headerClass={styles.header} bodyClass={styles.body} footer={footer}>
    <div className={styles.stack}>
      {!result && !busy && (detail.error || stale) && <div className={styles.feedback} role="alert">
        <b>{detail.error ? "Unable to verify the latest access record." : "Access changed while you were editing."}</b>
        <span>{detail.error ? detail.error.message : "Reload the record to review the current login and assignments. Your pending edits will be discarded."}</span>
        <Btn size="sm" disabled={detail.isFetching} onClick={() => { setError(""); reload(); }}>{detail.error ? "Retry" : "Reload access"}</Btn>
      </div>}
      {result && action ? <AccessResult result={result} action={action} isNew={isNew} /> : action ? <>
        <Callout tone="warn"><b>{actionText}</b> · The change takes effect when you confirm.</Callout>
        <Panel title="Effects" bodyClass={styles.details}>
          <ReviewRow label="Client" value={name.trim()} />
          <ReviewRow label={isNew ? "Invite to" : "Login email"} value={email.trim() || "No email"} />
          <ReviewRow label="Account" value={productLabel(reviewedProducts)} />
          <ReviewRow label="Opens in" value={opensIn(reviewedProducts, reviewedSuspension)} />
          {reviewedProducts.includes("audit") && !reviewedSuspension
            ? <ReviewRow label="Audit files" value={reviewedScopes.length + " explicitly selected · " + reviewedScopes.map(scopeLabel).join(", ")} />
            : reviewedScopes.length > 0 && <ReviewRow label="Audit files" value={"Access off. Assignments retained for " + reviewedScopes.map(scopeLabel).join(", ")} />}
          {showDraft && removed.length > 0 && <ReviewRow label="Remove access" value={removed.map(scopeLabel).join(", ")} />}
          {showDraft && removed.some(scope => !scope.profile_id) && <Callout tone="warn">
            To reconnect a standalone business after removing it, a super admin must confirm the login from that business in Capital OS.
          </Callout>}
          <ReviewRow label="Login" value={action === "sessions" ? "Request sign-out on all devices. The account stays unchanged."
            : action === "resend" ? "Send a new invitation for the current account."
            : isNew ? "Create a new login and send the invitation by email."
            : suspended ? "Suspend sign-in and request session revocation."
            : initiallySuspended ? "Restore sign-in." : "Keep current sign-in status."} />
          <ReviewRow label="Data" value="Files, evidence, messages, room PINs and access history remain intact." />
          <ReviewRow label="Reason" value={reason.trim()} />
        </Panel>
        {!showDraft && changed && <Callout tone="mut">Only this action will run. The unsaved workspace and status changes will not be applied.</Callout>}
        {error && !detail.error && !stale && <div role="alert" className={styles.error}>{error}</div>}
      </> : <>
        <div className="client-access-summary client-access-summary--five">
          <div><span className="lbl">Login</span><CellChip tone={LOGIN_TONE[subject.login_state]}>{accessLabel(subject)}</CellChip></div>
          <div><span className="lbl">Last PIN/code sign-in</span><b>{formatDate(current.subject.last_passcode_signin_at ?? null, true)}</b>
            <span className="sub">{passcodeSummary(current.subject, true)}</span></div>
          <div><span className="lbl">Last active</span><b>{formatDate(current.subject.last_active_at)}</b></div>
          <div><span className="lbl">Files</span><b className="num">{current.subject.file_count}</b></div>
          <div><span className="lbl">Origin</span><b>{labelize(subject.origin)}</b></div>
        </div>

        <Panel title={isNew ? "Create a client login" : "Existing client login"}
          sub={isNew ? "Confirm the recipient before inviting." : "This account already has a login."}>
          <div className="client-access-form-grid">
            <label><span className="lbl">Name</span><Input maxLength={160} value={name} onChange={e => setName(e.target.value)} disabled={!isNew} /></label>
            <label><span className="lbl">Email</span><Input type="email" maxLength={320} value={email} onChange={e => setEmail(e.target.value)} disabled={!isNew} /></label>
          </div>
          {!identityValid && <p className="sub">Enter the client’s name and a valid invitation email.</p>}
          {current.invitation_error && <p role="alert" className={styles.error}>{current.invitation_error}</p>}
        </Panel>

        <Panel title="Workspace access" sub="Choose one or both." bodyClass={styles.details}>
          <div className="row" role="group" aria-label="Account types">
            {PRODUCTS.map(product => {
              const active = products.includes(product);
              return <button type="button" key={product} className={cx("cellchip", active ? "c-acc" : "c-mut", styles.chip)}
                aria-pressed={active} aria-describedby={descriptionId} onClick={() => setProducts(values => toggle(values, product))}>
                <Icon name={active ? "check" : "plus"} size={14} aria-hidden />{labelize(product)}
              </button>;
            })}
          </div>
          <div id={descriptionId} className={styles.hints}>
            <span><b>Funding</b> opens this client’s loan files, applications and documents.</span>
            <span><b>Audit (Capital OS)</b> opens banking and readiness monitoring for selected businesses.</span>
          </div>
          <Callout tone={suspended ? "warn" : "acc"}>{opensIn(products, suspended)}</Callout>
        </Panel>

        {hasAudit && <Panel title="Audit business access" sub={selected.length + (suspended ? " retained" : " selected")}>
          {suspended && <p className="sub">Assignments stay on file during suspension. Restore sign-in to edit them.</p>}
          <div className="client-access-scope-list">
            {initial.audit_scopes.map(scope => {
              const key = scopeKey(scope);
              const checked = suspended ? scope.enabled_for_user : selection.includes(key);
              const unavailable = suspended || (!scope.profile_id && (isNew || !scope.dealer_id));
              return <label key={key} className={cx("itemrow", styles.scope, checked && "tone-acc")}>
                <input type="checkbox" checked={checked} disabled={unavailable}
                  onChange={() => setSelection(values => toggle(values, key))} />
                <span className="grow"><b>{scope.business_name}</b>
                  <span className="sub">{labelize(scope.vertical)} · {scope.profile_id ? labelize(scope.source_kind) : "Capital OS business"} · {shortId(scope.profile_id ?? scope.dealer_id ?? "")}</span>
                </span>
                {scope.enabled_for_user && <CellChip tone={checked ? "ok" : "warn"}>{checked ? "Assigned" : "Remove"}</CellChip>}
              </label>;
            })}
          </div>
          {!scopeValid && <div role="status" className="sub">{initial.audit_scopes.length
            ? "Select at least one business for Audit access."
            : "No business files are available. Link a business before granting Audit access."}</div>}
        </Panel>}
        {!hasAudit && assigned.length > 0 && <Callout tone="mut">
          Audit access is off. Retained assignments · {assigned.map(scopeLabel).join(", ")}
        </Callout>}

        {!isNew && <label className={cx("itemrow", styles.scope)}>
          <input type="checkbox" aria-label="Suspend login" checked={suspended} onChange={e => setSuspended(e.target.checked)} />
          <span className="grow"><b>Suspend login</b><span className="sub">Blocks account sign-in and requests sign-out on all devices. Room PINs remain separate.</span></span>
          <CellChip tone={suspended ? "bad" : "mut"}>{suspended === initiallySuspended ? accessLabel(subject) : suspended ? "Will suspend" : "Will restore"}</CellChip>
        </label>}

        <label className={styles.reason}><span className="lbl">Reason for change</span>
          <Input required minLength={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="Required for access history (at least 3 characters)" />
        </label>
        {!isNew && <div className="row">
          {canResend && <Btn size="sm" disabled={!reasonValid || locked} onClick={() => review("resend")}><Icon name="mail" size={13} />Resend invite</Btn>}
          <Btn size="sm" disabled={!reasonValid || locked} onClick={() => review("sessions")}><Icon name="shield" size={13} />Revoke sessions</Btn>
        </div>}

        <Panel title="Access history" sub={current.access_history.length + " events"}>
          <div className="client-access-history">
            {current.access_history.map(event => <div className={cx("itemrow", styles.event)} key={event.id}>
              <Icon name="shield" size={13} />
              <span className="grow"><b>{HISTORY_LABEL[event.action] ?? labelize(event.action)}</b>
                <span className="sub">{event.reason || "No reason recorded"}</span>
              </span>
              <span className="sub">{formatDate(event.created_at, true)}</span>
            </div>)}
            {!current.access_history.length && <div className="sub">No access changes recorded.</div>}
          </div>
        </Panel>
      </>}
    </div>
  </Drawer>;
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return <div className="client-access-review-row"><span className="sub">{label}</span><b>{value}</b></div>;
}

function AccessResult({ result, action, isNew }: { result: AccessMutationResult; action: Action; isNew: boolean }) {
  const inviteExpected = action === "resend" || (action === "save" && isNew && result.login_state !== "active");
  const revokeExpected = action === "sessions" || (action === "save" && result.account_status === "suspended");
  const warning = inviteExpected && !result.invitation_sent ? "The invitation was not accepted. Reopen this login to resend it."
    : revokeExpected && !result.sessions_revoked ? "Session revocation was not confirmed. Check the login before retrying."
    : action === "save" && result.login_state === "active" && !result.clerk_synced ? "Access was saved, but sign-in provider synchronization was not confirmed." : null;
  return <>
    {warning ? <div role="alert" className={styles.feedback}>{warning}</div>
      : <div role="status" className="statusline c-ok"><Icon name="check" size={14} /> Access change completed</div>}
    <Panel title="Result" bodyClass={styles.details}>
      <ReviewRow label="Account types" value={productLabel(result.account_types)} />
      <ReviewRow label="Status" value={labelize(result.account_status)} />
      <ReviewRow label="Login" value={labelize(result.login_state)} />
      {action === "save" && result.account_types.includes("audit") &&
        <ReviewRow label="Audit files" value={(result.audit_scope_ids.length + (result.audit_dealer_ids?.length ?? 0)) + " assigned"} />}
      <ReviewRow label="Invitation" value={result.invitation_sent ? "Accepted by provider" : inviteExpected ? "Not confirmed" : "No new invitation sent"} />
      <ReviewRow label="Sessions" value={result.sessions_revoked ? "Revoked" : revokeExpected ? "Not confirmed" : "No session change"} />
    </Panel>
  </>;
}
