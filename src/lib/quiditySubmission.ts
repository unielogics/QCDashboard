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
  first_name: string; last_name: string; ownership_percentage: string; date_of_birth: string;
  ssn: string; email: string; phone: string; home_address: QuidityAddress;
};
export type QuidityDraft = {
  business: { legal_name: string; dba_name: string; tax_id: string; entity_type: string;
    start_month: string; start_year: string; address: QuidityAddress; phone: string; email: string };
  contact: { first_name: string; last_name: string; phone: string };
  loan: { amount_requested: string; annual_revenue: string; purpose: string; average_daily_balance: string; comments: string };
  owners: QuidityOwner[];
};
export type QuiditySubmission = {
  id: string; status: "queued" | "sending" | "submitted" | "retry_pending" | "needs_attention";
  reference_id: string | null; request_id: string | null; environment: "sandbox" | "live";
  provider_status: string | null; error: string | null; missing_required: string[];
  recommended: string[]; attempts: number; can_correct?: boolean; can_retry?: boolean;
};
export type QuidityState = {
  configured: boolean; environment: "sandbox" | "live"; submission: QuiditySubmission | null;
  draft: unknown; missing_fields: string[];
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const string = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export function emptyQuidityAddress(): QuidityAddress { return { line1: "", line2: "", city: "", state: "", zip: "" }; }
function address(value: unknown): QuidityAddress {
  const row = object(value);
  return { line1: string(row.line1), line2: string(row.line2), city: string(row.city), state: string(row.state).toUpperCase(), zip: string(row.zip) };
}
export function emptyQuidityOwner(): QuidityOwner {
  return { first_name: "", last_name: "", ownership_percentage: "", date_of_birth: "", ssn: "", email: "", phone: "", home_address: emptyQuidityAddress() };
}
/** Server drafts never hydrate SSNs into the browser, even if an older response includes one. */
export function hydrateQuidityDraft(value: unknown): QuidityDraft {
  const row = object(value), business = object(row.business), contact = object(row.contact), loan = object(row.loan);
  return {
    business: { legal_name: string(business.legal_name), dba_name: string(business.dba_name), tax_id: string(business.tax_id),
      entity_type: string(business.entity_type), start_month: string(business.start_month), start_year: string(business.start_year),
      address: address(business.address), phone: string(business.phone), email: string(business.email) },
    contact: { first_name: string(contact.first_name), last_name: string(contact.last_name), phone: string(contact.phone) },
    loan: { amount_requested: string(loan.amount_requested), annual_revenue: string(loan.annual_revenue), purpose: string(loan.purpose),
      average_daily_balance: string(loan.average_daily_balance), comments: string(loan.comments) },
    owners: Array.isArray(row.owners) && row.owners.length
      ? row.owners.map(value => { const owner = object(value); return {
        first_name: string(owner.first_name), last_name: string(owner.last_name), ownership_percentage: string(owner.ownership_percentage),
        date_of_birth: string(owner.date_of_birth), ssn: "", email: string(owner.email), phone: string(owner.phone), home_address: address(owner.home_address),
      }; })
      : [emptyQuidityOwner()],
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
  if (!/^[A-Za-z][A-Za-z '\-]*$/.test(contact.first_name.trim()) || contact.first_name.length > 40) errors.push("Enter the contact's first name using letters, spaces, apostrophes or hyphens (up to 40 characters).");
  if (!/^[A-Za-z][A-Za-z '\-]*$/.test(contact.last_name.trim()) || contact.last_name.length > 80) errors.push("Enter the contact's last name using letters, spaces, apostrophes or hyphens (up to 80 characters).");
  if (quidityPhone(contact.phone).length !== 10) errors.push("Enter a ten-digit US contact phone.");
  if (!finite(loan.amount_requested, 5001, 250000)) errors.push("Requested amount must be $5,001–$250,000.");
  if (!finite(loan.annual_revenue, 10000, 50000000)) errors.push("Annual revenue must be $10,000–$50,000,000.");
  if (!QUIDITY_PURPOSES.some(([code]) => code === loan.purpose)) errors.push("Choose the use of funds.");
  if (loan.average_daily_balance && !QUIDITY_BALANCES.some(([code]) => code === loan.average_daily_balance)) errors.push("Choose an average daily balance range.");
  if (loan.comments.length > 1000) errors.push("Comments must be at most 1,000 characters.");
  if (owners.length < 1 || owners.length > 3) errors.push("Include one to three owners.");
  let total = 0;
  const ownerSsns = new Set<string>();
  owners.forEach((owner, i) => {
    const label = `Owner ${i + 1}`;
    if (!owner.first_name.trim() || owner.first_name.length > 40) errors.push(label + ": enter a first name (up to 40 characters).");
    if (!owner.last_name.trim() || owner.last_name.length > 80) errors.push(label + ": enter a last name (up to 80 characters).");
    if (!finite(owner.ownership_percentage, 0.0001, 100)) errors.push(label + ": ownership must be more than 0% and at most 100%.");
    total += Number(owner.ownership_percentage) || 0;
    if (!adultDate(owner.date_of_birth, today)) errors.push(label + ": enter a valid birth date for an owner aged 18 or older.");
    const ownerSsn = digits(owner.ssn);
    if (ownerSsn.length !== 9) errors.push(label + ": enter a nine-digit SSN.");
    else if (ownerSsns.has(ownerSsn)) errors.push(label + ": each owner must be listed only once.");
    else ownerSsns.add(ownerSsn);
    if (!email(owner.email)) errors.push(label + ": enter a valid personal email (up to 120 characters).");
    if (quidityPhone(owner.phone).length !== 10) errors.push(label + ": enter a ten-digit US phone.");
    errors.push(...addressErrors(owner.home_address, label + " home address"));
  });
  const roundedTotal = Math.round(total * 100) / 100;
  if (roundedTotal < 50 || roundedTotal > 100) errors.push("Combined owner ownership must total 50%–100%.");
  return errors;
}
export function buildQuidityApplication(draft: QuidityDraft) {
  const cleanAddress = (value: QuidityAddress) => ({ line1: value.line1.trim(), ...(value.line2.trim() ? { line2: value.line2.trim() } : {}), city: value.city.trim(), state: value.state.toUpperCase(), zip: value.zip.trim() });
  return {
    business: { legal_name: draft.business.legal_name.trim(), ...(draft.business.dba_name.trim() ? { dba_name: draft.business.dba_name.trim() } : {}),
      tax_id: digits(draft.business.tax_id), entity_type: draft.business.entity_type, address: cleanAddress(draft.business.address),
      phone: quidityPhone(draft.business.phone), email: draft.business.email.trim(),
      ...(draft.business.start_month ? { start_month: Number(draft.business.start_month) } : {}), ...(draft.business.start_year ? { start_year: Number(draft.business.start_year) } : {}) },
    contact: { first_name: draft.contact.first_name.trim(), last_name: draft.contact.last_name.trim(), phone: quidityPhone(draft.contact.phone) },
    loan: { amount_requested: Number(draft.loan.amount_requested), annual_revenue: Number(draft.loan.annual_revenue), purpose: draft.loan.purpose,
      ...(draft.loan.average_daily_balance ? { average_daily_balance: draft.loan.average_daily_balance } : {}), ...(draft.loan.comments.trim() ? { comments: draft.loan.comments.trim() } : {}) },
    owners: draft.owners.map(owner => ({ first_name: owner.first_name.trim(), last_name: owner.last_name.trim(), ownership_percentage: Number(owner.ownership_percentage),
      date_of_birth: owner.date_of_birth, ssn: digits(owner.ssn), email: owner.email.trim(), phone: quidityPhone(owner.phone), home_address: cleanAddress(owner.home_address) })),
  };
}
export function quidityStatusLabel(status: QuiditySubmission["status"]): string {
  return ({ queued: "Queued for Quidity", sending: "Sending to Quidity", submitted: "Received by Quidity", retry_pending: "Waiting to retry", needs_attention: "Needs attention" })[status];
}
export function quidityCanRetry(submission: QuiditySubmission | null) {
  return Boolean(submission && !submission.reference_id && ["retry_pending", "needs_attention"].includes(submission.status));
}



/** Shared by the file Actions menu and permissioned submission surfaces. */
export function quiditySubmissionAction(canUnderwrite: boolean, profileId: string | null, onSelect: () => void) {
  return { label: "Submit to Quidity", onSelect, hidden: !canUnderwrite || !profileId };
}
