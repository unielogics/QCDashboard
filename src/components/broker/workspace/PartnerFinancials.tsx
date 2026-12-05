"use client";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Btn, Callout, CellChip, Field, Input, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { FinancialIntelligence } from "@/components/admin/FinancialIntelligence";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import type { SheetKind } from "@/components/sheet/types";
import type { IntakeResponse } from "@/lib/intake";
import { partnerDate } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";
const FinancialWorkspace = dynamic(() => import("@/components/application/FinancialWorkspace").then(m => m.FinancialWorkspace));
const scopes = [
  ["view_financial_documents", "View financial records"],
  ["prepare_financial_forms", "Prepare financial forms"],
  ["upload_financial_documents", "Upload financial evidence"],
  ["submit_to_qc", "Submit to QC for review"],
] as const;
type Authority = { id: string; source: "partner_recorded" | "client_room_acknowledged"; status: string; scopes: string[]; purpose: string; recipient: string; created_at: string; expires_at: string | null; acknowledged_at: string | null; acknowledged_name: string | null; source_reference?: string | null };
type AuthorityState = { profile_id: string; active_scopes: string[]; requires_authority: boolean; client_acknowledged: boolean; disclosure: string; current: Authority | null; history: Authority[] };
export function PartnerFinancials({ profileId, response, onReload }: { profileId: string; response: IntakeResponse; onReload: () => void }) {
  const path = `/application-profiles/${encodeURIComponent(profileId)}/partner-authority`;
  const authority = usePartnerRead<AuthorityState>(path, true, profileId), { call } = usePartnerApi(profileId), client = useQueryClient();
  const [editing, setEditing] = useState(false), [error, setError] = useState("");
  const [reviewKind, setReviewKind] = useState<SheetKind | null>(null);
  const [form, setForm] = useState({ purpose: "Prepare and review this client's funding application", recipient: "Qualified Commercial", source_reference: "", expires_at: "", authority_attested: false, scopes: ["view_financial_documents", "prepare_financial_forms", "upload_financial_documents"] as string[] });
  const [busy, setBusy] = useState(false); const pending = useRef(false), retry = useRef<{ signature: string; key: string } | null>(null);
  const refresh = async () => { await client.invalidateQueries({ queryKey: ["partner-workspace"] }); await client.invalidateQueries({ queryKey: ["financial-cockpit", profileId] }); };
  async function save() {
    if (pending.current) return;
    if (!form.authority_attested || !form.scopes.length || form.source_reference.trim().length < 3 || form.purpose.trim().length < 3 || form.recipient.trim().length < 3) { setError("Identify the client authorization evidence, permitted work, purpose and recipient, then confirm your record."); return; }
    const data = { scopes: form.scopes, purpose: form.purpose.trim(), recipient: form.recipient.trim(), source_reference: form.source_reference.trim(), expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null, authority_attested: true };
    const signature = JSON.stringify(data); if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    pending.current = true; setBusy(true); setError("");
    try { await call<AuthorityState>(path, { method: "POST", body: JSON.stringify({ ...data, idempotency_key: retry.current.key }) }); await refresh(); setEditing(false); }
    catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  async function revoke() {
    if (!authority.data?.current || pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try { await call(`${path}/${encodeURIComponent(authority.data.current.id)}/revoke`, { method: "POST", body: JSON.stringify({ reason: "Partner removed this recorded authority" }) }); await refresh(); }
    catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  const canView = authority.data?.active_scopes.includes("view_financial_documents"), canPrepare = authority.data?.active_scopes.includes("prepare_financial_forms");
  return <div className={styles.detail}>
    <section className={styles.section} aria-label="Client authorization"><div className={styles.toolbar}><div><h3>Client authorization</h3><span className={styles.muted}>{authority.data?.client_acknowledged ? "Client-room acknowledgement recorded" : authority.data?.current ? "Partner-recorded evidence · room acknowledgement pending" : "Authorization evidence needed"}</span></div><div className={styles.actions}><ActionIcon icon="refresh" label="Refresh client authorization" busy={authority.isFetching} onClick={() => void authority.refetch()} /><ActionIcon icon="pencil" label="Record client authorization evidence" onClick={() => setEditing(true)} />{authority.data?.current ? <ActionIcon icon="close" label="Revoke recorded client authorization" tone="danger" disabled={busy} onClick={() => void revoke()} /> : null}</div></div>
      <p className={styles.muted}>{authority.data?.disclosure || "Record the client's existing authorization before working with financial records. A partner record is distinct from a client's secure-room acknowledgement."}</p>
      {authority.data?.current ? <div className={styles.inline}><CellChip tone={authority.data.client_acknowledged ? "ok" : "warn"}>{authority.data.client_acknowledged ? "Client-room acknowledgement" : "Partner recorded"}</CellChip><span className={styles.muted}>{authority.data.current.scopes.map(value => scopes.find(([key]) => key === value)?.[1] ?? value).join(" · ")}</span></div> : null}
      {authority.error ? <Callout tone="bad">Authorization could not be checked. Current financial access is unavailable.</Callout> : null}{error && !editing ? <Callout tone="bad">{error}</Callout> : null}
      {authority.data?.history.length ? <details><summary>Authorization history · {authority.data.history.length}</summary>{authority.data.history.map(row => <div key={row.id} className={styles.section}><strong>{row.source === "client_room_acknowledged" ? "Client-room acknowledgement" : "Partner-recorded evidence"} · {row.status.replaceAll("_", " ")}</strong><span>{row.purpose} · {row.recipient}</span><small>{partnerDate(row.created_at)}{row.expires_at ? ` · Expires ${partnerDate(row.expires_at)}` : ""}</small></div>)}</details> : null}
    </section>
    <p className={styles.muted}>Prepared figures and add-back candidates are submitted for QC review. Room acknowledgement, QC approval and funding decisions remain separate.</p>
    {canView ? <FinancialIntelligence canManageRequests={false} key={`${profileId}:${authority.data?.current?.id}`} profileId={profileId} response={response} legacy={null} readiness={null} canEdit={Boolean(canPrepare)} onOpenFinancialAction={action => { if (canPrepare) setReviewKind(action.tool === "coverage" ? "debt_schedule" : "operating_plan"); }} onReload={onReload} /> : <div className={styles.empty}>{authority.isPending ? "Checking financial access…" : "Record current client authorization evidence to open financial forms and current DSCR / EBITDA."}</div>}
    {reviewKind && canPrepare && canView ? <FinancialWorkspace open profileId={profileId} initialKind={reviewKind} businessName={response.intake.business_name || response.intake.full_name} onClose={() => { setReviewKind(null); void refresh(); }} onPublished={refresh} /> : null}
    {editing ? <Drawer open onClose={() => setEditing(false)} title="Record client authorization evidence" sub="This records evidence supplied by the partner. It does not record a client acknowledgement." width="md" footer={<><Btn onClick={() => setEditing(false)}>Cancel</Btn><span className="sp" /><Btn variant="pri" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save evidence record"}</Btn></>}><div className={styles.detail}>{error ? <Callout tone="bad">{error}</Callout> : null}<Field label="Authorization reference"><Textarea disabled={busy} aria-label="Client authorization reference" placeholder="Document name, date and auditable location/reference" value={form.source_reference} maxLength={1000} onChange={e => setForm({ ...form, source_reference: e.target.value })} /></Field><fieldset><legend>Permitted work</legend>{scopes.map(([key, label]) => <label className={styles.inline} key={key}><input disabled={busy} type="checkbox" checked={form.scopes.includes(key)} onChange={e => setForm({ ...form, scopes: e.target.checked ? [...form.scopes, key] : form.scopes.filter(value => value !== key) })} />{label}</label>)}</fieldset><Field label="Purpose"><Input disabled={busy} aria-label="Authorization purpose" value={form.purpose} maxLength={1000} onChange={e => setForm({ ...form, purpose: e.target.value })} /></Field><Field label="Recipient"><Input disabled={busy} aria-label="Authorization recipient" value={form.recipient} maxLength={300} onChange={e => setForm({ ...form, recipient: e.target.value })} /></Field><Field label="Expires at (your local time, optional)"><Input disabled={busy} aria-label="Authorization expiry" type="datetime-local" value={form.expires_at} onChange={e => setForm({ ...form, expires_at: e.target.value })} /></Field><label className={styles.inline}><input disabled={busy} type="checkbox" checked={form.authority_attested} onChange={e => setForm({ ...form, authority_attested: e.target.checked })} />I am recording existing client authorization covering this work, purpose and recipient.</label><p className={styles.muted}>This does not establish that any particular tax-information consent requirement has been met. Keep the underlying authorization evidence.</p></div></Drawer> : null}
  </div>;
}
