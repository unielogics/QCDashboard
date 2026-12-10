"use client";

import { useEffect, useRef, useState } from "react";
import { Btn } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { quidityDeliveryAttempts, quidityDeliveryOperation, quidityDeliveryOutcome, type QuidityDeliveryEvent, type QuidityDeliveryLogPage } from "@/lib/quidityStatus";
import { quidityDocumentAccount, quidityDocumentMonth, quidityDocumentType } from "@/lib/quidityDocuments";
import styles from "./QuidityStatus.module.css";
const date = (value: string | null) => { const parsed = value ? new Date(value) : null; return parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not recorded"; };
const reasons: Record<string, string> = { snapshot_unavailable: "The saved application snapshot is unavailable.", document_unavailable: "The source document is unavailable.", pending_completion: "The internal application still needs information.", worker_lease_expired: "The request ended without a confirmed result.", unexpected_error: "The delivery could not be completed.", observation_unavailable: "The provider observation is unavailable.", timeout: "The request timed out.", connection_error: "The connection could not be confirmed.", provider_error: "The provider returned an error.", validation_error: "The response did not meet the required validation.", receipt_unconfirmed: "The individual document receipt could not be confirmed.", source_changed: "The source changed before this delivery could complete.", lease_expired: "This request ended without a confirmed result." };
function mergeEvents(before: QuidityDeliveryEvent[], incoming: QuidityDeliveryEvent[]) { const rows = new Map(before.map(row => [row.id, row])); for (const row of incoming) rows.set(row.id, row); return [...rows.values()]; }
export function QuidityDeliveryLog({ profileId, initial, onDenied }: { profileId: string; initial: QuidityDeliveryLogPage | undefined; onDenied: () => void }) {
  const call = useAuthedApi(), [events, setEvents] = useState(initial?.events ?? []), [cursor, setCursor] = useState(initial?.next_cursor ?? null);
  const [loaded, setLoaded] = useState(Boolean(initial)), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = useRef(true), request = useRef<AbortController | null>(null), lock = useRef(false), paged = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort(); }; }, []);
  useEffect(() => { if (initial) { setEvents(rows => mergeEvents(rows, initial.events)); if (!paged.current) setCursor(initial.next_cursor); setLoaded(true); } }, [initial]);
  async function load(more = false) {
    if (lock.current || more && !cursor) return;
    lock.current = true; setBusy(true); setError(""); const controller = new AbortController(); request.current = controller;
    try {
      const query = new URLSearchParams({ limit: "50" }); if (more && cursor) query.set("cursor", cursor);
      const page = await call<QuidityDeliveryLogPage>(`/application-profiles/${profileId}/quidity/delivery-log?${query}`, { signal: controller.signal });
      if (!active.current || controller.signal.aborted) return;
      if (!Array.isArray(page.events)) throw new Error("The delivery log response is unavailable.");
      setEvents(rows => mergeEvents(rows, page.events)); setCursor(page.next_cursor); setLoaded(true); paged.current = more;
    } catch (reason) {
      if (!active.current || controller.signal.aborted) return;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) { setEvents([]); setCursor(null); onDenied(); }
      else setError("The delivery log could not be loaded. Existing entries are kept.");
    } finally { if (active.current) { lock.current = false; setBusy(false); } }
  }
  const attempts = quidityDeliveryAttempts(events);
  return <details className={styles.log} onToggle={event => { if (event.currentTarget.open && !loaded) void load(); }}>
    <summary>Delivery log{loaded ? ` (${attempts.length} request${attempts.length === 1 ? "" : "s"})` : ""}</summary>
    <p className={styles.explanation}>HTTP response codes describe transport. A successful status refresh or upload response alone does not confirm a matched file receipt.</p>
    {busy && <p role="status">Loading delivery log…</p>}{error && <p role="alert">{error}</p>}
    {loaded && !attempts.length && <p>No request log has been recorded. Earlier receipts and queue dates remain in the history above.</p>}
    <ul>{attempts.map(event => <li key={event.attempt_id}>
      <div className={styles.logHeading}><strong>{quidityDeliveryOperation(event.operation)} {event.attempt_number !== null ? ` · Attempt ${event.attempt_number}` : ""}</strong><span>{quidityDeliveryOutcome(event)}</span></div>
      {(event.document_type || event.statement_month || event.account_last_four) && <p>{event.document_type && quidityDocumentType(event.document_type)}{event.statement_month && ` · ${quidityDocumentMonth(event.statement_month)}`}{event.account_last_four && ` · ${quidityDocumentAccount(event.account_last_four)}`}</p>}
      <dl className={styles.times}><dt>Recorded</dt><dd>{date(event.occurred_at)}</dd><dt>Environment</dt><dd>{event.environment === "sandbox" ? "Sandbox" : "Live"}</dd><dt>Started</dt><dd>{date(event.request_started_at)}</dd><dt>Finished</dt><dd>{date(event.request_finished_at)}</dd><dt>HTTP response</dt><dd>{event.http_status ?? "Not recorded"}</dd><dt>Request reference</dt><dd>{event.request_id ?? "Not recorded"}</dd></dl>
      {event.reason && <p>{reasons[event.reason] ?? (/^[a-z0-9_]{1,80}$/.test(event.reason) ? `Reason: ${event.reason.replace(/_/g, " ")}.` : "A delivery reason was recorded.")}</p>}
    </li>)}</ul>
    <div className={styles.logActions}><Btn disabled={busy} onClick={() => void load()}>Refresh log</Btn>{cursor && <Btn disabled={busy} onClick={() => void load(true)}>Load earlier requests</Btn>}</div>
  </details>;
}
