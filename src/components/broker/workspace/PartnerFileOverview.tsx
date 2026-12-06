"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { usePartnerApi, isPartnerAbort, partnerError } from "@/hooks/usePartnerApi";
import { PartnerLeadEditor } from "./PartnerLeadEditor";
import type { PartnerLead } from "@/lib/partnerWorkspace";
import { partnerDate } from "@/lib/partnerWorkspace";
import styles from "./PartnerWorkspace.module.css";
export function PartnerFileOverview({ lead, loading, onChanged, canEdit = true }: { canEdit?: boolean; lead?: PartnerLead; loading: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState(false), client = useQueryClient();
  if (!lead) return <p className={styles.muted}>{loading ? "Loading file information…" : "File details are unavailable. Refresh this file to check access."}</p>;
  return <div className={styles.detail}><section className={styles.section} aria-label="Client file overview"><div className={styles.toolbar}><h3>{lead.business_name || lead.contact_name}</h3>{canEdit ? <ActionIcon icon="pencil" label="Edit client file details" onClick={() => setEditing(true)} /> : null}</div><div className={styles.facts}><div><small>Client</small><strong>{lead.contact_name}</strong><span>{lead.email}</span><span>{lead.phone || "Phone not recorded"}</span></div><div><small>Progress</small><strong>{lead.archived ? "Archived" : lead.status.replaceAll("_", " ")}</strong><span>Assigned to {lead.assignee_name || "unassigned"}</span><span>{lead.follow_up_on ? `Follow up ${partnerDate(lead.follow_up_on)}` : "No follow-up date"}</span></div><div><small>Programs</small><span>{lead.program_keys.map(value => value.replaceAll("_", " ")).join(", ") || "Program review pending"}</span></div><div><small>Created</small><span>{partnerDate(lead.created_at)}</span></div></div><p className={styles.muted}>You prepare and coordinate the client file. Program eligibility, credit approval and funding decisions are reviewed by QC.</p></section>{editing ? <PartnerLeadEditor lead={lead} onClose={() => setEditing(false)} onSaved={() => { void client.invalidateQueries({ queryKey: ["partner-workspace"] }); onChanged(); }} /> : null}</div>;
}
export function PartnerEnableFinancials({ intakeId, onReady }: { intakeId: string; onReady: (profileId: string) => void }) {
  const { call } = usePartnerApi(intakeId), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function enable() { if (busy) return; setBusy(true); setError(""); try { const row = await call<{ id: string }>("/application-profiles/resolve", { method: "POST", body: JSON.stringify({ source_kind: "intake", source_id: intakeId }) }); onReady(row.id); } catch (cause) { if (!isPartnerAbort(cause)) setError(partnerError(cause)); } finally { setBusy(false); } }
  return <section className={styles.section}><h3>Financial forms & intelligence</h3><p>Open this file’s financial workspace, then record the client’s authorization evidence before preparing or viewing financial records.</p>{error ? <Callout tone="bad">{error}</Callout> : null}<div className={styles.actions}><Btn variant="pri" disabled={busy} onClick={() => void enable()}>{busy ? "Opening…" : "Open financial workspace"}</Btn></div></section>;
}
