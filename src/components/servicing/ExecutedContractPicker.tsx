"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Btn, Callout, Input } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { useQuery } from "@tanstack/react-query";

type ContractFiles = { as_of: string; has_more: boolean; items: { id: string; file_name: string }[] };
type Props = { loanId: string; onFiled: () => void | Promise<unknown> };
const PAGE_SIZE = 50;

export function ExecutedContractPicker({ loanId, onFiled }: Props) {
  const [open, setOpen] = useState(false);
  return open
    ? <FilingForm key={loanId} loanId={loanId} onFiled={onFiled} close={() => setOpen(false)} />
    : <Btn size="sm" onClick={() => setOpen(true)}>File an executed PDF</Btn>;
}

function FilingForm({ loanId, onFiled, close }: Props & { close: () => void }) {
  const api = useAuthedApi();
  const staff = useCurrentUser();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [source, setSource] = useState("");
  const [title, setTitle] = useState("");
  const [executedOn, setExecutedOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const base = `/servicing/loans/${encodeURIComponent(loanId)}`;
  const files = useQuery({
    queryKey: ["servicing-contract-files", staff.authScope, loanId, search, offset],
    queryFn: ({ signal }) => api<ContractFiles>(
      base + "/contract-files?" + new URLSearchParams({ search, offset: String(offset), limit: String(PAGE_SIZE) }),
      { signal },
    ),
    staleTime: 0,
    retry: false,
  });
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
    <label>Find a PDF in this file’s bucket
      <Input value={search} disabled={saving} maxLength={180} onChange={event => {
        setSearch(event.target.value); setOffset(0); setSource("");
      }} />
    </label>
    {files.isError ? <div role="alert"><Callout tone="bad">The bucket files could not be loaded.</Callout>
      <Btn type="button" size="sm" onClick={() => void files.refetch()}>Retry</Btn></div>
      : files.isPending ? <span role="status">Loading bucket PDFs…</span>
      : files.data.items.length ? <label>Executed PDF
        <select className="input" required disabled={saving} value={source} onChange={event => {
          const selected = files.data.items.find(item => item.id === event.target.value);
          setSource(selected?.id ?? ""); setTitle(selected?.file_name.replace(/\.pdf$/i, "").slice(0, 180) ?? "");
        }}>
          <option value="">Choose a PDF</option>
          {files.data.items.map(item => <option key={item.id} value={item.id}>{item.file_name}</option>)}
        </select>
      </label> : <span role="status">{search ? "No matching PDFs." : "Upload the signed PDF to the file’s bucket to file it here."}</span>}
    {offset > 0 || files.data?.has_more ? <div className="row">
      <Btn type="button" size="sm" disabled={saving || offset === 0} onClick={() => { setSource(""); setOffset(offset - PAGE_SIZE); }}>Previous PDFs</Btn>
      <Btn type="button" size="sm" disabled={saving || !files.data?.has_more} onClick={() => { setSource(""); setOffset(offset + PAGE_SIZE); }}>Next PDFs</Btn>
    </div> : null}
    <label>Agreement title<Input value={title} required disabled={saving} maxLength={180} onChange={event => setTitle(event.target.value)} /></label>
    <label>Execution date<Input type="date" value={executedOn} required disabled={saving} max={files.data?.as_of} onChange={event => setExecutedOn(event.target.value)} /></label>
    {error ? <div role="alert"><Callout tone="bad">{error}</Callout></div> : null}
    <div className="row"><Btn type="submit" variant="pri" size="sm" disabled={saving || !source || !title.trim() || !executedOn}>
      {saving ? "Filing…" : "File executed contract"}
    </Btn><Btn type="button" size="sm" disabled={saving} onClick={close}>Cancel</Btn></div>
  </form>;
}
