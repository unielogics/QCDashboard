"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi } from "@/hooks/useApi";
import type { SavedTermsKind } from "@/lib/savedTermsDownload";
import { fileTermsDocumentsPath, sheetTermsDocumentsPath, termsDocumentTitles, type TermsDocumentKind, type TermsDocumentPage } from "@/lib/termsDocuments";
import { TermsDocumentDownload } from "./TermsDocumentDownload";

export function SavedSchedule({ profileId, termKind, sheetId, version, kind }: {
  profileId: string; termKind: SavedTermsKind; sheetId?: string | null; version?: number; kind: TermsDocumentKind;
}) {
  const api = useAuthedApi();
  const query = useQuery({
    queryKey: ["terms-documents", profileId, termKind, sheetId, version],
    enabled: Boolean(sheetId && version),
    queryFn: ({ signal }) => api<TermsDocumentPage>(sheetTermsDocumentsPath(profileId, termKind, sheetId!), { signal }),
    retry: false,
  });
  const record = query.data?.items.find(item => item.term_sheet_id === sheetId && item.term_kind === termKind && item.kind === kind && item.version === version);
  return <div className="terms-schedule-download">
    <div><strong>{termsDocumentTitles[kind]}</strong><small>{!sheetId || !version ? "Save a terms version to file this PDF." :
      query.isError ? "The saved document could not be loaded." : record ? `Filed with saved terms v${version}` :
      query.isLoading ? "Loading saved document…" : `No schedule was recorded with terms v${version}.`}</small></div>
    {query.isError ? <ActionIcon icon="refresh" label="Retry" onClick={() => void query.refetch()} /> : record && <TermsDocumentDownload document={record} />}
  </div>;
}

const pageSize = 10;

export function TermsDocumentArchive({ profileId }: { profileId: string }) {
  const api = useAuthedApi();
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: ["file-terms-documents", profileId, offset],
    enabled: open, retry: false,
    queryFn: ({ signal }) => api<TermsDocumentPage>(fileTermsDocumentsPath(profileId) + `?offset=${offset}&limit=${pageSize}`, { signal }),
  });
  return <details className="terms-schedule-archive" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Saved financing schedules</summary>
    {open && <div>
      {query.isLoading ? <p role="status">Loading schedules…</p> : query.isError ? <p role="alert">Schedules could not be loaded. <ActionIcon icon="refresh" label={"Retry"} onClick={() => void query.refetch()} /></p> :
        query.data?.items.length ? query.data.items.map(item => <div className="terms-schedule-download" key={item.term_kind + item.term_sheet_id + item.kind}>
          <div><strong>{termsDocumentTitles[item.kind]}</strong><small>{item.term_kind === "production_term_sheet" ? "Dealer terms" : "Client terms"} · v{item.version}{item.saved_at && <> · {new Date(item.saved_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</>}</small></div>
          <TermsDocumentDownload document={item} />
        </div>) : <p>No saved schedules on this file.</p>}
      {(offset > 0 || query.data?.has_more) && <div className="terms-archive-pages">
        <Btn size="sm" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Previous schedules</Btn>
        <Btn size="sm" disabled={!query.data?.has_more} onClick={() => setOffset(offset + pageSize)}>Next schedules</Btn>
      </div>}
    </div>}
  </details>;
}
