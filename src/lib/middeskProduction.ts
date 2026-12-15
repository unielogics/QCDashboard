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
const findingStatuses = ["match", "review", "no_match", "pending", "unavailable"] as const;
const searchStates = ["not_ordered", "submitting", "pending", "complete", "failed", "submission_unconfirmed", "unavailable"] as const;
export const middeskProductKeys = ["web_analysis", "industry_classification", "tax_liens", "ucc_liens", "litigations", "bankruptcies"] as const;
const blockReasons = ["pilot_file_required", "production_disabled", "credential_required", "business_identity_required"] as const;
const addressFields = ["address_line1", "city", "state", "postal_code"] as const;

type RunState = typeof runStates[number];
type FindingStatus = typeof findingStatuses[number];
type BlockReason = typeof blockReasons[number];

type DetailText = string | null;
export type ProductionFinding = { category: string; status: FindingStatus; label: string; sub_label?: DetailText; detail?: DetailText };
type LienEvidence = { lien_source_count?: number | null; lien_source_states?: string[] | null };

export type MiddeskProductionDetails = {
  name?: DetailText;
  website?: DetailText;
  formation?: { entity_type?: DetailText; date?: DetailText; state?: DetailText; status?: DetailText } | null;
  names?: (LienEvidence & { name: string; type?: DetailText; submitted?: boolean | null; source_types: string[] })[] | null;
  addresses?: (LienEvidence & {
    line1?: DetailText; line2?: DetailText; city?: DetailText; state?: DetailText; postal_code?: DetailText;
    full_address?: DetailText; property_type?: DetailText; deliverable?: boolean | null; source_types?: string[] | null;
    risk_rating?: DetailText; location_count?: number | null;
  })[] | null;
  registrations?: {
    name?: DetailText; state?: DetailText; jurisdiction?: DetailText; status?: DetailText; sub_status?: DetailText;
    entity_type?: DetailText; file_number?: DetailText; filing_date?: DetailText;
  }[] | null;
  people?: { name: string; titles: string[]; source_types: string[] }[] | null;
  connections?: { name: string; confidence?: number | null; people: string[]; addresses: string[]; businesses: string[] }[] | null;
  connections_count?: number | null;
  checks?: ProductionFinding[] | null;
  watchlist_hit_count?: number | null;
};

export type MiddeskProductKey = typeof middeskProductKeys[number];
export type MiddeskProduct = {
  product: MiddeskProductKey;
  status: typeof searchStates[number];
  can_request: boolean;
  count: number | null;
  records: { title: string; fields: { label: string; value: string }[] }[];
};

export type MiddeskProductionUcc = {
  status: typeof searchStates[number];
  can_request: boolean;
  filing_count: number | null;
  filings: {
    filing_number?: DetailText; status?: DetailText; state?: DetailText; filing_date?: DetailText; lapse_date?: DetailText;
    loan_principal_amount_cents?: number | null; liability_cents?: number | null;
    secured_parties: string[]; collateral_type?: DetailText; collateral?: DetailText; document_count?: number | null;
  }[];
};

const syncStates = ["pending", "retrying", "complete", "attention"] as const;
export type MiddeskSync = {
  state: typeof syncStates[number];
  last_synced_at: string | null;
  next_sync_at: string | null;
};

export type MiddeskProductionRun = {
  sync?: MiddeskSync | null;
  id: string;
  status: RunState;
  findings: ProductionFinding[];
  report_available: boolean;
  created_at: string;
  updated_at: string;
  business_address_saved?: boolean | null;
  business_name_saved?: boolean | null;
  provider_business_id?: string | null;
  details?: MiddeskProductionDetails | null;
  ucc?: MiddeskProductionUcc | null;
  products?: MiddeskProduct[] | null;
  suggested_products?: MiddeskProductKey[] | null;
};

const restrictionReasons = ["configuration", "dealer", "sandbox_history", "relinked", "archived"] as const;
const activationStates = ["can_enable", "admin_required", "intake_required", "restricted"] as const;
const intakeId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const validIntake = (id: unknown) => typeof id === "string" && intakeId.test(id);

export type MiddeskProductionRead = {
  intake_id?: string | null;
  activation?: {
    state: typeof activationStates[number];
    reason?: typeof restrictionReasons[number] | null;
    intake_id: string | null;
  } | null;
  enabled: boolean;
  products_enabled?: boolean;
  block_reason: BlockReason | null;
  business: ProductionBusinessRead | null;
  identity_revision?: string | null;
  run: MiddeskProductionRun | null;
};

const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const nonEmpty = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim());
const nullableText = (value: unknown): boolean => value === null || typeof value === "string";
const member = <T extends string>(values: readonly T[], value: unknown): value is T => values.includes(value as T);
const optionalText = (value: Record<string, unknown>, fields: string[]): boolean =>
  fields.every(field => value[field] === undefined || nullableText(value[field]));
const textList = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);
const optionalList = (value: unknown, validate: (item: unknown) => boolean): boolean =>
  value == null || (Array.isArray(value) && value.every(validate));
const count = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

// Older servers can omit sync metadata. Ignore unusable scheduling data without losing a saved report.
export function isMiddeskSync(value: unknown): value is MiddeskSync {
  const timestamp = (at: unknown) => at === null || (nonEmpty(at) && Number.isFinite(Date.parse(at)));
  return record(value) && member(syncStates, value.state)
    && timestamp(value.last_synced_at) && timestamp(value.next_sync_at);
}

function isFinding(value: unknown): value is ProductionFinding {
  return record(value) && nonEmpty(value.category) && nonEmpty(value.label) && member(findingStatuses, value.status)
    && optionalText(value, ["sub_label", "detail"]);
}

function hasValidLienEvidence(value: Record<string, unknown>): boolean {
  return (value.lien_source_count == null || count(value.lien_source_count))
    && (value.lien_source_states == null || textList(value.lien_source_states));
}

export function isMiddeskProductionDetails(value: unknown): value is MiddeskProductionDetails {
  return record(value) && optionalText(value, ["name", "website"])
    && (value.formation == null || (record(value.formation) && optionalText(value.formation, ["entity_type", "date", "state", "status"])))
    && optionalList(value.names, name => record(name) && nonEmpty(name.name) && optionalText(name, ["type"])
      && (name.submitted == null || typeof name.submitted === "boolean") && textList(name.source_types) && hasValidLienEvidence(name))
    && optionalList(value.addresses, address => record(address) && optionalText(address,
      ["line1", "line2", "city", "state", "postal_code", "full_address", "property_type", "risk_rating"])
      && (address.deliverable == null || typeof address.deliverable === "boolean")
      && (address.source_types == null || textList(address.source_types))
      && (address.location_count == null || count(address.location_count)) && hasValidLienEvidence(address))
    && optionalList(value.registrations, registration => record(registration) && optionalText(registration,
      ["name", "state", "jurisdiction", "status", "sub_status", "entity_type", "file_number", "filing_date"]))
    && optionalList(value.people, person => record(person) && nonEmpty(person.name) && textList(person.titles) && textList(person.source_types))
    && optionalList(value.connections, connection => record(connection) && nonEmpty(connection.name)
      && (connection.confidence == null || (typeof connection.confidence === "number" && Number.isFinite(connection.confidence)))
      && textList(connection.people) && textList(connection.addresses) && textList(connection.businesses))
    && (value.connections_count == null || count(value.connections_count))
    && (value.watchlist_hit_count == null || count(value.watchlist_hit_count))
    && optionalList(value.checks, isFinding);
}

const optionalCents = (value: unknown) => value == null || (count(value) && Number.isSafeInteger(value));

export function isMiddeskProductionUcc(value: unknown): value is MiddeskProductionUcc {
  return record(value) && member(searchStates, value.status) && typeof value.can_request === "boolean"
    && (value.filing_count === null || count(value.filing_count))
    && Array.isArray(value.filings) && value.filings.every(filing => record(filing)
      && optionalText(filing, ["filing_number", "status", "state", "filing_date", "lapse_date", "collateral_type", "collateral"])
      && optionalCents(filing.loan_principal_amount_cents) && optionalCents(filing.liability_cents)
      && textList(filing.secured_parties) && (filing.document_count == null || count(filing.document_count)));
}

export function isMiddeskProductList(value: unknown): value is MiddeskProduct[] {
  return Array.isArray(value) && value.every(item =>
    record(item) && member(middeskProductKeys, item.product) && member(searchStates, item.status)
    && typeof item.can_request === "boolean" && (item.count === null || count(item.count))
    && Array.isArray(item.records) && item.records.every((row: unknown) =>
      record(row) && nonEmpty(row.title) && Array.isArray(row.fields) && row.fields.every((field: unknown) =>
        record(field) && nonEmpty(field.label) && nonEmpty(field.value))))
    && new Set(value.map(item => item.product)).size === value.length;
}

export function isMiddeskProductSelection(value: unknown): value is MiddeskProductKey[] {
  return Array.isArray(value) && value.every(key => member(middeskProductKeys, key)) && new Set(value).size === value.length;
}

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
    && Array.isArray(value.findings) && value.findings.every(isFinding);
}

export function isMiddeskProductionRead(value: unknown): value is MiddeskProductionRead {
  return record(value) && typeof value.enabled === "boolean"
    && (value.block_reason === null || member(blockReasons, value.block_reason))
    && (value.intake_id == null || validIntake(value.intake_id))
    && (value.activation == null || (record(value.activation) && !value.enabled
      && member(activationStates, value.activation.state)
      && (value.activation.reason == null || (value.activation.state === "restricted"
        && member(restrictionReasons, value.activation.reason)))
      && (value.activation.intake_id === null || validIntake(value.activation.intake_id))))
    && (value.business === null || isBusinessRead(value.business))
    && (value.identity_revision == null || nonEmpty(value.identity_revision))
    && (value.run === null || isMiddeskProductionRun(value.run));
}
