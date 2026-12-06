"use client";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Field, Input, PageHeader, Select } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import type { PartnerMember, PartnerWorkspace } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";
export function PartnerTeamView() {
  const { call } = usePartnerApi("team"), viewer = useCurrentUser(), client = useQueryClient();
  const workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me"), members = usePartnerRead<{ items: PartnerMember[] }>("/partner-workspace/members");
  const [invite, setInvite] = useState(false), [form, setForm] = useState({ name: "", email: "", send: false }), [removing, setRemoving] = useState<PartnerMember | null>(null), [handoff, setHandoff] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""); const pending = useRef(false);
  async function write() {
    if (pending.current || !workspace.data?.can_manage_team) return;
    if (!removing && (form.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) || !form.send)) { setError("Enter the team member’s name/email and confirm sending the invitation."); return; }
    if (removing && !handoff) { setError("Choose an active member to receive this person’s assigned files."); return; }
    pending.current = true; setBusy(true); setError("");
    try { await call(`/partner-workspace/members${removing ? `/${encodeURIComponent(removing.id)}` : ""}`, { method: removing ? "PATCH" : "POST", body: JSON.stringify(removing ? { active: false, handoff_user_id: handoff } : { name: form.name.trim(), email: form.email.trim(), send_invitation: true }) }); await client.invalidateQueries({ queryKey: ["partner-workspace"] }); setInvite(false); setRemoving(null); setForm({ name: "", email: "", send: false }); }
    catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); } finally { pending.current = false; setBusy(false); }
  }
  return <div className={styles.detail}><PageHeader title="Firm & team" lede={workspace.data?.company.name || "Your approved partner firm"} actions={workspace.data?.can_manage_team ? <Btn variant="pri" disabled={busy} onClick={() => setInvite(true)}>Invite team member</Btn> : undefined} />{members.error || workspace.error ? <Callout tone="bad">Firm access could not be loaded. Ask the QC team to confirm your membership.</Callout> : null}<p className={styles.muted}>{workspace.data?.is_admin ? "You manage this firm’s files, assignments and active team members." : "You can work with files assigned or shared with you. A firm administrator manages membership."}</p><div className={styles.list}>{members.data?.items.map(member => <div className={styles.file} key={member.id}><div className={styles.fileMain}><strong>{member.name}</strong><span>{member.email}</span><small>{member.active ? member.is_admin ? "Firm administrator" : "Active member" : "Inactive"}</small></div>{workspace.data?.can_manage_team && member.active && member.id !== viewer.data?.id ? <ActionIcon icon="close" label={`Deactivate ${member.name}`} tone="danger" disabled={busy} onClick={() => { setRemoving(member); setHandoff(""); setError(""); }} /> : null}</div>)}</div>
    {invite || removing ? <Drawer open onClose={() => { setInvite(false); setRemoving(null); }} title={removing ? `Deactivate ${removing.name}` : "Invite team member"} width="md" footer={<><Btn onClick={() => { setInvite(false); setRemoving(null); }}>Cancel</Btn><span className="sp" /><Btn variant="pri" disabled={busy} onClick={() => void write()}>{busy ? "Saving…" : removing ? "Deactivate & transfer files" : "Send team invitation"}</Btn></>}><div className={styles.detail}>{error ? <Callout tone="bad">{error}</Callout> : null}{removing ? <><p>Access will be removed. Choose who will receive the member’s assigned files.</p><Field label="Transfer assigned files to"><Select disabled={busy} aria-label="Transfer files to" value={handoff} onChange={e => setHandoff(e.target.value)}><option value="">Choose an active member</option>{members.data?.items.filter(m => m.active && m.id !== removing.id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field></> : <><Field label="Name"><Input disabled={busy} aria-label="Team member name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field><Field label="Email"><Input disabled={busy} aria-label="Team member email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field><label className={styles.inline}><input disabled={busy} type="checkbox" checked={form.send} onChange={e => setForm({ ...form, send: e.target.checked })} />Send this person an invitation to join our firm.</label></>}</div></Drawer> : null}
  </div>;
}
