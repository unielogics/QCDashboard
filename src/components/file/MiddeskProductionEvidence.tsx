import { useId, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/design-system/Icon";
import { Btn, CellChip } from "@/components/ds";
import type {
  MiddeskProduct, MiddeskProductKey, MiddeskProductionDetails, MiddeskProductionUcc,
} from "@/lib/middeskProduction";
import styles from "./MiddeskEvidenceViews.module.css";

type Field = readonly [label: string, value: string | number | null | undefined];
type Tone = "ok" | "warn" | "danger" | "info";

const signalIcons: Record<Tone, string> = { ok: "check", warn: "flag", danger: "alert", info: "doc" };

// Status text has different meanings for registrations, court cases and liens.
// Unknown values are shown verbatim without any inferred risk or outcome.
function signal(label: string, value: Field[1], product?: MiddeskProductKey): Tone | undefined {
  const text = String(value).toLowerCase().trim().replaceAll("_", " ");
  switch (label) {
    case "Watchlist hits reported":
      return value === 0 ? "ok" : "warn";
    case "Business status":
    case "Standing":
    case "Status":
      if (product) {
        if (["ucc_liens", "tax_liens", "bankruptcies", "litigations"].includes(product)
          && ["active", "open", "pending"].includes(text)) return "warn";
        return undefined;
      }
      if (["active", "good standing", "in good standing"].includes(text)) return "ok";
      if (["inactive", "not in good standing", "dissolved", "revoked", "suspended", "delinquent", "forfeited"].includes(text)) return "danger";
      return undefined;
    case "Address risk":
      return text === "low" ? "ok" : text === "high" ? "danger" : ["medium", "moderate"].includes(text) ? "warn" : undefined;
    case "Business name match":
    case "Deliverable":
      return text === "yes" ? "ok" : text === "no" ? "danger" : undefined;
    case "High risk":
      return text === "yes" ? "danger" : text === "no" ? "ok" : undefined;
    case "Negative pledge":
    case "Parked":
      return text === "yes" ? "warn" : undefined;
    case "Prohibited labels":
      return "danger";
    case "Submitted name":
      return text === "yes" ? "info" : undefined;
  }
}

function confidenceWidth(label: string, value: Field[1]) {
  if (label === "Confidence score" && typeof value === "number" && value >= 0 && value <= 1) return value * 100;
  if (label === "Confidence" && typeof value === "string" && /^\d+(?:\.\d+)?%$/.test(value)) {
    const percent = Number.parseFloat(value);
    if (percent <= 100) return percent;
  }
  return null;
}

function hasValue([, value]: Field) {
  return typeof value === "number" || Boolean(value?.trim());
}

function EvidenceFields({ fields, product, labels }: { fields: Field[]; product?: MiddeskProductKey; labels?: string[] }) {
  const visible = labels ? alignFields(fields, labels) : fields.filter(hasValue);
  if (!visible.length) return null;
  const columns = labels && labels.length <= 7 ? labels.map(columnWidth).join(" ") : undefined;
  return <dl className={styles.fields} data-aligned={labels ? true : undefined}
    style={{ "--record-columns": columns } as CSSProperties}>{visible.map(([label, value], index) => {
    const missing = !hasValue([label, value]);
    const tone = missing ? undefined : signal(label, value, product);
    const percent = confidenceWidth(label, value);
    const amount = ["Loan principal", "Judgment amounts", "Liability"].includes(label);
    const reference = ["Case number", "File number", "Filing number", "NAICS", "SIC", "MCC"].includes(label);
    const wide = labels ? ["Secured parties", "Collateral"].includes(label) : String(value).length > 36;
    return <div key={label + index} className={wide ? styles.wide : undefined}>
      <dt>{label}</dt>
      <dd className={missing ? styles.missing : amount ? styles.amount : reference ? styles.reference : undefined}>
        {missing ? "Not reported" : tone ? <span className={styles.signal} data-tone={tone}>
          <Icon name={signalIcons[tone]} size={13} stroke={2.3} aria-hidden="true" />
          <span>{value}</span>
        </span> : value}
        {percent != null ? <span aria-hidden="true" className={styles.track}>
          <span style={{ width: percent + "%" }} />
        </span> : null}
      </dd>
    </div>;
  })}</dl>;
}

export function MiddeskEvidenceGroup({ section, icon, title, status, children }: {
  section: string; icon: string; title: string; status?: ReactNode; children: ReactNode;
}) {
  return <details open className={styles.group} data-report-section={section}>
    <summary>
      <span className={styles.symbol}><Icon name={icon} size={16} aria-hidden="true" /></span>
      <span className={styles.title}>{title}</span>
      {status ? <span className={styles.status}>{status}</span> : null}
      <Icon name="chevD" className={styles.chevron} size={16} aria-hidden="true" />
    </summary>
    <div className={styles.content}>{children}</div>
  </details>;
}

type EvidenceRow = {
  title: string;
  fields: Field[];
  extra?: Field[];
  tracking?: ReactNode;
};

function columnWidth(label: string) {
  switch (label) {
    case "State": return "0.6fr";
    case "Collateral":
    case "Secured parties": return "2fr";
    case "Filing number":
    case "Case number":
    case "Jurisdiction":
    case "Loan principal":
    case "Liability": return "1.4fr";
    default: return "1fr";
  }
}

// Middesk omits unavailable fields. Use the same set of labels, in the same
// order, for every row. A long creditor name must never change the columns.
function sharedLabels(fields: Field[]) {
  const populated = new Set(fields.filter(hasValue).map(([label]) => label));
  return Array.from(new Set(fields.map(([label]) => label))).filter(label => populated.has(label));
}

function alignFields(fields: Field[], labels: string[]): Field[] {
  const values = new Map<string, Field[1]>();
  for (const [name, value] of fields.filter(hasValue)) {
    values.set(name, values.has(name) ? values.get(name) + " · " + value : value);
  }
  return labels.map(name => [name, values.get(name)]);
}

function EvidenceRows({ product, rows, label }: { product?: MiddeskProductKey; rows: EvidenceRow[]; label?: string }) {
  const labels = sharedLabels(rows.flatMap(row => row.fields));
  const extraLabels = sharedLabels(rows.flatMap(row => row.extra ?? []));
  return <ul className={styles.records} aria-label={label}>
    {rows.map(({ title, fields, extra, tracking }, index) => <li key={title + index}>
      <strong>{title}</strong>
      <div className={styles.facts}>
        <EvidenceFields labels={labels} product={product} fields={fields} />
        {extraLabels.length ? <EvidenceFields labels={extraLabels} product={product} fields={extra ?? []} /> : null}
      </div>
      {tracking ? <div className={styles.tracking}>{tracking}</div> : null}
    </li>)}
  </ul>;
}

export function MiddeskProductRecords({ product, records }: Pick<MiddeskProduct, "product" | "records">) {
  return <EvidenceRows product={product} rows={records.map(record => ({
    title: record.title, fields: record.fields.map(field => [field.label, field.value]),
  }))} />;
}

function sources(types?: string[] | null): string {
  return (types ?? []).map(type => type.replaceAll("_", " ")).join(", ");
}

export function hasProviderEvidence(details: MiddeskProductionDetails) {
  return Boolean(details.name || details.website || Object.values(details.formation ?? {}).some(Boolean)
    || details.names?.length || details.addresses?.length || details.registrations?.length
    || details.people?.length || details.connections?.length || details.connections_count != null
    || details.watchlist_hit_count != null);
}

// Middesk's location_frequency bands are also used in the provider PDF.
// A saved location_count can be the lower bound of the band.
function businessFrequency(count?: number | null) {
  if (count == null || count < 2) return count;
  if (count <= 20) return "2–20";
  if (count <= 100) return "21–100";
  if (count <= 1000) return "101–1,000";
  if (count <= 10000) return "1,001–10,000";
  return "10,000+";
}

export function MiddeskProductionEvidence({ details }: { details: MiddeskProductionDetails }) {
  const heading = useId();
  if (!hasProviderEvidence(details)) return null;
  const { formation, names, addresses, registrations, people, connections, connections_count: connectionsCount } = details;

  return <section className={styles.section} aria-labelledby={heading}>
    <h3 id={heading}>Provider evidence</h3>
    <EvidenceFields fields={[
      ["Business name", details.name], ["Entity type", formation?.entity_type],
      ["Formation date", formation?.date], ["Formation state", formation?.state],
      ["Business status", formation?.status], ["Website", details.website], ["Watchlist hits reported", details.watchlist_hit_count],
    ]} />
    {names?.length ? <MiddeskEvidenceGroup section="names" icon="building" title={`Business names (${names.length})`}>
      <EvidenceRows rows={names.map((name): EvidenceRow => ({
        title: name.name,
        fields: [["Name type", name.type], ["Source types", sources(name.source_types)],
          ["Submitted name", name.submitted == null ? null : name.submitted ? "Yes" : "No"],
          ["Linked lien sources", name.lien_source_count], ["Lien source states", name.lien_source_states?.join(", ")]],
      }))} />
    </MiddeskEvidenceGroup> : null}
    {addresses?.length ? <MiddeskEvidenceGroup section="addresses" icon="pin" title={`Addresses (${addresses.length})`}>
      <EvidenceRows rows={addresses.map((address): EvidenceRow => {
        const formatted = address.full_address || [address.line1, address.line2, address.city, address.state, address.postal_code].filter(Boolean).join(", ");
        return {
          title: formatted || "Address record",
          fields: [["Property type", address.property_type], ["Address risk", address.risk_rating],
            ["Businesses at this location", businessFrequency(address.location_count)], ["Source types", sources(address.source_types)],
            ["Deliverable", address.deliverable == null ? null : address.deliverable ? "Yes" : "No"],
            ["Linked lien sources", address.lien_source_count], ["Lien source states", address.lien_source_states?.join(", ")]],
        };
      })} />
    </MiddeskEvidenceGroup> : null}
    {registrations?.length ? <MiddeskEvidenceGroup section="registrations" icon="map" title={`State registrations (${registrations.length})`}>
      <EvidenceRows rows={registrations.map((registration): EvidenceRow => ({
        title: registration.name || registration.state || "State registration",
        fields: [["State", registration.state], ["Jurisdiction", registration.jurisdiction],
          ["Status", registration.status], ["Standing", registration.sub_status],
          ["Entity type", registration.entity_type], ["File number", registration.file_number], ["Filed", registration.filing_date]],
      }))} />
    </MiddeskEvidenceGroup> : null}
    {people?.length ? <MiddeskEvidenceGroup section="people" icon="clients" title={`People (${people.length})`}>
      <EvidenceRows rows={people.map((person): EvidenceRow => ({
        title: person.name,
        fields: [["Titles", person.titles.join(", ")], ["Source types", sources(person.source_types)]],
      }))} />
    </MiddeskEvidenceGroup> : null}
    {connections?.length ? <MiddeskEvidenceGroup section="connections" icon="link" title={`Possible business connections (${connectionsCount ?? connections.length})`}>
      {connectionsCount != null && connectionsCount > connections.length ?
        <p className="sub">Showing {connections.length} of {connectionsCount} returned connections.</p> : null}
      <EvidenceRows rows={connections.map((connection): EvidenceRow => ({
        title: connection.name,
        fields: [["Confidence score", connection.confidence], ["People", connection.people.join(", ")],
          ["Addresses", connection.addresses.join(", ")], ["Businesses", connection.businesses.join(", ")]],
      }))} />
    </MiddeskEvidenceGroup> : connectionsCount != null ? <EvidenceFields fields={[["Possible business connections", connectionsCount]]} /> : null}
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

// Only visualize statuses for the filings that actually came back with details.
// A count can include other filings and must not be used as this denominator.
function FilingBreakdown({ filings }: Pick<MiddeskProductionUcc, "filings">) {
  const counts = new Map<string, number>();
  for (const filing of filings) {
    const status = filing.status?.trim() || "Status unavailable";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  if (filings.length < 2 || filings.every(filing => !filing.status?.trim())) return null;
  return <figure className={styles.breakdown}>
    <figcaption>Filing status · {filings.length} shown</figcaption>
    <ul>{Array.from(counts, ([label, count]) => <li key={label}>
      <span>{label}</span>
      <span aria-hidden="true" className={styles.track} data-tone={signal("Status", label, "ucc_liens")}>
        <span style={{ width: (100 * count / filings.length) + "%" }} />
      </span>
      <strong>{count}</strong>
    </li>)}</ul>
  </figure>;
}

type Filing = MiddeskProductionUcc["filings"][number];

function filingKey(state?: string | null, number?: string | null) {
  return state?.trim() && number?.trim() ? JSON.stringify([state.trim().toUpperCase(), number.trim()]) : null;
}

// Before cents were saved on filings, the amount could be present in the
// separate order details. Never infer a match from position or party name.
function orderAmounts(product: MiddeskProduct | undefined, filings: Filing[]) {
  const matches = new Map<string, MiddeskProduct["records"][number] | null>();
  if (product?.product !== "ucc_liens" || product.status !== "complete") return matches;
  for (const record of product.records) {
    const key = filingKey(orderValue(record, "State"), orderValue(record, "Filing number"));
    if (key) matches.set(key, matches.has(key) ? null : record);
  }
  const seen = new Set<string>();
  for (const filing of filings) {
    const key = filingKey(filing.state, filing.filing_number);
    if (!key) continue;
    if (seen.has(key)) matches.delete(key);
    seen.add(key);
  }
  return matches;
}

function orderValue(record: MiddeskProduct["records"][number] | null | undefined, label: string) {
  const matches = record?.fields.filter(field => field.label === label);
  return matches?.length === 1 ? matches[0].value : null;
}

function reportedAmount(cents?: number | null) {
  if (cents == null) return null;
  return "$" + Math.trunc(cents / 100).toLocaleString("en-US") + "." + String(cents % 100).padStart(2, "0");
}

function UccRows({ filings, product, renderTracking }: {
  filings: Filing[]; product?: MiddeskProduct; renderTracking?: (filing: Filing) => ReactNode;
}) {
  const legacy = orderAmounts(product, filings);
  let hasAmounts = false;
  const rows = filings.map((filing): EvidenceRow => {
    const key = filingKey(filing.state, filing.filing_number);
    const order = key ? legacy.get(key) : null;
    const principal = reportedAmount(filing.loan_principal_amount_cents) ?? orderValue(order, "Loan principal");
    const liability = reportedAmount(filing.liability_cents) ?? orderValue(order, "Liability");
    if (principal || liability) hasAmounts = true;
    return {
      title: filing.filing_number ? `Filing ${filing.filing_number}` : "UCC filing",
      fields: [["Status", filing.status], ["State", filing.state], ["Filed", filing.filing_date],
        ["Lapse date", filing.lapse_date], ["Secured parties", filing.secured_parties.join(", ")],
        ["Loan principal", principal], ["Liability", liability]],
      extra: [["Collateral type", filing.collateral_type], ["Documents reported by Middesk", filing.document_count || null],
        ["Collateral", filing.collateral]],
      tracking: renderTracking?.(filing),
    };
  });
  return <>
    <p className="sub">{hasAmounts
      ? "Middesk reports filing amounts in USD. Check the debt schedule for current balances."
      : "No principal or liability was reported for these filings. Check the debt schedule for current balances."}</p>
    <EvidenceRows product="ucc_liens" label="Returned UCC filings" rows={rows} />
  </>;
}

export function MiddeskUccResults({ ucc, product, canRequest, busy, onReview, automatic, renderTracking }: {
  renderTracking?: (filing: Filing) => ReactNode;
  automatic: boolean;
  ucc: MiddeskProductionUcc | null; product?: MiddeskProduct; canRequest: boolean; busy: boolean; onReview: () => void;
}) {
  const heading = useId();
  const status = ucc?.status;
  const filingCount = ucc?.filing_count;
  const filings = ucc?.filings ?? [];
  const tone = status === "complete" ? (filingCount === 0 && !filings.length ? "ok" : "acc")
    : status === "failed" || status === "submission_unconfirmed" ? "warn" : "mut";

  return <section className={styles.section} aria-labelledby={heading}>
    <div className={styles.heading}>
      <h3 id={heading}>UCC filings</h3>
      <CellChip tone={tone}>{status ? uccLabels[status] : "Status unavailable"}</CellChip>
    </div>
    {!status ? <p className="sub">Refresh the report status to check whether Middesk has UCC information for this verification.</p> : null}
    {status && status !== "complete" ? <p className="sub">{status === "pending" && automatic
      ? "Middesk is processing the UCC search. Results will appear here automatically." : uccMessages[status]}</p> : null}
    {status === "not_ordered" && ucc?.can_request === false ?
      <p className="sub">UCC ordering is unavailable for this verification. Refresh the report status or contact an administrator.</p> : null}
    {status === "complete" && filingCount === 0 && !filings.length ? <p className="sub">Middesk returned no UCC filings for this search.</p> : null}
    {status === "complete" && filingCount == null && !filings.length ? <p className="sub">Middesk marked the search complete. A filing result has not been returned.</p> : null}
    {status === "complete" && filingCount != null && filingCount > 0 ? <p className="sub">
      {filingCount} UCC {filingCount === 1 ? "filing" : "filings"} returned.{filings.length < filingCount ? ` ${filings.length} with available details.` : ""}
    </p> : null}
    {status === "complete" && filingCount != null && filingCount < filings.length ?
      <p className="sub">The reported count differs from the filing details. Review the records below.</p> : null}
    <FilingBreakdown filings={filings} />
    {filings.length ? <UccRows filings={filings} product={product} renderTracking={renderTracking} /> : null}
    {product?.status === "complete" && product.records.length ? <MiddeskEvidenceGroup
      section="ucc_liens" icon="layers" title="UCC order details">
      <MiddeskProductRecords product={product.product} records={product.records} />
    </MiddeskEvidenceGroup> : null}
    {canRequest ? <div><Btn variant="pri" disabled={busy} onClick={onReview}>Review UCC search</Btn></div> : null}
  </section>;
}
