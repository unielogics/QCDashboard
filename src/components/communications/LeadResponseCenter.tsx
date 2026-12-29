"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { Btn, CellChip, PageHeader, Panel } from "@/components/ds";
import { useCopied } from "@/components/file/ContactActions";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { conciergeInbox, conciergeLabel, conciergeLink, duration } from "@/lib/concierge";
import {
  assistantStatus, callbackTime, canAct, exactResponse, responseLabel, responseMode, responsePageSize, responsePath, responsePrefix, responseTime, safeResume,
  type ResponseAction, type ResponseItem, type ResponseMetrics, type ResponsePage,
} from "@/lib/leadResponse";
import { responseInbox, responseLink } from "@/lib/leadResponseLinks";
import { mentionsRetiredLine } from "@/lib/qcContact";
import styles from "./LeadResponse.module.css";

function timestamp(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return <time dateTime={value}>{new Date(value).toLocaleString("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
  })} ET</time>;
}

function percent(value: number | null) {
  return value !== null && Number.isFinite(value) ? `${value.toFixed(1)}%` : "—";
}

function countLabel(count: number, singular: string) {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

function Metrics({ data: m }: { data: ResponseMetrics }) {
  return <details className={styles.metrics}>
    <summary>Response performance · {m.unclaimed} unclaimed now · {m.missed} missed overall</summary>
    <div className={styles.stack}>
      <div className={styles.numbers}>
        <div><strong>{m.open} waiting</strong><span>Oldest {duration(m.oldest_seconds)}</span><span>{countLabel(m.push_failures, "push failure")}</span></div>
        <div><strong>{percent(m.assistant_within_120_pct)}</strong><span>Provider acceptance within 2 min of assistant eligibility</span>
          <span>{m.assistant_eligible} eligible · {m.assistant_attempted} attempted · {m.assistant_accepted} accepted · {m.assistant_delivered} delivered</span></div>
        <div><strong>{percent(m.callback_within_120_pct)}</strong><span>Callback within 2 min of request</span>
          <span>{m.callback_requested} requested · {m.callback_completed} recorded</span></div>
        <div><strong>{percent(m.within_120_pct)}</strong><span>First human attempt within 2 min</span>
          <span>{countLabel(m.attempted, "attempt")} · p50 {duration(m.p50_seconds)} · p90 {duration(m.p90_seconds)}</span></div>
        <div><strong>{percent(m.connected_within_120_pct)}</strong><span>Human conversation within 2 min</span>
          <span>{countLabel(m.connected, "conversation")} · p50 {duration(m.connected_p50_seconds)} · p90 {duration(m.connected_p90_seconds)}</span></div>
        <div><strong>{m.completed_after_contact}</strong><span>Submitted after conversation</span><span>{countLabel(m.eligible, "eligible file")}</span></div>
      </div>
      <p>Missed overall counts files without provider acceptance, a completed callback or a human conversation within 120 seconds of the first eligible event. It includes late responses and closed files. The overdue count in the top alert covers only tasks still waiting.</p>
      <p>Human response rates count every eligible file once, including unanswered files. A callback or conversation also counts as a human attempt. Both human timers start at the first eligible event. The assistant rate covers files eligible for messaging. The callback rate covers files with a callback request.</p>
      {m.sources.length > 0 && <section aria-label="Response by source">
        <h3>By source</h3>
        {m.sources.map(row => <div key={row.source} className={styles.source}>
          <strong>{responseLabel(row.source)} · {row.eligible} eligible</strong>
          <span>{countLabel(row.attempted, "human attempt")} · {percent(row.within_120_pct)} in 2 min</span>
          <span>{countLabel(row.connected, "conversation")} · {row.completed_after_contact} submitted after conversation</span>
          {row.assistant_eligible > 0 && <span>Assistant · {percent(row.assistant_within_120_pct)} accepted in 2 min</span>}
          {row.callback_requested > 0 && <span>Callbacks · {percent(row.callback_within_120_pct)} completed in 2 min</span>}
        </div>)}
      </section>}
    </div>
  </details>;
}

const fileName = (id: string) => `File ${id.slice(0, 8).toUpperCase()}`;
const owner = (item: ResponseItem, actor: string) =>
  item.owner_id === actor ? "You" : item.owner_id ? item.owner_name || "Assigned to teammate" : "Unclaimed";

const review = {
  release: ["Hand off", "Return this file to the duty team. The original deadline stays in place.", "Confirm handoff"],
  takeover: ["Take over", "Replace the current owner and acknowledge this file. Coordinate with the previous owner before making contact.", "Confirm takeover"],
  attempt: ["Record attempt", "I personally attempted contact through a separately verified QC channel with permission. I used no retired, personal or unverified line. Claims, drafts, automated messages and receipts do not count.", "Confirm my attempt"],
  callback_done: ["Record callback", "I completed the requested callback from a QC line I separately verified as active and authorized for calls. I used no retired, personal or unverified line. This only logs the completed call. I will record a two-way conversation separately if we spoke.", "Confirm callback"],
  connected: ["Record conversation", "I personally had a two-way conversation through a separately verified, authorized QC channel. I used no retired, personal or unverified line. I verified the applicant’s identity before discussing the file.", "Confirm conversation"],
  close: ["Close task", "End active follow-up for this task. This keeps the response history and leaves the application unchanged.", "Confirm close"],
  resume: ["Resume task", "Return this task to the duty queue. Review its history before making contact.", "Confirm resume"],
  manual: ["Add to queue", "Create a response task for this existing file and alert the duty team. This does not authorize customer contact.", "Confirm add"],
} as const;
type Review = keyof typeof review;
type Request = { id: string; version: number; action: ResponseAction };
type ItemProps = {
  item: ResponseItem; actor: string; now: number; busy: boolean; request: (value: Request) => void;
};

function Deadline({ item, now }: Pick<ItemProps, "item" | "now">) {
  const timer = responseTime(item, now);
  const callback = callbackTime(item, now);
  return <>
    <CellChip tone={timer.tone}>{timer.text}</CellChip>
    {callback && <strong>{callback}</strong>}
  </>;
}

function Actions({ item, actor, busy, request, compact = false }: ItemProps & { compact?: boolean }) {
  const actions: ("claim" | Exclude<Review, "manual">)[] = compact
    ? (item.mode === "assistant" ? [] : ["claim"]) : ["claim", "takeover", "callback_done", "attempt", "connected", "release", "close", "resume"];
  return <>{actions.filter(action => canAct(item, actor, action)).map(action =>
    <Btn key={action} variant={action === "claim" && item.mode !== "assistant" ? "pri" : "default"} disabled={busy}
      onClick={() => request({ id: item.intake_id, version: item.version, action })}>
      {action === "claim" ? (item.mode === "assistant" ? "Take over" : "Claim") : review[action][0]}
    </Btn>)}</>;
}

function QueueRow(props: ItemProps) {
  const { item, actor, now } = props;
  return <article className={styles.lead}>
    <div>
      <Deadline item={item} now={now} />
      <span>{!item.owner_id && item.mode === "assistant" ? "No claim required" : owner(item, actor)}{item.attempted_at && " · Attempt recorded"}</span>
    </div>
    <div>
      <strong>{responseMode(item)}</strong>
      <span>{assistantStatus(item)}</span>
    </div>
    <div>
      <strong>{fileName(item.intake_id)} · {item.locale === "es" ? "ES" : "EN"}</strong>
      <span>{responseLabel(item.source)} · {responseLabel(item.kind)}</span>
    </div>
    <div>
      <strong>{conciergeLabel(item.stage)} · {item.suppressed ? "Contact blocked" : conciergeLabel(item.channel)}</strong>
      <span>{responseLabel(item.last_event)} · {timestamp(item.last_event_at)}</span>
    </div>
    <div className={styles.row}>
      <Actions {...props} compact />
      <Link prefetch={false} href={responseLink(item.intake_id)} className="btn">Review</Link>
    </div>
  </article>;
}

function FileGuidance({ item }: { item: ResponseItem }) {
  const [state, copy] = useCopied();
  const resume = safeResume(item);
  const canDraft = item.status === "open" && item.verified && !item.suppressed
    && (item.channel === "sms" || item.channel === "whatsapp") && !!item.draft && !mentionsRetiredLine(item.draft);
  return <Panel title="Application progress" sub={item.locale === "es" ? "Spanish" : "English"}>
    <div className={styles.stack}>
      <strong>{conciergeLabel(item.stage)}</strong>
      <p>Missing · {item.missing.map(conciergeLabel).join(", ") || "None listed"}</p>
      {!mentionsRetiredLine(item.guidance) && <p>{item.guidance}</p>}
      {canDraft && <>
        <strong>{conciergeLabel(item.channel)} draft</strong>
        <blockquote className={styles.draft}>{item.draft}</blockquote>
        <p>Routine replies use approved scripts. Check the response history for acceptance and delivery.</p>
      </>}
      <div className={styles.row}>
        {resume && <Btn onClick={() => void copy(resume)}>{state === "copied" ? "Resume link copied" :
          state === "failed" ? "Copy failed · Retry" : "Copy resume link"}</Btn>}
        {(resume || canDraft) && <Link prefetch={false} className="btn" href={conciergeLink(item.intake_id)}>Open concierge</Link>}
      </div>
      {resume && <p>The public link requires verification to resume. It contains no session details.</p>}
    </div>
  </Panel>;
}

function Detail(props: ItemProps) {
  const { item, actor, now } = props;
  return <div className={styles.detail}>
    <Panel title={fileName(item.intake_id)} sub={`${responseLabel(item.source)} · ${responseLabel(item.kind)}`}
      actions={<Link prefetch={false} className="btn" href={`/files/${item.intake_id}`}>Open file</Link>}>
      <div className={styles.stack}>
        <strong>{responseMode(item)} · {assistantStatus(item)}</strong>
        <div className={styles.row}>
          <Deadline item={item} now={now} />
          <CellChip tone={item.suppressed ? "bad" : item.verified ? "ok" : "mut"}>
            {item.suppressed ? "Contact blocked" : item.verified ? "Verified" : "Unverified"}
          </CellChip>
        </div>
        <strong>Owner · {owner(item, actor)}</strong>
        <p>Due {timestamp(item.due_at)} · {conciergeLabel(item.channel)}</p>
        {item.mode === "assistant" && !item.owner_id && <p>Routine messages need no claim. Take over only when a staff response is needed.</p>}
        <div className={styles.row}><Actions {...props} /></div>
        <p>This queue grants no contact permission. Record only work you already performed. Logging an attempt alone keeps the timer running.</p>
        <div className={styles.row}>
          <Btn disabled>Call</Btn><Btn disabled>Text</Btn>
          <span>Calls and texts are disabled here. Never use a retired, personal or unverified line.</span>
        </div>
      </div>
    </Panel>
    <FileGuidance item={item} />
    <Panel title="Response history">
      <div className={styles.stack}>
        <dl className={styles.facts}>
          <div><dt>First eligible event</dt><dd>{timestamp(item.started_at)}</dd></div>
          <div><dt>Acknowledged</dt><dd>{timestamp(item.acknowledged_at)}</dd></div>
          <div><dt>Assistant eligible</dt><dd>{timestamp(item.assistant_eligible_at)}</dd></div>
          <div><dt>Assistant attempt</dt><dd>{timestamp(item.assistant_attempted_at)}</dd></div>
          <div><dt>Assistant accepted</dt><dd>{timestamp(item.assistant_accepted_at)}</dd></div>
          <div><dt>Delivery confirmed</dt><dd>{timestamp(item.assistant_delivered_at)}</dd></div>
          <div><dt>Callback requested</dt><dd>{timestamp(item.callback_requested_at)}</dd></div>
          <div><dt>Callback recorded</dt><dd>{timestamp(item.callback_completed_at)}</dd></div>
          <div><dt>Human attempt</dt><dd>{timestamp(item.attempted_at)}</dd></div>
          <div><dt>Conversation</dt><dd>{timestamp(item.connected_at)}</dd></div>
          <div><dt>Submitted</dt><dd>{timestamp(item.submitted_at)}</dd></div>
        </dl>
        <details>
          <summary>Activity log</summary>
          {item.timeline.map(({ event, at }, index) => <div key={index} className={styles.row}>
            <strong>{responseLabel(event)}</strong>{timestamp(at)}
          </div>)}
        </details>
      </div>
    </Panel>
  </div>;
}

type CenterProps = { actorId: string; authScope: string; admin: boolean; intakeId: string | null };

export function LeadResponseCenter({ actorId, authScope, admin, intakeId }: CenterProps) {
  const api = useAuthedApi();
  const client = useQueryClient();
  const [view, setView] = useState("open");
  const [offset, setOffset] = useState(0);
  const [tick, setTick] = useState(Date.now);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [confirm, setConfirm] = useState<Request | null>(null);
  const params = intakeId ? `intake_id=${intakeId}` : `view=${view}&offset=${offset}`;
  const query = useQuery({
    queryKey: [responsePrefix, authScope, actorId, admin, params],
    queryFn: ({ signal }) => api<ResponsePage>(`${responsePath}?${params}`, { signal }),
    refetchInterval: 5_000, refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    retry: false, gcTime: 0,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const unavailable = query.isError || query.isPaused || (query.data && (tick - query.dataUpdatedAt > 20_000
    || !Number.isFinite(Date.parse(query.data.now)) || !exactResponse(query.data.items, intakeId)));
  const data = unavailable ? undefined : query.data;
  const now = data ? Date.parse(data.now) + Math.max(0, tick - query.dataUpdatedAt) : tick;
  function allowed(req: Request) {
    if (!data) return false;
    if (req.action === "manual") return req.id === intakeId && data.items.length === 0 && data.total === 0 && req.version === 0;
    return data.items.some(item => item.intake_id === req.id && item.version === req.version && canAct(item, actorId, req.action));
  }

  async function act(req: Request) {
    if (inFlight.current || !allowed(req)) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`${responsePath}/${req.id}`, {
        method: "POST", body: JSON.stringify({ action: req.action, version: req.version }),
      });
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "Someone updated this file. Check its owner and activity."
        : "Could not confirm the update. Check the latest activity before trying again.");
    } finally {
      setConfirm(null);
      await Promise.all([responsePrefix, "concierge", "concierge-deadlines"].map(key =>
        client.invalidateQueries({ queryKey: [key, authScope] })));
      inFlight.current = false;
      setBusy(false);
    }
  }
  function request(req: Request) {
    if (req.action === "claim") void act(req);
    else setConfirm(req);
  }
  const props = { actor: actorId, busy, now, request };
  const dialog = confirm && confirm.action !== "claim" && allowed(confirm) ? review[confirm.action] : null;

  return <div className={styles.page}>
    <PageHeader eyebrow="Messages · Duty team" title="Lead Response Center"
      actions={<>
        {intakeId && <Link prefetch={false} className="btn" href={responseInbox}>Queue</Link>}
        <Link prefetch={false} className="btn" href="/messages">All messages</Link>
        <Btn disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh</Btn>
      </>}
      meta={data && <>
        <CellChip tone={data.coverage_open ? "ok" : "warn"}>{data.coverage_open ? "Within coverage" : "Outside coverage"}</CellChip>
        <span>2 min from first event · {data.push_enabled ? "Push configured" : "Push off"}</span>
      </>} />
    {error && <p className={styles.error} role="alert">{error}</p>}
    {unavailable ? <p role="alert">Queue unavailable. Refresh to check access and activity.</p> :
      !data ? <p role="status">Loading queue…</p> :
      intakeId ? data.items.length === 1 ? <Detail {...props} item={data.items[0]} /> :
        <div className={styles.row}>
          <p>No response task for {fileName(intakeId)}.</p>
          {data.total === 0 && <Btn disabled={busy} onClick={() => request({id: intakeId, action: "manual", version: 0})}>Add to queue</Btn>}
        </div> :
        <div className={styles.stack}>
          <div className={styles.row}>
            {["open", "closed", "all"].map(filter => <Btn key={filter} aria-pressed={view === filter}
              variant={view === filter ? "pri" : "default"}
              onClick={() => { setOffset(0); setView(filter); setError(""); }}>
              {filter[0].toUpperCase() + filter.slice(1)}
            </Btn>)}
            <span>{countLabel(data.total, "task")}</span>
          </div>
          {admin && data.metrics && <Metrics data={data.metrics} />}
          <section aria-label="Response queue" className={styles.queue}>
            {data.items.map(item => <QueueRow key={item.intake_id} {...props} item={item} />)}
            {!data.items.length && <div className="empty">No tasks on this page.</div>}
          </section>
          {(offset > 0 || data.total > responsePageSize) && <nav className={styles.row} aria-label="Queue pages">
            <Btn disabled={!offset} onClick={() => setOffset(offset - responsePageSize)}>Previous</Btn>
            <span>Page {offset / responsePageSize + 1}</span>
            <Btn disabled={offset + responsePageSize >= data.total} onClick={() => setOffset(offset + responsePageSize)}>Next</Btn>
          </nav>}
          <p>Backup at 60s · Supervisor at 90s · Missed at 120s. The clock continues outside coverage. Follow contact permissions and hours.</p>
          <div><Link prefetch={false} className="btn" href={conciergeInbox}>Application concierge</Link></div>
        </div>}
    {dialog && confirm && <ConfirmDialog open title={`${dialog[0]} · ${fileName(confirm.id)}`}
      body={dialog[1]} confirmLabel={dialog[2]} busy={busy}
      onClose={() => { if (!busy) setConfirm(null); }} onConfirm={() => void act(confirm)} />}
  </div>;
}
