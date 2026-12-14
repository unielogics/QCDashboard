"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Field, Input, PageHeader, Select } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { FileTableEin } from "@/components/file/FileTableEin";
import { usePartnerRead } from "@/hooks/usePartnerRead";
import { PARTNER_NEW_FILE_PATH } from "@/lib/partnerPortalRoutes";
import { useReferralPrograms } from "@/hooks/useReferralPrograms";
import { partnerDate, partnerListQuery, type PartnerLead, type PartnerMember, type PartnerPage, type PartnerProspect, type PartnerWorkspace } from "@/lib/partnerWorkspace";
import { PartnerApplicationDraftList } from "./PartnerApplicationDraftList";
import { PartnerProspectDialog } from "./PartnerProspectDialog";
import { PartnerLeadEditor } from "./PartnerLeadEditor";
import styles from "./PartnerWorkspace.module.css";
import portalStyles from "./PartnerPortal.module.css";
import { PartnerFilesView, partnerFileButtonId, type PartnerFileCounts, type PartnerFileFilter, type PartnerFileStatus } from "./PartnerFilesView";
import { LivePartnerSubmittedFile } from "./LivePartnerSubmittedFile";

const initial = { q: "", status: "all", program: "", assignee: "", followUp: "", sort: "updated", offset: 0 };
function PartnerFileManagement({ onOpen, onStartFile, onConvert, onBack }: FileActions & { onBack: () => void }) {
  const [filters, setFilters] = useState(initial), [kind, setKind] = useState<"leads" | "prospects">("leads"), [view, setView] = useState("list");
  const [prospect, setProspect] = useState<PartnerProspect | "new" | null>(null), [editing, setEditing] = useState<PartnerLead | null>(null);
  const client = useQueryClient(), programs = useReferralPrograms(), workspace = usePartnerRead<PartnerWorkspace>("/partner-workspace/me"), members = usePartnerRead<{ items: PartnerMember[] }>("/partner-workspace/members");
  const path = partnerListQuery(filters, kind === "prospects");
  const files = usePartnerRead<PartnerPage<PartnerLead | PartnerProspect>>(path);
  const set = (key: keyof typeof filters, value: string) => setFilters(old => ({ ...old, [key]: value, offset: 0 }));
  const reload = () => { void client.invalidateQueries({ queryKey: ["partner-workspace"] }); };
  const rows = files.data?.items ?? [], total = files.data?.total ?? 0;
  const open = (row: PartnerLead | PartnerProspect) => kind === "prospects" ? setProspect(row as PartnerProspect) : onOpen((row as PartnerLead).intake_id);
  const card = (row: PartnerLead | PartnerProspect) => <div className={styles.file} key={row.id}><button type="button" className={`btnreset ${styles.fileMain}`} onClick={() => open(row)} aria-label={`Open ${row.business_name || row.contact_name || row.email || "prospect"}`}><strong>{row.business_name || row.contact_name || row.email || "Untitled prospect"}</strong><span className={styles.muted}>{row.contact_name || "Name not recorded"}{row.email ? ` · ${row.email}` : ""}</span><span className={styles.status}>{row.archived ? "Archived" : row.status.replaceAll("_", " ")}{"program_keys" in row && row.program_keys.length ? ` · ${row.program_keys.map(key => programs.data?.find(p => p.program_key === key)?.name || key.replaceAll("_", " ")).join(", ")}` : ""}</span></button><div className={styles.fileMeta}><span>{"assignee_name" in row ? row.assignee_name || "Unassigned" : members.data?.items.find(m => m.id === row.assigned_user_id)?.name || "Assigned member"}</span><span>{row.follow_up_on ? `Follow up ${partnerDate(row.follow_up_on)}` : "No follow-up date"}</span></div>{kind === "leads" ? <ActionIcon icon="pencil" label={`Manage ${row.business_name || row.contact_name}`} onClick={() => setEditing(row as PartnerLead)} /> : null}</div>;
  return <div className={styles.detail}>
    <PageHeader title="Manage files and prospects" lede={workspace.data ? `${workspace.data.company.name} · ${workspace.data.is_admin ? "Firm files" : "Your assigned and shared files"}` : "Your clients and funding applications"} actions={<div className={styles.actions}><Btn onClick={onBack}>Back to My files</Btn><Btn onClick={() => setProspect("new")}>Capture prospect</Btn><Btn onClick={onStartFile}>Start a lead</Btn></div>} />
    <PartnerApplicationDraftList />
    <div className={styles.filters}>
      <Field label="Search files" className={styles.search}><Input aria-label="Search partner files" placeholder="Client, business, email or phone" value={filters.q} onChange={e => set("q", e.target.value)} /></Field>
      <Field label="Show"><Select aria-label="File type" value={kind} onChange={e => { setKind(e.target.value as typeof kind); setFilters(old => ({ ...old, status: "all", offset: 0 })); }}><option value="leads">Applications</option><option value="prospects">Saved prospects</option></Select></Field>
      <Field label="Status"><Select aria-label="File status" value={filters.status} onChange={e => set("status", e.target.value)}><option value="all">All statuses</option>{(kind === "leads" ? ["active", "approved", "denied", "funded", "archived"] : ["prospect", "contacted", "ready", "converted", "archived"]).map(status => <option key={status} value={status}>{status.replace(/^./, letter => letter.toUpperCase())}</option>)}</Select></Field>
      <Field label="Program"><Select aria-label="File program" value={filters.program} onChange={e => set("program", e.target.value)}><option value="">All programs</option>{programs.data?.map(p => <option key={p.program_key} value={p.program_key}>{p.name}</option>)}</Select></Field>
      <Field label="Assigned to"><Select aria-label="File assigned to" value={filters.assignee} onChange={e => set("assignee", e.target.value)}><option value="">All I can access</option>{members.data?.items.filter(m => m.active).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      <Field label="Follow up"><Select aria-label="File follow-up filter" value={filters.followUp} onChange={e => set("followUp", e.target.value)}><option value="">Any date</option><option value="due">Due now</option><option value="upcoming">Upcoming</option><option value="none">No date</option></Select></Field>
      <Field label="Sort"><Select aria-label="Sort partner files" value={filters.sort} onChange={e => set("sort", e.target.value)}><option value="updated">Recently updated</option><option value="follow_up">Follow-up date</option></Select></Field>
    </div>
    <div className={styles.toolbar}><span className={styles.muted}>{files.isFetching ? "Refreshing files…" : `${total} ${kind === "leads" ? "files" : "prospects"}`}</span><div className={styles.actions}><ActionIcon icon="refresh" label="Refresh partner files" busy={files.isFetching} onClick={() => void files.refetch()} /><ActionIcon icon="layers" label={view === "list" ? "Show board" : "Show list"} pressed={view === "board"} onClick={() => setView(view === "list" ? "board" : "list")} /></div></div>
    {files.error ? <Callout tone="bad">Files could not be loaded. {files.error instanceof Error ? files.error.message : "Check your workspace access."}<Btn onClick={() => void files.refetch()}>Retry</Btn></Callout> : null}
    {!files.data && files.isPending ? <div className={styles.empty}>Loading your workspace…</div> : null}
    {files.data && !rows.length ? <div className={styles.empty}>No files match these filters.</div> : null}
    {view === "board" && rows.length ? <div className={styles.board}>{[...new Set(rows.map(row => row.archived ? "archived" : row.status))].map(status => <section className={styles.boardColumn} key={status} aria-label={`${status} files`}><h3>{status.replaceAll("_", " ")}</h3>{rows.filter(row => (row.archived ? "archived" : row.status) === status).map(card)}</section>)}</div> : <div className={styles.list}>{rows.map(card)}</div>}
    {files.data ? <div className={styles.pagination}><span>{total ? `${filters.offset + 1}–${Math.min(filters.offset + rows.length, total)} of ${total}` : "0 files"}{view === "board" ? " · board shows this page" : ""}</span><div className={styles.actions}><Btn disabled={filters.offset === 0 || files.isFetching} onClick={() => setFilters(old => ({ ...old, offset: Math.max(0, old.offset - 25) }))}>Previous</Btn><Btn disabled={filters.offset + rows.length >= total || files.isFetching} onClick={() => setFilters(old => ({ ...old, offset: old.offset + 25 }))}>Next</Btn></div></div> : null}
    {prospect ? <PartnerProspectDialog key={prospect === "new" ? "new" : prospect.id} prospect={prospect === "new" ? undefined : prospect} onClose={() => setProspect(null)} onSaved={() => { if (prospect === "new") { setKind("prospects"); setFilters(initial); } reload(); }} onConvert={item => { setProspect(null); onConvert(item); }} /> : null}
    {editing ? <PartnerLeadEditor key={`${editing.id}:${editing.expected_version}`} lead={editing} onClose={() => setEditing(null)} onSaved={reload} /> : null}
  </div>;
}

type FileActions = {
  onOpen: (id: string) => void;
  onStartFile: () => void;
  onConvert: (prospect: PartnerProspect) => void;
};

type PartnerFileSummary = {
  id: string;
  kind: "draft" | "file";
  reference: string;
  business_name: string;
  created_at: string;
  profile_id: string | null;
  document_progress: string;
  status: PartnerFileStatus;
};

const PAGE_SIZE = 25;

export function PartnerFileDirectory({
  initialStatus,
  compactSubmittedFiles = false,
  submittedLinkId,
  onCloseSubmittedLink,
  cockpitDraftHref,
  onOpen,
  ...actions
}: FileActions & {
  initialStatus: PartnerFileFilter;
  compactSubmittedFiles?: boolean;
  submittedLinkId?: string | null;
  onCloseSubmittedLink?: () => void;
  cockpitDraftHref?: (id: string) => string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [managementOpen, setManagementOpen] = useState(false);
  const [submitted, setSubmitted] = useState<PartnerFileSummary | null>(null);
  const [dismissedLink, setDismissedLink] = useState<string | null>(null);
  const activeFile = submitted ?? (submittedLinkId && submittedLinkId !== dismissedLink
    ? { id: submittedLinkId, business_name: "Funding file" } : null);
  const scrollBeforeOpen = useRef(0);
  useEffect(() => { if (!submittedLinkId) setDismissedLink(null); }, [submittedLinkId]);
  const params = new URLSearchParams({
    q: query.trim(),
    status,
    offset: String(offset),
    limit: String(PAGE_SIZE),
  });
  const files = usePartnerRead<PartnerPage<PartnerFileSummary> & { counts: PartnerFileCounts }>(
    `/partner-workspace/files?${params}`, !managementOpen && !activeFile,
  );

  if (managementOpen) {
    return <PartnerFileManagement {...actions} onOpen={onOpen} onBack={() => setManagementOpen(false)} />;
  }

  function openSubmitted(row: PartnerFileSummary) {
    if (!compactSubmittedFiles) {
      onOpen(row.id);
      return;
    }
    scrollBeforeOpen.current = window.scrollY;
    setSubmitted(row);
  }

  function backToFiles() {
    const id = activeFile?.id;
    setSubmitted(null);
    if (submittedLinkId && !submitted) {
      setDismissedLink(submittedLinkId);
      onCloseSubmittedLink?.();
    }
    window.requestAnimationFrame(() => {
      const row = id ? document.getElementById(partnerFileButtonId(id)) : null;
      (row ?? document.getElementById("partner-files-heading"))?.focus({ preventScroll: true });
      window.scrollTo({ top: scrollBeforeOpen.current, behavior: "instant" });
    });
  }

  if (activeFile) {
    return <div className={portalStyles.theme + " " + portalStyles.container + " " + portalStyles.content}>
      <LivePartnerSubmittedFile key={activeFile.id} id={activeFile.id} title={activeFile.business_name} onBack={backToFiles} />
    </div>;
  }

  const rows = (files.data?.items ?? []).map(row => {
    const { id, business_name: business } = row;
    return {
      id: `${row.kind}:${id}`,
      reference: row.reference,
      business: row.kind === "draft"
        ? <Link className={portalStyles.fileLink} href={cockpitDraftHref?.(id) ?? `/broker/applications/new?draft=${encodeURIComponent(id)}`}>{business}</Link>
        : <button id={partnerFileButtonId(id)} type="button" className={portalStyles.fileLink} onClick={() => openSubmitted(row)}>{business}</button>,
      onOpen: compactSubmittedFiles && row.kind === "file" ? () => openSubmitted(row) : undefined,
      ein: row.profile_id || row.kind === "draft"
        ? <FileTableEin profileId={row.profile_id} draftId={row.kind === "draft" ? id : undefined} fileName={business} compact />
        : "—",
      created: partnerDate(row.created_at),
      documents: row.document_progress,
      status: row.status,
    };
  });

  const total = files.data?.total ?? 0;
  return (
    <section className={portalStyles.theme + " " + portalStyles.container + " " + portalStyles.content}>
      <PartnerFilesView
        newFileHref={compactSubmittedFiles ? undefined : PARTNER_NEW_FILE_PATH}
        query={query}
        status={status}
        onQuery={value => { setQuery(value); setOffset(0); }}
        onStatus={value => { setStatus(value); setOffset(0); }}
        rows={rows}
        counts={files.data?.counts}
        actions={!cockpitDraftHref && <PageActionMenu label="File actions" items={[
          { label: "Manage files and prospects", group: "Workspace", onSelect: () => setManagementOpen(true) },
        ]} />}
        feedback={files.error ? (
          <div className={portalStyles.empty + " " + portalStyles.inlineError} role="alert">
            Files could not be loaded. Check your workspace access.
            <Btn onClick={() => void files.refetch()}>Try again</Btn>
          </div>
        ) : files.isPending ? <p className={portalStyles.empty} role="status">Loading files…</p> : undefined}
        footer={(offset > 0 || total > PAGE_SIZE) && <>
          <span>{total ? `${Math.min(offset + 1, total)}–${Math.min(offset + rows.length, total)} of ${total} files` : "0 files"}</span>
          <div className={styles.actions}>
            <Btn disabled={!offset || files.isFetching} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Btn>
            <Btn disabled={offset + PAGE_SIZE >= total || files.isFetching} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Btn>
          </div>
        </>}
      />
    </section>
  );
}
