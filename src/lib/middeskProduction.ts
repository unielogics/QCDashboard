type BusinessAddress = {
  address_line1: string;
  city: string;
  state: string;
  postal_code: string;
};

export type MiddeskProductionBusiness = {
  legal_name: string;
  address: BusinessAddress;
};

type ProductionBusinessRead = {
  legal_name: string | null;
  address: { [Field in keyof BusinessAddress]: string | null } | null;
  address_defaults?: Partial<Record<keyof BusinessAddress, string | null>> | null;
};

const runStates = ["submitting", "pending", "complete", "needs_review", "failed", "submission_unconfirmed"] as const;
const findingCategories = ["name", "address", "registration"] as const;
const findingStatuses = ["match", "review", "no_match"] as const;
const blockReasons = ["pilot_file_required", "production_disabled", "credential_required", "business_identity_required"] as const;
const addressFields = ["address_line1", "city", "state", "postal_code"] as const;

type RunState = typeof runStates[number];
type FindingCategory = typeof findingCategories[number];
type FindingStatus = typeof findingStatuses[number];
type BlockReason = typeof blockReasons[number];

type ProductionFinding = { category: FindingCategory; status: FindingStatus; label: string };

export type MiddeskProductionRun = {
  id: string;
  status: RunState;
  findings: ProductionFinding[];
  report_available: boolean;
  created_at: string;
  updated_at: string;
  business_address_saved?: boolean | null;
  business_name_saved?: boolean | null;
};

export type MiddeskProductionRead = {
  enabled: boolean;
  block_reason: BlockReason | null;
  business: ProductionBusinessRead | null;
  identity_revision?: string | null;
  run: MiddeskProductionRun | null;
};

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const nonEmpty = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim());
const nullableText = (value: unknown): boolean => value === null || typeof value === "string";
const member = <T extends string>(values: readonly T[], value: unknown): value is T => values.includes(value as T);

function isBusinessRead(value: unknown): value is ProductionBusinessRead {
  if (!record(value) || !nullableText(value.legal_name)) return false;
  const { address, address_defaults: defaults } = value;
  return (address === null || (record(address) && addressFields.every(field => nullableText(address[field]))))
    && (defaults == null || (record(defaults) && addressFields.every(field =>
      defaults[field] === undefined || nullableText(defaults[field]))));
}

export function isCompleteProductionAddress(address: ProductionBusinessRead["address"] | undefined): address is BusinessAddress {
  return Boolean(address && addressFields.every(field => nonEmpty(address[field])));
}

export function isMiddeskProductionRun(value: unknown): value is MiddeskProductionRun {
  return record(value) && nonEmpty(value.id) && member(runStates, value.status) && typeof value.report_available === "boolean"
    && (value.business_address_saved == null || typeof value.business_address_saved === "boolean")
    && (value.business_name_saved == null || typeof value.business_name_saved === "boolean")
    && nonEmpty(value.created_at) && Number.isFinite(Date.parse(value.created_at))
    && nonEmpty(value.updated_at) && Number.isFinite(Date.parse(value.updated_at))
    && Array.isArray(value.findings) && value.findings.every(finding => record(finding) && nonEmpty(finding.label)
      && member(findingCategories, finding.category) && member(findingStatuses, finding.status));
}

export function isMiddeskProductionRead(value: unknown): value is MiddeskProductionRead {
  return record(value) && typeof value.enabled === "boolean"
    && (value.block_reason === null || member(blockReasons, value.block_reason))
    && (value.business === null || isBusinessRead(value.business))
    && (value.identity_revision == null || nonEmpty(value.identity_revision))
    && (value.run === null || isMiddeskProductionRun(value.run));
}
