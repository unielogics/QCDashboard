"use client";

import { useId } from "react";
import type { MiddeskFinding } from "@/lib/middeskSandbox";
import styles from "./MiddeskFindings.module.css";

type Result = "flagged" | "review" | "passed" | "unassessed";
type Category = "ein" | "identity" | "addresses" | "registrations" | "other";
type Entry = { finding: MiddeskFinding; index: number; result: Result; category: Category; occurrence: number; repeats: number };

const RESULTS: Record<Result, { label: string; rank: number; mark: string }> = {
  flagged: { label: "Flagged", rank: 0, mark: "!" },
  review: { label: "Needs review", rank: 1, mark: "!" },
  unassessed: { label: "Not assessed", rank: 2, mark: "—" },
  passed: { label: "Passed", rank: 3, mark: "✓" },
};
const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: "ein", label: "EIN & tax ID" },
  { key: "identity", label: "Business identity" },
  { key: "addresses", label: "Addresses" },
  { key: "registrations", label: "Registrations" },
  { key: "other", label: "Other checks" },
];
const RESULT_ORDER: Result[] = ["flagged", "review", "passed", "unassessed"];
const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s-]+/g, "_");
const labelKey = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const checks = (count: number) => `${count} ${count === 1 ? "check" : "checks"}`;

function resultFor(status: string): Result {
  const value = normalize(status);
  if (["failed", "failure", "fail", "mismatch"].includes(value)) return "flagged";
  if (["needs_review", "review", "warning", "warn", "requires_review"].includes(value)) return "review";
  if (["passed", "pass", "success", "verified", "clear"].includes(value)) return "passed";
  return "unassessed";
}

function categoryFor(finding: MiddeskFinding): Category {
  const key = normalize(finding.key);
  // Prefer the provider check identifier. Labels are a fallback for historical
  // receipts; an unfamiliar check stays visible in Other checks.
  if (/^(tin|ein|tax_id|tax_identifier)(_|$)/.test(key)) return "ein";
  if (/^(address|addresses|office_address|business_address|location)(_|$)/.test(key)) return "addresses";
  if (/^(sos|registration|registrations|formation|entity_type|entity_status|good_standing|secretary_of_state)(_|$)/.test(key)) return "registrations";
  if (/^(name|business_name|entity_name|identity|dba)(_|$)/.test(key)) return "identity";
  const label = finding.label.toLowerCase();
  if (/\b(ein|tin|tax id|tax identification)\b/.test(label)) return "ein";
  if (/\b(address|addresses|location)\b/.test(label)) return "addresses";
  if (/\b(registration|registrations|formation|secretary of state|good standing|entity type)\b/.test(label)) return "registrations";
  if (/\b(business name|legal name|entity name|business identity)\b/.test(label)) return "identity";
  return "other";
}

function guidanceFor(entry: Entry): string | null {
  const { finding, result, category } = entry;
  if (result === "passed") return null;
  if (result === "unassessed") {
    return ["pending", "submitting", "in_progress"].includes(normalize(finding.status))
      ? "This check has no final result. Check the report status before assessing it."
      : "No assessed outcome was returned for this check. Review the report for context.";
  }
  if (category === "ein") {
    const evidence = `${finding.key} ${finding.detail ?? ""}`.toLowerCase();
    if (/unavailable|duplicate|retry|tin_error|service error|provider error/.test(evidence)) {
      return "Review the provider’s availability message and report status before retrying this check.";
    }
    if (/invalid|format/.test(evidence)) return "Review the submitted tax ID format and the provider’s explanation.";
    return "Compare the submitted legal name and EIN with the entity’s tax records and the provider’s result.";
  }
  if (category === "identity") return "Compare the submitted legal name with the business identity returned in the report.";
  if (category === "addresses") return "Review the submitted address and the provider’s matching result in the report.";
  if (category === "registrations") return "Review the provider’s registration result and any reported jurisdiction or standing.";
  return "Review the provider’s explanation and supporting report for this check.";
}

function checkName(key: string): string {
  const words = key.trim().replace(/[_-]+/g, " ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Unnamed provider check";
}

function Badge({ result, count }: { result: Result; count?: number }) {
  return <span className={`${styles.badge} ${styles[result]}`}>
    <span className={styles.mark} aria-hidden="true">{RESULTS[result].mark}</span>
    {count != null ? <span className={styles.number}>{count}</span> : null}
    <span>{RESULTS[result].label}</span>
  </span>;
}

/** Presentation only. Every returned finding remains distinct; a label is not an evidence ID. */
export function MiddeskFindings({ findings }: { findings: MiddeskFinding[] }) {
  const headingId = useId();
  const repeats = new Map<string, number>();
  findings.forEach(finding => repeats.set(labelKey(finding.label), (repeats.get(labelKey(finding.label)) ?? 0) + 1));
  const occurrences = new Map<string, number>();
  const entries: Entry[] = findings.map((finding, index) => {
    const label = labelKey(finding.label), occurrence = (occurrences.get(label) ?? 0) + 1;
    occurrences.set(label, occurrence);
    return { finding, index, result: resultFor(finding.status), category: categoryFor(finding), occurrence, repeats: repeats.get(label) ?? 1 };
  });
  const counts: Record<Result, number> = { flagged: 0, review: 0, passed: 0, unassessed: 0 };
  entries.forEach(entry => { counts[entry.result]++; });
  const groups = CATEGORIES.map((category, order) => {
    const items = entries.filter(entry => entry.category === category.key)
      .sort((a, b) => RESULTS[a.result].rank - RESULTS[b.result].rank || a.index - b.index);
    return { ...category, order, items, priority: items.length ? RESULTS[items[0].result].rank : Infinity };
  }).filter(group => group.items.length).sort((a, b) => a.priority - b.priority || a.order - b.order);
  const attention = counts.flagged + counts.review;

  return <section className={styles.report} aria-labelledby={headingId}>
    <header className={styles.header}>
      <div><h3 id={headingId}>Research findings</h3>
        <p>{!findings.length ? "The report has not returned any findings yet."
          : attention ? `${checks(attention)} ${attention === 1 ? "needs" : "need"} review.`
            : counts.unassessed ? "Some returned checks have not been assessed."
              : "All returned checks passed."}</p>
      </div>
      <span className={styles.total}>{checks(findings.length)}</span>
    </header>

    <dl className={styles.counts} aria-label="Finding result counts">
      {RESULT_ORDER.map(result => <div key={result} className={`${styles.count} ${styles[result]}`}>
        <dt><span className={styles.mark} aria-hidden="true">{RESULTS[result].mark}</span>{RESULTS[result].label}</dt>
        <dd>{counts[result]}</dd>
      </div>)}
    </dl>

    {groups.length ? <div className={styles.groups}>
      {groups.map(group => {
        const groupCounts = group.items.reduce<Record<Result, number>>((value, entry) => {
          value[entry.result]++; return value;
        }, { flagged: 0, review: 0, passed: 0, unassessed: 0 });
        return <details key={group.key} className={styles.group} open={group.priority < RESULTS.passed.rank}>
          <summary className={styles.groupSummary}>
            <span className={styles.category}><span className={styles.chevron} aria-hidden="true" /><span>{group.label}</span><span className={styles.groupTotal}>{checks(group.items.length)}</span></span>
            <span className={styles.groupResults}>{RESULT_ORDER.filter(result => groupCounts[result]).map(result => <Badge key={result} result={result} count={groupCounts[result]} />)}</span>
          </summary>
          <ul className={styles.findings} aria-label={`${group.label} findings`}>
            {group.items.map(entry => {
              const guidance = guidanceFor(entry);
              return <li key={`${entry.finding.key}:${entry.index}`} className={`${styles.finding} ${styles[entry.result]}`}>
                <div className={styles.findingHead}>
                  <div className={styles.findingTitle}><h4>{entry.finding.label.trim() || "Unnamed finding"}</h4>
                    {entry.repeats > 1 ? <p className={styles.evidenceReference}>{checkName(entry.finding.key)}<span>Evidence {entry.occurrence} of {entry.repeats}</span></p> : null}
                  </div>
                  <Badge result={entry.result} />
                </div>
                {entry.finding.detail?.trim() ? <p className={styles.detail}>{entry.finding.detail}</p> : <p className={styles.missingDetail}>No supporting explanation was returned.</p>}
                {guidance ? <div className={styles.guidance}><span>Review focus</span><p>{guidance}</p></div> : null}
              </li>;
            })}
          </ul>
        </details>;
      })}
    </div> : <p className={styles.empty}>Findings will appear here when the provider returns evidence. An empty report does not indicate a passed check.</p>}
    <p className={styles.note}>Only returned checks are counted. Findings do not record a lending decision.</p>
  </section>;
}
