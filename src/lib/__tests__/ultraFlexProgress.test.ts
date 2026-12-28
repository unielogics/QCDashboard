import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UltraFlexProgressSummary } from "@/components/file/UltraFlexProgressBar";
import { completePipeline, reviewMatches } from "@/lib/pipelineReviews";
import { ULTRAFLEX_MILESTONES, ultraFlexChecklist, ultraFlexGuide, ultraFlexPercentage } from "@/lib/ultraFlexProgress";
import type { UnifiedFilePage } from "@/lib/unifiedOperator";

describe("UltraFlex staff progress", () => {
  it("filters all pipeline pages using the draft stage only", async () => {
    const page = (...stages: string[]) => ({
      items: stages.map(stage => ({ id: stage, ultraflex_progress_stage: stage })),
      rollup: { total: 9 },
    }) as UnifiedFilePage;
    const rows = await completePipeline(page("enhanced", "submitted", "unknown"), async () =>
      page("started", "verification", "pin", "business", "banking", "application"));
    expect(rows.items.filter(row => reviewMatches(row, "ultraflex_incomplete")).map(row => row.id))
      .toEqual(["started", "verification", "pin", "business", "banking", "application"]);
    expect(reviewMatches({ public_page: "/es/ultraflex" }, "ultraflex_incomplete")).toBe(false);
    expect(reviewMatches({ ultraflex_progress_stage: "application" }, "attention")).toBe(false);
  });
  it("renders the returned percentage without estimating readiness from the step", () => {
    const html = renderToStaticMarkup(createElement(UltraFlexProgressSummary, { source: {
      ultraflex_guide_source: "approval_readiness", ultraflex_completion_pct: 40,
      ultraflex_progress_stage: "banking", ultraflex_last_saved_at: "2026-12-26T11:00:00Z",
    } }));
    for (const text of ["UltraFlex · Incomplete", 'role="progressbar"', 'aria-valuenow="40"', "Bank statements", "Guide · Approval readiness", "Saved"]) {
      expect(html).toContain(text);
    }
    expect(ultraFlexGuide("loan_basics")).toBe("Loan basics");
    expect(ultraFlexGuide("application_checklist")).toBe("Application checklist");
    expect(ultraFlexPercentage("submitted", 100)).toBe(100);
    for (const value of [null, undefined, -10, 100, NaN, 50.4, 110]) expect(ultraFlexPercentage("application", value)).toBeNull();
    expect(ultraFlexPercentage("submitted", 90)).toBeNull();
    expect(ultraFlexPercentage("enhanced", 100)).toBeNull();
    expect(ultraFlexPercentage("unrecognized", 60)).toBeNull();
  });
  it("does not display referral strings or fabricate milestones on older responses", () => {
    const render = (stage?: string) => renderToStaticMarkup(createElement(UltraFlexProgressSummary, { source: {
      ultraflex_progress_stage: stage, ultraflex_guide_source: "/private?fake=secret",
    } }));
    expect(render()).toBe("");
    expect(render("unsupported")).toBe("");
    expect(render("banking")).toContain("Completion unavailable");
    expect(render("banking")).not.toMatch(/secret|progressbar/);
    expect(ultraFlexChecklist({ stage: "banking" })).toBeNull();
    expect(ultraFlexChecklist({ stage: "banking", completion_pct: 10, completed_steps: ["unrecognized"] })).toBeNull();
  });
  it("distinguishes a roster from submission and handles out-of-order progress", () => {
    const keys = ULTRAFLEX_MILESTONES.map(([key]) => key);
    const steps = ultraFlexChecklist({ stage: "application", completed_steps: ["contact", "business", "owners", "loan"], completion_pct: 40 });
    expect(steps?.filter(item => !item.complete).map(item => item.key)).toEqual(["verification", "pin", "statements", "banking", "applicant", "submitted"]);
    expect(ultraFlexChecklist({ stage: "application", completed_steps: ["submitted"], completion_pct: 10 })).toBeNull();
    expect(ultraFlexChecklist({ stage: "submitted", completed_steps: keys, completion_pct: 100 })?.every(item => item.complete)).toBe(true);
  });
});
