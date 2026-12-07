import { describe, expect, it } from "vitest";
import type { LeadRow } from "@/components/file/leadFile";
import { fileTableStatusActions, fileTableStatusCandidate, fileTableStatusMove } from "../fileTableStatus";

const row = (changes: Partial<LeadRow> = {}): LeadRow => ({
  id: "intake-1", profile_id: "profile-1", full_name: "Example Owner", business_name: "Example Business", status: "reviewed", outcome_status: "submitted", workspace_state: "active", underwriting_status: "collecting_docs", ...changes,
} as LeadRow);

describe("Files table status actions", () => {
  it.each(["super_admin", "loan_exec"])("offers direct actions to %s on active working files", role => {
    const candidate = fileTableStatusCandidate(row(), role)!;
    expect(candidate).toEqual({ fileId: "intake-1", fileName: "Example Business", fromStatus: "collecting_docs", expectedStatus: "collecting_docs", hadProfile: true });
    expect(fileTableStatusActions(candidate.fromStatus).map(item => item.targetStatus)).toEqual(["in_underwriting", "closed_lost", "closed_lost"]);
    expect(fileTableStatusActions("in_underwriting")[0].targetStatus).toBe("collecting_docs");
  });
  it.each(["broker", "client", "dealer_partner", null, undefined])("does not offer staff status actions to %s", role => {
    expect(fileTableStatusCandidate(row(), role)).toBeNull();
  });
  it("does not offer actions on archived, closed, funded, approved or other stages", () => {
    for (const changes of [{ archived_at: "2026-12-07T14:00:00Z" }, { workspace_state: "archived" }, { workspace_state: "closed" }, { workspace_state: "funded" }, { underwriting_status: "closed_won" }, { underwriting_status: "closed_lost" }, { underwriting_status: "approved" }, { underwriting_status: "submitted" }, { underwriting_status: "term_sheet_provided" }]) {
      expect(fileTableStatusCandidate(row(changes as Partial<LeadRow>), "super_admin", "collecting_docs")).toBeNull();
    }
  });
  it("keeps the selected original status as the precondition and records the unresponsive reason", () => {
    const candidate = fileTableStatusCandidate(row(), "super_admin")!;
    const action = fileTableStatusActions(candidate.fromStatus).find(item => item.id === "unresponsive")!;
    expect(fileTableStatusMove(candidate, action)).toEqual({ sourceKind: "intake", sourceId: "intake-1", body: { target_status: "closed_lost", expected_status: "collecting_docs", note: "Client unresponsive" } });
    expect(() => fileTableStatusMove(candidate, action, "approved")).toThrow("status changed");
  });
  it("requires a matching post-delay canonical status for a derived badge", () => {
    const candidate = fileTableStatusCandidate(row({ profile_id: null, underwriting_status: null }), "loan_exec", "collecting_docs")!;
    const action = fileTableStatusActions(candidate.fromStatus)[1];
    expect(candidate.expectedStatus).toBeNull();
    expect(() => fileTableStatusMove(candidate, action)).toThrow("could not be confirmed");
    expect(fileTableStatusMove(candidate, action, "collecting_docs").body.expected_status).toBe("collecting_docs");
    for (const changed of ["submitted", "approved", "closed_won", "closed_lost", "denied", "in_underwriting"] as const) {
      expect(() => fileTableStatusMove(candidate, action, changed)).toThrow("status changed");
    }
    expect(() => fileTableStatusMove({ ...candidate, hadProfile: true }, action, "submitted")).toThrow("status changed");
  });
  it("cannot turn a table action into an approval or change its recorded reason", () => {
    const candidate = fileTableStatusCandidate(row(), "super_admin")!;
    const action = fileTableStatusActions(candidate.fromStatus)[1];
    expect(() => fileTableStatusMove(candidate, { ...action, targetStatus: "approved" } as never)).toThrow("not available");
    expect(() => fileTableStatusMove(candidate, { ...action, note: "Changed silently" })).toThrow("not available");
  });
});
