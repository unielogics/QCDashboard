"use client";

import { useId } from "react";
import { Icon } from "@/components/design-system/Icon";
import type { MiddeskFinding } from "@/lib/middeskSandbox";
import styles from "./MiddeskFindings.module.css";

export type Result = "flagged" | "review" | "passed" | "unassessed";
type Category = "ein" | "identity" | "addresses" | "registrations" | "court" | "web" | "other";
type Entry = { finding: MiddeskFinding; index: number; result: Result; category: Category; occurrence: number; repeats: number };

const RESULTS: Record<Result, { label: string; rank: number; icon: string | null }> = {
  flagged: { label: "Flagged", rank: 0, icon: "alert" },
  review: { label: "Needs review", rank: 1, icon: "search" },
  unassessed: { label: "Not assessed", rank: 2, icon: null },
  passed: { label: "Passed", rank: 3, icon: "check" },
};
const CATEGORIES: Array<{ key: Category; label: string; icon: string }> = [
  { key: "ein", label: "EIN & tax ID", icon: "shield" },
  { key: "identity", label: "Business identity", icon: "building" },
  { key: "addresses", label: "Addresses", icon: "pin" },
  { key: "registrations", label: "Registrations", icon: "doc" },
  { key: "court", label: "Liens & court records", icon: "hammer" },
  { key: "web", label: "Web & industry", icon: "link" },
  { key: "other", label: "Other checks", icon: "pipeline" },
];
const RESULT_ORDER: Result[] = ["flagged", "review", "passed", "unassessed"];
const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s-]+/g, "_");
const labelKey = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const checks = (count: number) => `${count} ${count === 1 ? "check" : "checks"}`;

export function resultFor(status: string): Result {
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
  if (/^(ucc|liens?|tax_liens?|litigations?|bankruptcies|bankruptcy)(_|$)/.test(key)) return "court";
  if (/^(website|web_analysis|industry_classification)(_|$)/.test(key)) return "web";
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
  if (category === "court") return "Match the business name, filing date and case status against the underlying record.";
  if (category === "web") return normalize(finding.key).startsWith("industry")
    ? "Compare the industry codes with the business’s stated activity."
    : "Compare the website domain and business name with the application.";
  return "Review the provider’s explanation and supporting report for this check.";
}

function checkName(key: string): string {
  const words = key.trim().replace(/[_-]+/g, " ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Unnamed provider check";
}

function ResultIcon({ result }: { result: Result }) {
  const { icon } = RESULTS[result];
  return <span className={styles.mark} aria-hidden="true">
    {icon ? <Icon name={icon} size={15} stroke={2.4} /> : <span>&minus;</span>}
  </span>;
}

function Badge({ result, count }: { result: Result; count?: number }) {
  return <span className={`${styles.badge} ${styles[result]}`}>
    {count != null ? <span className={styles.number}>{count}</span> : null}
    <span>{RESULTS[result].label}</span>
  </span>;
}

/** Presentation only. Every returned finding remains distinct; a label is not an evidence ID. */
export function summarizeFindings(findings: MiddeskFinding[]) {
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
  const attention = groups.flatMap(group => group.items)
    .filter(entry => entry.result === "flagged" || entry.result === "review")
    .sort((a, b) => RESULTS[a.result].rank - RESULTS[b.result].rank);
  return { counts, groups, attention, total: findings.length };
}

export function MiddeskFindings({ groups, counts, total }: ReturnType<typeof summarizeFindings>) {
  const headingId = useId();
  const attention = counts.flagged + counts.review;

  return <section className={styles.report} aria-labelledby={headingId}>
    <header className={styles.header}>
      <div><h3 id={headingId}>Research findings</h3>
        <p>{!total ? "The report has not returned any findings yet."
          : attention ? `${checks(attention)} ${attention === 1 ? "needs" : "need"} review.`
            : counts.unassessed ? "Some returned checks have not been assessed."
              : "All returned checks passed."}</p>
      </div>
      <span className={styles.total}>{checks(total)}</span>
    </header>

    {groups.length ? <div className={styles.groups}>
      {groups.map(group => {
        const groupCounts = group.items.reduce<Record<Result, number>>((value, entry) => {
          value[entry.result]++; return value;
        }, { flagged: 0, review: 0, passed: 0, unassessed: 0 });
        const results = RESULT_ORDER.filter(result => groupCounts[result]);
        return <details key={group.key} data-report-section={`checks-${group.key}`} className={styles.group} open>
          <summary className={styles.groupSummary}>
            <span className={styles.category}>
              <Icon name={group.icon} size={17} aria-hidden="true" />
              <span>{group.label}</span>
              <span className={styles.groupTotal}>{checks(group.items.length)}</span>
            </span>
            <span className={styles.distribution} aria-hidden="true">
              {results.map(result => <span key={result} className={styles[result]} style={{ flex: groupCounts[result] }} />)}
            </span>
            <span className={styles.groupResults}>
              {results.map(result => <Badge key={result} result={result} count={groupCounts[result]} />)}
            </span>
            <Icon className={styles.chevron} name="chevR" size={16} aria-hidden="true" />
          </summary>
          <ul className={styles.findings} aria-label={`${group.label} findings`}>
            {group.items.map(entry => {
              const guidance = guidanceFor(entry);
              return <li
                key={`${entry.finding.key}:${entry.index}`}
                data-report-result={entry.result}
                data-finding-index={entry.index}
                className={`${styles.finding} ${styles[entry.result]}`}
              >
                <div className={styles.findingTitle}>
                  <ResultIcon result={entry.result} />
                  <div>
                    <h4>{entry.finding.label.trim() || "Unnamed finding"}</h4>
                    {entry.repeats > 1 ? <p className={styles.evidenceReference}>{checkName(entry.finding.key)}<span>Evidence {entry.occurrence} of {entry.repeats}</span></p> : null}
                  </div>
                </div>
                <div className={styles.evidence}>
                  {entry.finding.detail?.trim() ? <p className={styles.detail}>{entry.finding.detail}</p> : <p className={styles.missingDetail}>No supporting explanation was returned.</p>}
                  {guidance ? <p className={styles.guidance}><span>Review focus</span> {guidance}</p> : null}
                </div>
                <Badge result={entry.result} />
              </li>;
            })}
          </ul>
        </details>;
      })}
    </div> : <p className={styles.empty}>Findings will appear here when the provider returns evidence. An empty report does not indicate a passed check.</p>}
    <p className={styles.note}>Only returned checks are counted. Findings do not record a lending decision.</p>
  </section>;
}
