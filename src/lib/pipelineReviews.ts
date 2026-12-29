import type { UnifiedFilePage, UnifiedFileRow } from "./unifiedOperator";
import { incompleteUltraFlex, type UltraFlexProgressRow } from "./ultraFlexProgress";

type AlertSummary = {
  received_at: string;
  email_status?: "sent" | "delivered" | "failed" | "skipped" | "uncertain" | "pending" | "retry" | "sending" | null;
  emailed_at?: string | null;
};

export type WorkingCapitalSummary = AlertSummary & {
  id: string;
  status: string;
  screening: string;
};

export type PlaybookLead = AlertSummary & {
  stage: "signup" | "completed";
  alert_id: string;
  acknowledged_at: string | null;
};

export type FieldAssist = { rep_name?: string; campaign?: string; referral?: string; program_key?: string; room_text?: string };

export type ApplicationSource = UltraFlexProgressRow & {
  field_assist?: FieldAssist | null;
  acquisition?: import("./fileAcquisition").FileAcquisition | null;
  public_page?: string | null;
  public_page_inferred?: boolean;
  working_capital_review?: WorkingCapitalSummary | null;
  playbook_lead?: PlaybookLead | null;
};

export const REVIEW_FILTERS = {
  all: "All applications",
  attention: "All awaiting review",
  ultraflex_incomplete: "UltraFlex · Incomplete",
  playbooks: "Funding Playbook · All",
  playbook_pending: "Playbook awaiting review",
  playbook_reviewed: "Playbook reviewed",
  signup: "Playbook signup",
  completed: "Playbook completed",
  reviews: "Working capital · All",
  pending: "Working capital awaiting review",
  needs_information: "Needs information",
  outside_guidelines: "Outside guidelines",
  ready_for_underwriting: "Ready for underwriting",
} as const;
export type ReviewFilter = keyof typeof REVIEW_FILTERS;
export type DeliveryFilter = "all" | "attention" | "pending" | "sent";
export const EMAIL_LABELS = {
  pending: "Email queued", retry: "Email retry scheduled", sending: "Sending email",
  sent: "Email accepted", delivered: "Email delivered", failed: "Email failed",
  skipped: "Email skipped", uncertain: "Email unconfirmed",
} as const;

export function deliveryGroup(state: WorkingCapitalSummary["email_status"]): Exclude<DeliveryFilter, "all"> | null {
  if (!state) return null;
  if (state === "sent" || state === "delivered") return "sent";
  if (state === "sending" || state === "pending" || state === "retry") return "pending";
  return "attention";
}

export function reviewMatches(source: ApplicationSource, filter: ReviewFilter): boolean {
  const { working_capital_review: review, playbook_lead: lead } = source;
  switch (filter) {
    case "all": return true;
    case "ultraflex_incomplete": return incompleteUltraFlex(source.ultraflex_progress_stage);
    case "attention": return review?.status === "received" || !!lead && !lead.acknowledged_at;
    case "playbooks": return !!lead;
    case "playbook_pending": return !!lead && !lead.acknowledged_at;
    case "playbook_reviewed": return !!lead?.acknowledged_at;
    case "signup":
    case "completed": return lead?.stage === filter;
    case "reviews": return !!review;
    case "pending": return review?.status === "received";
    default: return review?.status === filter;
  }
}

export const matchesDelivery = (source: ApplicationSource, filter: DeliveryFilter) =>
  filter === "all" || [source.working_capital_review, source.playbook_lead].some(r => deliveryGroup(r?.email_status) === filter);

// A public source is a canonical first-party path only. Never interpret a referral,
// client-entered text, a private intake URL, or an arbitrary host as a public page.
export function sourcePath(value: string | null | undefined): string | null {
  if (!value || value.length > 256 || !/^\/(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?)?$/.test(value)) return null;
  return value;
}

export const sourceHref = (value: string | null | undefined) => {
  const path = sourcePath(value);
  return path ? "https://qualifiedcommercial.com" + path : undefined;
};

export const reviewId = (value?: string | null) =>
  value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;
export const reviewHref = (value?: string | null) => reviewId(value) ? "/pipeline?review=" + value : undefined;
export const playbookHref = (value?: string | null) => reviewId(value) ? "/pipeline?playbook=" + value : undefined;

export function pipelineReviewTarget(params: URLSearchParams): string | null {
  const target = reviewHref(params.get("review")) ?? playbookHref(params.get("playbook"));
  if (target) return target;
  if (params.get("attention") === "pending") return "/pipeline?attention=pending";
  const filter = params.get("working_capital");
  return filter === "pending" || filter === "reviews" ? "/pipeline?working_capital=" + filter : null;
}

// The board and its filters operate on complete logical files. Reading only the
// first API page would hide older, unreviewed applications from both surfaces.
export async function completePipeline(
  first: UnifiedFilePage, fetchMore: (offset: number) => Promise<UnifiedFilePage>,
): Promise<UnifiedFilePage> {
  if (first.items.length >= first.rollup.total) return first;
  const byId = new Map<string, UnifiedFileRow>(first.items.map(row => [row.id, row]));
  let offset = first.items.length;
  while (offset < first.rollup.total) {
    const page = await fetchMore(offset);
    const count = byId.size;
    for (const row of page.items) byId.set(row.id, row);
    if (byId.size === count) throw new Error("Incomplete pipeline. Refresh and try again.");
    offset += page.items.length;
  }
  if (byId.size < first.rollup.total) throw new Error("The pipeline changed. Refresh and try again.");
  return { ...first, items: [...byId.values()] };
}
