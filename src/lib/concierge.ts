// Only the scoped application projection belongs here. Never join on a phone,
// load conversation bodies, or infer provider delivery from a staff action.
export const conciergeInbox = "/messages?view=concierge";
export const conciergePath = "/communications/concierge";
export const PAGE_SIZE = 25;

export type ConciergeAction = "claim" | "handoff" | "release" | "escalate" | "callback_done" | "suggest" | "retry" | "sms_recorded";
export type FollowupEntry = { channel: string | null; kind: string; at: string; status: string };
export type ConciergeLead = {
  intake_id: string;
  profile_id: string | null;
  owner_id: string | null;
  owner_name: string | null;
  stage: string;
  missing: string[];
  completed: string[];
  progress: Record<string, string>;
  verified: boolean;
  can_record_sms?: boolean;
  locale: "en" | "es";
  sms: boolean;
  whatsapp: boolean;
  channel: "sms" | "whatsapp" | "callback" | null;
  cohort: "assisted" | "callback";
  last_action: string;
  last_action_at: string;
  started_at: string | null;
  due_at: string | null;
  accepted_at: string | null;
  delivered_at: string | null;
  reply_at: string | null;
  callback_at: string | null;
  handoff: boolean;
  escalated: boolean;
  callback_requested: boolean;
  status: "draft" | "closed" | "suppressed" | "dead_letter" | "accepted" | "delivered" | "paused" | "pending" | "review";
  priority: "waiting" | "urgent" | "closed";
  draft: string | null;
  guidance: string;
  ai_assisted: boolean;
  timeline: { event: string; at: string }[];
  followup_log?: FollowupEntry[];
  version: number;
};

export type ConciergeMetrics = {
  staff_sms_recorded?: number;
  eligible: number;
  contacted: number;
  p50_seconds: number | null;
  p90_seconds: number | null;
  within_120_pct: number | null;
  replies: number;
  reply_p50_seconds: number | null;
  reply_p90_seconds: number | null;
  reply_within_120_pct: number | null;
  submitted: number;
  completed: number;
  human_review: number;
};

export type ConciergePage = {
  now: string;
  ai_available: boolean;
  coverage_open: boolean;
  transport: { sms: string; whatsapp: string; call: string };
  health: { oldest_seconds: number | null; errors: number; duplicates: number; paused: boolean };
  items: ConciergeLead[];
  total: number;
  metrics: ConciergeMetrics;
};

export function validIntake(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function conciergeLink(intakeId: string) {
  return `${conciergeInbox}&intake_id=${encodeURIComponent(intakeId)}`;
}

// A stale or malformed file link must never fall back to the general queue.
export function scopedItems(items: ConciergeLead[], intakeId: string | null) {
  if (intakeId === null) return items.filter(item => validIntake(item.intake_id));
  return items.length === 1 && items[0].intake_id === intakeId && validIntake(intakeId) ? items : [];
}

export const followupLabels = new Map(Object.entries({
  auto_grant: "Permission recorded", auto_revoke: "Follow-up permission revoked",
  auto_reminder: "Check-in created", auto_accepted: "Provider accepted",
  auto_delivered: "Delivery confirmed", auto_reply: "Reply received",
  auto_blocked: "Check-in blocked", auto_failed: "Check-in failed",
  auto_uncertain: "Send unconfirmed · Review before contacting",
  response_claim: "Claimed by staff", response_takeover: "Ownership changed",
  response_release: "Returned to team", response_close: "Task closed", response_resume: "Task reopened",
  response_attempt: "Human attempt", response_connected: "Human conversation",
}));

const labels = new Map(Object.entries({
  contact: "Contact details", business: "Business", verification: "Contact verification", pin: "Secure PIN",
  banking: "Banking", applicant: "Applicant", owners: "Owners", owner_authorization: "Owner authorization",
  owner_documents: "Owner documents", statements: "Bank statements", loan: "Loan details", email: "Email",
  submit: "Final submission", review: "Staff review", submitted: "Submitted", phone: "Mobile",
  connection: "Bank connection", missing: "Missing", incomplete: "Incomplete", in_progress: "In progress",
  connected: "Connected", verified: "Verified", found: "Found", received: "Received", complete: "Complete",
  needs_attention: "Needs attention", not_connected: "Not connected", started: "Started", application: "Application",
  preferences: "Contact choices saved", welcome: "Welcome", callback_requested: "Callback requested",
  inbound: "Reply received", suppressed: "Contact blocked", inactive: "Inactive", resumed: "Resumed",
  claim: "Claimed by staff", handoff: "Staff handoff", release: "Released", escalate: "Escalated",
  callback_done: "Callback recorded", suggest: "Draft suggested", retry: "Retry requested", sms_recorded: "Staff SMS recorded",
  accepted: "Provider accepted", delivered: "Delivered", failed: "Failed", uncertain: "Delivery unknown",
  draft: "Draft", closed: "Closed", paused: "Paused", pending: "Pending", dead_letter: "Needs retry review",
  sms: "SMS", whatsapp: "WhatsApp", callback: "Callback", assisted: "Messaging opt-in",
}));

export function conciergeLabel(key: string | null) {
  return key === null ? "None" : labels.get(key) ?? followupLabels.get(key) ?? "Check file";
}

export function leadClosed(item: ConciergeLead) {
  return item.priority === "closed" || item.status === "closed" || item.status === "suppressed";
}

export function draftChannel(item: ConciergeLead) {
  if (!item.verified || leadClosed(item) || item.status === "review") return null;
  if (item.channel === "whatsapp" && item.whatsapp) return "WhatsApp";
  if (item.channel === "sms" && item.sms) return "SMS";
  return null;
}

export function duration(seconds: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function responseClock(item: ConciergeLead, now: number, coverageOpen: boolean) {
  if (leadClosed(item)) return { text: conciergeLabel(item.status), overdue: false };
  if (!item.due_at) return { text: item.callback_at || item.accepted_at || item.timeline?.some(event => event.event === "sms_recorded") ? "Response logged" : coverageOpen ? "No deadline" : "Outside coverage", overdue: false };
  const delay = (Date.parse(item.due_at) - now) / 1000;
  if (!Number.isFinite(delay)) return { text: "Check deadline", overdue: false };
  if (!coverageOpen) return { text: "Outside coverage", overdue: false };
  return { text: delay <= 0 ? `${duration(-delay)} overdue` : `${duration(Math.ceil(delay))} left`, overdue: delay <= 0 };
}
