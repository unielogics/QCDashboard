"use client";

import { useEffect, useId, useRef } from "react";
import { Btn, CellChip, Input, Select } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { isMiddeskReviewedSearchAllowed, type MiddeskReviewedAddress, type MiddeskReviewOptions, type MiddeskSearchDraft } from "@/lib/middeskSandbox";
import styles from "./MiddeskSearchReview.module.css";

type Props = {
  open: boolean;
  options: MiddeskReviewOptions;
  search: MiddeskSearchDraft;
  includeEin: boolean;
  onChange: (draft: MiddeskSearchDraft) => void;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
};

const nonEmpty = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim());
function isCompleteAddress(value: unknown): value is MiddeskReviewedAddress {
  if (!value || typeof value !== "object") return false;
  const address = value as Record<string, unknown>;
  return [address.address_line1, address.city, address.state, address.postal_code].every(nonEmpty);
}
function sameAddress(left: MiddeskReviewedAddress, right: MiddeskReviewedAddress | null): boolean {
  if (!right) return false;
  return left.address_line1 === right.address_line1 && left.city === right.city
    && left.state === right.state && left.postal_code === right.postal_code;
}
const addressLabel = (address: MiddeskReviewedAddress) => `${address.address_line1}, ${address.city}, ${address.state} ${address.postal_code}`;
const einLabel = (ein: string) => /^\d{9}$/.test(ein) ? `${ein.slice(0, 2)}-${ein.slice(2)}` : ein;

/** Review only: editing never submits. The final button is the sole confirmation path. */
export function MiddeskSearchReview({ open, options, search, includeEin, onChange, onClose, onConfirm, busy = false }: Props) {
  const id = useId();
  const confirming = useRef(false);
  useEffect(() => { confirming.current = false; }, [open, busy, includeEin, search.business_name,
    search.address?.address_line1, search.address?.city, search.address?.state, search.address?.postal_code, search.ein]);

  const names = Array.isArray(options?.business_names) ? options.business_names : [];
  const addresses = Array.isArray(options?.addresses) ? options.addresses : [];
  const eins = Array.isArray(options?.eins) ? options.eins : [];
  const catalogueReady = names.length > 0 && names.every(nonEmpty) && addresses.length > 0 && addresses.every(isCompleteAddress)
    && eins.every(item => item && nonEmpty(item.value) && nonEmpty(item.label)) && (!includeEin || eins.length > 0);
  const nameAllowed = catalogueReady && names.includes(search.business_name) && nonEmpty(search.business_name);
  const addressIndex = catalogueReady ? addresses.findIndex(address => sameAddress(address, search.address)) : -1;
  const address = addressIndex >= 0 ? addresses[addressIndex] : null;
  const einAllowed = catalogueReady && eins.some(item => item.value === search.ein);
  const allowed = catalogueReady && nameAllowed && address !== null && isMiddeskReviewedSearchAllowed(options, search, includeEin);
  const issue = !catalogueReady ? "Synthetic search options are unavailable. Close this review and reload sandbox availability."
    : !includeEin && search.ein !== null ? "The EIN check is not selected. Reopen this review to reset the search."
      : !allowed ? `Select a synthetic business name and complete office address${includeEin ? ", and an EIN," : ""} to continue.` : null;

  function close() { if (!busy) onClose(); }
  function confirm() {
    if (!open || busy || !allowed || confirming.current) return;
    confirming.current = true;
    onConfirm();
  }

  return <Drawer open={open} onClose={close} width="md" closeOnBackdrop={!busy}
    title="Review sandbox search" ariaLabel="Review Middesk sandbox search"
    sub="Review and edit the synthetic details before submitting."
    footer={<>
      <Btn type="button" onClick={close} disabled={busy}>Cancel</Btn>
      <span className={styles.footerNote} role="status">{busy ? "Submitting the reviewed sandbox request…" : "Editing does not submit an order."}</span>
      <Btn type="button" variant="pri" onClick={confirm} disabled={busy || !allowed}>{busy ? "Running sandbox research…" : "Confirm and run"}</Btn>
    </>}>
    <div className={styles.body}>
      <div className={styles.order} aria-label="Middesk order details">
        <div><span className="lbl">Product</span><strong>Business verification (Verify)</strong></div>
        <CellChip tone="acc">Sandbox · Synthetic data</CellChip>
      </div>
      <p className={styles.intro}>Only the vetted options below can be submitted. Research starts when you select <b>Confirm and run</b>.</p>

      <form className={styles.fields} aria-label="Sandbox search details" onSubmit={event => event.preventDefault()}>
        <label className={styles.field} htmlFor={`${id}-name`}>
          <span className={styles.label}>Business name <span className={styles.required}>Required</span></span>
          <Select id={`${id}-name`} aria-label="Business name" required value={nameAllowed ? search.business_name : ""} disabled={busy || !catalogueReady}
            aria-describedby={issue ? `${id}-issue` : undefined} aria-invalid={!nameAllowed || undefined}
            onChange={event => { if (!busy) onChange({ ...search, business_name: names.includes(event.target.value) ? event.target.value : "" }); }}>
            <option value="" disabled>Select a synthetic business name</option>
            {names.filter(nonEmpty).map((name, index) => <option key={`${name}:${index}`} value={name}>{name}</option>)}
          </Select>
        </label>

        <fieldset className={styles.addressGroup} disabled={busy || !catalogueReady}>
          <legend>Office address <span className={styles.required}>Required</span></legend>
          <label className={styles.field} htmlFor={`${id}-address`}>
            <span className={styles.label}>Synthetic address</span>
            <Select id={`${id}-address`} aria-label="Office address" required value={addressIndex >= 0 ? String(addressIndex) : ""}
              aria-describedby={issue ? `${id}-issue` : undefined} aria-invalid={!address || undefined}
              onChange={event => {
                if (busy) return;
                const selected = event.target.value !== "" ? addresses[Number(event.target.value)] : null;
                onChange({ ...search, address: selected && isCompleteAddress(selected) ? { ...selected } : null });
              }}>
              <option value="" disabled>Select a complete synthetic address</option>
              {addresses.map((item, index) => isCompleteAddress(item) ? <option key={`${addressLabel(item)}:${index}`} value={String(index)}>{addressLabel(item)}</option> : null)}
            </Select>
          </label>
          <div className={styles.addressFields} aria-label="Office address to send">
            <label className={`${styles.field} ${styles.street}`}><span className={styles.label}>Street address</span><Input aria-label="Street address" readOnly value={address?.address_line1 ?? ""} /></label>
            <label className={`${styles.field} ${styles.city}`}><span className={styles.label}>City</span><Input aria-label="City" readOnly value={address?.city ?? ""} /></label>
            <label className={styles.field}><span className={styles.label}>State</span><Input aria-label="State" readOnly value={address?.state ?? ""} /></label>
            <label className={styles.field}><span className={styles.label}>ZIP code</span><Input aria-label="ZIP code" readOnly value={address?.postal_code ?? ""} /></label>
          </div>
          <p className={styles.hint}>Selecting an address updates all four fields together.</p>
        </fieldset>

        {includeEin ? <label className={styles.field} htmlFor={`${id}-ein`}>
          <span className={styles.label}>EIN <span className={styles.required}>Included in this search</span></span>
          <Select id={`${id}-ein`} aria-label="EIN" required value={einAllowed ? search.ein ?? "" : ""} disabled={busy || !catalogueReady}
            aria-describedby={issue ? `${id}-issue` : `${id}-ein-note`} aria-invalid={!einAllowed || undefined}
            onChange={event => { if (!busy) onChange({ ...search, ein: eins.some(item => item.value === event.target.value) ? event.target.value : null }); }}>
            <option value="" disabled>Select a synthetic EIN</option>
            {eins.filter(item => item && nonEmpty(item.value) && nonEmpty(item.label)).map((item, index) => <option key={`${item.value}:${index}`} value={item.value}>{einLabel(item.value)} · {item.label}</option>)}
          </Select>
          <span id={`${id}-ein-note`} className={styles.hint}>This is a synthetic test identifier from the approved options.</span>
        </label> : <p className={styles.excluded}>EIN check is not included in this search.</p>}
      </form>

      {issue ? <p id={`${id}-issue`} role="status" className={styles.issue}>{issue}</p> : null}
    </div>
  </Drawer>;
}
