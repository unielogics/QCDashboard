import { Role } from "@/lib/enums.generated";
import { validIntake, duration } from "@/lib/concierge";
import { responseLink } from "@/lib/leadResponseLinks";
import type { Notification, User } from "@/lib/types";

export const responsePath = "/communications/lead-response";
export const responsePrefix = "lead-response";
export const responsePageSize = 25;
export type ResponseAction = "claim" | "release" | "takeover" | "attempt" | "connected" | "callback_done" | "close" | "resume" | "manual";
export type ResponseSummary = {
  now: string; coverage_open: boolean; open: number; unclaimed: number; missed: number;
  urgent: number; oldest_seconds: number; next_id: string | null;
};
export type ResponseItem = {
  intake_id: string; version: number; generation: number; source: string; kind: string;
  status: "open" | "closed"; owner_id: string | null; owner_name: string | null;
  phase: 0 | 60 | 90 | 120; started_at: string; due_at: string;
  acknowledged_at: string | null; attempted_at: string | null; connected_at: string | null;
  submitted_at: string | null; last_event_at: string; last_event: string;
  locale: "en" | "es"; stage: string; missing: string[]; guidance: string; draft: string;
  resume_url: string | null; channel: "callback" | "sms" | "whatsapp" | null;
  verified: boolean; suppressed: boolean; allowed_actions: ResponseAction[];
  mode: "assistant" | "callback" | "exception" | "review";
  assistant_status: "blocked" | "pending" | "accepted" | "delivered" | "review";
  assistant_eligible_at: string | null; assistant_attempted_at: string | null;
  assistant_accepted_at: string | null; assistant_delivered_at: string | null;
  callback_requested_at: string | null; callback_completed_at: string | null;
  timeline: {event: string; at: string}[];
};
type Outcomes = {
  eligible: number; attempted: number; connected: number; within_120_pct: number | null; completed_after_contact: number;
  assistant_eligible: number; assistant_attempted: number; assistant_accepted: number; assistant_delivered: number; assistant_within_120_pct: number | null;
  callback_requested: number; callback_completed: number; callback_within_120_pct: number | null;
};
export type ResponseMetrics = Outcomes & {
  open: number; unclaimed: number; missed: number; oldest_seconds: number;
  p50_seconds: number | null; p90_seconds: number | null; connected_within_120_pct: number | null;
  connected_p50_seconds: number | null; connected_p90_seconds: number | null;
  push_failures: number; sources: (Outcomes & {source: string})[];
};
export type ResponsePage = {
  now: string; coverage_open: boolean; items: ResponseItem[]; total: number;
  metrics: ResponseMetrics | null; push_enabled: boolean;
};

export function responseOperator(user: User | undefined) {
  return !!user?.id && user.account_status === "active"
    && (user.role === Role.SUPER_ADMIN || user.role === Role.LOAN_EXEC)
    && user.can_access_funding === true
    && (!user.consoles || user.consoles.some(c => c.key === "funding"));
}

export function taskNotification(item: Notification, actorId?: string) {
  if (item.event_type !== "lead_response" && item.target_type !== "lead_response") return item;
  if (!actorId || item.recipient_user_id !== actorId || item.target_type !== "lead_response" || item.event_type !== "lead_response"
    || !item.target_id || !validIntake(item.target_id)) return null;
  // The bell never uses remote prose or an arbitrary deep_link for a task.
  return { ...item, title: "Lead response needed", body: "Open the secure queue to check ownership and timing.",
    deep_link: responseLink(item.target_id) };
}

export function exactResponse(items: ResponseItem[], intakeId: string | null) {
  return items.every(i => validIntake(i.intake_id))
    && new Set(items.map(i => i.intake_id)).size === items.length
    && (intakeId === null || items.length === 0 || items.length === 1 && items[0].intake_id === intakeId);
}

export function safeResume(item: ResponseItem) {
  if (item.suppressed || item.status !== "open" || item.submitted_at || !item.verified) return null;
  const expected = "https://qualifiedcommercial.com" + (item.locale === "es" ? "/es" : "") + "/ultraflex?resume=1#apply";
  return item.resume_url === expected ? expected : null;
}

const labels = new Map(Object.entries({
  google_search: "Google Search", google_pmax: "Google Performance Max", instagram: "Instagram", meta: "Meta",
  google: "Google", facebook: "Facebook", partner: "Partner", field_desk: "Field Desk", organic: "Organic",
  direct: "Direct", referral: "Referral", manual: "Manual", unknown: "Unknown", other: "Other",
  verified_start: "Verified start", callback: "Callback request", preferences: "Contact preferences",
  submission: "Submitted", inbound: "Inbound request", claim: "Claimed", release: "Returned to team",
  takeover: "Ownership changed", attempt: "Human attempt", connected: "Conversation",
  close: "Closed", resume: "Resumed", backup: "Backup", supervisor: "Supervisor", missed: "Missed target",
  opened: "Opened", acknowledged: "Acknowledged", submitted: "Submitted", suppressed: "Contact blocked",
  assistant_eligible: "Assistant eligible", callback_requested: "Callback requested", paused: "Paused", archived: "Archived",
  assistant_accepted: "Assistant message accepted", assistant_delivered: "Assistant delivery receipt",
  assistant_failed: "Assistant message failed", assistant_attempted: "Assistant attempt", callback_done: "Callback recorded",
}));

export function responseLabel(code: string) {
  return labels.get(code) ?? "Other";
}

export function responseMode(item: ResponseItem) {
  if (item.mode === "assistant") return "Assistant first";
  if (item.mode === "callback" && item.callback_completed_at) return "Callback complete";
  if (item.mode === "callback" || item.mode === "exception") return "Staff needed";
  return "Review only";
}

export function assistantStatus(item: ResponseItem) {
  switch (item.assistant_status) {
    case "blocked": return "Assistant off";
    case "pending": return item.assistant_attempted_at ? "Awaiting acceptance" : "Assistant pending";
    case "accepted": return item.assistant_accepted_at ? "Provider accepted" : "Check receipt";
    case "delivered": return item.assistant_delivered_at ? "Delivery confirmed" : "Check receipt";
    default: return "Assistant on hold";
  }
}

export function canAct(item: ResponseItem, actorId: string, action: ResponseAction) {
  if (!item.allowed_actions.includes(action)) return false;
  if (action === "attempt" || action === "connected" || action === "callback_done") {
    if (!item.verified || item.suppressed || item.status !== "open" || item.owner_id !== actorId) return false;
  }
  if (action === "callback_done") {
    return !!item.callback_requested_at && !item.callback_completed_at;
  }
  return action !== "manual";
}

export function callbackTime(item: ResponseItem, now: number) {
  if (!item.callback_requested_at) return null;
  const elapsed = ((item.callback_completed_at ? Date.parse(item.callback_completed_at) : now) - Date.parse(item.callback_requested_at)) / 1000;
  return item.callback_completed_at ? `Callback logged · ${duration(elapsed)}` : `Callback requested · ${duration(elapsed)} ago`;
}

export function responseTime(item: ResponseItem, now: number) {
  const started = Date.parse(item.started_at), due = Date.parse(item.due_at);
  const elapsed = (now - started) / 1000;
  const left = (due - now) / 1000;
  if (item.connected_at) return { text: "Conversation logged", tone: "ok" } as const;
  if (item.status === "closed") return { text: "Closed", tone: "mut" } as const;
  // The lead deadline starts at the first eligible event. The callback's
  // request-to-call interval is shown separately by callbackTime.
  if (item.mode === "callback" && item.callback_completed_at) {
    const completed = Date.parse(item.callback_completed_at);
    if (!Number.isFinite(completed) || !Number.isFinite(due)) return { text: "Check deadline", tone: "warn" } as const;
    return completed <= due ? { text: "Target met", tone: "ok" } as const : { text: "Late response", tone: "warn" } as const;
  }
  if (item.mode === "assistant" && item.assistant_accepted_at) {
    const seconds = (Date.parse(item.assistant_accepted_at) - started) / 1000;
    return { text: `Accepted in ${duration(seconds)}`, tone: seconds > 120 ? "warn" : "ok" } as const;
  }
  if (!Number.isFinite(left) || !Number.isFinite(elapsed)) return { text: "Check deadline", tone: "warn" } as const;
  if (left <= 0) return { text: `Missed · ${duration(-left)} over`, tone: "bad" } as const;
  const phase = item.phase >= 90 || elapsed >= 90 ? "Supervisor" : item.phase >= 60 || elapsed >= 60 ? "Backup" : "";
  return { text: `${phase ? phase + " · " : ""}${Math.ceil(left)}s left`, tone: phase ? "warn" : "acc" } as const;
}
