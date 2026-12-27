import type { QuidityDocumentsState } from "./quidityDocuments";
import type { QuidityStatusSummary, QuidityDeliveryLogPage } from "./quidityStatus";
import type { QuiditySubmittedApplication } from "./quidityReceipt";
import { editableOwnerName, needsOwnerName, ownerNameErrors } from "./ownerFieldValidation";

export const QUIDITY_PURPOSES = [
  ["purchase_inventory", "Purchase inventory"],
  ["equipment_technology", "Equipment / technology"],
  ["marketing_campaign", "Marketing campaign"],
  ["expansion", "Expansion"],
  ["debt_consolidation_refinance", "Debt consolidation / refinance"],
  ["reduce_accounts_payable", "Reduce accounts payable"],
  ["cash_crunch", "Cash crunch"],
] as const;
export const QUIDITY_ENTITIES = [
  ["sole_proprietorship", "Sole proprietorship"], ["partnership", "Partnership"],
  ["corporation", "Corporation"], ["llc", "LLC"],
] as const;
export const QUIDITY_BALANCES = [
  ["under_2500", "Less than $2,500"], ["2500_to_6499", "$2,500–$6,499"],
  ["6500_to_34999", "$6,500–$34,999"], ["35000_to_49999", "$35,000–$49,999"],
  ["over_50000", "More than $50,000"],
] as const;

export type QuidityAddress = { line1: string; line2: string; city: string; state: string; zip: string };
export type QuidityOwner = {
  owner_id: string | null; first_name: string; last_name: string; ownership_percentage: string; date_of_birth: string;
  ssn: string; email: string; phone: string; home_address: QuidityAddress;
  ssn_on_file: boolean; ssn_last_four: string | null; ssn_ref: string | null; ssn_needs_entry: boolean;
  credit_collection: { label: string; tone: "success" | "warning" | "info" } | null;
};
export type QuidityDraft = {
  sole_twenty_percent_owner: boolean | null;
  business: { legal_name: string; dba_name: string; tax_id: string; entity_type: string;
    start_month: string; start_year: string; address: QuidityAddress; phone: string; email: string };
  contact: { first_name: string; last_name: string; phone: string };
  loan: { amount_requested: string; annual_revenue: string; purpose: string; average_daily_balance: string; comments: string };
  owners: QuidityOwner[];
};
export type QuidityInternalEditTarget = "contact" | "owners" | "file-details";
export type QuiditySubmission = {
  id: string; status: "pending_completion" | "queued" | "sending" | "submitted" | "retry_pending" | "needs_attention";
  reference_id: string | null; request_id: string | null; environment: "sandbox" | "live";
  provider_status: string | null; error: string | null; missing_required: string[];
  recommended: string[]; attempts: number; can_correct?: boolean; can_retry?: boolean; can_submit?: boolean;
};
export type QuidityFieldSource = { kind: "application" | "document" | "snapshot" | "secure_identifier"; label: string; file_id?: string; requires_review: boolean };
export type QuidityState = {
  configured: boolean; environment: "sandbox" | "live"; submission: QuiditySubmission | null; status_summary?: QuidityStatusSummary; delivery_log?: QuidityDeliveryLogPage;
  draft: unknown; missing_fields: string[]; submitted_application?: QuiditySubmittedApplication | null; vendor_missing_fields?: string[]; documents?: QuidityDocumentsState;
  sources?: Record<string, QuidityFieldSource>; conflicts?: Array<{ field: string; message: string }>;
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const string = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export function emptyQuidityAddress(): QuidityAddress { return { line1: "", line2: "", city: "", state: "", zip: "" }; }
function address(value: unknown): QuidityAddress {
  const row = object(value);
  return { line1: string(row.line1), line2: string(row.line2), city: string(row.city), state: string(row.state).toUpperCase(), zip: string(row.zip) };
}
const clearedIdentity = { ssn: "", ssn_on_file: false, ssn_last_four: null, ssn_ref: null, ssn_needs_entry: true, credit_collection: null };
export function emptyQuidityOwner(): QuidityOwner {
  return { owner_id: null, first_name: "", last_name: "", ownership_percentage: "", date_of_birth: "", email: "", phone: "", home_address: emptyQuidityAddress(), ...clearedIdentity };
}
function draftName(row: Record<string, unknown>) {
  return editableOwnerName({ first_name: string(row.first_name), last_name: string(row.last_name) });
}

export function quidityOwnerRosterComplete(owners: QuidityOwner[]) {
  return owners.length > 0 && owners.length <= 25 && ownershipTotal(owners) === 100
    && owners.every(owner => !needsOwnerName(owner) && owner.first_name.length <= 40 && owner.last_name.length <= 80
      && finite(owner.ownership_percentage, 0.0001, 100));
}
/** Full saved SSNs stay on the server; only opaque references and masked last four reach this draft. */
export function hydrateQuidityDraft(value: unknown): QuidityDraft {
  const row = object(value), business = object(row.business), contact = object(row.contact), loan = object(row.loan);
  const owners = Array.isArray(row.owners) && row.owners.length ? row.owners.map(value => {
    const owner = object(value), credit = object(owner.credit_collection), name = draftName(owner);
    return {
      owner_id: string(owner.owner_id) || null, ...name, ownership_percentage: string(owner.ownership_percentage),
      date_of_birth: string(owner.date_of_birth), ssn: "", email: string(owner.email), phone: string(owner.phone), home_address: address(owner.home_address),
      ssn_on_file: owner.ssn_on_file === true, ssn_last_four: /^\d{4}$/.test(string(owner.ssn_last_four)) ? string(owner.ssn_last_four) : null,
      ssn_ref: string(owner.ssn_ref) || null, ssn_needs_entry: owner.ssn_needs_entry !== false,
      credit_collection: typeof credit.label === "string" && ["success", "warning", "info"].includes(string(credit.tone))
        ? { label: credit.label, tone: string(credit.tone) as "success" | "warning" | "info" } : null,
      ...(!name.first_name || !name.last_name ? clearedIdentity : {}),
    };
  }) : [emptyQuidityOwner()];
  const complete = quidityOwnerRosterComplete(owners);
  const sole = typeof row.sole_twenty_percent_owner === "boolean" ? row.sole_twenty_percent_owner
    : complete ? Number(owners[0].ownership_percentage) >= 20 && owners.slice(1).every(owner => Number(owner.ownership_percentage) < 20) : null;
  return {
    sole_twenty_percent_owner: sole,
    business: { legal_name: string(business.legal_name), dba_name: string(business.dba_name), tax_id: string(business.tax_id),
      entity_type: string(business.entity_type), start_month: string(business.start_month), start_year: string(business.start_year),
      address: address(business.address), phone: string(business.phone), email: string(business.email) },
    contact: { ...draftName(contact), phone: string(contact.phone) },
    loan: { amount_requested: string(loan.amount_requested), annual_revenue: string(loan.annual_revenue), purpose: string(loan.purpose),
      average_daily_balance: string(loan.average_daily_balance), comments: string(loan.comments) }, owners,
  };
}

export const digits = (value: string) => value.replace(/\D/g, "");
export function quidityPhone(value: string) { const number = digits(value); return number.length === 11 && number.startsWith("1") ? number.slice(1) : number; }
const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI".split(" "));
export function latestQuidityBirthDate(today = new Date()): string {
  const year = today.getFullYear() - 18, month = today.getMonth(), day = today.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}
function adultDate(value: string, today: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value && value <= latestQuidityBirthDate(today) && value >= "1900-01-01";
}
const email = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 120;
const finite = (value: string, min: number, max: number) => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max;
function addressErrors(value: QuidityAddress, label: string): string[] {
  const errors: string[] = [];
  if (!value.line1.trim() || value.line1.length > 100) errors.push(label + ": enter a street address (up to 100 characters).");
  if (value.line2.length > 100) errors.push(label + ": suite / unit must be at most 100 characters.");
  if (!value.city.trim() || value.city.length > 60) errors.push(label + ": enter a city (up to 60 characters).");
  if (!STATES.has(value.state.toUpperCase())) errors.push(label + ": choose a valid US state or territory code.");
  if (!/^\d{5}(-\d{4})?$/.test(value.zip.trim())) errors.push(label + ": enter a five-digit ZIP or ZIP+4.");
  return errors;
}
/** Validation messages contain field labels, never sensitive submitted values. */
export function validateQuidityDraft(draft: QuidityDraft, today = new Date()): string[] {
  const errors: string[] = [], { business, contact, loan, owners } = draft;
  if (!business.legal_name.trim() || business.legal_name.length > 50) errors.push("Enter the legal business name (up to 50 characters).");
  if (business.dba_name.length > 50) errors.push("DBA must be at most 50 characters.");
  if (digits(business.tax_id).length !== 9) errors.push("Enter the nine-digit business EIN.");
  if (!QUIDITY_ENTITIES.some(([code]) => code === business.entity_type)) errors.push("Choose the business entity type.");
  if (!email(business.email)) errors.push("Enter a valid business email (up to 120 characters).");
  if (quidityPhone(business.phone).length !== 10) errors.push("Enter a ten-digit US business phone.");
  if (business.start_month && (!finite(business.start_month, 1, 12) || !Number.isInteger(Number(business.start_month)))) errors.push("Business start month must be 1–12.");
  if (business.start_year && (!finite(business.start_year, 1800, today.getFullYear()) || !Number.isInteger(Number(business.start_year)))) errors.push("Enter a valid business start year.");
  errors.push(...addressErrors(business.address, "Business address"));
  if (needsOwnerName(contact)) errors.push("Enter the contact’s personal first and last name.");
  if (!/^[A-Za-z][A-Za-z '\-]*$/.test(contact.first_name.trim()) || contact.first_name.length > 40) errors.push("Enter the contact's first name using letters, spaces, apostrophes or hyphens (up to 40 characters).");
  if (!/^[A-Za-z][A-Za-z '\-]*$/.test(contact.last_name.trim()) || contact.last_name.length > 80) errors.push("Enter the contact's last name using letters, spaces, apostrophes or hyphens (up to 80 characters).");
  if (quidityPhone(contact.phone).length !== 10) errors.push("Enter a ten-digit US contact phone.");
  if (!finite(loan.amount_requested, 5001, 250000)) errors.push("Requested amount must be $5,001–$250,000.");
  if (!finite(loan.annual_revenue, 10000, 50000000)) errors.push("Annual revenue must be $10,000–$50,000,000.");
  if (!QUIDITY_PURPOSES.some(([code]) => code === loan.purpose)) errors.push("Choose the use of funds.");
  if (loan.average_daily_balance && !QUIDITY_BALANCES.some(([code]) => code === loan.average_daily_balance)) errors.push("Choose an average daily balance range.");
  if (loan.comments.length > 1000) errors.push("Comments must be at most 1,000 characters.");
  if (owners.length < 1 || owners.length > 25) errors.push("Include one to twenty-five named owners.");
  let total = 0;
  const ownerSsns = new Set<string>();
  owners.forEach((owner, i) => {
    const label = `Owner ${i + 1}`;
    const nameErrors = ownerNameErrors(owner);
    if (nameErrors.first_name || owner.first_name.length > 40) errors.push(label + ": enter a personal first name (up to 40 characters).");
    if (nameErrors.last_name || owner.last_name.length > 80) errors.push(label + ": enter a personal last name (up to 80 characters).");
    if (!finite(owner.ownership_percentage, 0.0001, 100)) errors.push(label + ": ownership must be more than 0% and at most 100%.");
    total += Number(owner.ownership_percentage) || 0;
    if ((i === 0 || owner.date_of_birth) && !adultDate(owner.date_of_birth, today)) errors.push(label + ": enter a valid birth date for an owner aged 18 or older.");
    const ownerSsn = digits(owner.ssn);
    if ((i === 0 && !owner.ssn_ref || owner.ssn) && ownerSsn.length !== 9) errors.push(label + ": enter a nine-digit SSN or use the saved identifier.");
    else if (ownerSsn.length === 9 && ownerSsns.has(ownerSsn)) errors.push(label + ": each owner must be listed only once.");
    else if (ownerSsn.length === 9) ownerSsns.add(ownerSsn);

    if (!email(owner.email)) errors.push(label + ": enter a valid personal email (up to 120 characters).");
    if (quidityPhone(owner.phone).length !== 10) errors.push(label + ": enter a ten-digit US phone.");
    errors.push(...addressErrors(owner.home_address, label + " home address"));
  });
  const roundedTotal = Math.round(total * 100) / 100;
  if (roundedTotal !== 100) errors.push("Combined owner ownership must total exactly 100%.");
  if (draft.sole_twenty_percent_owner === null) errors.push("Confirm whether the primary applicant is the only owner with 20% or more ownership.");
  else {
    const isSole = Number(owners[0]?.ownership_percentage) >= 20 && owners.slice(1).every(owner => Number(owner.ownership_percentage) < 20);
    if (draft.sole_twenty_percent_owner !== isSole || !draft.sole_twenty_percent_owner && owners.length < 2)
      errors.push("The ownership rows must match the answer about owners with 20% or more.");
  }
  return errors;
}
export function buildQuidityApplication(draft: QuidityDraft) {
  const cleanAddress = (value: QuidityAddress) => ({ line1: value.line1.trim(), ...(value.line2.trim() ? { line2: value.line2.trim() } : {}), city: value.city.trim(), state: value.state.toUpperCase(), zip: value.zip.trim() });
  return {
    sole_twenty_percent_owner: draft.sole_twenty_percent_owner,
    business: { legal_name: draft.business.legal_name.trim(), ...(draft.business.dba_name.trim() ? { dba_name: draft.business.dba_name.trim() } : {}),
      tax_id: digits(draft.business.tax_id), entity_type: draft.business.entity_type, address: cleanAddress(draft.business.address),
      phone: quidityPhone(draft.business.phone), email: draft.business.email.trim(),
      ...(draft.business.start_month ? { start_month: Number(draft.business.start_month) } : {}), ...(draft.business.start_year ? { start_year: Number(draft.business.start_year) } : {}) },
    contact: { first_name: draft.contact.first_name.trim(), last_name: draft.contact.last_name.trim(), phone: quidityPhone(draft.contact.phone) },
    loan: { amount_requested: Number(draft.loan.amount_requested), annual_revenue: Number(draft.loan.annual_revenue), purpose: draft.loan.purpose,
      ...(draft.loan.average_daily_balance ? { average_daily_balance: draft.loan.average_daily_balance } : {}), ...(draft.loan.comments.trim() ? { comments: draft.loan.comments.trim() } : {}) },
    owners: draft.owners.map(owner => ({ first_name: owner.first_name.trim(), last_name: owner.last_name.trim(), ownership_percentage: Number(owner.ownership_percentage),
      ...(owner.date_of_birth ? { date_of_birth: owner.date_of_birth } : {}), ...(owner.ssn ? { ssn: digits(owner.ssn) } : owner.ssn_ref ? { ssn_ref: owner.ssn_ref } : {}),
      email: owner.email.trim(), phone: quidityPhone(owner.phone), home_address: cleanAddress(owner.home_address) })),
  };
}
export function quidityStatusLabel(status: QuiditySubmission["status"]): string {
  return ({ pending_completion: "Saved internally · awaiting completion", queued: "Queued for Quidity", sending: "Sending to Quidity", submitted: "Received by Quidity", retry_pending: "Waiting to retry", needs_attention: "Needs attention" })[status];
}
export function quidityCanRetry(submission: QuiditySubmission | null) {
  return Boolean(submission && !submission.reference_id && ["retry_pending", "needs_attention"].includes(submission.status));
}



/** Shared by the file Actions menu and permissioned submission surfaces. */
export function quiditySubmissionAction(canUnderwrite: boolean, profileId: string | null, onSelect: () => void) {
  return { label: "Submit to Quidity", onSelect, hidden: !canUnderwrite || !profileId };
}

export function ownershipTotal(owners: QuidityOwner[]) {
  return Math.round(owners.reduce((total, owner) => total + (Number(owner.ownership_percentage) || 0), 0) * 100) / 100;
}
export function ensureQuidityOwnerRows(draft: QuidityDraft): QuidityDraft {
  const needsRemainingRow = draft.sole_twenty_percent_owner === false
    || draft.sole_twenty_percent_owner === true && draft.owners[0].ownership_percentage !== "" && Number(draft.owners[0].ownership_percentage) < 100;
  return needsRemainingRow && draft.owners.length === 1 ? { ...draft, owners: [...draft.owners, emptyQuidityOwner()] } : draft;
}
export function quidityOwnerUpdate(owner: QuidityOwner, changes: Partial<QuidityOwner>): QuidityOwner {
  const identityChanged = changes.owner_id !== undefined && changes.owner_id !== owner.owner_id
    || changes.first_name !== undefined && changes.first_name !== owner.first_name
    || changes.last_name !== undefined && changes.last_name !== owner.last_name;
  return { ...owner, ...changes, ...(identityChanged ? clearedIdentity : {}) };
}
export function quidityVendorBlockers(draft: QuidityDraft): string[] {
  const blockers: string[] = [];
  if (draft.owners.length > 3) blockers.push("Quidity currently accepts up to three owners; all owners remain on the internal application.");
  draft.owners.slice(1).forEach((owner, index) => {
    if (!owner.date_of_birth || !owner.ssn && !owner.ssn_ref) blockers.push(`Owner ${index + 2}: additional identity information is needed before Quidity can receive the application.`);
  });
  return blockers;
}
export function quidityChangedPaths(before: unknown, after: unknown, prefix = ""): string[] {
  if (before === after) return [];
  if (Array.isArray(before) && Array.isArray(after) && before.length !== after.length) return [prefix];
  if (before && after && typeof before === "object" && typeof after === "object") {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => quidityChangedPaths(
      (before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key], prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}
// With no stable owner ID, compare the email as well. A name alone cannot
// disambiguate two people with the same name during an ownership refresh.
function sameQuidityOwner(a: QuidityOwner, b: QuidityOwner) {
  const normalize = (value: string) => value.trim().toLowerCase();
  return a.owner_id === b.owner_id && (a.owner_id !== null || normalize(a.email) === normalize(b.email))
    && normalize(a.first_name) === normalize(b.first_name) && normalize(a.last_name) === normalize(b.last_name);
}

/** Refresh derived values without replacing intentional edits, including an intentional clear. */
export function mergeQuidityPrefill(current: QuidityDraft, incoming: QuidityDraft, dirty: ReadonlySet<string>, baseline: QuidityDraft = current): QuidityDraft {
  const ownerConflict = quidityOwnerRefreshConflict(baseline, incoming, dirty);
  function merge(before: unknown, next: unknown, path: string): unknown {
    if (path === "owners" && ownerConflict) return before;
    if ([...dirty].some(field => field === path || path.startsWith(field + "."))) return before;
    if (Array.isArray(next)) return next.map((value, index) => merge(Array.isArray(before) ? before[index] : undefined, value, `${path}.${index}`));
    if (next && typeof next === "object") return Object.fromEntries(Object.entries(next).map(([key, value]) => [key, merge(object(before)[key], value, path ? `${path}.${key}` : key)]));
    return next;
  }
  const merged = merge(current, incoming, "") as QuidityDraft;
  // Renew a saved identifier only for the same named owner, never expose its plaintext.
  merged.owners = merged.owners.map((owner, index) => {
    if (needsOwnerName(owner)) return { ...owner, ...clearedIdentity };
    const matches = incoming.owners.filter(source => sameQuidityOwner(source, owner));
    // A field-level merge can copy an incoming identifier for an edited name,
    // even when the previous owner never had an identifier to mark as dirty.
    if (matches.length !== 1) {
      const original = current.owners[index];
      return { ...owner, ...clearedIdentity, ssn: original && sameQuidityOwner(original, owner) ? owner.ssn : "" };
    }
    return matches[0].ssn_ref && !owner.ssn && (owner.ssn_ref || !dirty.has(`owners.${index}.ssn_ref`))
      ? { ...owner, ssn_ref: matches[0].ssn_ref, ssn_on_file: true, ssn_last_four: matches[0].ssn_last_four, ssn_needs_entry: false } : owner;
  });
  return merged;
}
export function quidityFieldLabel(path: string) {
  return path.replace(/^owners\.(\d+)\./, (_, index) => `Owner ${Number(index) + 1} · `)
    .replace(/^business\./, "Business · ").replace(/^contact\./, "Contact · ").replace(/^loan\./, "Loan · ")
    .replace(/home_address\./g, "home address · ").replace(/address\./g, "address · ").replace(/_/g, " ").replace(/\./g, " · ");
}

export function quidityOwnerListChanged(previous: QuidityDraft, incoming: QuidityDraft): boolean {
  return previous.owners.length !== incoming.owners.length || previous.owners.some((owner, index) => !sameQuidityOwner(owner, incoming.owners[index]));
}
export function quidityOwnerRefreshConflict(previous: QuidityDraft, incoming: QuidityDraft, dirty: ReadonlySet<string>): boolean {
  return [...dirty].some(path => path === "owners" || path.startsWith("owners.")) && quidityOwnerListChanged(previous, incoming);
}
