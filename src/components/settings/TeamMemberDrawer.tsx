"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";


import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Btn, Callout, CellChip, Field, Input, Panel, Row, Select } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import {
  useAuthedApi,
  useDeleteUser,
  useDealerProspectUserAccess,
  useResendTeamInvite,
  useRevokeTeamSessions,
  useSendTeamPasswordReset,
  useSetTeamAccountStatus,
  useUpdateDealerProspectUserAccess,
  useUpdateUserRole,
} from "@/hooks/useApi";
import { CONSOLE_LABELS, GRANTABLE_CONSOLES, INHERITED_CONSOLES } from "@/lib/consoles";
import { Role } from "@/lib/enums.generated";
import {
  roleAccessProfile,
  roleRequiresPartnerCompany,
  roleUsesHouseProfile,
  teamRoleOptions,
  canUseReferralIntake,
  isReferralPartner,
} from "@/lib/roleAccess";
import type { OperatorAccountAccessType, PartnerFirmPortalType, ReferralCompany, UserRow } from "@/lib/types";
import { matchingPartnerCompany, TEAM_PARTNER_WORKSPACES, teamPartnerWorkspace } from "@/lib/teamPartnerAccess";

const CONSOLES: OperatorAccountAccessType[] = ["funding", "field_desk", "audit"];
const OUTREACH_ELIGIBLE_ROLES = new Set<Role>([
  Role.SUPER_ADMIN,
  Role.LOAN_EXEC,
  Role.FIELD_REP,
  Role.BROKER,
]);

function editableConsoleAccess(role: Role, values: OperatorAccountAccessType[]): OperatorAccountAccessType[] {
  const inherited = INHERITED_CONSOLES[role] ?? [];
  const grantable = GRANTABLE_CONSOLES[role] ?? [];
  const directGrants = values.filter((value) => grantable.includes(value));
  // /users returns effective consoles. A Broker with Field Desk therefore
  // also receives implied Audit, but Audit is not a direct Broker grant and
  // the PATCH contract correctly rejects it. Persist only inherited consoles
  // plus grants this role may actually hold.
  return [...new Set([...inherited, ...directGrants])];
}

function when(value?: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function TeamMemberDrawer({
  user,
  companies,
  currentUserId,
  onClose,
}: {
  user: UserRow | null;
  companies: ReferralCompany[];
  currentUserId?: string | null;
  onClose: () => void;
}) {
  const apiCall = useAuthedApi();
  const update = useUpdateUserRole();
  const outreachAccess = useDealerProspectUserAccess(Boolean(user));
  const updateOutreachAccess = useUpdateDealerProspectUserAccess();
  const remove = useDeleteUser();
  const resend = useResendTeamInvite();
  const reset = useSendTeamPasswordReset();
  const revokeSessions = useRevokeTeamSessions();
  const setStatus = useSetTeamAccountStatus();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>(Role.BROKER);
  const [companyId, setCompanyId] = useState("");
  const [accountTypes, setAccountTypes] = useState<OperatorAccountAccessType[]>([]);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [certificateBusy, setCertificateBusy] = useState(false);
  const [outreachEnabled, setOutreachEnabled] = useState(false);
  const [outreachDirty, setOutreachDirty] = useState(false);
  const [attachmentPortal, setAttachmentPortal] = useState<PartnerFirmPortalType | "">("");
  const [attachmentCompanyId, setAttachmentCompanyId] = useState("");
  const [attachmentConfirmed, setAttachmentConfirmed] = useState(false);
  const initializedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!user) {
      initializedUserId.current = null;
      return;
    }
    // React Query replaces the row object after each refetch. Preserve the
    // in-progress outreach draft and any partial-save warning for the same
    // person; only initialize again when the drawer changes users.
    if (initializedUserId.current === user.id) return;
    initializedUserId.current = user.id;
    setName(user.name);
    setPhone(user.phone || "");
    setRole(user.role);
    setCompanyId(user.referral_partner_company_id || "");
    setAccountTypes(editableConsoleAccess(user.role, user.account_types || []));
    setReason("");
    setNotice("");
    setError("");
    setConfirmRemove(false);
    setCertificateBusy(false);
    setOutreachEnabled(false);
    setOutreachDirty(false);
    setAttachmentPortal("");
    setAttachmentCompanyId("");
    setAttachmentConfirmed(false);
  }, [user]);

  const profile = roleAccessProfile(role);
  const isSelf = Boolean(user && currentUserId === user.id);
  const busy = update.isPending || remove.isPending || resend.isPending || reset.isPending
    || revokeSessions.isPending || setStatus.isPending || updateOutreachAccess.isPending;
  const partnerCompanyRequired = roleRequiresPartnerCompany(role);
  const houseProfileRequired = roleUsesHouseProfile(role);
  const hasConsoleAccess = Boolean((INHERITED_CONSOLES[role] ?? []).length || (GRANTABLE_CONSOLES[role] ?? []).length);
  const houseCompany = companies.find((company) => company.kind === "house");
  const selectedCompany = companies.find((company) => company.id === companyId);
  const linkedCompanyId = user?.referral_partner_company_id || companyId;
  const linkedCompany = companies.find(company => company.id === linkedCompanyId);
  const partnerWorkspace = teamPartnerWorkspace(user?.role ?? role, user?.partner_portal_type ?? linkedCompany?.portal_type);
  const canAttachPartner = Boolean(user && !isSelf && !linkedCompanyId && isReferralPartner(user.role)
    && user.partner_seat !== "owner" && user.account_status === "active" && user.login_state === "active");
  const attachableCompanies = attachmentPortal ? companies.filter(company => matchingPartnerCompany(company, attachmentPortal)) : [];
  const canSubmitAttachment = Boolean(attachmentPortal && attachmentConfirmed && attachableCompanies.some(company => company.id === attachmentCompanyId));
  const allowedCompanies = useMemo(
    () => companies
      .filter(company => company.id === linkedCompanyId || (company.portal_type !== "accountant" && company.portal_type !== "broker"))
      .filter(company => partnerCompanyRequired ? company.kind !== "house" : houseProfileRequired ? company.kind === "house" : true),
    [companies, houseProfileRequired, linkedCompanyId, partnerCompanyRequired],
  );
  const outreachRow = useMemo(
    () => outreachAccess.data?.items.find((item) => item.user_id === user?.id) ?? null,
    [outreachAccess.data?.items, user?.id],
  );
  // The access list intentionally excludes unsupported roles, but /users keeps
  // the persisted flag so a stale assignment can still be seen and revoked.
  const storedOutreachEnabled = outreachRow?.enabled ?? Boolean(user?.dealer_prospect_pipeline_enabled);
  const selectedOutreachEnabled = outreachDirty ? outreachEnabled : storedOutreachEnabled;
  const pendingFieldDeskAccess = (INHERITED_CONSOLES[role] ?? []).includes("field_desk")
    || accountTypes.includes("field_desk");
  const pendingOutreachEligible = Boolean(
    user
    && user.account_status !== "suspended"
    && pendingFieldDeskAccess
    && OUTREACH_ELIGIBLE_ROLES.has(role),
  );
  const outreachStatus = outreachAccess.isLoading
    ? { label: "Checking access", tone: "mut" as const }
    : outreachAccess.isError
      ? { label: "Unavailable", tone: "bad" as const }
      : selectedOutreachEnabled && !pendingOutreachEligible
        ? { label: "Assigned · not eligible", tone: "warn" as const }
        : selectedOutreachEnabled && !outreachAccess.data?.global_enabled
          ? { label: "Ready · master off", tone: "warn" as const }
          : selectedOutreachEnabled
            ? { label: "Enabled", tone: "ok" as const }
            : { label: "Off", tone: "mut" as const };

  if (!user) return null;

  const toggleConsole = (console: OperatorAccountAccessType) => {
    const inherited = (INHERITED_CONSOLES[role] ?? []).includes(console);
    const grantable = (GRANTABLE_CONSOLES[role] ?? []).includes(console);
    if (inherited || !grantable) return;
    setAccountTypes((current) => current.includes(console)
      ? current.filter((item) => item !== console)
      : [...current, console]);
  };

  const chooseRole = (next: Role) => {
    setRole(next);
    const inherited = INHERITED_CONSOLES[next] ?? [];
    const grantable = GRANTABLE_CONSOLES[next] ?? [];
    setAccountTypes((current) => [...new Set([...inherited, ...current.filter((item) => grantable.includes(item))])]);
    if ((next === Role.DEALER_PARTNER || next === Role.PROFESSIONAL_REFERRAL_PARTNER) && selectedCompany?.kind === "house") {
      setCompanyId("");
    } else if (roleUsesHouseProfile(next) && selectedCompany?.kind !== "house") {
      setCompanyId(houseCompany?.id ?? "");
    }
  };

  const run = async (action: () => Promise<{ message: string }>) => {
    setError("");
    setNotice("");
    try {
      const result = await action();
      setNotice(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The account action could not be completed.");
    }
  };

  const attachPartnerStaff = async () => {
    if (busy || !canAttachPartner || !canSubmitAttachment || !attachmentPortal) return;
    setError("");
    setNotice("");
    try {
      await update.mutateAsync({
        userId: user.id,
        referral_partner_company_id: attachmentCompanyId,
        partner_onboarding: { portal_type: attachmentPortal, seat: "staff", confirm_match: true, expected_email: user.email },
      });
      if (initializedUserId.current !== user.id) return;
      setCompanyId(attachmentCompanyId);
      setAttachmentPortal("");
      setAttachmentCompanyId("");
      setAttachmentConfirmed(false);
      setNotice("Member linked to the firm. Their role is unchanged.");
    } catch (reason) {
      if (initializedUserId.current === user.id) {
        setError(reason instanceof Error ? reason.message : "Firm access could not be updated.");
      }
    }
  };

  const save = async () => {
    if (partnerCompanyRequired && !companyId) {
      setError("Select the partner company before assigning this workspace.");
      return;
    }
    setError("");
    let memberAccessSaved = false;
    try {
      await update.mutateAsync({
        userId: user.id,
        name: name.trim(),
        phone: phone.trim() || null,
        role,
        // An empty house selection is omitted so a fresh deployment without a
        // seeded house row can still apply the role; the backend will link the
        // house automatically when it exists. A broker profile may be cleared.
        ...companyId
          ? { referral_partner_company_id: companyId }
          : houseProfileRequired
            ? {}
            : { referral_partner_company_id: null },
        account_types: editableConsoleAccess(role, accountTypes),
      });
      memberAccessSaved = true;
      if (outreachDirty) {
        await updateOutreachAccess.mutateAsync({
          userId: user.id,
          enabled: selectedOutreachEnabled,
          reason: reason.trim() || "Dealer outreach package changed from Team member access.",
        });
        setOutreachEnabled(selectedOutreachEnabled);
        setOutreachDirty(false);
      }
      setNotice(outreachDirty ? "Member access and dealer outreach package updated." : "Member access updated.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Member access could not be updated.";
      setError(memberAccessSaved
        ? `The member profile was saved, but the dealer outreach package could not be updated. ${message}`
        : message);
    }
  };

  const openPlatformAccessCertificate = async () => {
    setCertificateBusy(true);
    setError("");
    try {
      const result = await apiCall<{ download_url: string | null }>(`/contracts/platform_access/certificate?subject_id=${user.id}`);
      if (!result.download_url) throw new Error("The signed certificate is not available yet.");
      window.open(result.download_url, "_blank", "noopener,noreferrer");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The signed certificate could not be opened.");
    } finally {
      setCertificateBusy(false);
    }
  };

  const suspend = user.account_status !== "suspended";
  const loginTone = user.account_status === "suspended"
    ? "bad"
    : user.login_state === "active" ? "ok" : user.login_state === "invite_failed" ? "bad" : "warn";

  return <Drawer
    open
    onClose={onClose}
    title={user.name}
    sub={user.email + " · " + (partnerWorkspace?.workspace ?? profile.workspace)}
    width="lg"
    closeOnBackdrop={!busy}
    footer={<><Btn onClick={onClose} disabled={busy}>Close</Btn><span className="sp" /><Btn variant="pri" onClick={() => void save()} disabled={busy || !name.trim()}>Save access</Btn></>}
  >
    <div className="grid">
      <div className="client-access-summary">
        <div><span className="lbl">Login</span><CellChip tone={loginTone}>{(user.login_state || "not invited").replaceAll("_", " ")}</CellChip></div>
        <div><span className="lbl">Last active</span><b>{when(user.last_seen_at)}</b></div>
        <div><span className="lbl">Workspace</span><b>{partnerWorkspace?.workspace ?? profile.workspace}</b></div>
        <div><span className="lbl">Joined</span><b>{when(user.created_at)}</b></div>
      </div>

      {notice ? <Callout tone="acc">{notice}</Callout> : null}
      {error ? <Callout tone="bad">{error}</Callout> : null}

      <Panel title="Identity and contact">
        <div className="fldgrid two">
          <Field label="Name"><Input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Email"><Input aria-label="Email" value={user.email} disabled /></Field>
          <Field label="Mobile phone"><Input aria-label="Mobile phone" value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" placeholder="Add a mobile number" /></Field>
          <Field label="Business profile">
            <Select aria-label="Business profile" value={companyId} onChange={(event) => setCompanyId(event.target.value)} disabled={Boolean(partnerWorkspace)}>
              <option value="">Select a business profile…</option>
              {allowedCompanies.map((company) => <option key={company.id} value={company.id}>{company.name} · {company.kind === "house" ? "House" : company.signed ? "Signed" : "Unsigned"}</option>)}
            </Select>
          </Field>
        </div>
      </Panel>

      {partnerWorkspace ? (
        <Panel title="Firm workspace">
          <b>{partnerWorkspace.label} · {linkedCompany?.name ?? user.referral_partner_company_name}</b>
          {user.partner_seat === "owner" ? <CellChip>Firm owner</CellChip> : user.partner_seat === "staff" ? <CellChip>Firm staff</CellChip> : null}
        </Panel>
      ) : canAttachPartner ? (
        <Panel title="Attach to a firm" sub="Link this existing login as staff. Their access role stays the same.">
          <Field label="Firm workspace">
            <Select aria-label="Firm workspace" value={attachmentPortal} disabled={busy} onChange={event => {
              const value = event.target.value;
              setAttachmentPortal(value === "accountant" || value === "broker" ? value : "");
              setAttachmentCompanyId("");
              setAttachmentConfirmed(false);
            }}>
              <option value="">Choose a workspace…</option>
              <option value="accountant">{TEAM_PARTNER_WORKSPACES.accountant.label}</option>
              <option value="broker">{TEAM_PARTNER_WORKSPACES.broker.label}</option>
            </Select>
          </Field>
          {attachmentPortal ? <Field label="Existing firm">
            <Select aria-label="Existing firm" value={attachmentCompanyId} disabled={busy} onChange={event => {
              setAttachmentCompanyId(event.target.value);
              setAttachmentConfirmed(false);
            }}>
              <option value="">Select a firm…</option>
              {attachableCompanies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
            </Select>
            {!attachableCompanies.length ? <p className="sub">No firms are available in this category.</p> : null}
          </Field> : null}
          {attachmentCompanyId ? <label className="row">
            <input type="checkbox" checked={attachmentConfirmed} disabled={busy}
              onChange={event => setAttachmentConfirmed(event.target.checked)} />
            I confirm {user.email} belongs to this staff member at the selected firm.
          </label> : null}
          <Row><Btn onClick={() => void attachPartnerStaff()} disabled={busy || !canSubmitAttachment}>Attach staff</Btn></Row>
        </Panel>
      ) : null}

      <Panel title="Role and file access" sub={partnerWorkspace
        ? "This account’s firm and agreements determine its workspace."
        : "Referral Partners work across programs. Real Estate Originators also have property pipeline and analysis tools."}>
        <Field label="Access profile">
          <Select aria-label="Access profile" value={role} onChange={(event) => chooseRole(event.target.value as Role)} disabled={isSelf || Boolean(partnerWorkspace)}>
            {teamRoleOptions(user.role).map((value) => {
              const option = value === user.role && partnerWorkspace ? partnerWorkspace : roleAccessProfile(value);
              return <option key={value} value={value}>{option.label} · {option.workspace}</option>;
            })}
          </Select>
        </Field>
        <Callout tone={role === Role.DEALER_PARTNER ? "acc" : "mut"}><b>{partnerWorkspace?.label ?? profile.label}</b> · {profile.scope}</Callout>
        {hasConsoleAccess ? <div className="row">
          {CONSOLES.map((console) => {
            const inherited = (INHERITED_CONSOLES[role] ?? []).includes(console);
            const grantable = (GRANTABLE_CONSOLES[role] ?? []).includes(console);
            const active = inherited || accountTypes.includes(console);
            return <button
              key={console}
              type="button"
              className={`cellchip ${active ? "c-acc" : "c-mut"}`}
              aria-pressed={active}
              disabled={inherited || !grantable || busy}
              title={inherited ? "Included by this role" : grantable ? "Toggle this console" : "Unavailable for this role"}
              onClick={() => toggleConsole(console)}
            >{CONSOLE_LABELS[console]}{inherited ? " · included" : ""}</button>;
          })}
        </div> : <Callout tone="mut">{partnerWorkspace
          ? "Signs in through Funding and opens the firm’s partner portal."
          : "Role portal only · this role does not sign in to Funding, Field Desk, or Audit."}</Callout>}
        <div className={`team-outreach-package${selectedOutreachEnabled ? " on" : ""}`}>
          <div className="team-outreach-copy">
            <div className="row team-outreach-title">
              <b>Dealer outreach package</b>
              <CellChip tone={outreachStatus.tone}>{outreachStatus.label}</CellChip>
              {outreachAccess.data ? <CellChip tone={outreachAccess.data.global_enabled ? "acc" : "warn"}>{outreachAccess.data.global_enabled ? "System live" : "System off"}</CellChip> : null}
            </div>
            <span className="sub">Dealer prospect table and Kanban, AI-assisted email drafts, approved PDF collateral, internal notes, follow-ups, and AI Intake conversion.</span>
            <span className="team-outreach-path"><b>Where they open it:</b> Field Desk → Contacts → Pipeline</span>
            {!pendingOutreachEligible && !selectedOutreachEnabled ? <span className="sub">This package requires an active Field Representative, Loan Executive, Super Admin, or a Broker with Field Desk console access.</span> : null}
            {selectedOutreachEnabled && !pendingOutreachEligible ? <span className="sub">The assignment is stored but not active. Turn it off, or restore an eligible role and Field Desk access.</span> : null}
            {outreachAccess.isError ? <span className="sub">The outreach access service could not be loaded. Other member settings can still be saved.</span> : null}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={selectedOutreachEnabled}
            aria-label={`Dealer outreach package for ${user.name}`}
            className={`team-outreach-switch${selectedOutreachEnabled ? " on" : ""}`}
            disabled={busy || outreachAccess.isLoading || outreachAccess.isError || (!pendingOutreachEligible && !selectedOutreachEnabled)}
            title={!pendingOutreachEligible && !selectedOutreachEnabled ? "Give this user an eligible role and Field Desk access first" : `${selectedOutreachEnabled ? "Disable" : "Enable"} the dealer outreach package`}
            onClick={() => {
              setOutreachEnabled(!selectedOutreachEnabled);
              setOutreachDirty(true);
              setNotice("");
              setError("");
            }}
          >
            <span className="team-outreach-switch-track" aria-hidden="true"><i /></span>
            <strong>{selectedOutreachEnabled ? "Enabled" : "Off"}</strong>
          </button>
        </div>
      </Panel>

      <Panel title="Account actions" sub="Passwords remain private. Reset uses the account owner’s Clerk verification code.">
        <Field label="Reason for access changes">
          <Input aria-label="Reason for access changes" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Required to suspend or reactivate (8+ characters)" />
        </Field>
        <Row>
          {user.login_state === "active" || user.login_state === "suspended" ? <Btn onClick={() => void run(() => reset.mutateAsync({ userId: user.id }))} disabled={busy}>Email password reset</Btn> : <Btn onClick={() => void run(() => resend.mutateAsync({ userId: user.id }))} disabled={busy}>Resend invitation</Btn>}
          <Btn onClick={() => void run(() => revokeSessions.mutateAsync({ userId: user.id }))} disabled={busy || isSelf || user.login_state !== "active"}>Revoke sessions</Btn>
          <Btn className={suspend ? "c-bad" : undefined} onClick={() => void run(() => setStatus.mutateAsync({ userId: user.id, body: { account_status: suspend ? "suspended" : "active", reason: reason.trim() } }))} disabled={busy || isSelf || reason.trim().length < 8}>{suspend ? "Suspend login" : "Reactivate login"}</Btn>
        </Row>
        {canUseReferralIntake(role) ? <Row>
          <Link className="btn" href={`/admin/ai-underwriter-leads?partner=${user.id}`}>Open this partner’s files</Link>
          <Link className="btn" href="/admin/ai-underwriter-leads">Start a referral file</Link>
        </Row> : null}
        <div className="sub">Files belong to a specific intake, loan, or document room—not directly to a login. Choose the file first, then upload there.</div>
      </Panel>

      <Panel title="Agreement and acknowledgment">
        <div className="row">
          {companyId ? <CellChip tone={selectedCompany?.kind === "house" || selectedCompany?.signed ? "ok" : "warn"}>{selectedCompany?.kind === "house" ? "House profile" : selectedCompany?.signed ? "Company agreement signed" : "Company agreement unsigned"}</CellChip> : <CellChip tone="warn">No business profile</CellChip>}
          {user.platform_access_signed_at ? <CellChip tone="ok">Platform access signed {when(user.platform_access_signed_at)}</CellChip> : partnerCompanyRequired ? <CellChip tone="warn">Platform access missing</CellChip> : null}
          <CellChip tone={user.acknowledgment_status === "current" ? "ok" : "warn"}>Acknowledgment {(user.acknowledgment_status || "unknown").replaceAll("_", " ")}</CellChip>
        </div>
        {user.platform_access_signed_at ? <Row><Btn onClick={() => void openPlatformAccessCertificate()} disabled={busy || certificateBusy}>{certificateBusy ? "Opening certificate…" : "Open signed Platform Access certificate"}</Btn></Row> : null}
      </Panel>

      {!isSelf ? <Panel title="Remove member" sub="Use suspension for a reversible access block. Removal preserves history but deletes the Clerk identity.">
        {confirmRemove ? <Row><Btn className="c-bad" onClick={() => void run(async () => { await remove.mutateAsync({ userId: user.id }); onClose(); return { message: "Member removed." }; })} disabled={busy}>Confirm removal</Btn><Btn onClick={() => setConfirmRemove(false)} disabled={busy}>Cancel</Btn></Row> : <ActionIcon icon={"trash"} label="Remove member…" onClick={() => setConfirmRemove(true)} disabled={busy} />}
      </Panel> : null}
    </div>
  </Drawer>;
}
