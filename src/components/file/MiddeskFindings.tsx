"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import type { MiddeskProductionDetails } from "@/lib/middeskProduction";
import { explanation, normalize, type ReportFinding, type Result } from "./middeskFindingCopy";
import styles from "./MiddeskFindings.module.css";

type Category = "ein" | "identity" | "addresses" | "registrations" | "connections" | "watchlist" | "people" | "court" | "web" | "other";
type Evidence = "addresses" | "registrations" | "names" | "connections" | "people";
const CATEGORIES: Record<Category, { label: string; icon: string; evidence?: Evidence }> = {
  ein: { label: "EIN & tax ID", icon: "shield" },
  identity: { label: "Business identity", icon: "building", evidence: "names" },
  addresses: { label: "Addresses", icon: "pin", evidence: "addresses" },
  registrations: { label: "State registrations", icon: "doc", evidence: "registrations" },
  connections: { label: "Connections", icon: "link", evidence: "connections" },
  watchlist: { label: "Watchlist", icon: "shield" },
  people: { label: "People", icon: "clients", evidence: "people" },
  court: { label: "Liens & court records", icon: "hammer" },
  web: { label: "Web & industry", icon: "link" },
  other: { label: "Other checks", icon: "pipeline" },
};
const RESULTS: Record<Result, { label: string; icon: string }> = {
  flagged: { label: "Flagged", icon: "alert" },
  review: { label: "Needs review", icon: "search" },
  unassessed: { label: "Not assessed", icon: "history" },
  passed: { label: "Passed", icon: "shieldChk" },
};
const order: Result[] = ["flagged", "review", "unassessed", "passed"];
const checks = (count: number) => `${count} ${count === 1 ? "check" : "checks"}`;

export function resultFor(status: string): Result {
  const value = normalize(status);
  if (["failed", "failure", "fail", "mismatch"].includes(value)) return "flagged";
  if (["needs_review", "review", "warning", "warn", "requires_review"].includes(value)) return "review";
  if (["passed", "pass", "success", "verified", "clear"].includes(value)) return "passed";
  return "unassessed";
}

function categoryFor(finding: ReportFinding): Category {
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
  if (/^(business_)?connections?(_|$)/.test(key) || label === "connections") return "connections";
  if (/^watchlist/.test(key) || label.startsWith("watchlist")) return "watchlist";
  if (/^(person|people)(_|$)/.test(key)) return "people";
  if (/\b(ein|tin|tax id|tax identification)\b/.test(label)) return "ein";
  if (/\b(address|addresses|location)\b/.test(label)) return "addresses";
  if (/\b(registration|registrations|formation|secretary of state|good standing|entity type)\b/.test(label)) return "registrations";
  if (/\b(business name|legal name|entity name|business identity)\b/.test(label)) return "identity";
  return "other";
}

function guidanceFor(entry: { finding: ReportFinding; result: Result; category: Category }): string | null {
  const { finding, result, category } = entry;
  if (result === "passed") return null;
  if (result === "unassessed") {
    return ["pending", "submitting", "in_progress"].includes(normalize(finding.status))
      ? "This check has no final result. Check the report status before assessing it."
      : "Middesk returned no assessment. Check the source report for context.";
  }
  if (category === "ein") {
    const evidence = `${finding.key} ${finding.subLabel ?? ""} ${finding.detail ?? ""}`.toLowerCase();
    if (/unavailable|duplicate|retry|tin_error|service error|provider error/.test(evidence)) {
      return "Review the provider’s availability message and report status before retrying this check.";
    }
    if (/invalid|format/.test(evidence)) return "Review the submitted tax ID format and the provider’s explanation.";
    return "Compare the submitted legal name and EIN with the entity’s tax records and the provider’s result.";
  }
  if (category === "connections") return "Compare shared names and addresses with the businesses in the report.";
  if (category === "watchlist") return "Compare the name and identifiers on each possible match before treating it as a hit.";
  if (category === "people") return "Compare the reported names and roles with the ownership information on file.";
  if (category === "identity") return "Compare the submitted legal name with the business identity returned in the report.";
  if (category === "addresses") return "Compare the street, unit and ZIP code with the address on the application.";
  if (category === "registrations") return "Check the jurisdiction, filing status and standing in the state record.";
  if (category === "court") return "Match the business name, filing date and case status against the underlying record.";
  if (category === "web") return normalize(finding.key).startsWith("industry")
    ? "Compare the industry codes with the business’s stated activity."
    : "Compare the website domain and business name with the application.";
  return "Check the supporting record for this finding before relying on it.";
}

/** Preserve every returned check even when Middesk reuses a label. */
export function summarizeFindings(findings: ReportFinding[], details?: MiddeskProductionDetails | null) {
  const entries = findings.map((finding, index) => {
    const result = resultFor(finding.status);
    const category = categoryFor(finding);
    const topic = CATEGORIES[category];
    const target = topic.evidence;
    const copy = explanation(finding, result, details);
    const title = copy?.[0] || finding.label.trim() || "Unnamed finding";
    const short = finding.subLabel?.trim();
    const detail = finding.detail?.trim();
    const unassessedLabel = result === "unassessed" && short;
    const fact = unassessedLabel ? "Provider label · " + short : copy?.[1] || short || detail;
    const note = short && detail && detail !== fact && detail !== short ? detail : null;
    const next = copy?.[2] ?? guidanceFor({ finding, result, category });
    const original = copy ? [finding.label, short || detail].filter(Boolean).join(" · ") : null;
    const evidence = target && details?.[target]?.length ? target : undefined;
    return { index, result, title, fact, note, next, topic, category, evidence, original };
  });
  const counts: Record<Result, number> = { flagged: 0, review: 0, passed: 0, unassessed: 0 };
  for (const entry of entries) counts[entry.result]++;
  const groups = order.filter(key => counts[key]).map(key => ({
    key, ...RESULTS[key], items: entries.filter(entry => entry.result === key),
  }));
  const issues = groups.filter(group => group.key === "flagged" || group.key === "review").flatMap(group => group.items);
  const attention = issues.map(entry => {
    const same = issues.filter(item => normalize(item.title) === normalize(entry.title));
    if (same.length === 1) return entry;
    const peers = same.filter(item => item.result === entry.result);
    const suffix = peers.length > 1 ? " " + (peers.indexOf(entry) + 1) : "";
    return { ...entry, title: entry.title + " · " + RESULTS[entry.result].label + suffix };
  });
  const topics = Array.from(new Set(entries.map(entry => entry.category)), key => ({ key, label: CATEGORIES[key].label }));
  return { counts, groups, attention, topics, hasLabels: entries.some(entry => entry.original), total: entries.length };
}

type Summary = ReturnType<typeof summarizeFindings>;
type Group = Summary["groups"][number];
type ShowEvidence = (section: Evidence) => void;

function Outcome({ group, showEvidence, showLabels }: { group: Group; showEvidence: ShowEvidence; showLabels: boolean }) {
  return <details open data-report-section={`checks-${group.key}`} className={`${styles.group} ${styles[group.key]}`}>
    <summary className={styles.groupSummary}>
      <Icon name={group.icon} size={18} aria-hidden="true" />
      {group.label}
      <span className={styles.count}>{group.items.length}</span>
      <Icon className={styles.chevron} name="chevR" size={16} aria-hidden="true" />
    </summary>
    <ul className={styles.findings} aria-label={`${group.label} findings`}>
      {group.items.map(({ index, title, fact, note, next, category, topic, evidence, original }) =>
        <li key={index} data-finding-index={index} data-report-result={group.key} data-report-topic={category}
          className={styles.finding}>
          <span className={styles.mark} aria-hidden="true">
            <Icon name={group.key === "passed" ? "check" : topic.icon} size={15} stroke={2.2} />
          </span>
          <div className={styles.body}>
            <div className={styles.title}>
              <h4>{title}</h4>
              {evidence && <button type="button" data-evidence-target={evidence}
                aria-label={`View ${topic.label.toLowerCase()} for ${title}`} onClick={() => showEvidence(evidence)}>
                {group.key !== "passed" && topic.label}<Icon name="chevR" size={15} aria-hidden="true" />
              </button>}
            </div>
            {fact ? <p>{fact}</p> : <p className={styles.missing}>Middesk supplied no further detail.</p>}
            {note && <p>{note}</p>}
            {original && showLabels && <p className={styles.original} data-original-label="">{original}</p>}
            {next && <p className={styles.next} data-next-step=""><span>Next</span>{next}</p>}
          </div>
        </li>)}
    </ul>
  </details>;
}

export function MiddeskFindings({ groups, counts, total, hasLabels, showEvidence }: Summary & { showEvidence: ShowEvidence }) {
  const headingId = useId();
  const [showLabels, setShowLabels] = useState(false);
  const attention = counts.flagged + counts.review;
  const unresolved = groups.filter(group => group.key !== "passed");
  const passed = groups.find(group => group.key === "passed");
  return <section className={styles.report} aria-labelledby={headingId}>
    <header className={styles.header}>
      <h3 id={headingId}>Research findings</h3>
      <p>{!total ? "No results yet" : attention ? `${checks(attention)} ${attention === 1 ? "needs" : "need"} attention.`
        : counts.unassessed ? `No assessment for ${checks(counts.unassessed)}.` : "All returned checks passed."}</p>
      {hasLabels && <button type="button" className={styles.labels} aria-pressed={showLabels}
        onClick={() => setShowLabels(value => !value)}>
        <Icon name="layers" size={15} aria-hidden="true" />Middesk labels
      </button>}
    </header>
    {total ? <div className={styles.groups} data-split={Boolean(unresolved.length && passed)}>
      {unresolved.length > 0 && <div className={styles.unresolved}>
        {unresolved.map(group => <Outcome key={group.key} group={group} showEvidence={showEvidence} showLabels={showLabels} />)}
      </div>}
      {passed && <Outcome group={passed} showEvidence={showEvidence} showLabels={showLabels} />}
    </div> : <p className={styles.empty}>Findings will appear here when the provider returns evidence. An empty report does not indicate a passed check.</p>}
    <p className={styles.note}>Only returned checks are counted. Findings do not record a lending decision.</p>
  </section>;
}
