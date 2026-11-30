import { describe, expect, it } from "vitest";
import { FIGURES_WITHOUT_REVIEW, reasonsSentence, reviewedAgo, reviewStandingView, standingFinished, standingPollMs, type ReviewStanding } from "../reviewStanding";

const NOW = Date.parse("2026-11-30T15:00:00Z");
const standing = (extra: Partial<ReviewStanding>): ReviewStanding => ({
  state: "current", message: "Up to date with the file.", reasons: [], starts_at: null, review_id: null, progress: null, reviewed_at: null, ...extra,
});

describe("what the review panel says about where the review stands", () => {
  it("says an up-to-date review is up to date, when it was made, and that it updates by itself", () => {
    const view = reviewStandingView(standing({ reviewed_at: "2026-11-30T14:48:00Z" }), NOW);
    expect(view).toMatchObject({ tone: "ok", label: "Up to date", busy: false, canRerun: true });
    expect(view?.detail).toBe("Reviewed 12 minutes ago. It updates by itself when the file changes.");
    // A review with no time on it still says the part that matters.
    expect(reviewStandingView(standing({}), NOW)?.detail).toBe("It updates by itself when the file changes.");
  });

  it("says why an update is coming and when", () => {
    const view = reviewStandingView(standing({
      state: "waiting", reasons: ["documents were added, replaced or removed", "the file's answers changed"],
      starts_at: "2026-11-30T15:03:20Z",
    }), NOW);
    expect(view).toMatchObject({ tone: "acc", label: "Update coming", busy: false });
    expect(view?.detail).toBe("Documents were added, replaced or removed and the file's answers changed. A new review starts by itself in about 4 minutes.");
    expect(reviewStandingView(standing({ state: "waiting", reasons: ["the funding request changed"], starts_at: "2026-11-30T15:00:40Z" }), NOW)?.detail)
      .toBe("The funding request changed. A new review starts by itself in under a minute.");
    // A start time that already passed reads the same as one about to arrive.
    expect(reviewStandingView(standing({ state: "waiting", reasons: [], starts_at: "2026-11-30T14:59:00Z" }), NOW)?.detail)
      .toBe("The file changed. A new review starts by itself in under a minute.");
  });

  it("shows a running review with its own progress", () => {
    const view = reviewStandingView(standing({ state: "running", review_id: "r-1", progress: { label: "Analyzing Bank statement June.pdf…", percent: 42.4 } }), NOW);
    expect(view).toMatchObject({ tone: "acc", label: "Updating", busy: true, percent: 42, detail: "Analyzing Bank statement June.pdf…" });
    expect(reviewStandingView(standing({ state: "running", progress: null }), NOW)).toMatchObject({ percent: null, detail: "Reviewing the file now." });
    expect(reviewStandingView(standing({ state: "running", progress: { percent: 180 } }), NOW)?.percent).toBe(100);
    expect(reviewStandingView(standing({ state: "due", reasons: ["a document was read again"] }), NOW))
      .toMatchObject({ label: "Updating", busy: true, detail: "A document was read again. A new review is starting." });
  });

  it("uses the server's own words where a person has to act, and offers no Re-run where it cannot run", () => {
    const blocked = reviewStandingView(standing({ state: "blocked", message: "Automatic review is off for this file because it has more than 2 active MCAs. Under the MCA refinance rules the desk reviews it by hand." }), NOW);
    expect(blocked).toMatchObject({ tone: "warn", label: "Desk review only", canRerun: false });
    expect(blocked?.detail).toContain("because it has more than 2 active MCAs");
    // The number cards are filled on such a file too: say they are not an AI verdict.
    expect(blocked?.detail.endsWith(FIGURES_WITHOUT_REVIEW)).toBe(true);
    expect(FIGURES_WITHOUT_REVIEW).toBe("The figures below come from the documents on file, not from an AI review.");
    const unanswered = reviewStandingView(standing({ state: "needs_answers", message: "Confirm the number of active MCAs on this file. The review starts by itself once that is done." }), NOW);
    expect(unanswered).toMatchObject({ tone: "warn", label: "Waiting on an answer", canRerun: false });
    expect(unanswered?.detail.endsWith(FIGURES_WITHOUT_REVIEW)).toBe(true);
    // A file with a review, or waiting for one, does not carry the line.
    expect(reviewStandingView(standing({ state: "paused", message: "Run it by hand." }), NOW)?.detail).toBe("Run it by hand.");
    const paused = reviewStandingView(standing({ state: "paused", message: "The automatic review ran twice on the file as it stands and did not settle. Run it by hand." }), NOW);
    expect(paused).toMatchObject({ tone: "warn", label: "Update paused", canRerun: true });
    expect(reviewStandingView(standing({ state: "reading", message: "New documents are still being read. The review starts when they are done." }), NOW))
      .toMatchObject({ label: "Reading documents", busy: true });
    expect(reviewStandingView(standing({ state: "empty", message: "No documents yet. The review starts by itself once documents arrive." }), NOW)?.label).toBe("No documents yet");
    expect(reviewStandingView(standing({ state: "closed", message: "This file is closed, so its review no longer updates by itself." }), NOW)?.label).toBe("File closed");
  });

  it("says nothing when the feature is off, the answer is missing, or the state is one this build does not know", () => {
    expect(reviewStandingView(standing({ state: "off" }), NOW)).toBeNull();
    expect(reviewStandingView(null, NOW)).toBeNull();
    expect(reviewStandingView(standing({ state: "something-new" }), NOW)).toBeNull();
  });
});

describe("the small pieces", () => {
  it("words how long ago a review was made", () => {
    expect(reviewedAgo("2026-11-30T14:59:40Z", NOW)).toBe("just now");
    expect(reviewedAgo("2026-11-30T14:59:00Z", NOW)).toBe("1 minute ago");
    expect(reviewedAgo("2026-11-30T12:00:00Z", NOW)).toBe("3 hours ago");
    expect(reviewedAgo("2026-11-27T15:00:00Z", NOW)).toMatch(/^on \w+ \d+$/);
    expect(reviewedAgo(null, NOW)).toBe("");
    expect(reviewedAgo("not a date", NOW)).toBe("");
    // A clock a little ahead of the server never reads as the future.
    expect(reviewedAgo("2026-11-30T15:00:20Z", NOW)).toBe("just now");
  });

  it("joins reasons the way a person would say them", () => {
    expect(reasonsSentence([])).toBe("The file changed");
    expect(reasonsSentence(["the file's answers changed"])).toBe("The file's answers changed");
    expect(reasonsSentence(["a", "b", "c"])).toBe("A, b and c");
  });

  it("asks often while something is moving and seldom when it is settled", () => {
    expect(standingPollMs("running")).toBe(3_000);
    expect(standingPollMs("due")).toBe(3_000);
    expect(standingPollMs("waiting")).toBe(8_000);
    expect(standingPollMs("reading")).toBe(8_000);
    expect(standingPollMs("current")).toBe(30_000);
    expect(standingPollMs("blocked")).toBe(30_000);
    expect(standingPollMs("off")).toBe(120_000);
    expect(standingPollMs(undefined)).toBe(30_000);
  });

  it("notices a newer review, and never treats the first look as one", () => {
    const earlier = standing({ reviewed_at: "2026-11-30T14:00:00Z" });
    const later = standing({ reviewed_at: "2026-11-30T15:00:00Z" });
    expect(standingFinished(null, later)).toBe(false);
    expect(standingFinished(earlier, later)).toBe(true);
    expect(standingFinished(later, later)).toBe(false);
    expect(standingFinished(later, earlier)).toBe(false);
    // A file that showed no review and now shows one.
    expect(standingFinished(standing({ state: "running", reviewed_at: null }), later)).toBe(true);
    // Still running, or the review got hidden again: nothing new to load.
    expect(standingFinished(earlier, standing({ state: "waiting", reviewed_at: null }))).toBe(false);
  });
});
