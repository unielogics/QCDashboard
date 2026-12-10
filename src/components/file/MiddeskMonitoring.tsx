"use client";

import { Btn, CellChip, type ChipTone } from "@/components/ds";
import type { MiddeskFindingValue, MiddeskMonitoring as Monitoring, MiddeskMonitoringChange, MiddeskMonitoringCheck } from "@/lib/middeskSandbox";
import styles from "./MiddeskMonitoring.module.css";

type Props = {
  monitoring: Monitoring | null | undefined;
  lastRunAt: string | null;
  available: boolean;
  canPause: boolean;
  checkingNow: boolean;
  busy: boolean;
  selectedRunId: string | null;
  onSetEnabled: (enabled: boolean, runId: string) => void;
  onCheck: (runId: string) => void;
};

const timeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});

const checks: Record<MiddeskMonitoringCheck["status"], { label: string; tone: ChipTone }> = {
  baseline: { label: "Baseline", tone: "mut" },
  changed: { label: "Changes found", tone: "warn" },
  unchanged: { label: "No changes", tone: "ok" },
  failed: { label: "Check failed", tone: "bad" },
};

const signals: Record<string, { label: string; tone: ChipTone }> = {
  passed: { label: "Passed", tone: "ok" },
  needs_review: { label: "Needs review", tone: "warn" },
  failed: { label: "Flagged", tone: "bad" },
  pending: { label: "Pending", tone: "mut" },
  observed: { label: "Observed", tone: "mut" },
};

function ResearchTime({ value, empty }: { value: string | null | undefined; empty: string }) {
  const parsed = value ? Date.parse(value) : NaN;
  if (!value || !Number.isFinite(parsed)) return <span>{empty}</span>;
  return <time dateTime={value}>{timeFormat.format(parsed)} ET</time>;
}

function FindingValue({ value }: { value: MiddeskFindingValue | null }) {
  if (!value) return <span className={styles.muted}>No finding</span>;
  const signal = Object.prototype.hasOwnProperty.call(signals, value.status) ? signals[value.status] : signals.observed;
  return <><CellChip tone={signal.tone}>{signal.label}</CellChip>{value.detail ? <p>{value.detail}</p> : null}</>;
}

function Change({ change }: { change: MiddeskMonitoringChange }) {
  return <li className={styles.change}>
    <div className={styles.row}><strong>{change.label}</strong><CellChip tone={!change.before ? "acc" : !change.after ? "mut" : "pet"}>{!change.before ? "Added" : !change.after ? "Removed" : "Updated"}</CellChip></div>
    <dl className={styles.comparison}>
      <div><dt>Before</dt><dd><FindingValue value={change.before} /></dd></div>
      <div><dt>After</dt><dd><FindingValue value={change.after} /></dd></div>
    </dl>
  </li>;
}

function CheckEntry({ check, open }: { check: MiddeskMonitoringCheck; open: boolean }) {
  const status = checks[check.status];
  const trigger = check.status === "baseline" ? "Verification report" : check.trigger === "scheduled" ? "Scheduled" : "Manual";
  const information = <><ResearchTime value={check.checked_at} empty="Date unavailable" /><span className={styles.muted}>{trigger}</span><CellChip tone={status.tone}>{status.label}</CellChip></>;
  return <li className={styles.check}>{check.changes.length > 0 ? <details open={open}>
    <summary>{information}<span className={styles.count}>{check.changes.length} {check.changes.length === 1 ? "change" : "changes"}</span></summary>
    <ul className={styles.changes}>{check.changes.map(change => <Change key={change.key} change={change} />)}</ul>
  </details> : <div className={styles.checkLine}>{information}{check.status === "failed" ? <span className={styles.muted}>Middesk could not be checked. Previous results are available below.</span> : null}</div>}</li>;
}

export function MiddeskMonitoring({ monitoring, lastRunAt, available, canPause, checkingNow, busy, selectedRunId, onSetEnabled, onCheck }: Props) {
  const active = monitoring?.enabled === true;
  const configured = monitoring?.configured === true;
  const checking = checkingNow || monitoring?.check_in_progress === true;
  const disabled = !available || busy || checking;
  const canCheck = monitoring?.can_check !== false;
  const target = monitoring?.run_id;
  return <section className={styles.monitor} aria-label="Monthly monitoring">
    <header className={styles.row}>
      <div><h3>Monthly monitoring</h3><p>Monthly checks compare updates already available on the existing Middesk sandbox record.</p></div>
      <CellChip tone={active ? "ok" : configured ? "warn" : "mut"}>{active ? "Enabled" : configured ? "Paused" : "Off"}</CellChip>
    </header>
    <dl className={styles.metrics}>
      <div><dt>Last research run</dt><dd><ResearchTime value={lastRunAt ?? monitoring?.last_run_at} empty="No runs yet" /></dd></div>
      <div><dt>Last monitoring check</dt><dd><ResearchTime value={monitoring?.last_checked_at} empty="No checks yet" /></dd></div>
      <div><dt>Next scheduled check</dt><dd><ResearchTime value={active && available ? monitoring?.next_check_at : null} empty={active && !available ? "Sandbox unavailable" : !active && configured ? "Paused" : "Unscheduled"} /></dd></div>
    </dl>
    {monitoring?.last_successful_check_at && monitoring.last_successful_check_at !== monitoring.last_checked_at
      ? <p>Last successful check <ResearchTime value={monitoring.last_successful_check_at} empty="Date unavailable" /></p> : null}
    {target && lastRunAt && monitoring?.last_run_at !== lastRunAt ? <p>Monitoring follows the verification run from <ResearchTime value={monitoring?.last_run_at} empty="Date unavailable" />.</p> : null}
    {target ? <div className={styles.actions}>
      <Btn variant={active ? undefined : "pri"} disabled={active ? !canPause || busy || checking : disabled || !canCheck} onClick={() => onSetEnabled(!active, target)}>
        {active ? "Pause monthly monitoring" : configured ? "Resume monthly monitoring" : "Enable monthly monitoring"}
      </Btn>
      <Btn disabled={disabled || !canCheck} onClick={() => onCheck(target)}>Check now</Btn>
      {selectedRunId && selectedRunId !== target ? <Btn disabled={disabled} onClick={() => onSetEnabled(true, selectedRunId)}>Monitor selected report</Btn> : null}
    </div> : <p>{monitoring === undefined ? "Monthly monitoring is currently unavailable." : "Complete a sandbox verification to enable monthly monitoring."}</p>}
    {target && !canCheck ? <p role="status">The monitored report is awaiting confirmation. Choose a completed report to check for changes.</p> : null}
    {checking ? <p role="status">Checking the existing Middesk record…</p> : null}
    {monitoring?.checks.length ? <div>
      <h4>Monitoring history</h4>
      <ol className={styles.history}>{monitoring.checks.map((check, index) => <CheckEntry key={check.id} check={check} open={index === 0 && check.status === "changed"} />)}</ol>
    </div> : null}
  </section>;
}
