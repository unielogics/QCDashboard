"use client";
import { useState } from "react";
import Link from "next/link";
import { Btn, Callout, Field, Input, PageHeader } from "@/components/ds";
import { isReferralPartner } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { useCurrentUser } from "@/hooks/useApi";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { partnerDate, type PartnerLead, type PartnerPage, type PartnerWorkspace } from "@/lib/partnerWorkspace";
import styles from "@/components/broker/workspace/PartnerWorkspace.module.css";
function Clients() {
  const [query, setQuery] = useState(""), [offset, setOffset] = useState(0);
  const workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me");
  const files = usePartnerRead<PartnerPage<PartnerLead>>(`/partner-workspace/leads?${new URLSearchParams({ q: query.trim(), status: "all", sort: "updated", offset: String(offset), limit: "25" })}`);
  return <div className={styles.detail}><PageHeader title="My clients" lede={workspace.data?.is_admin ? `${workspace.data.company.name} · client matters across your firm` : "Client matters assigned or shared with you, across programs"} actions={<Link className="btn pri" href="/broker/programs">Start a file</Link>} />
    <Field label="Search clients"><Input aria-label="Search my clients" placeholder="Client, business, email or phone" value={query} onChange={e => { setQuery(e.target.value); setOffset(0); }} /></Field>
    {files.isPending ? <p>Loading clients…</p> : null}{files.error ? <Callout tone="bad">Clients could not be loaded.<Btn onClick={() => void files.refetch()}>Try again</Btn></Callout> : null}
    {files.data && !files.data.items.length ? <div className={styles.empty}>No matching client matters. Capture a prospect or start a file from Files.</div> : null}
    <div className={styles.list}>{files.data?.items.map(file => <article className={styles.file} key={file.intake_id}><div className={styles.fileMain}><h2>{file.business_name || file.contact_name}</h2><span>{file.contact_name} · {file.email}{file.phone ? ` · ${file.phone}` : ""}</span><span className={styles.muted}>{file.program_keys.map(key => key.replaceAll("_", " ")).join(", ") || "Program review pending"}{file.archived ? " · Archived" : ""}</span><small>Assigned to {file.assignee_name || "unassigned"}{file.follow_up_on ? ` · Follow up ${partnerDate(file.follow_up_on)}` : ""}</small></div><Link className="btn" href={`/broker/ai-underwriter-leads?lead=${encodeURIComponent(file.intake_id)}`}>Open file</Link></article>)}</div>
    <p className={styles.muted}>Each matter stays separate so one contact representing multiple businesses does not merge client files.</p>
    {files.data ? <div className={styles.pagination}><span>{files.data.total} client matters</span><div className={styles.actions}><Btn disabled={!offset || files.isFetching} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</Btn><Btn disabled={offset + files.data.items.length >= files.data.total || files.isFetching} onClick={() => setOffset(offset + 25)}>Next</Btn></div></div> : null}
  </div>;
}
export default function ReferralClientsPage() { const viewer = useCurrentUser(); if (viewer.data && !isReferralPartner(viewer.data.role)) return <p><Link href="/clients">Open your existing client directory</Link></p>; return <Clients key={partnerViewerKey(viewer)} />; }
