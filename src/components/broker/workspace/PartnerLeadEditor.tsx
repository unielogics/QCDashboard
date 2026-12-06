"use client";
import { useRef, useState } from "react";
import { Btn, Callout, Field, Input, Select, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import type { PartnerLead, PartnerMember, PartnerWorkspace } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";
export function PartnerLeadEditor({ lead, onClose, onSaved }: { lead: PartnerLead; onClose: () => void; onSaved: () => void }) {
  const { call } = usePartnerApi(lead.id), workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me"), members = usePartnerRead<{ items: PartnerMember[] }>("/partner-workspace/members");
  const [form, setForm] = useState({ contact_name: lead.contact_name, business_name: lead.business_name ?? "", email: lead.email, phone: lead.phone ?? "", follow_up_on: lead.follow_up_on ?? "", assigned_user_id: lead.assigned_user_id ?? "", archived: lead.archived, collaborator_ids: lead.collaborator_ids ?? [], reason: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState(""); const pending = useRef(false);
  async function save() {
    if (pending.current) return;
    const payload: Record<string, unknown> = { expected_version: lead.expected_version, reason: form.reason.trim() };
    if (form.reason.trim().length < 3) { setError("Enter a brief reason for this change."); return; }
    if (form.contact_name !== lead.contact_name) { if (form.contact_name.trim().length < 2) { setError("Enter the client’s name."); return; } payload.contact_name = form.contact_name.trim(); }
    if (form.business_name !== (lead.business_name ?? "")) { if (!form.business_name.trim()) { setError("Enter the business name."); return; } payload.business_name = form.business_name.trim(); }
    if (form.email !== lead.email) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError("Enter a valid client email."); return; } payload.email = form.email.trim(); }
    if (form.phone !== (lead.phone ?? "")) { if (form.phone.trim().length < 7) { setError("Retain a complete client phone number when changing contact details."); return; } payload.phone = form.phone.trim() || null; }
    if (form.follow_up_on !== (lead.follow_up_on ?? "")) payload.follow_up_on = form.follow_up_on || null;
    if (form.archived !== lead.archived) payload.archived = form.archived;
    if (workspace.data?.is_admin) {
      if (form.assigned_user_id && form.assigned_user_id !== lead.assigned_user_id) payload.assigned_user_id = form.assigned_user_id;
      if (JSON.stringify([...form.collaborator_ids].sort()) !== JSON.stringify([...(lead.collaborator_ids ?? [])].sort())) payload.collaborator_ids = form.collaborator_ids;
    }
    if (Object.keys(payload).length === 2) { setError("No client file changes to save."); return; }
    pending.current = true; setBusy(true); setError("");
    try { await call(`/partner-workspace/leads/${encodeURIComponent(lead.id)}`, { method: "PATCH", body: JSON.stringify(payload) }); onSaved(); onClose(); }
    catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Drawer open onClose={onClose} title="Manage client file" sub="Contact changes invalidate previous client authorization evidence. Underwriting decisions remain with QC." width="md" footer={<><Btn onClick={onClose}>Cancel</Btn><span className="sp" /><Btn variant="pri" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</Btn></>}><div className={styles.detail}>{error ? <Callout tone="bad">{error}<p>Your entries remain here. After a conflict, reopen the latest file before saving again.</p></Callout> : null}<div className={styles.form}>
    <Field label="Client name"><Input disabled={busy} aria-label="Client contact name" value={form.contact_name} maxLength={180} onChange={e => setForm({ ...form, contact_name: e.target.value })} /></Field>
    <Field label="Business"><Input disabled={busy} aria-label="Client business name" value={form.business_name} maxLength={255} onChange={e => setForm({ ...form, business_name: e.target.value })} /></Field>
    <Field label="Email"><Input disabled={busy} aria-label="Client contact email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
    <Field label="Mobile"><Input disabled={busy} aria-label="Client contact mobile" type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></Field>
    <Field label="Follow up"><Input disabled={busy} aria-label="File follow-up date" type="date" value={form.follow_up_on} onChange={e => setForm({ ...form, follow_up_on: e.target.value })} /></Field>
    {workspace.data?.is_admin ? <Field label="Assigned to"><Select disabled={busy} aria-label="File assignee" value={form.assigned_user_id} onChange={e => setForm({ ...form, assigned_user_id: e.target.value })}><option value="">Choose a member</option>{members.data?.items.filter(m => m.active).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field> : null}
    {workspace.data?.is_admin ? <fieldset className={styles.wide}><legend>Share with team members</legend>{members.data?.items.filter(m => m.active && m.id !== form.assigned_user_id).map(m => <label className={styles.inline} key={m.id}><input type="checkbox" disabled={busy} checked={form.collaborator_ids.includes(m.id)} onChange={e => setForm({ ...form, collaborator_ids: e.target.checked ? [...form.collaborator_ids, m.id] : form.collaborator_ids.filter(id => id !== m.id) })} />{m.name}</label>)}</fieldset> : null}
    <label className={styles.inline}><input disabled={busy} type="checkbox" checked={form.archived} onChange={e => setForm({ ...form, archived: e.target.checked })} />Archive this file</label>
    <Field label="Reason for change"><Textarea disabled={busy} aria-label="Reason for file change" value={form.reason} maxLength={1000} onChange={e => setForm({ ...form, reason: e.target.value })} /></Field>
  </div></div></Drawer>;
}
