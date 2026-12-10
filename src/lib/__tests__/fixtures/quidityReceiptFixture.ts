import type { QuiditySubmittedApplication } from "../../quidityReceipt";

export function submittedApplicationFixture(changes: Partial<QuiditySubmittedApplication> = {}): QuiditySubmittedApplication {
  return { available: true, reference_id: "QDS-SYNTHETIC", environment: "sandbox", submitted_at: "2026-12-10T13:00:00Z",
    values: { business: { legal_name: "Example Synthetic LLC", tax_id_masked: "**-***9876", tax_id_provided: true, entity_type: "llc", phone: "2025550100", email: "business@example.test", address: { line1: "100 Example Street", city: "Newark", state: "NJ", zip: "07102" } }, contact: { first_name: "Casey", last_name: "Example", phone: "2025550100" }, loan: { amount_requested: 250000, annual_revenue: 600000, purpose: "expansion" }, owners: [{ first_name: "Casey", last_name: "Example", ownership_percentage: 100, email: "casey@example.test", phone: "2025550100", ssn_masked: "***-**-1234", ssn_provided: true, date_of_birth_provided: true, home_address_provided: true }] },
    different_fields: ["loan.amount_requested"], compared_fields: ["loan.amount_requested"], current_values: { "loan.amount_requested": 273000 }, comparison_unavailable_fields: ["owners.0.ssn", "owners.0.date_of_birth", "owners.0.home_address", "business.address.line1"], review_fields: ["business.address.line1"], ...changes };
}
