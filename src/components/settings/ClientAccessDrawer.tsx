"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Btn, Callout, CellChip, Input, Panel, cx } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { Icon } from "@/components/design-system/Icon";
import {
  useClientAccessDetail,
  useCurrentUser,
  useInviteClientAccess,
  useResendClientInvite,
  useRevokeClientSessions,
  useUpdateClientAccess,
} from "@/hooks/useApi";
import type { AccessMutationResult, AuditBusinessScope, ClientAccessDetail, ClientAccessDirectoryRow, ProductAccountType } from "@/lib/types";
import { accessLabel, clientAccessRowId, formatDate, HISTORY_LABEL, labelize, LOGIN_TONE, passcodeSummary, shortId } from "./clientAccessLabels";
import styles from "./ClientAccessDrawer.module.css";
import { customerAccessDraft, type LoanAccessContext } from "../loan-portal/customerAccessDraft";

type Target = Pick<ClientAccessDirectoryRow, "subject_kind" | "subject_id">;
type Action = "save" | "resend" | "sessions";

const PRODUCTS: ProductAccountType[] = ["funding", "audit", "loans"];
const productLabel = (products: ProductAccountType[]) => PRODUCTS.filter(p => products.includes(p)).map(labelize).join(" + ") || "None";
const scopeKey = (scope: AuditBusinessScope) => scope.profile_id ? "profile:" + scope.profile_id : "dealer:" + scope.dealer_id;
const toggle = <T,>(items: T[], value: T) => items.includes(value) ? items.filter(item => item !== value) : [...items, value];

// Access to a Capital OS business covers all files under its dealer ID.
// Unlinked application files stay separate, including identically named ones.
function byBusiness(scopes: AuditBusinessScope[]) {
  const groups = new Map<string, AuditBusinessScope[]>();
  for (const scope of scopes) {
    const key = scope.dealer_id ? "dealer:" + scope.dealer_id : scopeKey(scope);
    const business = groups.get(key);
    if (business) business.push(scope);
    else groups.set(key, [scope]);
  }
  return [...groups.values()];
}

function businessCount(scopes: AuditBusinessScope[]) {
  const count = byBusiness(scopes).length;
  return count + (count === 1 ? " business" : " businesses");
}

function fileLabel(scope: AuditBusinessScope) {
  const vertical = scope.vertical.toLowerCase() === "mca" ? "MCA" : labelize(scope.vertical);
  const source = scope.profile_id ? labelize(scope.source_kind) : "Capital OS business";
  return [vertical, source, shortId(scope.profile_id ?? scope.dealer_id ?? "")].filter(Boolean).join(" · ");
}

function addBusinessLink(url: string | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const local = parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname);
    if (parsed.username || parsed.password || (parsed.protocol !== "https:" && !local)) return null;
    return parsed.origin + "/?addBusiness=1";
  } catch {
    return null;
  }
}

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
    [...(detail.loan_facility_ids ?? [])].sort(), detail.available_loan_facilities, detail.loan_portal_enabled,
    detail.audit_scopes.map(scope => [scopeKey(scope), scope.dealer_id, scope.business_name, scope.enabled_for_user,
      scope.source_kind, scope.source_id, scope.bucket_id, scope.vertical]).sort(),
  ]);
}

function opensIn(products: ProductAccountType[], suspended: boolean) {
  if (suspended) return "Sign-in blocked while suspended";
  if (products.includes("loans")) {
    if (products.includes("audit")) return products.includes("funding")
      ? "Capital OS first. The client can also open Funding and Loans."
      : "Capital OS first. The client can switch to Loans for payment schedules and support.";
    return products.includes("funding")
      ? "Funding for files and applications. Loans for payment schedules and support."
      : "Loans for payment schedules and support.";
  }
  if (products.includes("audit")) return products.includes("funding")
    ? "Capital OS first. The client can switch to loan files and applications."
    : "Capital OS for the selected businesses only.";
  return products.includes("funding") ? "Funding for loan files and applications." : "Choose at least one workspace.";
}

export function ClientAccessDrawer({ row, onClose, loanContext }: { row: Target | null; onClose: () => void; loanContext?: LoanAccessContext }) {
  return row ? <AccessRecord key={clientAccessRowId(row)} row={row} onClose={onClose} loanContext={loanContext} /> : null;
}

function AccessRecord({ row, onClose, loanContext }: { row: Target; onClose: () => void; loanContext?: LoanAccessContext }) {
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

  return <AccessEditor key={revision} initial={initial} detail={detail} row={row} onClose={onClose} loanContext={loanContext}
    reload={() => {
      if (fresh && !detail.error) { setInitial(fresh); setRevision(v => v + 1); }
      else void refetch();
    }} />;
}

function AccessEditor({ row, initial, detail, onClose, reload, loanContext }: {
  row: Target;
  initial: ClientAccessDetail;
  detail: ReturnType<typeof useClientAccessDetail>;
  onClose: () => void;
  reload: () => void;
  loanContext?: LoanAccessContext;
}) {
  const invite = useInviteClientAccess();
  const update = useUpdateClientAccess();
  const resend = useResendClientInvite();
  const revokeSessions = useRevokeClientSessions();
  const { data: operator } = useCurrentUser();
  const addBusiness = operator?.role === "super_admin" && operator.account_status === "active"
    ? addBusinessLink(operator.consoles?.find(console => console.key === "audit")?.url) : null;
  const subject = initial.subject;
  const isNew = !subject.user_id;
  const assigned = initial.audit_scopes.filter(scope => scope.enabled_for_user);
  const [email, setEmail] = useState(subject.email ?? "");
  const [name, setName] = useState(subject.client_name);
  const [products, setProducts] = useState(() => customerAccessDraft(initial, loanContext).products);
  const [selection, setSelection] = useState(() => assigned.map(scopeKey));
  const [loanSelection, setLoanSelection] = useState(() => customerAccessDraft(initial, loanContext).loans);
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
  const hintId = useId();
  const step = useRef<HTMLDivElement>(null);
  // The same drawer hosts all three steps. Starting review at the editor's
  // previous scroll position could hide the very changes being confirmed.
  useEffect(() => {
    const panel = step.current;
    if (!panel) return;
    panel.parentElement?.scrollTo({ top: 0 });
    panel.focus({ preventScroll: true });
  }, [action, result, error]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const hasAudit = products.includes("audit");
  const hasLoans = products.includes("loans");
  const selectedLoans = hasLoans && !suspended ? loanSelection : (initial.loan_facility_ids ?? []);
  const loanScopeValid = !hasLoans || suspended || ((selectedLoans.length > 0 || (!isNew && subject.account_types.includes("loans"))) && selectedLoans.every(id => initial.available_loan_facilities?.some(loan => loan.id === id)));
  // The API retains the associations while Audit or the login is disabled.
  // Only an active Audit grant can replace the remembered business list.
  const editingScopes = hasAudit && !suspended;
  const selected = editingScopes ? initial.audit_scopes.filter(scope => selection.includes(scopeKey(scope))) : assigned;
  const removed = assigned.filter(scope => !selected.includes(scope));
  const changed = productLabel(products) !== productLabel(subject.account_types) || suspended !== initiallySuspended
    || removed.length > 0 || selected.some(scope => !scope.enabled_for_user)
    || JSON.stringify([...selectedLoans].sort()) !== JSON.stringify([...(initial.loan_facility_ids ?? [])].sort());
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 500;
  const identityValid = !isNew || (subject.subject_kind !== "user" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !!name.trim());
  const selectable = (scope: AuditBusinessScope) => Boolean(scope.profile_id || (!isNew && scope.dealer_id && scope.enabled_for_user));
  const scopeValid = !editingScopes || (selected.length > 0 && selected.every(selectable));
  const unchanged = !isNew && !changed;
  const canReview = identityValid && scopeValid && loanScopeValid && (suspended || products.length > 0) && !unchanged;
  const stale = !detail.data || !matchesTarget(row, detail.data.subject) || accessVersion(initial) !== accessVersion(detail.data);
  const locked = busy || stale || Boolean(detail.error);
  const canResend = subject.login_state === "invited" || subject.login_state === "invite_failed";
  const canConfirm = reasonValid && (action === "save" ? canReview : !isNew && (action === "sessions" || (action === "resend" && canResend)));
  const actionText = action === "sessions" ? "Revoke sessions" : action === "resend" ? "Resend invitation"
    : isNew ? "Create and invite" : suspended && !initiallySuspended ? "Suspend login" : "Apply changes";

  const currentAccess = initiallySuspended ? "Sign-in suspended" : isNew ? "No login"
    : [productLabel(subject.account_types), subject.account_types.includes("audit") ? businessCount(assigned) : ""].filter(Boolean).join(" · ");
  function reviewGuidance() {
    if (!identityValid) return { text: "Enter the client’s name and a valid invitation email.", target: "identity", link: "Edit details" };
    if (!suspended && !products.length) return { text: "Select Funding, Audit or Loans to enable sign-in.", target: "products", link: "Choose access" };
    if (!loanScopeValid) return { text: "Choose at least one linked, closed loan to enable Loans.", target: "loans", link: "Choose loans" };
    if (!scopeValid) return initial.audit_scopes.some(selectable)
      ? { text: "Choose at least one business to enable Audit.", target: "businesses", link: "Choose businesses" }
      : { text: "Link a business file first or turn off Audit.", target: "businesses", link: "Business options" };
    if (unchanged) {
      if (initiallySuspended) return { text: "Sign-in is suspended. Clear Suspend login to restore access.", target: "login", link: "Edit sign-in" };
      const text = subject.login_state === "active"
        ? currentAccess + " already enabled. No pending changes."
        : "No pending changes. Check the invitation status.";
      return { text, target: "products", link: "Edit access" };
    }
    return { text: reasonValid ? "Ready to review." : "Ready to review. Add a reason before confirming.", target: "", link: "" };
  }
  const guidance = reviewGuidance();

  function jumpTo(target: string) {
    const section = step.current?.querySelector<HTMLElement>(`[data-access="${target}"]`);
    if (!section) return;
    section.scrollIntoView({ block: "nearest" });
    const control = section.querySelector<HTMLElement>("input:enabled, button:enabled") ?? section.querySelector<HTMLElement>("a[href]");
    control?.focus();
  }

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
        ...(hasLoans && !suspended ? { loan_facility_ids: selectedLoans } : {}),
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

  const reasonField = (
    <label className={styles.reason}>
      <span>
        <b>Reason for change</b>
        <span className={cx("sub", action && !reasonValid && styles.required)}>
          {action ? reasonValid ? "Recorded in access history" : "Required · 3–500 characters" : "Optional until review"}
        </span>
      </span>
      <Input aria-label="Reason for change" required={!!action} disabled={busy} minLength={3} maxLength={500}
        value={reason} onChange={e => setReason(e.target.value)} placeholder="Why is access changing?" />
    </label>
  );
  const footer = result ? <><span className="sp" /><Btn variant="pri" onClick={onClose}>Done</Btn></> : (
    <div className={styles.footer}>
      <Btn onClick={action ? () => review(null) : onClose} disabled={busy}>{action ? "Back" : "Cancel"}</Btn>
      <div className={styles.notice} id={hintId}>
        {!busy && (detail.error || stale) ? (
          <div role="alert" className={styles.required}>
            {detail.error ? "Unable to verify the latest access record." : "Access changed while you were editing."}{" "}
            <button type="button" disabled={detail.isFetching} onClick={() => { setError(""); reload(); }}>
              {detail.error ? "Retry" : "Reload access"}
            </button>
          </div>
        ) : action ? reasonField : (
          <div role="status" className={!canReview && !unchanged ? styles.required : undefined}>
            {guidance.text}{" "}
            {guidance.target && <button type="button" onClick={() => jumpTo(guidance.target)}>{guidance.link}</button>}
          </div>
        )}
      </div>
      {action
        ? <Btn variant="pri" aria-describedby={hintId} onClick={event => { if (event.detail <= 1) void confirm(); }}
            disabled={locked || !canConfirm}>{busy ? "Saving…" : actionText}</Btn>
        : <Btn variant="pri" aria-describedby={hintId} onClick={() => review("save")} disabled={locked || !canReview}>Review changes</Btn>}
    </div>
  );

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
    <div className={styles.stack} tabIndex={-1} ref={step}>
      {!result && !busy && (detail.error || stale) && <div className={styles.feedback} role="alert">
        <span>{detail.error ? detail.error.message : "Reload the record to review the current login and assignments. Your pending edits will be discarded."}</span>
      </div>}
      {result && action ? <AccessResult result={result} action={action} isNew={isNew} scopes={initial.audit_scopes} /> : action ? <>
        {error && !detail.error && !stale && <div role="alert" className={styles.error}>{error}</div>}
        <Callout tone="warn"><b>{actionText}</b> · The change takes effect when you confirm.</Callout>
        <Panel title="Effects" bodyClass={styles.details}>
          {loanContext && <ReviewRow label="This loan" value={`${loanContext.label} · ${(showDraft ? selectedLoans : initial.loan_facility_ids ?? []).includes(loanContext.facilityId) && reviewedProducts.includes("loans") && !reviewedSuspension ? "Access enabled" : "Access disabled"}`} />}
          <ReviewRow label="Client" value={name.trim()} />
          <ReviewRow label={isNew ? "Invite to" : "Login email"} value={email.trim() || "No email"} />
          {showDraft && <ReviewRow label="Current access" value={currentAccess} />}
          <ReviewRow label={showDraft ? "After confirmation" : "Account"} value={reviewedSuspension ? "Sign-in blocked" : productLabel(reviewedProducts)} />
          <ReviewRow label="Opens in" value={opensIn(reviewedProducts, reviewedSuspension)} />
          {(showDraft ? selectedLoans : initial.loan_facility_ids ?? []).length > 0 && <ReviewRow label="Loan facilities" value={(showDraft ? selectedLoans : initial.loan_facility_ids ?? []).map(id => initial.available_loan_facilities?.find(loan => loan.id === id)?.label ?? shortId(id)).join("; ")} />}
          {showDraft && hasLoans && !selectedLoans.length && <Callout tone="warn">No loans will be visible. The login and other workspace access stay enabled.</Callout>}
          {reviewedProducts.includes("loans") && !initial.loan_portal_enabled && <Callout tone="warn">Loans access will be saved. Customer entry remains unavailable until the portal rollout is enabled.</Callout>}
          {reviewedProducts.includes("audit") && !reviewedSuspension
            ? <ScopeReview label="Audit businesses" scopes={reviewedScopes} />
            : reviewedScopes.length > 0 && <ScopeReview label="Assignments retained" scopes={reviewedScopes} />}
          {showDraft && removed.length > 0 && <ScopeReview label="Remove access" scopes={removed} />}
          {showDraft && removed.some(scope => !scope.profile_id) && <Callout tone="warn">
            To reconnect a standalone business after removing it, a super admin must confirm the login from that business in Capital OS.
          </Callout>}
          <ReviewRow label="Login" value={action === "sessions" ? "Request sign-out on all devices. The account stays unchanged."
            : action === "resend" ? "Send a new invitation for the current account."
            : isNew ? "Create a new login and send the invitation by email."
            : suspended ? "Suspend sign-in and request session revocation."
            : initiallySuspended ? "Restore sign-in." : "Keep current sign-in status."} />
          <ReviewRow label="Data" value="Files, evidence, messages, room PINs and access history remain intact." />
        </Panel>
        {!showDraft && changed && <Callout tone="mut">Only this action will run. The unsaved workspace and status changes will not be applied.</Callout>}
      </> : <>
        {loanContext && <Callout tone="acc"><b>This servicing loan · {loanContext.label}</b><br />
          {initial.available_loan_facilities?.some(loan => loan.id === loanContext.facilityId)
            ? "Review the highlighted loan below. Changes require confirmation and a reason. Other selections remain as saved."
            : "This loan is no longer eligible for the selected account. Close this record, verify its linked owner, and refresh."}
          <Btn size="sm" onClick={() => jumpTo(hasLoans ? "loans" : "products")}>{hasLoans ? "Find this loan" : "Choose workspace access"}</Btn>
        </Callout>}
        {isNew && <div data-access="identity"><Panel title="Create a client login" sub="Confirm the recipient before inviting.">
          <div className="client-access-form-grid">
            <label><span className="lbl">Name</span><Input maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
            <label><span className="lbl">Email</span><Input type="email" maxLength={320} value={email} onChange={e => setEmail(e.target.value)} /></label>
          </div>
          {!identityValid && <p className="sub">Enter the client’s name and a valid invitation email.</p>}
        </Panel></div>}
        {current.invitation_error && <p role="alert" className={styles.error}>{current.invitation_error}</p>}

        <div data-access="products"><Panel title="Workspace access" sub={"Current · " + currentAccess} bodyClass={styles.details}
          actions={<CellChip tone={LOGIN_TONE[subject.login_state]}>{accessLabel(subject)}</CellChip>}>
          <div className="row" role="group" aria-label="Account types">
            {PRODUCTS.map(product => {
              const active = products.includes(product);
              const modified = active !== subject.account_types.includes(product);
              return <button type="button" key={product} aria-label={labelize(product)} className={cx("cellchip", active ? "c-acc" : "c-mut", styles.chip)}
                aria-pressed={active} aria-describedby={descriptionId} onClick={() => setProducts(values => toggle(values, product))}>
                <Icon name={active ? "check" : "plus"} size={14} aria-hidden />{labelize(product)}
                {modified && <span>{active ? "· Adding" : "· Removing"}</span>}
              </button>;
            })}
          </div>
          <div id={descriptionId} className={styles.hints}>
            <span><b>Funding</b> opens this client’s loan files, applications and documents.</span>
            <span><b>Audit (Capital OS)</b> opens banking and readiness monitoring for selected businesses.</span>
            <span><b>Loans</b> opens servicing, payment reports, documents and support for selected closed loans.</span>
          </div>
          <Callout tone={suspended || !scopeValid || !loanScopeValid ? "warn" : "acc"}>
            {changed && <b>Proposed access · </b>}{!loanScopeValid ? "Select the closed loans this customer can manage."
              : !scopeValid ? "Choose the businesses this login can open in Capital OS." : opensIn(products, suspended)}
          </Callout>
        </Panel></div>

        {hasLoans && <div data-access="loans"><Panel title="Loan access" sub={`${selectedLoans.length} selected`}>
          {!initial.loan_portal_enabled && <Callout tone="warn">Portal rollout is off. You can configure access now; customer entry remains unavailable.</Callout>}
          <p className="sub">Select each closed facility this customer can service. Funding and Audit access remain separate.</p>
          {[...(initial.available_loan_facilities ?? [])].sort((a, b) => Number(b.id === loanContext?.facilityId) - Number(a.id === loanContext?.facilityId)).map(loan => <label className={cx("itemrow", styles.scope, loanContext?.facilityId === loan.id && "tone-acc")} key={loan.id}>
            <input type="checkbox" checked={selectedLoans.includes(loan.id)} disabled={suspended} onChange={() => setLoanSelection(ids => toggle(ids, loan.id))} />
            <span><b>{loan.label}{loanContext?.facilityId === loan.id ? " · This loan" : ""}</b><span className="sub">File {shortId(loan.profile_id)} · {loan.status}</span></span>
          </label>)}
          {selectedLoans.filter(id => !initial.available_loan_facilities?.some(loan => loan.id === id)).map(id => <label className={cx("itemrow", styles.scope)} key={id}>
            <input type="checkbox" checked disabled={suspended} onChange={() => setLoanSelection(ids => ids.filter(value => value !== id))} />
            <span><b>Unavailable loan · {shortId(id)}</b><span className="sub">This facility is no longer eligible. Remove its saved assignment before enabling Loans.</span></span>
          </label>)}
          {!initial.available_loan_facilities?.length && <p role="status">No linked, closed loans are available for this customer.</p>}
          {suspended && <p className="sub">Loan assignments stay on file during suspension.</p>}
        </Panel></div>}

        {hasAudit && <BusinessPicker scopes={initial.audit_scopes} selected={selected}
          suspended={suspended} selectable={selectable} addBusiness={addBusiness}
          onChange={(files, checked) => setSelection(previous => {
            const ids = files.map(scopeKey);
            return checked ? [...new Set([...previous, ...ids])] : previous.filter(id => !ids.includes(id));
          })} />}
        {!hasAudit && assigned.length > 0 && <Callout tone="mut">
          Audit access {subject.account_types.includes("audit") ? "will be" : "is"} off. Saved assignments for {businessCount(assigned)} stay on file.
        </Callout>}

        {!isNew && <label data-access="login" className={cx("itemrow", styles.scope)}>
          <input type="checkbox" aria-label="Suspend login" checked={suspended} onChange={e => setSuspended(e.target.checked)} />
          <span className="grow"><b>Suspend login</b><span className="sub">Blocks account sign-in and requests sign-out on all devices. Room PINs remain separate.</span></span>
          <CellChip tone={suspended ? "bad" : "mut"}>{suspended === initiallySuspended ? accessLabel(subject) : suspended ? "Will suspend" : "Will restore"}</CellChip>
        </label>}

        {reasonField}
        {!isNew && <div className="row">
          {canResend && <Btn size="sm" disabled={locked} onClick={() => review("resend")}><Icon name="mail" size={13} />Resend invite</Btn>}
          <Btn size="sm" disabled={locked} onClick={() => review("sessions")}><Icon name="shield" size={13} />Revoke sessions</Btn>
        </div>}

        {!isNew && <Panel title="Existing client login">
          <div className="client-access-form-grid">
            <label><span className="lbl">Name</span><Input value={name} disabled /></label>
            <label><span className="lbl">Email</span><Input value={email} disabled /></label>
          </div>
        </Panel>}
        <div className="client-access-summary">
          <div><span className="lbl">Last PIN/code sign-in</span><b>{formatDate(current.subject.last_passcode_signin_at ?? null, true)}</b>
            <span className="sub">{passcodeSummary(current.subject, true)}</span></div>
          <div><span className="lbl">Last active</span><b>{formatDate(current.subject.last_active_at)}</b></div>
          <div><span className="lbl">Files</span><b className="num">{current.subject.file_count}</b></div>
          <div><span className="lbl">Origin</span><b>{labelize(subject.origin)}</b></div>
        </div>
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

function BusinessFiles({ files }: { files: AuditBusinessScope[] }) {
  return <span className={styles.files}>
    <b>{files[0].business_name}</b>
    {files.map(file => <span key={scopeKey(file)} className="sub" title={file.profile_id ?? file.dealer_id ?? undefined}>
      {fileLabel(file)}
    </span>)}
  </span>;
}

function BusinessPicker({ scopes, selected, suspended, selectable, onChange, addBusiness }: {
  scopes: AuditBusinessScope[];
  selected: AuditBusinessScope[];
  suspended: boolean;
  selectable: (scope: AuditBusinessScope) => boolean;
  onChange: (files: AuditBusinessScope[], checked: boolean) => void;
  addBusiness: string | null;
}) {
  const [search, setSearch] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const businesses = byBusiness(scopes);
  const q = search.trim().toLowerCase();
  const matches = businesses.filter(files => (!selectedOnly || files.some(file => selected.includes(file))) &&
    files.some(file => [file.business_name, fileLabel(file), file.profile_id, file.dealer_id].join(" ").toLowerCase().includes(q)));
  return <div data-access="businesses">
    <Panel title="Audit business access" sub={businessCount(selected) + (suspended ? " retained" : " selected")}
      bodyClass={styles.details} actions={addBusiness ?
        <a className="btn sm" target="_blank" rel="noopener noreferrer" href={addBusiness}>
          <Icon name="plus" size={13} /> Add a business
        </a> : undefined}>
      <p className="sub">{suspended ? "Assignments stay on file during suspension. Restore sign-in to edit them."
        : "Choose one or more linked businesses for this login. Each business opens separately in Capital OS."}</p>
      {businesses.some(files => files.length > 1) && <p className="sub">
        Files linked to the same Capital OS business share access.
      </p>}
      {businesses.length > 4 && <div className={styles.filters}>
        <Input type="search" aria-label="Find a business" placeholder="Search businesses or file IDs"
          value={search} onChange={event => setSearch(event.target.value)} />
        <Btn size="sm" aria-pressed={selectedOnly} onClick={() => setSelectedOnly(!selectedOnly)}>
          {selectedOnly ? "Show all" : "Selected only"}
        </Btn>
      </div>}
      {matches.length > 0 ? (
        <div className={cx("client-access-scope-list", styles.list)} role="group" aria-label="Audit businesses">
          {matches.map(files => {
            const checked = files.every(file => selected.includes(file));
            const assigned = files.every(file => file.enabled_for_user);
            const unavailable = files.some(file => !selectable(file));
            return <label key={scopeKey(files[0])} className={cx("itemrow", styles.scope, checked && "tone-acc")}>
              <input type="checkbox" checked={checked} disabled={suspended || unavailable}
                onChange={event => onChange(files, event.target.checked)} />
              <BusinessFiles files={files} />
              {unavailable ? <CellChip tone="mut">Link required</CellChip>
                : checked !== assigned ? <CellChip tone={checked ? "acc" : "warn"}>{checked ? "Adding" : "Removing"}</CellChip>
                  : assigned ? <CellChip tone="ok">Assigned</CellChip> : null}
            </label>;
          })}
        </div>
      ) : businesses.length ? (
        <div className="row"><span role="status">No matching businesses.</span>
          <Btn size="sm" onClick={() => { setSearch(""); setSelectedOnly(false); }}>Clear search</Btn>
        </div>
      ) : <p className={styles.required}>No eligible business files are linked to this client.</p>}
      {addBusiness && <div className="sub">
        Missing a company? Add it in Capital OS and verify the owner’s login there. Reopen this record to load new assignments.
      </div>}
    </Panel>
  </div>;
}

function ScopeReview({ label, scopes }: { label: string; scopes: AuditBusinessScope[] }) {
  const businesses = byBusiness(scopes);
  return <div className="client-access-review-row">
    <span className="sub">{label}</span>
    <div className={styles.reviewList}>
      {label === "Audit businesses" && <b>{businesses.length} explicitly selected</b>}
      {businesses.map(files => <BusinessFiles key={scopeKey(files[0])} files={files} />)}
    </div>
  </div>;
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return <div className="client-access-review-row"><span className="sub">{label}</span><b>{value}</b></div>;
}

function AccessResult({ result, action, isNew, scopes }: {
  result: AccessMutationResult;
  action: Action;
  isNew: boolean;
  scopes: AuditBusinessScope[];
}) {
  const assignments = scopes.filter(file => file.profile_id
    ? result.audit_scope_ids.includes(file.profile_id)
    : file.dealer_id && result.audit_dealer_ids?.includes(file.dealer_id));
  const files = result.audit_scope_ids.length + (result.audit_dealer_ids?.length ?? 0);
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
        <ReviewRow label="Audit assignments" value={assignments.length === files ? businessCount(assignments) : files + " files"} />}
      <ReviewRow label="Invitation" value={result.invitation_sent ? "Accepted by provider" : inviteExpected ? "Not confirmed" : "No new invitation sent"} />
      <ReviewRow label="Sessions" value={result.sessions_revoked ? "Revoked" : revokeExpected ? "Not confirmed" : "No session change"} />
    </Panel>
  </>;
}
