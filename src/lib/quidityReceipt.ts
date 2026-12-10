import { QUIDITY_BALANCES, QUIDITY_ENTITIES, QUIDITY_PURPOSES } from "./quiditySubmission";

export type QuiditySubmittedApplication = {
  available: boolean; reference_id: string; environment: "sandbox" | "live"; submitted_at: string | null;
  values: { business: Record<string, unknown>; contact: Record<string, unknown>; loan: Record<string, unknown>; owners: Array<Record<string, unknown>> } | null;
  different_fields: string[]; compared_fields: string[]; current_values: Record<string, string | number | boolean | null>;
  comparison_unavailable_fields: string[]; review_fields: string[];
};
export type QuidityReceiptField = { path: string; label: string; value: string };
const business: Record<string, string> = { legal_name: "Legal business name", dba_name: "DBA", entity_type: "Entity type", start_month: "Business start month", start_year: "Business start year", phone: "Business phone", phone_type: "Business phone type", email: "Business email", tax_id: "Business EIN" };
const contact: Record<string, string> = { first_name: "Contact first name", last_name: "Contact last name", phone: "Contact phone" };
const loan: Record<string, string> = { amount_requested: "Requested amount", annual_revenue: "Annual revenue", purpose: "Use of funds", average_daily_balance: "Average daily balance", comments: "Comments" };
const address: Record<string, string> = { line1: "Business street", line2: "Business address line 2", city: "Business city", state: "Business state", zip: "Business ZIP" };
const owner: Record<string, string> = { first_name: "First name", last_name: "Last name", ownership_percentage: "Ownership (%)", email: "Personal email", phone: "Phone" };
function scalar(value: unknown) { return typeof value === "string" || typeof value === "number" ? String(value) : ""; }
function mask(value: unknown) { const text = scalar(value); return /[•*xX]/.test(text) && (text.match(/\d/g) ?? []).length === 4 ? `••••${text.replace(/\D/g, "")}` : "Provided securely"; }
export function quidityReceiptLabel(path: string): string {
  if (path === "owners") return "Owners";
  const parts = path.split(".");
  if (parts[0] === "business") return parts[1] === "address" ? address[parts[2]] ?? "Business address" : business[parts[1]] ?? "Business information";
  if (parts[0] === "contact") return contact[parts[1]] ?? "Contact information";
  if (parts[0] === "loan") return loan[parts[1]] ?? "Loan information";
  if (parts[0] === "owners" && /^\d+$/.test(parts[1])) return `Owner ${Number(parts[1]) + 1} · ${owner[parts[2]] ?? (parts[2] === "ssn" ? "SSN" : parts[2] === "date_of_birth" ? "Date of birth" : parts[2] === "home_address" ? "Home address" : "Information")}`;
  return "Application information";
}
function safeComparisonPath(path: string) {
  if (path === "owners") return true;
  if (/^owners\.\d+\.(first_name|last_name|ownership_percentage|email|phone)$/.test(path)) return true;
  const parts = path.split(".");
  return parts[0] === "business" ? parts[1] === "address" ? Boolean(address[parts[2]]) && parts.length === 3 : Boolean(business[parts[1]]) && parts.length === 2
    : parts[0] === "contact" ? Boolean(contact[parts[1]]) && parts.length === 2 : parts[0] === "loan" && Boolean(loan[parts[1]]) && parts.length === 2;
}
export function quidityReceiptValue(path: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (path === "business.tax_id") return mask(value);
  if (path === "loan.amount_requested" || path === "loan.annual_revenue") return Number.isFinite(Number(value)) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2, maximumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2 }).format(Number(value)) : "Not provided";
  const options = path === "business.entity_type" ? QUIDITY_ENTITIES : path === "loan.purpose" ? QUIDITY_PURPOSES : path === "loan.average_daily_balance" ? QUIDITY_BALANCES : null;
  return options?.find(([key]) => key === value)?.[1] ?? scalar(value);
}
export function quidityReceiptFields(receipt: QuiditySubmittedApplication): QuidityReceiptField[] {
  if (!receipt.available || !receipt.values) return [];
  const values = receipt.values, fields: QuidityReceiptField[] = [];
  const add = (path: string, value: unknown, label = quidityReceiptLabel(path)) => { if (value !== null && value !== undefined && value !== "") fields.push({ path, label, value: quidityReceiptValue(path, value) }); };
  for (const field of Object.keys(business)) if (field !== "tax_id") add(`business.${field}`, values.business[field]);
  if (values.business.tax_id_provided === true) add("business.tax_id", values.business.tax_id_masked ?? "Provided securely");
  const businessAddress = values.business.address;
  if (businessAddress && typeof businessAddress === "object") for (const field of Object.keys(address)) add(`business.address.${field}`, (businessAddress as Record<string, unknown>)[field]);
  for (const field of Object.keys(contact)) add(`contact.${field}`, values.contact[field]);
  for (const field of Object.keys(loan)) add(`loan.${field}`, values.loan[field]);
  values.owners.forEach((value, i) => {
    for (const field of Object.keys(owner)) add(`owners.${i}.${field}`, value[field]);
    if (value.ssn_provided === true) add(`owners.${i}.ssn_provided`, mask(value.ssn_masked), `Owner ${i + 1} · SSN provided`);
    if (value.date_of_birth_provided === true) add(`owners.${i}.date_of_birth_provided`, "Included securely", `Owner ${i + 1} · Date of birth provided`);
    if (value.home_address_provided === true) add(`owners.${i}.home_address_provided`, "Included securely", `Owner ${i + 1} · Home address provided`);
  });
  return fields;
}
export function quidityReceiptDifferences(receipt: QuiditySubmittedApplication) {
  if (!receipt.available || !receipt.values) return [];
  const fields = new Map(quidityReceiptFields(receipt).map(field => [field.path, field]));
  return receipt.different_fields.filter(path => safeComparisonPath(path) && receipt.compared_fields.includes(path) && Object.hasOwn(receipt.current_values, path)).map(path => ({ path, label: quidityReceiptLabel(path), submitted: fields.get(path)?.value ?? (path === "owners" ? receipt.values?.owners.map(owner => [scalar(owner.first_name), scalar(owner.last_name)].filter(Boolean).join(" ")).join(", ") ?? "Not provided" : "Not provided"), current: quidityReceiptValue(path, receipt.current_values[path]) }));
}
