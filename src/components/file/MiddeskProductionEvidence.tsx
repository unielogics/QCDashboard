import { useId, type ReactNode } from "react";
import { Btn, CellChip } from "@/components/ds";
import type { MiddeskProduct, MiddeskProductionDetails, MiddeskProductionUcc } from "@/lib/middeskProduction";
import styles from "./MiddeskProductionResearch.module.css";

type Field = readonly [label: string, value: string | number | null | undefined];

function EvidenceFields({ fields }: { fields: Field[] }) {
  const populated = fields.filter(([, value]) => typeof value === "number" || Boolean(value?.trim()));
  if (!populated.length) return null;
  return <dl className={styles.evidenceFields}>{populated.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{value}</dd>
  </div>)}</dl>;
}

function EvidenceGroup({ title, children }: { title: string; children: ReactNode }) {
  return <details className={styles.evidenceGroup}>
    <summary>{title}</summary>
    <div className={styles.evidenceContent}>{children}</div>
  </details>;
}

function sources(types?: string[] | null): string {
  return (types ?? []).map(type => type.replaceAll("_", " ")).join(", ");
}

export function MiddeskProductionEvidence({ details }: { details: MiddeskProductionDetails }) {
  const heading = useId();
  const { formation, names, addresses, registrations, people, connections, connections_count: connectionsCount } = details;
  if (!details.name && !details.website && !formation && !names?.length && !addresses?.length
    && !registrations?.length && !people?.length && !connections?.length && connectionsCount == null
    && details.watchlist_hit_count == null) return null;

  return <section className={styles.researchSection} aria-labelledby={heading}>
    <h3 id={heading}>Provider evidence</h3>
    <EvidenceFields fields={[
      ["Business name", details.name], ["Entity type", formation?.entity_type],
      ["Formation date", formation?.date], ["Formation state", formation?.state],
      ["Business status", formation?.status], ["Website", details.website], ["Watchlist hits reported", details.watchlist_hit_count],
    ]} />
    {names?.length ? <EvidenceGroup title={`Business names (${names.length})`}>
      <ul className={styles.evidenceList}>{names.map((name, index) => <li key={`${name.name}:${index}`}>
        <strong>{name.name}</strong>
        <EvidenceFields fields={[["Name type", name.type], ["Source types", sources(name.source_types)],
          ["Submitted name", name.submitted == null ? null : name.submitted ? "Yes" : "No"],
          ["Linked lien sources", name.lien_source_count || null], ["Lien source states", name.lien_source_states?.join(", ")]]} />
      </li>)}</ul>
    </EvidenceGroup> : null}
    {addresses?.length ? <EvidenceGroup title={`Addresses (${addresses.length})`}>
      <ul className={styles.evidenceList}>{addresses.map((address, index) => {
        const formatted = address.full_address || [address.line1, address.line2, address.city, address.state, address.postal_code].filter(Boolean).join(", ");
        return <li key={`${formatted}:${index}`}>
          <strong>{formatted || "Address record"}</strong>
          <EvidenceFields fields={[["Property type", address.property_type], ["Address risk", address.risk_rating],
            ["Businesses at this location", address.location_count], ["Source types", sources(address.source_types)],
            ["Deliverable", address.deliverable == null ? null : address.deliverable ? "Yes" : "No"],
            ["Linked lien sources", address.lien_source_count || null], ["Lien source states", address.lien_source_states?.join(", ")]]} />
        </li>;
      })}</ul>
    </EvidenceGroup> : null}
    {registrations?.length ? <EvidenceGroup title={`State registrations (${registrations.length})`}>
      <ul className={styles.evidenceList}>{registrations.map((registration, index) => <li key={`${registration.file_number}:${index}`}>
        <strong>{registration.name || registration.state || "State registration"}</strong>
        <EvidenceFields fields={[["State", registration.state], ["Jurisdiction", registration.jurisdiction],
          ["Status", registration.status], ["Standing", registration.sub_status],
          ["Entity type", registration.entity_type], ["File number", registration.file_number], ["Filed", registration.filing_date]]} />
      </li>)}</ul>
    </EvidenceGroup> : null}
    {people?.length ? <EvidenceGroup title={`People (${people.length})`}>
      <ul className={styles.evidenceList}>{people.map((person, index) => <li key={`${person.name}:${index}`}>
        <strong>{person.name}</strong>
        <EvidenceFields fields={[["Titles", person.titles.join(", ")], ["Source types", sources(person.source_types)]]} />
      </li>)}</ul>
    </EvidenceGroup> : null}
    {connections?.length ? <EvidenceGroup title={`Possible business connections (${connectionsCount ?? connections.length})`}>
      {connectionsCount != null && connectionsCount > connections.length ?
        <p className="sub">Showing {connections.length} of {connectionsCount} returned connections.</p> : null}
      <ul className={styles.evidenceList}>{connections.map((connection, index) => <li key={`${connection.name}:${index}`}>
        <strong>{connection.name}</strong>
        <EvidenceFields fields={[["Confidence score", connection.confidence], ["People", connection.people.join(", ")],
          ["Addresses", connection.addresses.join(", ")], ["Businesses", connection.businesses.join(", ")]]} />
      </li>)}</ul>
    </EvidenceGroup> : connectionsCount != null ? <EvidenceFields fields={[["Possible business connections", connectionsCount]]} /> : null}
  </section>;
}

const uccLabels: Record<MiddeskProductionUcc["status"], string> = {
  not_ordered: "Not requested",
  submitting: "Submitting",
  pending: "Search pending",
  complete: "Search complete",
  failed: "Search failed",
  submission_unconfirmed: "Submission unconfirmed",
  unavailable: "Search unavailable",
};

const uccMessages: Partial<Record<MiddeskProductionUcc["status"], string>> = {
  not_ordered: "UCC uses a separate search. Middesk can also list liens as sources for names and addresses.",
  submitting: "Middesk is receiving the UCC request.",
  pending: "Middesk is processing the UCC search. Refresh the report status to retrieve updates.",
  failed: "Middesk could not complete the UCC search. Contact an administrator to review the request.",
  submission_unconfirmed: "Middesk did not confirm the UCC request. Contact an administrator to reconcile the order before requesting another search.",
  unavailable: "Middesk has not provided an available UCC search for this verification. Check the report status for updates.",
};

export function MiddeskUccResults({ ucc, product, canRequest, busy, onReview }: {
  ucc: MiddeskProductionUcc | null; product?: MiddeskProduct; canRequest: boolean; busy: boolean; onReview: () => void;
}) {
  const heading = useId();
  const status = ucc?.status;
  const filingCount = ucc?.filing_count;
  const filings = ucc?.filings ?? [];
  const tone = status === "complete" ? (filingCount === 0 ? "ok" : "acc")
    : status === "failed" || status === "submission_unconfirmed" ? "warn" : "mut";

  return <section className={styles.researchSection} aria-labelledby={heading}>
    <div className={styles.researchHeading}>
      <h3 id={heading}>UCC filings</h3>
      <CellChip tone={tone}>{status ? uccLabels[status] : "Status unavailable"}</CellChip>
    </div>
    {!status ? <p className="sub">Refresh the report status to check whether Middesk has UCC information for this verification.</p> : null}
    {status && status !== "complete" ? <p className="sub">{uccMessages[status]}</p> : null}
    {status === "not_ordered" && ucc?.can_request === false ?
      <p className="sub">UCC ordering is unavailable for this verification. Refresh the report status or contact an administrator.</p> : null}
    {status === "complete" && filingCount === 0 ? <p className="sub">Middesk returned no UCC filings for this search.</p> : null}
    {status === "complete" && filingCount == null && !filings.length ? <p className="sub">Middesk marked the search complete. A filing result has not been returned.</p> : null}
    {status === "complete" && filingCount != null && filingCount > 0 ? <p className="sub">
      {filingCount} UCC {filingCount === 1 ? "filing" : "filings"} returned.{filings.length < filingCount ? ` ${filings.length} with available details.` : ""}
    </p> : null}
    {filings.length ? <ul className={styles.evidenceList} aria-label="Returned UCC filings">{filings.map((filing, index) => <li key={`${filing.filing_number}:${index}`}>
      <strong>{filing.filing_number ? `Filing ${filing.filing_number}` : "UCC filing"}</strong>
      <EvidenceFields fields={[["Status", filing.status], ["State", filing.state], ["Filed", filing.filing_date],
        ["Lapse date", filing.lapse_date], ["Secured parties", filing.secured_parties.join(", ")],
        ["Collateral type", filing.collateral_type], ["Collateral", filing.collateral],
        ["Documents reported by Middesk", filing.document_count || null]]} />
    </li>)}</ul> : null}
    {product?.status === "complete" && product.records.length ? <EvidenceGroup title="UCC order details">
      <ul className={styles.evidenceList}>{product.records.map((record, index) => <li key={index}>
        <strong>{record.title}</strong>
        <EvidenceFields fields={record.fields.map(field => [field.label, field.value])} />
      </li>)}</ul>
    </EvidenceGroup> : null}
    {canRequest ? <div><Btn variant="pri" disabled={busy} onClick={onReview}>Review UCC search</Btn></div> : null}
  </section>;
}
