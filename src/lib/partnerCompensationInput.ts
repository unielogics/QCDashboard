/** Financial entry uses exact decimal cents; no exponent or rounding of extra decimals. */
export function settlementCents(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 10000000000 ? cents : null;
}
export function compensationBasisLabel(value: string | null | undefined): string {
  return value === "qc_origination_fee" ? "QC origination points" : value === "funded_principal" ? "funded principal" : value === "qc_collected_fees" ? "QC collected fees" : value === "flat" ? "flat fee" : "basis not configured";
}
