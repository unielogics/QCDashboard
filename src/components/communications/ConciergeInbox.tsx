"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Btn, CellChip, PageHeader, Panel } from "@/components/ds";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { mentionsRetiredLine } from "@/lib/qcContact";
import {
  PAGE_SIZE, conciergeInbox, conciergeLabel, conciergeLink, conciergePath, draftChannel,
  duration, leadClosed, responseClock, scopedItems,
  type ConciergeAction, type ConciergeLead, type ConciergeMetrics, type ConciergePage,
} from "@/lib/concierge";
import styles from "./ConciergeInbox.module.css";

function timestamp(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return <time dateTime={value}>{new Date(value).toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
  })} ET</time>;
}

function percent(value: number | null) {
  return value !== null && Number.isFinite(value) ? `${value.toFixed(1)}%` : "—";
}

function ResponseMetrics({ metrics: m, health }: Pick<ConciergePage, "metrics" | "health">) {
  return <section aria-label="Response metrics" className={styles.metrics}>
    <div><h3>First contact</h3>
      <strong>{percent(m.within_120_pct)} <small>within 2 min</small></strong>
      <span>{m.contacted} contacted · {m.eligible} eligible</span>
      {m.staff_sms_recorded !== undefined && <span>{m.staff_sms_recorded} first texts recorded by staff</span>}
      <span>p50 {duration(m.p50_seconds)} · p90 {duration(m.p90_seconds)}</span>
    </div>
    <div><h3>Response to replies</h3>
      <strong>{percent(m.reply_within_120_pct)} <small>within 2 min</small></strong>
      <span>{m.replies} inbound replies</span>
      <span>p50 {duration(m.reply_p50_seconds)} · p90 {duration(m.reply_p90_seconds)}</span>
    </div>
    <div><h3>Applications</h3>
      <strong>{m.submitted} <small>submitted</small></strong>
      <span>{m.completed} completed since inquiry</span>
      <span>{m.human_review} for human review</span>
    </div>
    <div><h3>Queue health</h3>
      <strong>{duration(health.oldest_seconds)} <small>oldest queued send</small></strong>
      <span>{health.errors} {health.errors === 1 ? "error" : "errors"} · {health.duplicates} {health.duplicates === 1 ? "duplicate" : "duplicates"}</span>
      <span>{health.paused ? "Automation paused" : "Automation enabled"}</span>
    </div>
  </section>;
}

type Clock = { now: number; coverageOpen: boolean };

function LeadBadges({ item, clock }: { item: ConciergeLead; clock: Clock }) {
  const timer = responseClock(item, clock.now, clock.coverageOpen);
  return <div className={styles.row}>
    <CellChip tone={timer.overdue ? "bad" : item.priority === "urgent" ? "warn" : "acc"}>{timer.text}</CellChip>
    {!leadClosed(item) && item.escalated && <CellChip tone="warn">Escalated</CellChip>}
    {item.callback_requested && <CellChip tone="gold">Callback requested</CellChip>}
    {!leadClosed(item) && item.handoff && <CellChip tone="pet">Staff handoff</CellChip>}
    <CellChip tone={item.verified ? "ok" : "mut"}>{item.verified ? "Verified" : "Unverified"}</CellChip>
  </div>;
}

const fileName = (item: ConciergeLead) => `File ${item.intake_id.slice(0, 8).toUpperCase()}`;
const list = (items: string[]) => items.map(conciergeLabel).join(", ") || "None listed";
const owner = (item: ConciergeLead, actorId: string) => item.owner_id === actorId ? "You" : item.owner_id ? item.owner_name || "Assigned" : "Unassigned";

function QueueRow({ item, actorId, clock }: { item: ConciergeLead; actorId: string; clock: Clock }) {
  return <Link prefetch={false} href={conciergeLink(item.intake_id)} className={styles.lead}>
    <div><strong>{fileName(item)} · {item.locale === "es" ? "ES" : "EN"}</strong>
      <span>{conciergeLabel(item.channel)} · {owner(item, actorId)}</span></div>
    <div><strong>{conciergeLabel(item.stage)}</strong><span>Missing · {list(item.missing)}</span></div>
    <div><strong>{conciergeLabel(item.last_action)}</strong><span>{timestamp(item.last_action_at)}</span></div>
    <LeadBadges item={item} clock={clock} />
  </Link>;
}

type LeadProps = { item: ConciergeLead; actorId: string; clock: Clock; aiAvailable: boolean;
  transport: ConciergePage["transport"]; refresh: () => Promise<unknown> };

function LeadDetail({ item, actorId, clock, aiAvailable, transport, refresh }: LeadProps) {
  const api = useAuthedApi();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState<ConciergeAction | null>(null);
  const [attestVersion, setAttestVersion] = useState<number | null>(null);
  const [error, setError] = useState("");
  const mine = item.owner_id === actorId;
  const closed = leadClosed(item);
  const channel = mentionsRetiredLine(item.draft) ? null : draftChannel(item);
  const canRecord = transport?.call === "ready" && !closed && mine && item.verified && item.callback_requested;
  const canRecordText = transport?.sms === "ready" && mine && item.can_record_sms === true && channel === "SMS" && !!item.draft && !!item.due_at
    && !item.accepted_at && !item.delivered_at && !item.callback_requested;
  const canRetry = mine && channel && item.status === "dead_letter";
  const canManage = !closed && (!item.owner_id || mine);

  async function act(action: ConciergeAction) {
    if (!canManage || inFlight.current) return;
    if ((action === "sms_recorded" && !canRecordText) || (action === "callback_done" && !canRecord)) return;
    inFlight.current = true;
    setBusy(action);
    setError("");
    try {
      await api(`${conciergePath}/${item.intake_id}`, {
        method: "POST", body: JSON.stringify({ action, version: item.version }),
      });
    } catch (e) {
      const code = e instanceof ApiError ? e.status : null;
      setError(code === 409 ? "Another update reached this file first. Check the current owner and status."
        : code === 429 ? "Please wait before requesting another suggestion."
          : "Could not confirm this action. Check the latest activity before trying again.");
    } finally {
      setAttestVersion(null);
      // Re-read after every outcome, including an uncertain network response.
      await refresh();
      inFlight.current = false;
      setBusy(null);
    }
  }

  return <div className={styles.detail}>
    <Panel title={fileName(item)} sub={item.locale === "es" ? "Spanish" : "English"}
      actions={<Link prefetch={false} className="btn" href={`/files/${item.intake_id}`}>Open file</Link>}>
      <div className={styles.stack}>
        <LeadBadges item={item} clock={clock} />
        <div className={styles.row}>
          <strong>Owner · {owner(item, actorId)}</strong>
          <span>{conciergeLabel(item.status)} · {conciergeLabel(item.cohort)} · {conciergeLabel(item.channel)}</span>
        </div>
        <p>Last action · {conciergeLabel(item.last_action)} · {timestamp(item.last_action_at)}</p>
        {item.due_at && <p>Response due · {timestamp(item.due_at)}</p>}
        {canManage && <div className={styles.row}>
          {!item.owner_id && <Btn variant="pri" disabled={!!busy} onClick={() => void act("claim")}>Take over</Btn>}
          {mine && !item.callback_requested && item.status !== "review" && <Btn disabled={!!busy} onClick={() => void act("release")}>Release to queue</Btn>}
          {(mine || !item.handoff) && <Btn disabled={!!busy} onClick={() => void act("handoff")}>Hand off to team</Btn>}
          {!item.escalated && <Btn disabled={!!busy} onClick={() => void act("escalate")}>Escalate</Btn>}
        </div>}
        {canManage && <p>{mine ? "Automation is paused. Hand off to keep it paused." : "Taking over pauses automation."} {mine && !item.callback_requested && item.status !== "review" && "Releasing allows future automation where enabled. "}Escalation returns this file to the urgent staff queue.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </Panel>

    <Panel title="Outreach" sub="Draft only">
      <div className={styles.stack}>
        <p>Calls and texts are disabled here. Never use a retired, personal or unverified line.</p>
        <div className={styles.row}>
          <CellChip tone={item.sms ? "pet" : "mut"}>SMS {item.sms ? "opted in" : "off"}</CellChip>
          <CellChip tone={item.whatsapp ? "pet" : "mut"}>WhatsApp {item.whatsapp ? "opted in" : "off"}</CellChip>
        </div>
        {channel && (item.draft || canRetry) ? <>
          <strong>{channel} draft · {item.ai_assisted ? "AI assisted" : "Standard wording"}</strong>
          {item.draft && <blockquote lang={item.locale} className={styles.draft}>{item.draft}</blockquote>}
          <p>The link opens secure recovery. Only the authenticated applicant can see their checklist. Keep financial details and ID documents out of messages.</p>
          {!aiAvailable && <p>AI suggestions are off. Staff can review the standard wording.</p>}
          {mine && <div className={styles.row}>
            {aiAvailable && <Btn disabled={!!busy} onClick={() => void act("suggest")}>{busy === "suggest" ? "Preparing…" : "Suggest with AI"}</Btn>}
            {canRetry && <Btn disabled={!!busy} onClick={() => void act("retry")}>Restore failed draft</Btn>}
            {canRecordText && <Btn disabled={!!busy} onClick={() => setAttestVersion(item.version)}>Record completed first SMS</Btn>}
          </div>}
        </> : <p>No messaging draft available for this file.</p>}
        {item.callback_requested && item.verified && !closed && <>
          <div className={styles.row}>
            <Btn disabled>Calling unavailable</Btn>
            {canRecord && <Btn disabled={!!busy} onClick={() => setAttestVersion(item.version)}>Record completed callback</Btn>}
          </div>
        </>}
      </div>
    </Panel>

    <Panel title="Application progress" sub={conciergeLabel(item.stage)}>
      <div className={styles.stack}>
        <p><strong>Missing · </strong>{list(item.missing)}</p>
        <p><strong>Completed · </strong>{list(item.completed)}</p>
        <dl className={styles.facts}>
          {Object.entries(item.progress).map(([key, value]) => <div key={key}><dt>{conciergeLabel(key)}</dt><dd>{conciergeLabel(value)}</dd></div>)}
        </dl>
        {item.guidance && !mentionsRetiredLine(item.guidance) && <div><strong>Secure portal guidance</strong><p lang={item.locale}>{item.guidance}</p></div>}
      </div>
    </Panel>

    <Panel title="Contact history">
      <div className={styles.stack}>
        <dl className={styles.facts}>
          <div><dt>Inquiry</dt><dd>{timestamp(item.started_at)}</dd></div>
          <div><dt>First SMS recorded by staff</dt><dd>{timestamp(item.timeline.find(entry => entry.event === "sms_recorded")?.at ?? null)}</dd></div>
          <div><dt>Provider accepted</dt><dd>{timestamp(item.accepted_at)}</dd></div>
          <div><dt>Delivery receipt</dt><dd>{timestamp(item.delivered_at)}</dd></div>
          <div><dt>Reply received</dt><dd>{timestamp(item.reply_at)}</dd></div>
          <div><dt>First staff callback</dt><dd>{timestamp(item.callback_at)}</dd></div>
        </dl>
        <p>A staff record captures when the action was logged. Provider acceptance and carrier delivery require separate receipts.</p>
        <details>
          <summary>Activity log</summary>
          {item.timeline.map(({ event, at }, index) => <div key={index} className="kv"><span>{conciergeLabel(event)}</span>{timestamp(at)}</div>)}
        </details>
      </div>
    </Panel>
    <ConfirmDialog open={canRecordText && attestVersion !== null && attestVersion === item.version}
      title="Record a completed text" body={`I already sent the first SMS for ${fileName(item)} from a QC line I separately verified as active and authorized for SMS, after checking contact and permission. I used no retired, personal or unverified line. This records my action without sending a message or claiming delivery.`}
      confirmLabel="Confirm SMS already sent" onClose={() => setAttestVersion(null)} busy={!!busy}
      onConfirm={() => void act("sms_recorded")} />
    <ConfirmDialog open={canRecord && attestVersion !== null && attestVersion === item.version}
      title="Record a staff callback" body={`I completed the requested callback for ${fileName(item)} from a QC line I separately verified as active and authorized for calls. I used no retired, personal or unverified line. This logs the call without dialing.`}
      confirmLabel="Confirm completed call" onClose={() => setAttestVersion(null)} busy={!!busy}
      onConfirm={() => void act("callback_done")} />
  </div>;
}

export function ConciergeInbox({ authScope, actorId, intakeId }: { authScope: string; actorId: string; intakeId: string | null }) {
  const api = useAuthedApi();
  const [offset, setOffset] = useState(0);
  const [tick, setTick] = useState(Date.now);
  const query = useQuery({
    queryKey: ["concierge", authScope, actorId, intakeId, offset],
    queryFn: ({ signal }) => api<ConciergePage>(`${conciergePath}?${intakeId ? `intake_id=${intakeId}` : `offset=${offset}`}`, { signal }),
    refetchInterval: 10_000, refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    retry: false, gcTime: 0,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const stale = query.isError || query.isPaused || (query.data && tick - query.dataUpdatedAt > 30_000);
  const data = stale ? undefined : query.data;
  const items = data ? scopedItems(data.items, intakeId) : [];
  const clock = {
    now: data ? Date.parse(data.now) + Math.max(0, tick - query.dataUpdatedAt) : tick,
    coverageOpen: data?.coverage_open ?? false,
  };
  return <div className={styles.page}>
    <PageHeader eyebrow="Messages · UltraFlex · 24 months" title="Application concierge"
      actions={<>
        {intakeId && <Link prefetch={false} className="btn" href={conciergeInbox}>All inquiries</Link>}
        <Link prefetch={false} className="btn" href="/messages">All messages</Link>
        <Btn disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh</Btn>
      </>}
      meta={data && <>
        <CellChip tone={data.coverage_open ? "ok" : "warn"}>{data.coverage_open ? "Within coverage" : "Outside coverage"}</CellChip>
        <span>2 staffed minutes · Drafts only</span>
        <span>SMS {data.transport?.sms === "ready" ? "ready" : "blocked"} · Calls {data.transport?.call === "ready" ? "ready" : "blocked"} · WhatsApp {data.transport?.whatsapp === "ready" ? "ready" : "blocked"}</span>
      </>} />
    {stale ? <p role="alert">The current queue is unavailable. Refresh to check access and activity.</p> :
      !data ? <p role="status">Loading inquiries…</p> :
      intakeId ? items.length === 1 ? <LeadDetail item={items[0]} actorId={actorId} clock={clock} aiAvailable={data.ai_available} transport={data.transport} refresh={query.refetch} /> :
        <p>No concierge inquiry is available for this file.</p> :
        <div className={styles.stack}>
          <ResponseMetrics metrics={data.metrics} health={data.health} />
          <details className={styles.explanation}>
            <summary>How response times are measured</summary>
            <p>The deadline counts staffed time. Response times use elapsed time to the first provider acceptance, staff-recorded initial text or completed callback. A draft never counts as contact. Percentages include unanswered inquiries. The median (p50) and 90th percentile (p90) use answered requests.</p>
          </details>
          <Panel title="Inquiries" sub={`${data.total} total`} noPad>
            {items.map(item => <QueueRow key={item.intake_id} actorId={actorId} item={item} clock={clock} />)}
            {!items.length && <div className="empty">No inquiries on this page.</div>}
          </Panel>
          {(offset > 0 || data.total > PAGE_SIZE) && <nav className={styles.row} aria-label="Inquiry pages">
            <Btn disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - PAGE_SIZE))}>Previous</Btn>
            <span>Page {offset / PAGE_SIZE + 1}</span>
            <Btn disabled={offset + PAGE_SIZE >= data.total} onClick={() => setOffset(value => value + PAGE_SIZE)}>Next</Btn>
          </nav>}
        </div>}
  </div>;
}
