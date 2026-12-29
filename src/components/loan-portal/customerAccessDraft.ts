import type { ClientAccessDetail, ProductAccountType } from "@/lib/types";

export type LoanAccessContext = { facilityId: string; label: string; intent: "grant" | "revoke" | "manage" };

/** Seed a reviewed draft only. Other products, facilities and account status stay intact. */
export function customerAccessDraft(detail: ClientAccessDetail, context?: LoanAccessContext) {
  const products: ProductAccountType[] = [...detail.subject.account_types];
  const loans = [...(detail.loan_facility_ids ?? [])];
  if (!context || context.intent === "manage" || detail.subject.account_status === "suspended"
    || !detail.available_loan_facilities?.some(loan => loan.id === context.facilityId)) return { products, loans };
  if (context.intent === "grant") return {
    products: products.includes("loans") ? products : [...products, "loans" as const],
    loans: loans.includes(context.facilityId) ? loans : [...loans, context.facilityId],
  };
  return { products, loans: loans.filter(id => id !== context.facilityId) };
}
