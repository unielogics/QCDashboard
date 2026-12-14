import { useId } from "react";
import { Btn, CellChip } from "@/components/ds";
import { middeskProductKeys, type MiddeskProduct, type MiddeskProductKey } from "@/lib/middeskProduction";
import styles from "./MiddeskProductionResearch.module.css";

const labels: Record<MiddeskProductKey, string> = {
  web_analysis: "Web Analysis",
  industry_classification: "Industry Classification",
  tax_liens: "Business Federal & State Tax Lien Search",
  ucc_liens: "Business UCC Lien Search",
  litigations: "Business Litigation Search",
  bankruptcies: "Business Bankruptcy Search",
};
const coverage: Record<MiddeskProductKey, string> = {
  web_analysis: "Website signals and business details",
  industry_classification: "Available NAICS, SIC and MCC codes",
  tax_liens: "Nationwide federal liens and applicable state liens",
  ucc_liens: "Filings in states tied to registration or a submitted address",
  litigations: "Federal courts nationwide and participating state courts",
  bankruptcies: "Cases in states tied to registration or a submitted address",
};
const statuses: Record<MiddeskProduct["status"], string> = {
  not_ordered: "Not requested",
  submitting: "Submitting",
  pending: "Pending",
  complete: "Complete",
  failed: "Search failed",
  submission_unconfirmed: "Submission unconfirmed",
  unavailable: "Unavailable",
};

function SearchStatus({ result }: { result: MiddeskProduct }) {
  const { status, count } = result;
  const tone = status === "complete" ? (count === 0 ? "ok" : "acc")
    : status === "failed" || status === "submission_unconfirmed" ? "warn" : "mut";
  return <CellChip tone={tone}>{statuses[status]}{status === "complete" && count != null ? ` · ${count}` : ""}</CellChip>;
}

type Options = {
  existing: boolean;
  businessName?: string | null;
  products: MiddeskProduct[];
  available: MiddeskProductKey[];
  selected: MiddeskProductKey[];
  disabled: boolean;
  onChange: (selected: MiddeskProductKey[]) => void;
};

export function MiddeskOrderOptions({ existing, businessName, products, available, selected, disabled, onChange }: Options) {
  const id = useId();
  function option(key: MiddeskProductKey) {
    const result = products.find(item => item.product === key);
    const checked = selected.includes(key);
    const enabled = available.includes(key) && !disabled;
    return <label key={key} className={styles.option}>
      <input type="checkbox" aria-label={labels[key]} aria-describedby={`${id}-${key}`}
        checked={checked} disabled={!enabled}
        onChange={event => onChange(event.target.checked ? [...selected, key] : selected.filter(other => other !== key))} />
      <span>
        <strong>{labels[key]}</strong>
        <span id={`${id}-${key}`} className={styles.optionDescription}>
          {result && result.status !== "not_ordered" ? <SearchStatus result={result} />
            : existing && !result ? "Refresh to check status"
              : result && !result.can_request ? "Unavailable on this record" : coverage[key]}
        </span>
      </span>
    </label>;
  }

  return <section aria-labelledby={id} className={styles.orderOptions}>
    <header className={styles.researchHeading}>
      <div>
        <h3 id={id}>{existing ? "Additional searches" : "New business verification"}</h3>
        <p className="sub">{existing
          ? <>Use the existing Middesk record{businessName ? <> for <strong>{businessName}</strong></> : " on this file"}. Each search may incur a fee.</>
          : <><strong>Verify (United States)</strong> checks the business name, address and state filings. This order does not send an EIN.</>}</p>
      </div>
      <Btn size="sm" disabled={disabled || !selected.length} onClick={() => onChange([])}>Clear selection</Btn>
    </header>
    <div className={styles.choiceGroups}>
      <fieldset>
        <legend>Web presence</legend>
        <div className={styles.choices}>{middeskProductKeys.slice(0, 2).map(option)}</div>
      </fieldset>
      <fieldset>
        <legend>Credit assessment</legend>
        <div className={styles.choices}>{middeskProductKeys.slice(2).map(option)}</div>
      </fieldset>
    </div>
    <div className={styles.researchHeading}>
      <p className="sub" role="status">
        {selected.length} optional {selected.length === 1 ? "search" : "searches"} selected.
        {!existing ? " Confirming Verify saves these choices for a separate review before any additional fees." : ""}
      </p>
      <a className="sub" href="https://docs.middesk.com/assess-risk/jurisdiction-coverage" target="_blank" rel="noopener noreferrer">Middesk search coverage ↗</a>
    </div>
  </section>;
}

export function MiddeskOrderSummary({ selected, existing }: { selected: MiddeskProductKey[]; existing?: boolean }) {
  if (!selected.length) return null;
  return <section className={styles.orderSummary}>
    <h3>{existing ? "Searches to order now" : "Saved for later review"}</h3>
    <ul>{selected.map(key => <li key={key}>{labels[key]}</li>)}</ul>
    {!existing ? <p className="sub">Only Verify is ordered now. Confirm these searches separately once Verify finishes.</p> : null}
  </section>;
}

function SearchOutcome({ result }: { result: MiddeskProduct }) {
  const { count, status, records } = result;
  if (status === "submission_unconfirmed" || status === "failed") {
    return <p className="sub">Check this order with Middesk before requesting any further action.</p>;
  }
  if (status !== "complete") return <p className="sub">Refresh the report status to check for updates.</p>;
  return <>
    {!records.length ? <p className="sub">{count === 0 ? "No records returned."
      : count == null ? "Middesk marked this search complete but has not provided a result."
        : "Middesk provided a count without record details."}</p> : <>
      {count != null && records.length < count ? <p className="sub">Showing {records.length} of {count} records.</p> : null}
      <ul className={styles.evidenceList}>{records.map((row, index) => <li key={index}>
        <strong>{row.title}</strong>
        <dl className={styles.evidenceFields}>{row.fields.map((field, fieldIndex) =>
          <div key={fieldIndex}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
      </li>)}</ul>
    </>}
  </>;
}

export function MiddeskProductResults({ products }: { products: MiddeskProduct[] }) {
  const id = useId();
  const orders = products.filter(item => item.status !== "not_ordered");
  if (!orders.length) return null;
  return <section className={styles.researchSection} aria-labelledby={id}>
    <h3 id={id}>Search results</h3>
    {orders.map(item => <details key={item.product} className={styles.evidenceGroup}
      open={item.status === "failed" || item.status === "submission_unconfirmed"}>
      <summary>{labels[item.product]}{" "}<SearchStatus result={item} /></summary>
      <div className={styles.evidenceContent}><SearchOutcome result={item} /></div>
    </details>)}
  </section>;
}
