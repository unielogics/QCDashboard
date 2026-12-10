"use client";
import { AddressInput } from "@/components/property/GoogleAddressInput";
import { Input } from "@/components/ds";
import type { QuidityAddress } from "@/lib/quiditySubmission";
import styles from "./QuiditySubmissionDrawer.module.css";

export function QuidityAddressFields({ label, value, onChange, disabled = false }: {
  label: string; value: QuidityAddress; onChange: (value: QuidityAddress) => void; disabled?: boolean;
}) {
  return <section className={styles.address} role="group" aria-label={label}>
    <AddressInput searchPlaceholder="Start typing an address..." label={label} disabled={disabled} helperText="Search for an address or complete the street, city, state and ZIP below."
      value={{ street: value.line1 || null, line2: value.line2 || null, city: value.city || null, state: value.state || null, zip: value.zip || null, country_code: "US" }}
      onChange={parts => onChange({ line1: parts.street ?? "", line2: parts.line2 ?? "", city: parts.city ?? "", state: parts.state ?? "", zip: parts.zip ?? "" })} />
    <label className={styles.field}><span className="lbl">{label} · suite / unit (optional)</span>
      <Input value={value.line2} disabled={disabled} maxLength={100} onChange={event => onChange({ ...value, line2: event.target.value })} /></label>
  </section>;
}
