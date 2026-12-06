"use client";
import { useEffect, useRef, useState } from "react";
import { Btn, Callout, Field, PageHeader, Select, Textarea } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { useSessionActivity } from "@/components/shell/SessionActivityProvider";
import { partnerDate, type PartnerPage, type PartnerWorkspace } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";

export type PartnerReferralCase = { id: string; target_company_id: string; target_company_name: string; intake_id: string | null; status: string; reason_kind: string; summary: string; service_state: string; service_city: string | null; service_zip: string | null; expected_version: number; created_at: string; updated_at: string; outcome: string | null; permission_status: string; can_respond: boolean; client_contact: { name: string; email: string; phone: string } | null };
export function PartnerReferralCases() {
  const [status, setStatus] = useState(""), [offset, setOffset] = useState(0), [selected, setSelected] = useState<{ row: PartnerReferralCase; action: "accepted" | "declined" | "outcome" } | null>(null), [reason, setReason] = useState(""), [outcome, setOutcome] = useState("completed"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [success, setSuccess] = useState("");
  const { call, identity } = usePartnerApi("referral-introductions"), live = useRef(identity); live.current = identity;
  const pending = useRef(false), operation = useRef<{ signature: string; key: string } | null>(null), activity = useSessionActivity();
  const workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me");
  const list = usePartnerRead<PartnerPage<PartnerReferralCase>>(`/partner-workspace/referral-cases?status=${status}&offset=${offset}&limit=25`, workspace.data?.is_admin === true);
  useEffect(() => { if (!success) return; const timer = setTimeout(() => setSuccess(""), 3000); return () => clearTimeout(timer); }, [success]);
  const selectedCurrent = selected ? list.data?.items.find(row => row.id === selected.row.id) : undefined;
  const currentChoice = selected && selectedCurrent?.can_respond && selectedCurrent.expected_version === selected.row.expected_version ? selected : null;
  useEffect(() => { if (selected && (list.isError || list.data && (!selectedCurrent?.can_respond || selectedCurrent.expected_version !== selected.row.expected_version))) { setSelected(null); setReason(""); setError("Introduction access or version changed. Refresh the list before responding."); } }, [selected, selectedCurrent, list.isError, list.data]);
  function open(row: PartnerReferralCase, action: "accepted" | "declined" | "outcome") { setSelected({ row, action }); setReason(""); setOutcome("completed"); setError(""); }
  async function decide() {
    const choice = currentChoice;
    if (!choice || !choice.row.can_respond || pending.current || reason.trim().length < 5) return;
    pending.current = true; setBusy(true); setError(""); const scope = identity;
    const body = { expected_version: choice.row.expected_version, reason: reason.trim(), ...(choice.action === "outcome" ? { outcome } : { decision: choice.action }) };
    const signature = JSON.stringify([choice.row.id, body]); if (operation.current?.signature !== signature) operation.current = { signature, key: crypto.randomUUID() };
    try {
      await call(`/partner-workspace/referral-cases/${encodeURIComponent(choice.row.id)}/${choice.action === "outcome" ? "outcome" : "decision"}`, { method: "POST", body: JSON.stringify({ ...body, idempotency_key: operation.current.key }) });
      if (scope !== live.current) return;
      setSelected(current => current?.row.id === choice.row.id ? null : current); operation.current = null;
      const text = choice.action === "outcome" ? "Introduction outcome saved." : choice.action === "accepted" ? "Introduction accepted. No financing documents were shared." : "Introduction declined.";
      setSuccess(text); activity.add?.({ id: crypto.randomUUID(), title: "Local introduction updated", body: text, href: "/broker/referrals" }); await list.refetch();
    } catch (cause) { if (scope === live.current && !isPartnerAbort(cause)) setError(partnerError(cause)); }
    finally { if (scope === live.current) { pending.current = false; setBusy(false); } }
  }
  return <div className={styles.detail}><PageHeader title="Local introductions" lede="Review introductions offered to your firm. Each introduction needs current client permission and QC review; accepting it grants no access to financing documents." actions={<ActionIcon icon="refresh" label="Refresh local introductions" busy={list.isFetching} onClick={() => void list.refetch()} />} />
    {workspace.data && !workspace.data.is_admin ? <Callout>Your firm administrator reviews and responds to introductions.</Callout> : <>
      <div className={styles.toolbar}><Field label="Introduction status"><Select aria-label="Introduction status" value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}><option value="">All introductions</option>{["offered", "accepted", "declined", "completed", "withdrawn"].map(value => <option value={value} key={value}>{value.replace(/^./, s => s.toUpperCase())}</option>)}</Select></Field><span className={styles.muted}>{list.data?.total ?? 0} introductions</span></div>
      {error || list.error ? <Callout tone="bad">{error || "Introductions could not be loaded. Refresh to check your current access."}</Callout> : null}{success ? <Callout tone="ok">{success}</Callout> : null}
      {!list.data && list.isPending ? <p role="status">Loading introductions…</p> : null}
      <div className={styles.list}>{list.data?.items.map(row => <article key={row.id} className={styles.section} aria-label={`${row.reason_kind.replaceAll("_", " ")} introduction`}><div className={styles.toolbar}><h2>{row.reason_kind.replaceAll("_", " ")}</h2><span className={styles.status}>{row.status} · {partnerDate(row.updated_at)}</span></div><p>{row.summary}</p><p className={styles.muted}>{[row.service_city, row.service_state, row.service_zip].filter(Boolean).join(", ")} · Permission: {row.permission_status.replaceAll("_", " ")}</p>{row.client_contact && ["offered", "accepted"].includes(row.status) ? <div className={styles.referralContact}><strong>{row.client_contact.name}</strong><span>{row.client_contact.email}</span><span>{row.client_contact.phone}</span><small>Contact information is available for this authorized introduction only.</small></div> : <p className={styles.muted}>Client contact information is not currently available.</p>}<div className={styles.actions}>{row.can_respond && row.status === "offered" ? <><ActionIcon icon="x" label={`Decline introduction ${row.id}`} disabled={busy} onClick={() => open(row, "declined")} /><Btn variant="pri" disabled={busy} onClick={() => open(row, "accepted")}>Accept introduction</Btn></> : row.can_respond && row.status === "accepted" ? <ActionIcon icon="pencil" label={`Record outcome for introduction ${row.id}`} disabled={busy} onClick={() => open(row, "outcome")} /> : null}</div></article>)}{list.data && !list.data.items.length ? <p className={styles.empty}>No introductions match this status. Update your firm’s preferences to be considered for relevant local work.</p> : null}</div>
      {list.data ? <div className={styles.pagination}><span>{list.data.total} introductions</span><div className={styles.actions}><Btn disabled={!offset || list.isFetching} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</Btn><Btn disabled={offset + list.data.items.length >= list.data.total || list.isFetching} onClick={() => setOffset(offset + 25)}>Next</Btn></div></div> : null}
    </>}
    {currentChoice ? <Drawer open width="md" title={currentChoice.action === "outcome" ? "Record introduction outcome" : currentChoice.action === "accepted" ? "Accept local introduction" : "Decline local introduction"} onClose={() => setSelected(null)} footer={<><Btn onClick={() => setSelected(null)}>Close</Btn><span className="sp" /><Btn variant="pri" disabled={busy || reason.trim().length < 5} onClick={() => void decide()}>{busy ? "Saving…" : "Confirm response"}</Btn></>}><div className={styles.detail}><p>{currentChoice.row.summary}</p><p className={styles.muted}>This response does not create a client engagement, share financial records, or promise compensation. Saving can finish after you close this dialog.</p>{error ? <Callout tone="bad">{error}</Callout> : null}{currentChoice.action === "outcome" ? <Field label="Outcome"><Select aria-label="Introduction outcome" value={outcome} onChange={event => setOutcome(event.target.value)} disabled={busy}><option value="completed">Completed</option><option value="unable_to_assist">Unable to assist</option><option value="client_declined">Client declined</option><option value="withdrawn">Withdrawn</option></Select></Field> : null}<Field label="Reason / outcome note"><Textarea aria-label="Introduction response reason" value={reason} rows={3} minLength={5} maxLength={1000} disabled={busy} onChange={event => setReason(event.target.value)} /></Field></div></Drawer> : null}
  </div>;
}
