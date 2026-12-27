"use client";
import { useState, type ReactNode } from "react";
import { Btn, CellChip, IconBtn, Input, TableWorkspace } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import {
  emptyQuidityOwner, ensureQuidityOwnerRows, latestQuidityBirthDate, ownershipTotal, quidityOwnerRosterComplete, quidityOwnerUpdate,
  type QuidityDraft, type QuidityOwner,
} from "@/lib/quiditySubmission";
import { QuidityAddressFields } from "./QuidityAddressFields";
import { ownerNameErrors } from "@/lib/ownerFieldValidation";
import styles from "./QuiditySubmissionDrawer.module.css";

export function QuidityOwnersTable({ draft, onChange, sourceHint, disabled }: {
  draft: QuidityDraft; onChange: (next: QuidityDraft) => void; sourceHint: (path: string) => ReactNode; disabled: boolean;
}) {
  const [openRows, setOpenRows] = useState<Set<number>>(() => new Set([0]));
  const total = ownershipTotal(draft.owners);
  const complete = quidityOwnerRosterComplete(draft.owners);
  function update(index: number, changes: Partial<QuidityOwner>) {
    onChange(ensureQuidityOwnerRows({ ...draft, owners: draft.owners.map((owner, i) => i === index ? quidityOwnerUpdate(owner, changes) : owner) }));
  }
  function answer(value: boolean) {
    const next = ensureQuidityOwnerRows({ ...draft, sole_twenty_percent_owner: value });
    onChange(next);
    if (next.owners.length > draft.owners.length) setOpenRows(current => new Set([...current, next.owners.length - 1]));
  }
  return <section className={`verification-section ${styles.ownership}`} aria-label="Ownership and credit">
    <header className="verification-section-head">
      <div><span className="lbl">Ownership &amp; credit</span><h3>Business ownership</h3><p className="sub">Keep every named owner on this application. Ownership must total exactly 100%.</p></div>
      <div className={`ownership-meter ${complete ? "complete" : total > 100 ? "over" : ""}`}><strong className="num">{total.toFixed(2)}%</strong><span>{total < 100 ? `${(100 - total).toFixed(2)}% remaining` : total > 100 ? `${(total - 100).toFixed(2)}% over` : complete ? "Fully allocated" : "Check owner names and shares"}</span></div>
    </header>
    <fieldset className={styles.ownershipQuestion} disabled={disabled}><legend>Is the primary applicant the only owner with 20% or more ownership?</legend>
      <div className={styles.answers}>{[{ value: true, label: "Yes" }, { value: false, label: "No" }].map(option => <label key={option.label}><input type="radio" name="sole_twenty_percent_owner" required checked={draft.sole_twenty_percent_owner === option.value} onChange={() => answer(option.value)} />{option.label}</label>)}</div>
      <p className="sub">If the primary applicant owns less than 100%, name the remaining owners, including owners below 20%.</p>
    </fieldset>
    <TableWorkspace className="table-workspace--embedded" title="Business ownership" ariaLabel="Business ownership table" focusLabel="Focus business ownership table">
      <div className="tblwrap ownership-table-wrap"><table className={`tbl ownership-table ${styles.ownerTable}`}>
        <caption className="sr-only">Business ownership</caption>
        <thead><tr><th>First name</th><th>Last name</th><th>Ownership %</th><th>Personal email</th><th>Personal phone</th><th>Report collection</th><th>Details</th><th aria-label="Actions" /></tr></thead>
        <tbody>{draft.owners.map((owner, index) => {
          const prefix = `owners.${index}`, label = `Owner ${index + 1}`, expanded = openRows.has(index);
          const errors = ownerNameErrors(owner);
          const collection = errors.first_name || errors.last_name ? null : owner.credit_collection;
          return <tr key={index}>
            {(["first_name", "last_name"] as const).map(field => {
              const errorId = prefix + "." + field + ".error";
              return <td key={field}><Input aria-label={label + (field === "first_name" ? " first name" : " last name")} value={owner[field]} required
                aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? errorId : undefined}
                maxLength={field === "first_name" ? 40 : 80} disabled={disabled} onChange={event => update(index, { [field]: event.target.value })} />
                {errors[field] && <small id={errorId} className="owner-row-warning">{errors[field]}</small>}
                {sourceHint(prefix + "." + field)}
              </td>;
            })}
            <td><Input aria-label={label + " ownership percentage"} className="num owner-percent" type="number" inputMode="decimal" min="0.01" max={100} step="0.01" value={owner.ownership_percentage} required disabled={disabled} onChange={event => update(index, { ownership_percentage: event.target.value })} />{sourceHint(prefix + ".ownership_percentage")}</td>
            <td><Input aria-label={label + " personal email"} type="email" maxLength={120} value={owner.email} required disabled={disabled} onChange={event => update(index, { email: event.target.value })} />{sourceHint(prefix + ".email")}</td>
            <td><Input aria-label={label + " personal phone"} type="tel" maxLength={32} value={owner.phone} required disabled={disabled} onChange={event => update(index, { phone: event.target.value })} />{sourceHint(prefix + ".phone")}</td>
            <td><CellChip tone={collection?.tone === "success" ? "ok" : collection?.tone === "warning" ? "warn" : "mut"}>{collection?.label ?? (Number(owner.ownership_percentage) >= 20 ? "20%+ · separate authorization" : "Below 20%")}</CellChip></td>
            <td><Btn size="sm" aria-label={label + " details"} aria-expanded={expanded} disabled={disabled} onClick={() => setOpenRows(current => { const next = new Set(current); if (next.has(index)) next.delete(index); else next.add(index); return next; })}>{expanded ? "Hide" : "Open"}</Btn></td>
            <td>{index > 0 ? <IconBtn aria-label={`Remove ${label.toLowerCase()}`} disabled={disabled} onClick={() => onChange(ensureQuidityOwnerRows({ ...draft, owners: draft.owners.filter((_, i) => i !== index) }))}><Icon name="trash" size={14} /></IconBtn> : null}</td>
          </tr>;
        })}</tbody>
      </table></div>
    </TableWorkspace>
    <div className={styles.ownerDetailPanels}>{draft.owners.map((owner, index) => {
      const prefix = `owners.${index}`, label = `Owner ${index + 1}`;
      return openRows.has(index) ? <section key={index} role="group" aria-label={label + " application details"}>
            <div className={styles.ownerDetails}><h4>{label}{index === 0 ? " · primary applicant" : ""}</h4>
              {index === 0 ? <div className={styles.grid}>
                <label className={styles.field}><span className="lbl">{label} · date of birth</span><Input type="date" required min="1900-01-01" max={latestQuidityBirthDate()} value={owner.date_of_birth} disabled={disabled} onChange={event => update(index, { date_of_birth: event.target.value })} />{sourceHint(prefix + ".date_of_birth")}</label>
                <div className={styles.field}>{owner.ssn_ref && !owner.ssn ? <><span className="lbl">{label} · SSN</span><div className={styles.savedIdentifier}><CellChip tone="ok">Saved securely{owner.ssn_last_four ? ` · ending ${owner.ssn_last_four}` : ""}</CellChip><Btn size="sm" disabled={disabled} onClick={() => update(index, { ssn_ref: null, ssn_on_file: false, ssn_last_four: null, ssn_needs_entry: true })}>Replace SSN</Btn></div></>
                  : <label className={styles.field}><span className="lbl">{label} · SSN</span><Input type="password" required inputMode="numeric" autoComplete="new-password" maxLength={11} value={owner.ssn} disabled={disabled} onChange={event => update(index, { ssn: event.target.value })} /></label>}{sourceHint(prefix + ".ssn")}</div>
              </div> : <p className="sub">This owner remains on the internal application. Additional identity information can be completed later; Quidity receives the application when its requirements are complete.</p>}
              <QuidityAddressFields label={label + " home address"} value={owner.home_address} disabled={disabled} onChange={home_address => update(index, { home_address })} />
              {sourceHint(prefix + ".home_address.line1")}
            </div>
                </section> : null;
    })}</div>
    <footer className={styles.ownerFooter}><p className="sub">Owners at 20% or more have separate credit authorization in Step 1. Existing report status stays on the file.</p>
      {draft.owners.length < 25 ? <Btn disabled={disabled} onClick={() => { const next = [...draft.owners, emptyQuidityOwner()]; onChange({ ...draft, owners: next }); setOpenRows(current => new Set([...current, next.length - 1])); }}>Add more</Btn> : null}
    </footer>
  </section>;
}
