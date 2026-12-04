"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, Input } from "@/components/ds";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { loadDocumentPickerPreview } from "@/lib/documentPickerPreview";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { useInfiniteQuery } from "@tanstack/react-query";

type ContractFile = { id: string; file_name: string; created_at?: string | null; preview_path?: string | null };
type ContractFiles = { as_of: string; has_more: boolean; items: ContractFile[] };
type Props = { loanId: string; onFiled: () => void | Promise<unknown> };
const PAGE_SIZE = 50;

export function ExecutedContractPicker({ loanId, onFiled }: Props) {
  const [open, setOpen] = useState(false);
  const staff = useCurrentUser();
  return open
    ? <FilingForm key={`${staff.authScope ?? staff.data?.id ?? ""}:${loanId}`} loanId={loanId} onFiled={onFiled} close={() => setOpen(false)} />
    : <Btn size="sm" onClick={() => setOpen(true)}>File an executed PDF</Btn>;
}

function FilingForm({ loanId, onFiled, close }: Props & { close: () => void }) {
  const api = useAuthedApi();
  const staff = useCurrentUser();
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [source, setSource] = useState("");
  const [selectedFile, setSelectedFile] = useState<ContractFile | null>(null);
  const knownFiles = useRef(new Map<string, ContractFile>());
  const [title, setTitle] = useState("");
  const [executedOn, setExecutedOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const base = `/servicing/loans/${encodeURIComponent(loanId)}`;
  const files = useInfiniteQuery({
    queryKey: ["servicing-contract-files", staff.authScope, loanId, search, order],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => api<ContractFiles>(
      base + "/contract-files?" + new URLSearchParams({ search, sort: order, offset: String(pageParam), limit: String(PAGE_SIZE) }),
      { signal },
    ),
    getNextPageParam: (page, pages) => page.has_more ? pages.length * PAGE_SIZE : undefined,
    staleTime: 0,
    retry: false,
  });
  const availableFiles = files.data?.pages.flatMap(page => page.items) ?? [];
  availableFiles.forEach(file => knownFiles.current.set(file.id, file));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !source || !title.trim() || !executedOn) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await api(base + "/filed-contracts", {
        method: "POST",
        body: JSON.stringify({ bucket_file_id: source, title: title.trim(), executed_on: executedOn }),
      });
      await onFiled();
      if (mounted.current) close();
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "The executed PDF could not be filed.");
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  return <form onSubmit={submit} aria-label="File an executed contract" style={{ display: "grid", gap: 12 }}>
    {files.isError ? <div role="alert"><Callout tone="bad">The bucket files could not be loaded.</Callout>
      <ActionIcon icon="refresh" label={"Retry"} type="button" onClick={() => void files.refetch()} /></div>
      : null}
    <label>Executed PDF<DocumentFileSelect ariaLabel="Executed PDF" value={source} disabled={saving} loading={files.isPending}
      scopeKey={`${staff.authScope ?? staff.data?.id ?? ""}:${loanId}`} placeholder="Choose a PDF"
      options={availableFiles.map(file => ({ id: file.id, fileName: file.file_name, uploadedAt: file.created_at, contentType: "application/pdf", previewPath: file.preview_path }))}
      selectedOption={selectedFile ? { id: selectedFile.id, fileName: selectedFile.file_name, uploadedAt: selectedFile.created_at, contentType: "application/pdf", previewPath: selectedFile.preview_path } : null}
      query={search} onQueryChange={setSearch} order={order} onOrderChange={setOrder} manualFiltering
      hasMore={files.hasNextPage} loadingMore={files.isFetchingNextPage} onLoadMore={() => { void files.fetchNextPage(); }}
      loadPreview={(option, signal) => loadDocumentPickerPreview(api, option, signal)}
      onChange={id => {
        const selected = knownFiles.current.get(id);
        setSource(selected?.id ?? ""); setSelectedFile(selected ?? null);
        setTitle(selected?.file_name.replace(/\.pdf$/i, "").slice(0, 180) ?? "");
      }} /></label>
    <label>Agreement title<Input value={title} required disabled={saving} maxLength={180} onChange={event => setTitle(event.target.value)} /></label>
    <label>Execution date<Input type="date" value={executedOn} required disabled={saving} max={files.data?.pages[0]?.as_of} onChange={event => setExecutedOn(event.target.value)} /></label>
    {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
    <div className="row"><Btn type="submit" variant="pri" size="sm" disabled={saving || !source || !title.trim() || !executedOn}>
      {saving ? "Filing…" : "File executed contract"}
    </Btn><Btn type="button" size="sm" disabled={saving} onClick={close}>Cancel</Btn></div>
  </form>;
}
