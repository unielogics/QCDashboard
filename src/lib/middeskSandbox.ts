export type MiddeskFixture = "corporation" | "ein_mismatch";
export type MiddeskRunStatus = "submitting" | "pending" | "completed" | "needs_review" | "failed";
export type MiddeskBlockReason = "pilot_file_required" | "sandbox_disabled" | "test_key_required" | "webhook_signing_required";
export type MiddeskReviewedAddress = { address_line1: string; city: string; state: string; postal_code: string };
export type MiddeskSearchDraft = { business_name: string; address: MiddeskReviewedAddress | null; ein: string | null };
export type MiddeskReviewedSearch = MiddeskSearchDraft & { address: MiddeskReviewedAddress };
export type MiddeskReviewOptions = {
  business_names: string[];
  addresses: MiddeskReviewedAddress[];
  eins: { value: string; label: string }[];
  defaults: Record<MiddeskFixture, MiddeskReviewedSearch>;
};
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
export type MiddeskMonitoringStatus = "changed" | "unchanged" | "failed" | "baseline";
export type MiddeskFindingValue = { status: string; detail: string | null };
export type MiddeskMonitoringChange = {
  key: string;
  label: string;
  before: MiddeskFindingValue | null;
  after: MiddeskFindingValue | null;
};
export type MiddeskMonitoringCheck = {
  id: string;
  checked_at: string;
  trigger: "manual" | "scheduled";
  status: MiddeskMonitoringStatus;
  changes: MiddeskMonitoringChange[];
  error: string | null;
};
export type MiddeskMonitoring = {
  enabled: boolean;
  configured?: boolean;
  run_id: string;
  last_run_at: string;
  last_checked_at: string | null;
  last_successful_check_at?: string | null;
  next_check_at: string | null;
  check_in_progress: boolean;
  can_check?: boolean;
  checks: MiddeskMonitoringCheck[];
};
export type MiddeskSandboxRead = {
  visible: boolean;
  enabled: boolean;
  block_reason?: MiddeskBlockReason | null;
  disabled_reason?: string | null;
  review_options?: MiddeskReviewOptions | null;
  monitoring?: MiddeskMonitoring | null;
  runs: MiddeskRun[];
};

export const MIDDESK_FIXTURES: Array<{ value: MiddeskFixture; label: string }> = [
  { value: "corporation", label: "Corporation · synthetic company" },
  { value: "ein_mismatch", label: "EIN mismatch · synthetic company" },
];

const statuses = new Set<MiddeskRunStatus>(["submitting", "pending", "completed", "needs_review", "failed"]);
const blockReasons = new Set<MiddeskBlockReason>(["pilot_file_required", "sandbox_disabled", "test_key_required", "webhook_signing_required"]);
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const nonEmptyString = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

function isAddress(value: unknown): value is MiddeskReviewedAddress {
  return record(value) && nonEmptyString(value.address_line1) && nonEmptyString(value.city)
    && nonEmptyString(value.state) && nonEmptyString(value.postal_code);
}

export function isMiddeskReviewedSearchAllowed(options: MiddeskReviewOptions, search: MiddeskSearchDraft, includeEin: boolean): search is MiddeskReviewedSearch {
  const address = search.address;
  return options.business_names.includes(search.business_name) && address !== null && options.addresses.some(candidate => (
    candidate.address_line1 === address.address_line1 && candidate.city === address.city
    && candidate.state === address.state && candidate.postal_code === address.postal_code
  )) && (includeEin ? options.eins.some(candidate => candidate.value === search.ein) : search.ein === null);
}

function isReviewedSearch(value: unknown): value is MiddeskReviewedSearch {
  return record(value) && nonEmptyString(value.business_name) && isAddress(value.address)
    && (value.ein === null || nonEmptyString(value.ein));
}

function isReviewOptions(value: unknown): value is MiddeskReviewOptions {
  if (!record(value) || !Array.isArray(value.business_names) || !value.business_names.length || !value.business_names.every(nonEmptyString)
    || !Array.isArray(value.addresses) || !value.addresses.length || !value.addresses.every(isAddress)
    || !Array.isArray(value.eins) || !value.eins.length || !value.eins.every(candidate => record(candidate) && nonEmptyString(candidate.value) && nonEmptyString(candidate.label))
    || !record(value.defaults)) return false;
  return MIDDESK_FIXTURES.every(({ value: fixture }) => {
    const search = (value.defaults as Record<string, unknown>)[fixture];
    return isReviewedSearch(search) && isMiddeskReviewedSearchAllowed(value as MiddeskReviewOptions, search, search.ein !== null);
  });
}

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

const monitoringStatuses = new Set(["changed", "unchanged", "failed", "baseline"]);
const isDateTime = (value: unknown): value is string => nonEmptyString(value) && Number.isFinite(Date.parse(value));
const isOptionalDateTime = (value: unknown): value is string | null => value === null || isDateTime(value);
const isFindingValue = (value: unknown): value is MiddeskFindingValue | null => value === null || (
  record(value) && nonEmptyString(value.status) && (value.detail === null || typeof value.detail === "string")
);

function isMonitoringCheck(value: unknown): value is MiddeskMonitoringCheck {
  return record(value) && nonEmptyString(value.id) && isDateTime(value.checked_at)
    && (value.trigger === "manual" || value.trigger === "scheduled")
    && typeof value.status === "string" && monitoringStatuses.has(value.status)
    && (value.error === null || typeof value.error === "string")
    && Array.isArray(value.changes) && value.changes.every(change => record(change)
      && nonEmptyString(change.key) && nonEmptyString(change.label)
      && isFindingValue(change.before) && isFindingValue(change.after) && (change.before !== null || change.after !== null));
}

export function isMiddeskMonitoring(value: unknown): value is MiddeskMonitoring {
  return record(value) && typeof value.enabled === "boolean"
    && (value.configured === undefined || typeof value.configured === "boolean")
    && nonEmptyString(value.run_id)
    && isDateTime(value.last_run_at) && isOptionalDateTime(value.last_checked_at)
    && (value.last_successful_check_at === undefined || isOptionalDateTime(value.last_successful_check_at))
    && isOptionalDateTime(value.next_check_at) && typeof value.check_in_progress === "boolean"
    && (value.can_check === undefined || typeof value.can_check === "boolean")
    && Array.isArray(value.checks) && value.checks.every(isMonitoringCheck);
}

export function isMiddeskSandboxRead(value: unknown): value is MiddeskSandboxRead {
  return record(value) && typeof value.visible === "boolean" && typeof value.enabled === "boolean"
    && (value.block_reason == null || blockReasons.has(value.block_reason as MiddeskBlockReason))
    && (value.review_options == null || isReviewOptions(value.review_options))
    && (value.monitoring == null || isMiddeskMonitoring(value.monitoring))
    && Array.isArray(value.runs) && value.runs.every(isMiddeskRun);
}

export function middeskFixtureLabel(value: MiddeskFixture): string {
  return MIDDESK_FIXTURES.find(fixture => fixture.value === value)?.label ?? "Synthetic fixture";
}

export const MIDDESK_RUN_LABELS: Record<MiddeskRunStatus, string> = {
  submitting: "Submitting", pending: "Pending", completed: "Completed", needs_review: "Needs review", failed: "Failed",
};
