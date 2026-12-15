"use client";

import { useRef, useState } from "react";
import { Btn, Input } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { Icon } from "@/components/design-system/Icon";
import { businessProfileFieldProblem } from "@/lib/businessProfile";
import type { MiddeskProductionRead } from "@/lib/middeskProduction";
import styles from "./MiddeskReadiness.module.css";

const fields = [
  { key: "business_name", label: "Legal business name", max: 180, auto: "organization" },
  { key: "business_street", label: "Street address", max: 255, auto: "address-line1", kind: "street", short: "street" },
  { key: "business_city", label: "City", max: 120, auto: "address-level2", kind: "city", short: "city" },
  { key: "business_state", label: "State", max: 2, auto: "address-level1", kind: "state", short: "state" },
  { key: "business_zip", label: "ZIP code", max: 10, auto: "postal-code", kind: "zip", short: "ZIP" },
] as const;
type Field = typeof fields[number];
type Details = Record<Field["key"], string>;
export type SaveBusiness = (changes: Partial<Details>) => Promise<void>;

function detailsFor(business: NonNullable<MiddeskProductionRead["business"]>): Details {
  const address = business.address ?? business.address_defaults;
  return {
    business_name: business.legal_name?.trim() ?? "",
    business_street: address?.address_line1 ?? "",
    business_city: address?.city ?? "",
    business_state: address?.state ?? "",
    business_zip: address?.postal_code ?? "",
  };
}

function problem(field: Field, value: string) {
  if ("kind" in field) return businessProfileFieldProblem(field.kind, value);
  return value.trim() && value.trim().length <= field.max ? null : "Enter the registered legal name.";
}

function EditBusiness({ saved, onSave, onClose }: { saved: Details; onSave: SaveBusiness; onClose: () => void }) {
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const changes: Partial<Details> = {};
  for (const { key } of fields) {
    const value = draft[key].trim();
    if (value !== saved[key]) changes[key] = value;
  }
  const valid = fields.every(field => !problem(field, draft[field.key])) && Object.keys(changes).length > 0;
  async function save() {
    if (submitting.current || !valid) return;
    submitting.current = true;
    setSaving(true);
    setError(false);
    try {
      await onSave(changes);
      onClose();
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  return <Drawer open width="md" title="Edit business details"
    sub="Use the registered name, including LLC or Inc. if applicable, and the U.S. business address."
    onClose={() => { if (!submitting.current) onClose(); }}
    footer={<>
      <Btn type="button" disabled={saving} onClick={onClose}>Cancel</Btn>
      <Btn type="button" variant="pri" disabled={saving || !valid} onClick={() => void save()}>{saving ? "Saving…" : "Save details"}</Btn>
    </>}>
    <div className={styles.fields}>
      {fields.map(field => {
        const value = draft[field.key];
        const issue = value ? problem(field, value) : null;
        return <label key={field.key}>
          <span className="lbl">{field.label}</span>
          <Input required autoComplete={field.auto} disabled={saving} maxLength={field.max}
            aria-label={field.label} aria-invalid={Boolean(issue)} value={value}
            placeholder={field.key === "business_state" ? "e.g. FL" : undefined}
            onChange={event => {
              const text = event.target.value;
              setDraft({ ...draft, [field.key]: field.key === "business_state" ? text.toUpperCase() : text });
              setError(false);
            }} />
          {issue && <span className={styles.error}>{issue}</span>}
        </label>;
      })}
    </div>
    <p className="sub">Saves only the fields you change on this application. Saving does not order a search.</p>
    {error && <p role="alert" className={styles.error}>Could not confirm the changes. Check the details and try again.</p>}
  </Drawer>;
}

type Props = {
  data: MiddeskProductionRead;
  mismatched: boolean;
  busy: boolean;
  admin: boolean;
  onEnable?: () => void;
  onSave?: SaveBusiness;
  onEditContact?: () => void;
  onCheck: () => void;
};

function SetupItem({ title, icon, ready, text, note }: {
  title: string; icon: string; ready: boolean; text: string; note?: string;
}) {
  return <div className={styles.item} data-ready={ready}>
    <div className={styles.label}><Icon name={icon} size={16} aria-hidden="true" />{title}</div>
    <div className={styles.value}>
      <Icon name={ready ? "check" : "alert"} size={16} stroke={2.3} aria-hidden="true" />
      <strong>{text}</strong>
    </div>
    {note && <p>{note}</p>}
  </div>;
}

const restrictions = {
  archived: "This application is archived or pending deletion. Restore the file before enabling research.",
  dealer: "Live research requires an active dealer record outside training. Check the linked dealer.",
  sandbox_history: "This profile has sandbox research history. Use the original live application for production research.",
  relinked: "The saved permission belongs to a different file link. Ask an administrator to check the linked application.",
  configuration: "Ask an administrator to correct the Middesk file access settings before enabling research.",
};

export function MiddeskReadiness({ data, mismatched, busy, admin, onEnable, onSave, onEditContact, onCheck }: Props) {
  const [editing, setEditing] = useState(false);
  const state = data.activation?.state;
  const access = !data.activation && ((data.enabled && !data.block_reason) || data.block_reason === "business_identity_required");
  const restriction = data.activation?.reason;
  const check = <Btn disabled={busy} onClick={onCheck}>Check again</Btn>;
  const blocker = mismatched ? "File link changed. Reload the file before editing or enabling research."
    : state === "intake_required" ? "Link this profile to an active application before enabling research."
    : state === "restricted" ? (restriction ? restrictions[restriction] : "Research is restricted for this file. Ask a Super Admin to check the file link and live access settings.")
    : data.block_reason === "production_disabled" ? "Live Middesk verification is disabled. Ask an administrator to enable the integration."
    : data.block_reason === "credential_required" ? "Live Middesk credentials are missing. Contact an administrator."
    : null;
  if (blocker || !data.business) {
    const reason = blocker ?? (data.block_reason === "business_identity_required" || state === "can_enable" || state === "admin_required"
      ? (admin ? "Save the legal business name on the file to start verification." : "Ask a Super Admin to save the legal business name on this file to start verification.")
      : "Business details are unavailable. Check the linked application before ordering a search.");
    return <div className={styles.notice}>
      <div role="status"><strong>{blocker ? "File access" : "Business details"}</strong><div>{reason}</div></div>
      <div className={styles.actions}>
        {check}
        {!blocker && onEditContact && <Btn disabled={busy} onClick={onEditContact}>Edit contact</Btn>}
      </div>
    </div>;
  }
  const saved = detailsFor(data.business);
  const missing = fields.flatMap(field => "kind" in field && problem(field, saved[field.key]) ? [field.short] : []);
  const address = [saved.business_street, saved.business_city, [saved.business_state, saved.business_zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const nameReady = !problem(fields[0], saved.business_name);
  const count = Number(access) + Number(nameReady) + Number(!missing.length);
  const accessNote = access ? "Review the name and address before you confirm an order."
    : onEnable ? "Enabling access applies only to this application."
      : "Ask a Super Admin to enable research on this application.";
  return <div className={styles.setup}>
    <header className={styles.header}>
      <h3>{count === 3 ? "Ready to review" : "Verification setup"}</h3>
      <span className={styles.progress} role="status">
        <span className={styles.bars} aria-hidden="true">{[1, 2, 3].map(n => <i key={n} data-filled={n <= count} />)}</span>
        {count} of 3 ready
      </span>
    </header>
    <div className={styles.items}>
      <SetupItem title="File access" icon="lock" ready={access}
        text={access ? "Enabled" : onEnable ? "Live research is off" : "Admin access required"} note={accessNote} />
      <SetupItem title="Legal business name" icon="building" ready={nameReady}
        text={nameReady ? saved.business_name : "Add legal name"}
        note={!nameReady && !admin ? "Ask a Super Admin to save the legal business name." : "Check the spelling and legal suffix against the registration."} />
      <SetupItem title="U.S. business address" icon="pin" ready={!missing.length}
        text={missing.length ? "Add " + missing.join(", ") : address}
        note={missing.length ? (address || (access && !onSave ? "Enter the address when you review the order." : undefined)) : undefined} />
    </div>
    <div className={styles.bottom}>
      <p>Verify uses the name and address. No EIN required. Charges may apply only when you confirm an order.</p>
      <div className={styles.actions}>
        {onEnable && <Btn variant="pri" disabled={busy} onClick={onEnable}>Enable for this file</Btn>}
        {onSave && <Btn disabled={busy} onClick={() => setEditing(true)}><Icon name="pencil" size={14} aria-hidden="true" /> Edit business details</Btn>}
        {(!data.enabled || !access) && check}
      </div>
    </div>
    {editing && onSave && <EditBusiness key={data.identity_revision ?? JSON.stringify(saved)} saved={saved} onSave={onSave} onClose={() => setEditing(false)} />}
  </div>;
}
