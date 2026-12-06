"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Btn, Callout } from "@/components/ds";
import { usePartnerApi } from "@/hooks/usePartnerApi";
import { draftPath, type PartnerApplicationDraft } from "@/lib/partnerApplicationDraft";
import { partnerDate, type PartnerPage } from "@/lib/partnerWorkspace";
import styles from "./PartnerApplicationDraft.module.css";
type DraftSummary = Pick<PartnerApplicationDraft, "id" | "client" | "status" | "revision" | "expires_at" | "submission">;
export function PartnerApplicationDraftList() {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("drafts") === "1"), [offset, setOffset] = useState(0), { call, identity } = usePartnerApi("application-drafts");
  const query = useQuery({ queryKey: ["partner-application-drafts", identity, offset], enabled: open && Boolean(identity), retry: false, staleTime: 0, queryFn: ({ signal }) => call<PartnerPage<DraftSummary>>(`${draftPath()}?offset=${offset}&limit=25`, { signal }) });
  return <details className={styles.panel} open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Saved application drafts</summary>{open ? <div className={styles.stack}><div className={styles.toolbar}><p className={styles.note}>Private preparation drafts expire after seven inactive days. Uploads and AI processing are separate from application submission.</p><ActionIcon icon="refresh" label="Refresh saved application drafts" busy={query.isFetching} onClick={() => void query.refetch()} /></div>{query.error ? <Callout tone="bad">Saved drafts could not be loaded. Refresh to check your current access.</Callout> : query.isPending ? <p role="status">Loading private drafts…</p> : <>{query.data?.items.map(row => <div className={styles.resume} key={row.id}><div><strong>{row.client.business_name || row.client.full_name}</strong><small>{row.status} · {row.status === "draft" ? `expires ${partnerDate(row.expires_at)}` : row.submission ? `submitted ${partnerDate(row.submission.submitted_at)}` : "read only"}</small></div><ActionIcon icon={row.submission ? "eye" : "pencil"} label={`${row.status === "draft" ? "Resume" : "View"} application draft for ${row.client.full_name}`} href={`/broker/applications/new?draft=${encodeURIComponent(row.id)}`} /></div>)}{query.data && !query.data.items.length ? <p className={styles.empty}>No application drafts yet.</p> : null}<div className={styles.actions}><span className={styles.note}>{query.data?.total ?? 0} drafts</span><Btn disabled={!offset || query.isFetching} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous drafts</Btn><Btn disabled={!query.data || query.isFetching || offset + query.data.items.length >= query.data.total} onClick={() => setOffset(offset + 25)}>Next drafts</Btn></div></>}</div> : null}</details>;
}
