export type MiddeskFixture = "corporation" | "ein_mismatch";
export type MiddeskRunStatus = "submitting" | "pending" | "completed" | "needs_review" | "failed";
export type MiddeskFinding = { key: string; label: string; status: string; detail?: string | null };
export type MiddeskRun = {
  id: string;
  fixture: MiddeskFixture;
  include_ein: boolean;
  status: MiddeskRunStatus;
  created_at: string;
  updated_at: string;
  findings: MiddeskFinding[];
  blocks_new_run?: boolean;
  report_available?: boolean;
  error?: string | null;
};
export type MiddeskSandboxRead = { visible: boolean; enabled: boolean; disabled_reason?: string | null; runs: MiddeskRun[] };

export const MIDDESK_FIXTURES: Array<{ value: MiddeskFixture; label: string }> = [
  { value: "corporation", label: "Corporation · synthetic company" },
  { value: "ein_mismatch", label: "EIN mismatch · synthetic company" },
];

const statuses = new Set<MiddeskRunStatus>(["submitting", "pending", "completed", "needs_review", "failed"]);
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

export function isMiddeskRun(value: unknown): value is MiddeskRun {
  if (!record(value) || typeof value.id !== "string" || !value.id
    || !MIDDESK_FIXTURES.some(fixture => fixture.value === value.fixture)
    || typeof value.include_ein !== "boolean" || !statuses.has(value.status as MiddeskRunStatus)
    || typeof value.created_at !== "string" || typeof value.updated_at !== "string" || !Array.isArray(value.findings)
    || (value.blocks_new_run !== undefined && typeof value.blocks_new_run !== "boolean")
    || (value.report_available !== undefined && typeof value.report_available !== "boolean")) return false;
  return value.findings.every(finding => record(finding) && typeof finding.key === "string"
    && typeof finding.label === "string" && typeof finding.status === "string"
    && (finding.detail == null || typeof finding.detail === "string"));
}

export function isMiddeskRunInProgress(run: MiddeskRun): boolean {
  return run.status === "submitting" || run.status === "pending" || run.blocks_new_run === true;
}

export function isMiddeskSandboxRead(value: unknown): value is MiddeskSandboxRead {
  return record(value) && typeof value.visible === "boolean" && typeof value.enabled === "boolean"
    && Array.isArray(value.runs) && value.runs.every(isMiddeskRun);
}

export function middeskFixtureLabel(value: MiddeskFixture): string {
  return MIDDESK_FIXTURES.find(fixture => fixture.value === value)?.label ?? "Synthetic fixture";
}

export const MIDDESK_RUN_LABELS: Record<MiddeskRunStatus, string> = {
  submitting: "Submitting", pending: "Pending", completed: "Completed", needs_review: "Needs review", failed: "Failed",
};
