import { Panel } from "@/components/ds";
import { conciergeLabel, followupLabels, type FollowupEntry } from "@/lib/concierge";
import styles from "./FollowupLog.module.css";

const channels = new Map([["sms", "SMS"], ["whatsapp", "WhatsApp"], ["email", "Email"]]);
const actions = new Set(["inbound", "sms_recorded", "callback_requested", "callback_done", "handoff", "suppressed"]);
const reminderStates = new Map(Object.entries({
  draft: "Draft only", pending: "Queued", reserved: "Awaiting provider confirmation",
  cancelled: "Canceled",
}));
// A retained reservation does not prove whether the provider accepted a message.
const whatsappReminderStates = new Map(reminderStates)
  .set("pending", "Reminders off")
  .set("reserved", "Previous reservation · Verify outcome");
const terminal = new Set(["accepted", "delivered", "blocked", "failed", "uncertain"]);
const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", second: "2-digit",
});

function activity(entry: FollowupEntry) {
  if (!entry || typeof entry.at !== "string" || typeof entry.kind !== "string") return [];
  const { kind, status, channel, at } = entry;
  const automatic = kind.startsWith("auto_");
  if (!followupLabels.has(kind) && !actions.has(kind)) return [];
  if (channel === null ? automatic : !channels.has(channel)) return [];
  if (status !== "recorded" && !reminderStates.has(status) && !terminal.has(status) && status !== "reply") return [];
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(at)) return [];
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return [];
  let label = conciergeLabel(kind);
  if (kind === "auto_reminder") {
    const current = (channel === "whatsapp" ? whatsappReminderStates : reminderStates).get(status);
    // A subsequent receipt has its own timestamp. Never show it at creation time.
    if (!current && !terminal.has(status)) return [];
    label = current ?? label;
  } else if (automatic && kind !== "auto_grant" && kind !== "auto_revoke") {
    if (status !== kind.slice(5)) return [];
  } else if (status !== "recorded" && kind !== "inbound") return [];
  return [{ automatic, time, channel: channel && channels.get(channel), label }];
}

export function FollowupLog({ entries }: { entries?: FollowupEntry[] }) {
  if (!Array.isArray(entries)) return null;
  const rows = entries.slice(0, 20).flatMap(activity).sort((a, b) => b.time - a.time);
  if (!rows.some(row => row.automatic)) return null;
  const items = rows.map(({ channel, label, time }, index) => (
    <li key={index}>
      <div>{channel && <span className={styles.channel}>{channel}</span>}<strong>{label}</strong></div>
      <time dateTime={new Date(time).toISOString()}>{eastern.format(time)} ET</time>
    </li>
  ));
  return <Panel title="Follow-up log" bodyClass={styles.log}>
    <p>Provider acceptance, delivery and replies are tracked separately for this application.</p>
    <ol>{items.slice(0, 4)}</ol>
    {items.length > 4 && <details>
      <summary>Earlier activity ({items.length - 4})</summary>
      <ol start={5}>{items.slice(4)}</ol>
    </details>}
  </Panel>;
}
