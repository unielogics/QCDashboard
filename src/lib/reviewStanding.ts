// Where a file's AI review stands without anyone pressing Re-run.
//
// The backend re-runs a file's review by itself when its documents or answers
// change (qcbackend `app/services/auto_review.py`) and says where that stands:
// up to date, about to update, updating, or left to a person and why. This
// module turns that answer into the few words the review panels show, and
// decides how often to ask again.

export type ReviewStandingState =
  | "off" | "closed" | "blocked" | "needs_answers" | "empty" | "current" | "running" | "reading" | "waiting" | "due" | "paused";

export type ReviewStanding = {
  state: ReviewStandingState | (string & {});
  message: string;
  reasons: string[];
  /** When the next automatic review may start (waiting). */
  starts_at: string | null;
  /** The review being run right now (running). */
  review_id: string | null;
  progress: { stage?: string; label?: string; percent?: number; files_total?: number; files_done?: number } | null;
  /** When the review the file shows was finished. */
  reviewed_at: string | null;
};

export type ReviewStandingView = {
  tone: "ok" | "acc" | "warn" | "mut";
  /** A few words: the state at a glance. Empty when there is nothing to show. */
  label: string;
  /** One sentence: what that means and what happens next. */
  detail: string;
  /** Work is under way: show a spinner. */
  busy: boolean;
  percent: number | null;
  /** Whether running the review by hand is possible on this file. */
  canRerun: boolean;
};

const MINUTE = 60_000;

/**
 * Said on a file no AI review runs on. Its number cards are still filled, from
 * the same figures the Financials tab shows, so the desk must not read them as
 * an AI verdict.
 */
export const FIGURES_WITHOUT_REVIEW = "The figures below come from the documents on file, not from an AI review.";

const time = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

/** "just now", "12 minutes ago", "3 hours ago", then the date. */
export function reviewedAgo(reviewedAt: string | null | undefined, now: number): string {
  const at = time(reviewedAt);
  if (at === null) return "";
  const minutes = Math.floor(Math.max(0, now - at) / MINUTE);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `on ${new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function startsIn(startsAt: string | null | undefined, now: number): string {
  const at = time(startsAt);
  if (at === null) return "shortly";
  const minutes = Math.ceil((at - now) / MINUTE);
  if (minutes <= 1) return "in under a minute";
  return `in about ${minutes} minutes`;
}

/** The reasons as one sentence start: "Documents were added, replaced or removed and the file's answers changed". */
export function reasonsSentence(reasons: string[]): string {
  const listed = reasons.filter(Boolean);
  if (!listed.length) return "The file changed";
  const text = listed.length === 1 ? listed[0] : `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function reviewStandingView(standing: ReviewStanding | null | undefined, now: number): ReviewStandingView | null {
  if (!standing) return null;
  const base = { busy: false, percent: null, canRerun: true };
  switch (standing.state) {
    case "current": {
      const ago = reviewedAgo(standing.reviewed_at, now);
      return { ...base, tone: "ok", label: "Up to date", detail: `${ago ? `Reviewed ${ago}. ` : ""}It updates by itself when the file changes.` };
    }
    case "running": {
      const percent = typeof standing.progress?.percent === "number" ? Math.max(0, Math.min(100, Math.round(standing.progress.percent))) : null;
      return { ...base, tone: "acc", label: "Updating", detail: standing.progress?.label?.trim() || "Reviewing the file now.", busy: true, percent };
    }
    case "due":
      return { ...base, tone: "acc", label: "Updating", detail: `${reasonsSentence(standing.reasons)}. A new review is starting.`, busy: true };
    case "waiting":
      return { ...base, tone: "acc", label: "Update coming", detail: `${reasonsSentence(standing.reasons)}. A new review starts by itself ${startsIn(standing.starts_at, now)}.` };
    case "reading":
      return { ...base, tone: "acc", label: "Reading documents", detail: standing.message, busy: true };
    case "blocked":
      return { ...base, tone: "warn", label: "Desk review only", detail: `${standing.message} ${FIGURES_WITHOUT_REVIEW}`, canRerun: false };
    case "needs_answers":
      // Nothing to run yet, and nothing for a person to press: it starts by itself once the answer is in.
      return { ...base, tone: "warn", label: "Waiting on an answer", detail: `${standing.message} ${FIGURES_WITHOUT_REVIEW}`, canRerun: false };
    case "paused":
      return { ...base, tone: "warn", label: "Update paused", detail: standing.message };
    case "closed":
      return { ...base, tone: "mut", label: "File closed", detail: standing.message };
    case "empty":
      return { ...base, tone: "mut", label: "No documents yet", detail: standing.message };
    default:
      // Switched off in Settings, or a state this build does not know: say nothing.
      return null;
  }
}

/** How long to wait before asking again: often while something is moving, seldom when it is settled. */
export function standingPollMs(state: string | null | undefined): number {
  if (state === "running" || state === "due") return 3_000;
  if (state === "waiting" || state === "reading") return 8_000;
  if (state === "off") return 120_000;
  return 30_000;
}

/**
 * True when the file shows a newer review than it did at the last look, so the
 * page should load it. The first look is never "finished": it is only where we start.
 */
export function standingFinished(previous: ReviewStanding | null | undefined, next: ReviewStanding | null | undefined): boolean {
  if (!previous || !next) return false;
  const after = time(next.reviewed_at);
  if (after === null) return false;
  const before = time(previous.reviewed_at);
  return before === null || after > before;
}
