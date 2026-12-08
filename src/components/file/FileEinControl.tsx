"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { formatEin, normalizeEin, type FileEin } from "@/lib/fileEin";
import { useCopied } from "./ContactActions";
import styles from "./FileEinControl.module.css";

type Props = { profileId: string | null; canEdit: boolean; refreshKey?: string | number };

export function FileEinControl(props: Props) {
  const { authScope, authReady } = useCurrentUser();
  // A file/account switch discards the draft, copy feedback, and pending request.
  return <ScopedFileEinControl key={`${authScope ?? "signed-out"}:${props.profileId ?? "pending"}`}
    {...props} authScope={authScope} authReady={authReady} />;
}

function ScopedFileEinControl({ profileId, canEdit, refreshKey, authScope, authReady }: Props & {
  authScope: string | null; authReady: boolean;
}) {
  const call = useAuthedApi();
  const client = useQueryClient();
  const inputId = useId();
  const queryKey = useMemo(() => ["file-ein", authScope, profileId], [authScope, profileId]);
  const path = `/application-profiles/${profileId}/business-ein`;
  const available = Boolean(profileId && authScope && authReady);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => call<FileEin>(path, { signal }),
    enabled: available,
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [copyState, copy] = useCopied();
  const mutation = useRef<AbortController | null>(null);
  const lastRefresh = useRef(refreshKey);
  const restoreFocus = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { mutation.current?.abort(); }, []);
  useEffect(() => { if (editing) input.current?.focus(); }, [editing]);
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      editButton.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    if (lastRefresh.current === refreshKey) return;
    lastRefresh.current = refreshKey;
    if (available) void client.invalidateQueries({ queryKey, exact: true });
  }, [available, client, queryKey, refreshKey]);
  useEffect(() => {
    if (!canEdit) {
      mutation.current?.abort();
      setEditing(false); setDraft(""); setSaving(false); setError("");
    }
  }, [canEdit]);

  const shown = formatEin(query.data?.ein);
  const editable = canEdit && available && Boolean(query.data) && !query.isError;
  const loading = available && query.isPending;

  function edit() {
    restoreFocus.current = false;
    setDraft(shown); setError(""); setSaved(false); setEditing(true);
  }
  function cancel() {
    if (saving) return;
    restoreFocus.current = true;
    setEditing(false); setDraft(""); setError("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editable || saving) return;
    const ein = normalizeEin(draft);
    if (ein === undefined) { setError("Enter a nine-digit EIN, such as 12-3456789."); return; }
    const request = new AbortController();
    mutation.current = request;
    setSaving(true); setError(""); setSaved(false);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      if (request.signal.aborted) return;
      const result = await call<FileEin>(path, { method: "PATCH", body: JSON.stringify({ ein }), signal: request.signal });
      // A focus/evidence refetch started during the save must not replace the
      // canonical response with the EIN it read before the manual update.
      await client.cancelQueries({ queryKey, exact: true });
      if (request.signal.aborted) return;
      client.setQueryData(queryKey, result);
      restoreFocus.current = true;
      setEditing(false); setDraft(""); setSaved(true);
    } catch (reason) {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "The EIN could not be saved. Try again.");
    } finally {
      if (!request.signal.aborted) setSaving(false);
    }
  }

  return <section aria-label="Business EIN" data-private="true" className={styles.control}>
    <div className={`kv ${styles.row}`}>
      <span className="sub">EIN</span>
      <div className={styles.value}>
        <b className={styles.number}>{loading ? "Loading…" : query.isError || !available ? "Unavailable" : shown || "Not provided"}</b>
        {shown && !query.isError && !editing ? <ActionIcon icon={copyState === "copied" ? "check" : "copy"}
          label={copyState === "copied" ? "EIN copied" : "Copy EIN"} tone={copyState === "copied" ? "ok" : undefined}
          onClick={() => { setSaved(false); void copy(shown); }} /> : null}
        {editable && !editing ? <ActionIcon buttonRef={editButton} icon="pencil" label={shown ? "Edit EIN" : "Add EIN"} onClick={edit} /> : null}
        {query.isError ? <ActionIcon icon="refresh" label="Retry EIN" onClick={() => void query.refetch()} busy={query.isFetching} /> : null}
      </div>
    </div>
    {!editing && !query.isError && query.data?.source === "file" && shown ? <p className={styles.source}>From files{query.data.source_label ? ` · ${query.data.source_label}` : ""}</p> : null}
    {!editing && !query.isError && query.data?.source === "manual" ? <p className={styles.source}>{shown ? "Entered manually" : "Removed manually"}</p> : null}
    {!editing && query.data?.conflict ? <p className={styles.notice}>Conflicting EINs in files. Enter the correct EIN.</p> : null}
    {query.isError ? <p className={`${styles.notice} ${styles.error}`} role="alert">The EIN could not be loaded.</p> : null}
    {!editing && copyState === "failed" ? <p className={`${styles.notice} ${styles.error}`} role="alert">Could not copy. Select the EIN and copy it.</p> : null}
    {!editing && (saved || copyState === "copied") ? <p className={`${styles.notice} ${styles.copied}`} role="status">{saved ? "EIN saved." : "EIN copied."}</p> : null}
    {editing ? <form className={styles.editor} onSubmit={(event) => void save(event)} onKeyDown={(event) => {
      if (event.key === "Escape" && !saving) { event.preventDefault(); event.stopPropagation(); cancel(); }
    }}>
      <label className="lbl" htmlFor={inputId}>EIN</label>
      <input className="field" id={inputId} ref={input} aria-label="EIN" value={draft} inputMode="numeric" autoComplete="off" maxLength={10}
        placeholder="12-3456789" disabled={saving} aria-invalid={Boolean(error)} aria-describedby={`${inputId}-hint${error ? ` ${inputId}-error` : ""}`}
        onChange={(event) => { setDraft(event.target.value); setError(""); }} />
      <span id={`${inputId}-hint`} className={styles.source}>Nine digits. Leave blank to remove the EIN.</span>
      {error ? <p id={`${inputId}-error`} className={`${styles.notice} ${styles.error}`} role="alert">{error}</p> : null}
      <div className={styles.actions}><Btn size="sm" onClick={cancel} disabled={saving}>Cancel</Btn><Btn type="submit" size="sm" variant="pri" disabled={saving}>{saving ? "Saving…" : "Save EIN"}</Btn></div>
    </form> : null}
  </section>;
}
