"use client";

import { useEffect, useState } from "react";
import { Btn } from "@/components/ds";
import { V, type CssVars } from "@/components/design-system/cssVars";
import { Pill } from "@/components/design-system/primitives";
import { Icon } from "@/components/design-system/Icon";
import { RightPanel } from "@/components/design-system/RightPanel";
import { useInviteUser, useReferralCompanies } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { CONSOLE_LABELS, GRANTABLE_CONSOLES, INHERITED_CONSOLES } from "@/lib/consoles";
import type { OperatorAccountAccessType, PartnerFirmPortalType, PartnerFirmType, TeamPartnerOnboarding } from "@/lib/types";
import { matchingPartnerCompany, partnerInviteRole, TEAM_PARTNER_FIRM_TYPES, TEAM_PARTNER_WORKSPACES } from "@/lib/teamPartnerAccess";
import {
  roleAccessProfile,
  roleRequiresPartnerCompany,
  roleUsesHouseProfile,
  TEAM_ASSIGNABLE_ROLES,
} from "@/lib/roleAccess";

interface Props {
  open: boolean;
  onClose: () => void;
  onInvited?: () => void;
}

type AccessOption = { key: string; label: string; sub: string } &
  ({ role: Role; portal?: never } | { portal: PartnerFirmPortalType; role?: never });

const roleOptions: AccessOption[] = TEAM_ASSIGNABLE_ROLES.map((role) => {
  const profile = roleAccessProfile(role);
  return { key: role, role, label: profile.label, sub: profile.workspace + " — " + profile.scope };
});
const firmOptions: AccessOption[] = (["accountant", "broker"] as const).map(portal => ({
  portal,
  key: "firm-" + portal,
  label: TEAM_PARTNER_WORKSPACES[portal].label,
  sub: "Invite an approved owner or someone who works at an existing firm.",
}));
const accessOptions = [roleOptions[0], ...firmOptions, ...roleOptions.slice(1)];

export function InviteMemberDialog({ open, onClose, onInvited }: Props) {
  const invite = useInviteUser();
  const { data: companies = [] } = useReferralCompanies();
  const house = companies.find((c) => c.kind === "house") ?? null;
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ordinaryRole, setOrdinaryRole] = useState<Role>(Role.DEALER_PARTNER);
  const [firmPortal, setFirmPortal] = useState<PartnerFirmPortalType>();
  const [seat, setSeat] = useState<"owner" | "staff">("staff");
  const [firmType, setFirmType] = useState<PartnerFirmType | "">("");
  const [firmName, setFirmName] = useState("");
  const [ownerApproved, setOwnerApproved] = useState(false);
  const role = firmPortal ? partnerInviteRole(firmPortal, seat) : ordinaryRole;
  const [companyId, setCompanyId] = useState("");
  const [accountTypes, setAccountTypes] = useState<OperatorAccountAccessType[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail("");
      setName("");
      setPhone("");
      setOrdinaryRole(Role.DEALER_PARTNER);
      setFirmPortal(undefined);
      setSeat("staff");
      setFirmType("");
      setFirmName("");
      setOwnerApproved(false);
      setCompanyId("");
      setAccountTypes([]);
      setErr(null);
    }
  }, [open]);

  // Everyone is linked to a business relationship profile: the house for
  // staff, their own company for an external partner. The house is preselected
  // for staff roles; a partner picks (or the desk types) their company.
  const requiresPartnerCompany = roleRequiresPartnerCompany(role);
  const isStaff = roleUsesHouseProfile(role);
  const hasConsoleAccess = Boolean((INHERITED_CONSOLES[role] ?? []).length || (GRANTABLE_CONSOLES[role] ?? []).length);
  const chooseAccess = (option: AccessOption) => {
    if (option.portal) {
      if (firmPortal === option.portal) return;
      setFirmPortal(option.portal);
      setSeat("staff");
      setCompanyId("");
      setFirmType("");
      setFirmName("");
      setOwnerApproved(false);
      setAccountTypes([]);
      return;
    }
    setOrdinaryRole(option.role);
    setFirmPortal(undefined);
    const staff = roleUsesHouseProfile(option.role);
    const partner = roleRequiresPartnerCompany(option.role);
    setCompanyId(staff && house ? house.id : firmPortal || (partner && companyId === house?.id) ? "" : companyId);
    const grantable = GRANTABLE_CONSOLES[option.role] ?? [];
    setAccountTypes((current) => current.filter((item) => grantable.includes(item)));
  };
  const applicableFirms = firmPortal ? companies.filter(company => matchingPartnerCompany(company, firmPortal)) : [];
  const firmsAvailableForOwnerEnrollment = firmPortal && seat === "owner"
    ? companies.filter(company => company.kind === "referral_partner" && company.can_enroll_owner === true)
    : [];
  const existingOwnerFirm = firmsAvailableForOwnerEnrollment.find(company => company.id === companyId);
  const ownerFirmName = existingOwnerFirm?.name ?? firmName.trim();
  const onboarding: TeamPartnerOnboarding | undefined = firmPortal && (
    seat === "staff" ? { portal_type: firmPortal, seat }
      : firmType ? { portal_type: firmPortal, seat, firm_type: firmType, approve_owner: true }
      : undefined
  );
  useEffect(() => {
    if (open && isStaff && !companyId && house) setCompanyId(house.id);
  }, [open, isStaff, companyId, house]);
  const valid =
    /\S+@\S+\.\S+/.test(email) &&
    name.trim().length > 0 &&
    (firmPortal
      ? Boolean(onboarding && (seat === "owner"
        ? ownerFirmName && ownerApproved && (!companyId || existingOwnerFirm)
        : applicableFirms.some(company => company.id === companyId)))
      : !(requiresPartnerCompany || isStaff) || companyId.length > 0);

  const submit = async () => {
    if (!valid || invite.isPending) return;
    setErr(null);
    try {
      await invite.mutateAsync({
        email: email.trim(),
        name: name.trim(),
        role,
        ...(onboarding?.seat === "owner"
          ? {
              company_name: ownerFirmName,
              ...(existingOwnerFirm ? { referral_partner_company_id: existingOwnerFirm.id } : {}),
            }
          : { referral_partner_company_id: companyId || undefined }),
        ...(onboarding ? { partner_onboarding: onboarding } : {}),
        phone: phone.trim() || undefined,
        account_types: accountTypes,
      });
      onInvited?.();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Invite failed");
    }
  };

  return (
    <RightPanel
      open={open}
      onClose={onClose}
      eyebrow="Operator team"
      title="Invite member"
      ariaLabel="Invite team member"
      footer={
        <>
          <Btn onClick={onClose} disabled={invite.isPending}>Cancel</Btn>
          <Btn
            variant="pri"
            onClick={submit}
            disabled={!valid || invite.isPending}
            style={{
            }}
          >
            <Icon name="send" size={13} /> {invite.isPending ? "Sending…" : "Send invite"}
          </Btn>
        </>
      }
    >
      <Field label="Email">
        <input
          value={email}
          onChange={(e) => { setEmail(e.target.value); setOwnerApproved(false); }}
          aria-label="Email"
          placeholder="name@company.com"
          type="email"
          style={inputStyle()}
          autoFocus
        />
      </Field>
      <Field label="Name">
        <input
          value={name}
          onChange={(e) => { setName(e.target.value); setOwnerApproved(false); }}
          aria-label="Name"
          placeholder="Avery Park"
          style={inputStyle()}
        />
      </Field>
      <Field label={firmPortal && seat === "owner" ? "Mobile phone" : "Mobile phone (optional)"}>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="(973) 555-0148"
          inputMode="tel"
          style={inputStyle()}
        />
        <div style={{ fontSize: 11, color: V.ink3, marginTop: 6, lineHeight: 1.4 }}>
          {firmPortal && seat === "owner"
            ? "Required for the firm owner’s enrollment."
            : "Taken once. Staff are asked for it at first sign-in if it is left blank. It prints as the relationship manager’s phone on production agreements."}
        </div>
      </Field>

      <div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: V.ink3,
            letterSpacing: 1.0,
            textTransform: "uppercase",
            marginBottom: 8,
          }}
        >
          Access role
        </div>
        <p className="sub">Use Referral Partner for external introductions in any program. Real Estate Originators also work their own property pipeline and analysis tools.</p>
        <div role="radiogroup" aria-label="Access role" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {accessOptions.map((opt) => {
            const active = opt.portal ? firmPortal === opt.portal : !firmPortal && ordinaryRole === opt.role;
            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => chooseAccess(opt)}
                style={{
                  all: "unset",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: `1px solid ${active ? V.petrol : V.line}`,
                  background: active ? V.petrolSoft : V.surface2,
                }}
              >
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 999,
                    border: `2px solid ${active ? V.petrol : V.lineStrong}`,
                    background: active ? V.petrol : "transparent",
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: V.ink }}>{opt.label}</div>
                  <div style={{ fontSize: 11.5, color: V.ink3, marginTop: 2 }}>{opt.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {hasConsoleAccess ? (
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: V.ink3, letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>
            Console access
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["funding", "field_desk", "audit"] as OperatorAccountAccessType[]).map((product) => {
              const inherited = (INHERITED_CONSOLES[role] ?? []).includes(product);
              const grantable = (GRANTABLE_CONSOLES[role] ?? []).includes(product);
              const active = inherited || accountTypes.includes(product);
              return (
                <button
                  key={product}
                  type="button"
                  aria-pressed={active}
                  disabled={inherited || !grantable}
                  title={inherited ? "Included by the role" : grantable ? `${active ? "Remove" : "Allow"} sign-in to ${CONSOLE_LABELS[product]}` : product === "audit" ? "Audit comes with Field Desk for this role" : "Not available for this role"}
                  onClick={() => setAccountTypes((current) => active ? current.filter((item) => item !== product) : [...current, product])}
                  style={{ ...inputStyle(), width: "auto", cursor: inherited || !grantable ? "default" : "pointer", opacity: !inherited && !grantable ? 0.55 : 1, background: active ? V.petrolSoft : V.surface2, borderColor: active ? V.petrol : V.line }}
                >
                  {CONSOLE_LABELS[product]}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: V.ink3, marginTop: 6, lineHeight: 1.4 }}>
            The role sets what they can do. Consoles set which sign-ins they may use: Funding (app.), Field Desk (rep.), Audit (audit.). Consoles included by the role are always on.
          </div>
        </div>
      ) : null}

      {firmPortal ? (
        <>
          <Field label="Firm relationship">
            <select aria-label="Firm relationship" value={seat} onChange={event => {
              setSeat(event.target.value === "owner" ? "owner" : "staff");
              setCompanyId("");
              setOwnerApproved(false);
            }} style={inputStyle()}>
              <option value="staff">Staff at an existing firm</option>
              <option value="owner">Firm owner</option>
            </select>
          </Field>
          {seat === "owner" ? (
            <>
              {firmsAvailableForOwnerEnrollment.length > 0 ? <Field label="Firm profile">
                <select aria-label="Firm profile" value={companyId} onChange={event => {
                  setCompanyId(event.target.value);
                  setOwnerApproved(false);
                }} style={inputStyle()}>
                  <option value="">Create a new firm</option>
                  {firmsAvailableForOwnerEnrollment.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
                </select>
              </Field> : null}
              <Field label="Legal firm name">
                <input aria-label="Legal firm name" value={existingOwnerFirm?.name ?? firmName} readOnly={Boolean(existingOwnerFirm)} maxLength={255}
                  onChange={event => { setFirmName(event.target.value); setOwnerApproved(false); }} style={inputStyle()} />
              </Field>
              <Field label="Firm type">
                <select aria-label="Firm type" value={firmType}
                  onChange={event => { setFirmType(event.target.value as PartnerFirmType | ""); setOwnerApproved(false); }} style={inputStyle()}>
                  <option value="">Select a firm type…</option>
                  {TEAM_PARTNER_FIRM_TYPES[firmPortal].map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </Field>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <input type="checkbox" checked={ownerApproved} onChange={event => setOwnerApproved(event.target.checked)} />
                I approve this firm and confirm the invitee is authorized to sign its company agreement.
              </label>
              <p className="sub">The owner signs the firm’s Referral Protection Agreement and their own Platform Access Agreement after signing in.</p>
            </>
          ) : (
            <Field label="Existing firm">
              <select aria-label="Existing firm" value={companyId} onChange={event => setCompanyId(event.target.value)} style={inputStyle()}>
                <option value="">Select an existing firm…</option>
                {applicableFirms.map(company => <option key={company.id} value={company.id}>{company.name} · {company.signed ? "Agreement signed" : "Agreement pending"}</option>)}
              </select>
              {applicableFirms.length === 0 ? <p className="sub">No firms in this category are available. Use the owner invitation to enroll a firm.</p> : null}
              <p className="sub">Staff sign their own Platform Access Agreement. The firm’s authorized owner completes the company agreement.</p>
            </Field>
          )}
        </>
      ) : <Field label="Business relationship profile">
        <select aria-label="Business relationship profile" value={companyId} onChange={(event) => setCompanyId(event.target.value)} style={inputStyle()}>
          <option value="">{requiresPartnerCompany ? "Select their company…" : isStaff ? "Select the house…" : "None"}</option>
          {companies
            .filter(company => company.portal_type !== "accountant" && company.portal_type !== "broker")
            .filter((company) => requiresPartnerCompany ? company.kind !== "house" : isStaff ? company.kind === "house" : true)
            .map((company) => <option key={company.id} value={company.id}>{company.name} · {company.kind === "house" ? "House" : company.signed ? "Signed" : "Unsigned"}</option>)}
        </select>
        <div style={{ fontSize: 11, color: V.ink3, marginTop: 6, lineHeight: 1.4 }}>
          Everyone is linked to a profile: the house for staff, their company for a partner. The Production Package&apos;s sponsor defaults from it. A partner company must sign the Referral Protection Agreement before its people can use the platform or be a sponsor.
        </div>
      </Field>}

      {err && <Pill bg={V.dangerBg} color={V.danger}>{err}</Pill>}

      <div style={{ fontSize: 11, color: V.ink3, lineHeight: 1.5 }}>
        We&apos;ll send a Clerk invitation email. They sign up with that address; their role is honored on first sign-in.
      </div>
    </RightPanel>
  );
}

function Field({ label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          color: V.ink3,
          letterSpacing: 1.0,
          textTransform: "uppercase",
          marginBottom: 6,
        }}
      >
        {label}
      </div>
      {children}
    </div>
  );
}

function inputStyle(): React.CSSProperties {
  return {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 9,
    background: V.surface2,
    border: `1px solid ${V.line}`,
    color: V.ink,
    fontSize: 13,
    fontFamily: "inherit",
    outline: "none",
  };
}
