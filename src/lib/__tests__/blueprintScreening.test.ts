import { describe, expect, it } from "vitest";
import { derivePipelineEconomics, isOpenFileRow, OPEN_PIPELINE_LIFECYCLE, PIPELINE_LIFECYCLE, underwritingStatusLabel, type UnifiedFileRow } from "@/lib/unifiedOperator";
import { resolveIntakeDisplayStatus, resolveIntakeWorkspaceState } from "@/lib/intakeWorkspace";
import { semanticChipTone } from "@/lib/semanticStatus";

describe("Blueprint Screening file lifecycle", () => {
  it("has a separate open board column and preserves the canonical status", () => {
    expect(PIPELINE_LIFECYCLE[0].key).toBe("screening");
    expect(OPEN_PIPELINE_LIFECYCLE.some((stage) => stage.key === "screening")).toBe(true);
    expect(underwritingStatusLabel("screening")).toBe("Screening");
    expect(isOpenFileRow({ pipeline_status: "screening" })).toBe(true);
    const record = { underwritingStatus: "screening", intakeStatus: "in_progress", outcomeStatus: "screening" };
    expect(resolveIntakeWorkspaceState(record)).toBe("active");
    expect(resolveIntakeDisplayStatus(record)).toBe("screening");
    expect(semanticChipTone("screening")).toBe("warn");
  });

  it("keeps hypothetical borrowing targets out of submitted-request economics", () => {
    const row = { source_kind: "intake", source_id: "screening-file", profile_id: "profile", pipeline_status: "screening", amount: 100_000, requested_amount: 100_000 } as UnifiedFileRow;
    const totals = derivePipelineEconomics([row]);
    expect(totals.requested.count).toBe(0);
    expect(totals.requested.value).toBe(0);
    expect(totals.underwriting.count).toBe(0);
  });
});
