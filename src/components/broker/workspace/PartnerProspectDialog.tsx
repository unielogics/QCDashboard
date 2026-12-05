"use client";
import { useRef, useState } from "react";
import { Btn, Callout, Field, Input, Select } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { useReferralPrograms } from "@/hooks/useReferralPrograms";
import type { PartnerMember, PartnerProspect, PartnerWorkspace } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";

export function PartnerProspectDialog({ prospect, onClose, onSaved, onConvert }: { prospect?: PartnerProspect; onClose: () => void; onSaved: () => void; onConvert?: (prospect: PartnerProspect) => void }) {
  const { call } = usePartnerApi(prospect?.id ?? "new-prospect"), programs = useReferralPrograms();
  const workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me");
  const members = usePartnerRead<{ items: PartnerMember[] }>("/partner-workspace/members");
  const [form, setForm] = useState({ business_name: prospect?.business_name ?? "", contact_name: prospect?.contact_name ?? "", email: prospect?.email ?? "", phone: prospect?.phone ?? "", program_key: prospect?.program_key ?? "", follow_up_on: prospect?.follow_up_on ?? "", assigned_user_id: prospect?.assigned_user_id ?? "", status: prospect?.status === "converted" ? "ready" : prospect?.status ?? "prospect" });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pending = useRef(false), retry = useRef<{ signature: string; key: string } | null>(null);
  const update = (key: keyof typeof form, value: string) => setForm(old => ({ ...old, [key]: value }));
  async function save() {
    if (pending.current) return;
    if (![form.business_name, form.contact_name, form.email, form.phone].some(value => value.trim())) { setError("Enter a client, business, email or phone to save this prospect."); return; }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError("Enter a valid email or leave it blank."); return; }
    const payload = { business_name: form.business_name.trim(), contact_name: form.contact_name.trim(), email: form.email.trim() || null, phone: form.phone.trim() || null, program_key: form.program_key || null, follow_up_on: form.follow_up_on || null, ...(workspace.data?.is_admin && form.assigned_user_id ? { assigned_user_id: form.assigned_user_id } : {}), ...(prospect ? { expected_version: prospect.expected_version, status: form.status } : {}) };
    const signature = JSON.stringify(payload); if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    pending.current = true; setBusy(true); setError("");
    try { await call<PartnerProspect>(`/partner-workspace/prospects${prospect ? `/${encodeURIComponent(prospect.id)}` : ""}`, { method: prospect ? "PATCH" : "POST", body: JSON.stringify(prospect ? payload : { ...payload, idempotency_key: retry.current.key }) }); onSaved(); onClose(); }
    catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Drawer open onClose={onClose} title={prospect ? "Saved prospect" : "Capture a prospect"} sub="Save what you know now. No client room is opened and no invitation is sent." width="md" footer={<><Btn onClick={onClose}>Cancel</Btn><span className="sp" />{prospect && onConvert && !prospect.converted_intake_id ? <Btn disabled={busy} onClick={() => onConvert({ ...prospect, ...form, email: form.email || null, phone: form.phone || null, follow_up_on: form.follow_up_on || null, program_key: form.program_key || null } as PartnerProspect)}>Start application</Btn> : null}<Btn variant="pri" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save prospect"}</Btn></>}>
    <div className={styles.detail}>{error ? <Callout tone="bad">{error}{prospect ? <p>Your entries are retained. Reopen the current prospect after a version conflict.</p> : null}</Callout> : null}<div className={styles.form}>
      <Field label="Client name"><Input disabled={busy} aria-label="Prospect client name" value={form.contact_name} onChange={e => update("contact_name", e.target.value)} maxLength={180} /></Field>
      <Field label="Business"><Input disabled={busy} aria-label="Prospect business" value={form.business_name} onChange={e => update("business_name", e.target.value)} maxLength={255} /></Field>
      <Field label="Email"><Input disabled={busy} aria-label="Prospect email" type="email" value={form.email} onChange={e => update("email", e.target.value)} /></Field>
      <Field label="Phone"><Input disabled={busy} aria-label="Prospect phone" type="tel" value={form.phone} onChange={e => update("phone", e.target.value)} /></Field>
      <Field label="Program"><Select disabled={busy} aria-label="Prospect program" value={form.program_key} onChange={e => update("program_key", e.target.value)}><option value="">Choose later</option>{programs.data?.map(p => <option key={p.program_key} value={p.program_key}>{p.name}</option>)}</Select></Field>
      <Field label="Follow up"><Input disabled={busy} aria-label="Prospect follow-up date" type="date" value={form.follow_up_on} onChange={e => update("follow_up_on", e.target.value)} /></Field>
      {prospect ? <Field label="Progress"><Select disabled={busy} aria-label="Prospect progress" value={form.status} onChange={e => update("status", e.target.value)}><option value="prospect">Prospect</option><option value="contacted">Contacted</option><option value="ready">Ready to apply</option></Select></Field> : null}
      {workspace.data?.is_admin ? <Field label="Assigned to"><Select disabled={busy} aria-label="Prospect assignee" value={form.assigned_user_id} onChange={e => update("assigned_user_id", e.target.value)}><option value="">Me</option>{members.data?.items.filter(m => m.active).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field> : null}
    </div></div>
  </Drawer>;
}
