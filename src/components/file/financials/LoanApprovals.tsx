"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/financialCockpit";
import type { FinancingProjection } from "@/lib/financingProjection";
import { LoanHistory } from "./LoanHistory";
import { Btn, CellChip, Input, Select, Textarea, cx } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import type { FinancingDecisionWrite, FinancingPlan, FinancingRecord, LoanDecision } from "@/lib/financingPlan";
import { letter as loanLetter, loanName } from "@/lib/financingModel";
import { decisionSteps, decisionStepLabel, initialDecision, nextDecisionLabel, openConditions, reviewDecision, type DecisionStep } from "@/lib/loanApprovals";
import card from "./FinancialsOverview.module.css";
import styles from "./LoanApprovals.module.css";

type Props = {
  plan: FinancingPlan;
  record: FinancingRecord;
  selectedId: string;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  dirty: boolean;
  canEdit: boolean;
  canApprove: boolean;
  onSave: (updates: FinancingDecisionWrite[]) => Promise<void>;
  onOpenTerms: () => void;
  fit: Record<string, string>;
  projection: FinancingProjection;
};

type Draft = { decision: LoanDecision; version: number; source: string; condition: string };
type Review = { revision: number; ids: string[]; step: DecisionStep | "next" | "details" };

function Status({ value, pending = "Pending" }: { value: string; pending?: string }) {
  const tone = value === "pending" ? "mut" : ["declined", "lost"].includes(value) ? "bad"
    : ["approved", "accepted", "funded"].includes(value) ? "ok" : ["conditional", "exception"].includes(value) ? "warn" : "acc";
  const label = value === "pending" ? pending : value === "prequalified" ? "Pre-qualified"
    : value === "exception" ? "Exception" : value[0].toUpperCase() + value.slice(1);
  return <CellChip tone={tone}>{label}</CellChip>;
}

export function LoanApprovals(props: Props) {
  return <Tracker key={props.record.profile_id} {...props} />;
}

function Tracker({ plan, record, selectedId, onSelect, onEdit, dirty, canEdit, canApprove, onSave, onOpenTerms, fit, projection }: Props) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  const [selection, setSelection] = useState<{ revision: number; ids: string[] } | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const details = useRef<HTMLDivElement>(null);
  const rows = plan.loans.map((loan, index) => {
    const id = loan.id;
    const version = record.versions[id];
    const saved = record.decisions[id] ?? initialDecision;
    const draft = drafts[id];
    const source = JSON.stringify(saved);
    const stale = draft && (draft.source !== source || draft.version !== version);
    const decision = stale ? saved : draft?.decision ?? saved;
    const locked = dirty || !canEdit || !version || saved.closing === "funded" || stale;
    const letter = loanLetter(index);
    return {
      id, loan, version, letter, label: loanName(plan, loan), saved, source,
      draft, stale, decision, locked, steps: locked || !canApprove ? [] : decisionSteps(decision, loan.included),
    };
  });
  type Row = typeof rows[number];
  const active = rows.find(row => row.id === selectedId) ?? rows[0];
  const available = rows.filter(row => row.steps.length > 0);
  const checked = available.filter(row => selection?.revision === record.revision && selection.ids.includes(row.id));
  const included = rows.filter(row => row.loan.included);
  const selectRows = (ids: string[]) => setSelection({ revision: record.revision, ids });
  const edit = (row: Row, patch: Partial<LoanDecision>, condition = row.draft?.condition ?? "") => {
    if (row.locked || busy) return;
    setMessage("");
    const draft = { decision: { ...row.decision, ...patch }, source: row.source, version: row.version, condition };
    setDrafts(prev => ({ ...prev, [row.id]: draft }));
  };
  const discard = (ids: string[]) => setDrafts(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => !ids.includes(key))));
  function inspect(row: Row) {
    onSelect(row.id);
    requestAnimationFrame(() => {
      details.current?.focus({ preventScroll: true });
      details.current?.scrollIntoView({ block: "nearest" });
    });
  }
  function begin(targets: Row[], step: Review["step"]) {
    if (!targets.length || busy) return;
    setFailure("");
    setMessage("");
    setReview({ ids: targets.map(row => row.id), revision: record.revision, step });
  }
  function actions(targets: Row[]) {
    return (targets[0]?.steps ?? []).filter(step => targets.every(row => row.steps.includes(step))).map(step => ({
      label: decisionStepLabel(step), group: "Record an outcome", onSelect: () => begin(targets, step),
      tone: step.endsWith("Declined") || step === "lost" ? "danger" as const : "default" as const,
    }));
  }

  const pending = rows.filter(row => review?.ids.includes(row.id)).map(row => {
    const result = reviewDecision(record, row.id, row.decision, review!.step);
    const issue = row.locked || (review!.step !== "details" && !canApprove) ? "Review the current saved terms first."
      : row.draft?.condition.trim() ? "Add or clear the unfinished condition." : result.issue;
    return { row, ...result, issue };
  });
  const changed = review && (review.revision !== record.revision || review.ids.length !== pending.length || dirty);
  const blocked = !review || changed || !pending.length || pending.some(entry => entry.issue || !entry.update);
  async function confirm() {
    if (blocked || saving.current) return;
    saving.current = true;
    setBusy(true);
    setFailure("");
    try {
      await onSave(pending.map(entry => entry.update!));
      discard(review!.ids);
      setMessage(`Saved ${pending.map(entry => entry.row.label).join(", ")}.`);
      setSelection(null);
      setReview(null);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Could not record these changes. Review the saved plan and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (!active) return null;
  const current = active.decision;
  const pricing = projection.loans[active.id];
  const milestones = [
    ["Loan approvals", included.filter(r => r.saved.lender === "approved").length + " approved by lender"],
    ["Client decision", included.filter(r => r.saved.client === "accepted").length + " accepted"],
    ["Closing", included.filter(r => r.saved.closing === "scheduled").length + " scheduled · " + included.filter(r => r.saved.closing === "funded").length + " funded"],
    ["Marketplace", "Optional investor listing"],
  ];
  return <div className={card.overview}>
    <section className={cx(card.card, styles.section)} aria-label="Decision and closing">
      <div className={card.planHead}>
        <div>
          <h2>Decision and closing</h2>
          <p>Track decisions on each saved terms version. New terms restart the review for that loan.</p>
        </div>
        <Btn size="sm" onClick={onOpenTerms}>Open file terms and closing</Btn>
      </div>
      <ol className={styles.milestones} aria-label="Decision steps">
        {milestones.map(([title, text], index) => <li key={title}><span>{index + 1}</span><div><strong>{title}</strong><small>{text}</small></div></li>)}
      </ol>
    </section>
    <section className={cx(card.card, styles.section)} aria-label="Loan approvals">
      <div className={card.cardHead}>
        <div><h3>Loan approvals</h3><p>Select loans to record their next steps together, or right-click a row for individual actions.</p></div>
        <div className={card.cardActions}>
          {checked.length > 0 && <span className={styles.meta}>{checked.length} selected</span>}
          <Btn size="sm" variant="pri" disabled={!checked.length || busy} onClick={() => begin(checked, "next")}>Record next step</Btn>
          <PageActionMenu label="Record a specific step" disabled={!checked.length || busy}
            items={actions(checked).length ? actions(checked) : [{ label: "No common step", disabled: true, onSelect: () => undefined }]} />
          <ActionIcon icon="x" label="Clear the selection" disabled={!checked.length || busy} onClick={() => selectRows([])} />
        </div>
      </div>
      {dirty && <div role="status" className={styles.warning}>Save or discard plan changes to record decisions. Statuses below belong to the last saved terms.</div>}
      {message && <div role="status" className={card.tone_ok}>{message}</div>}
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="Loan approvals">
          <thead><tr>
            <th scope="col"><input type="checkbox" aria-label="Select all loans" disabled={!available.length || busy}
              ref={element => { if (element) element.indeterminate = checked.length > 0 && checked.length < available.length; }}
              checked={checked.length > 0 && checked.length === available.length} onChange={event => selectRows(event.target.checked ? available.map(row => row.id) : [])} /></th>
            {["Loan", "Program fit", "Desk", "Lender", "Client", "Closing", "Next step", "More"].map(title => <th key={title} scope="col">{title}</th>)}
          </tr></thead>
          <tbody>{rows.map(row => {
            const { id, saved, loan } = row;
            const count = saved.conditions.length;
            return <tr key={id} className={active.id === id ? styles.selected : undefined}
              onContextMenu={event => {
                const trigger = event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
                if (!trigger || trigger.disabled) return;
                event.preventDefault();
                trigger.click();
              }}>
              <td><input type="checkbox" aria-label={`Select loan ${row.letter}`} checked={checked.includes(row)} disabled={!row.steps.length || busy}
                onChange={event => selectRows(event.target.checked ? [...checked.map(r => r.id), id] : checked.filter(r => r.id !== id).map(r => r.id))} /></td>
              <th scope="row">
                <button type="button" aria-pressed={active.id === id} className={styles.name} onClick={() => inspect(row)}>{row.label}</button>
                <small>{loan.funder || "Private terms"} · {row.version ? `terms v${row.version}` : "draft"}</small>
                <small>{loan.included ? `In plan · month ${loan.start_month}` : "Alternative"}</small>
                {row.draft && <small className={card.tone_warn}>{row.stale ? "Review changes" : "Unsaved details"}</small>}
              </th>
              <td data-label="Program fit">{fit[id] || "No criteria"}</td>
              <td data-label="Desk"><Status value={saved.desk} pending="Not started" /></td>
              <td data-label="Lender"><Status value={saved.lender} />{count > 0 && <small>{count - openConditions(saved)} of {count} cleared</small>}</td>
              <td data-label="Client"><Status value={saved.client} pending="Not sent" /></td>
              <td data-label="Closing"><Status value={saved.closing} pending="Not set" />{saved.closing_date && <small>{saved.closing_date}</small>}</td>
              <td data-label="Next step">{!row.version ? "Save the plan" : nextDecisionLabel(saved, loan.included)}</td>
              <td>
                <PageActionMenu disabled={busy} label={`Actions for loan ${row.letter}`} items={[
                  { label: "Review conditions and decisions", onSelect: () => inspect(row) },
                  { label: "Review loan terms", onSelect: () => onEdit(id) },
                  ...actions([row]),
                ]} />
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className={styles.meta}>Record events that already happened. The tracker sends no offers, creates no authorizations and moves no funds.</p>
    </section>

    <div ref={details} tabIndex={-1} className={styles.details}>
      {active.stale && <div role="alert" className={styles.warning}>
        This loan changed since you started editing. Discard your older edits to use the latest saved decision.
        <Btn size="sm" onClick={() => discard([active.id])}>Discard older edits</Btn>
      </div>}
      <div className={card.three}>
        <section className={cx(card.card, styles.section)} aria-label="Lender conditions">
          <div className={card.cardHead}>
            <h3>Loan {active.label} · lender conditions</h3>
            <CellChip tone={openConditions(current) ? "warn" : "mut"}>{current.conditions.length - openConditions(current)} of {current.conditions.length} cleared</CellChip>
          </div>
          <fieldset className={styles.fields} disabled={active.locked || busy}>
            {current.conditions.map((condition, index) => <div key={index} className={styles.condition}>
              <label><input type="checkbox" checked={condition.cleared} onChange={event => edit(active, {
                conditions: current.conditions.map((item, at) => at === index ? { ...item, cleared: event.target.checked } : item),
              })} />{condition.label}</label>
              <ActionIcon icon="trash" label={`Remove condition ${index + 1}`} onClick={() => edit(active, { conditions: current.conditions.filter((_, at) => at !== index) })} />
            </div>)}
            {!current.conditions.length && <p className={styles.meta}>No conditions recorded.</p>}
            <form className={styles.add} onSubmit={event => {
              event.preventDefault();
              const label = active.draft?.condition.trim();
              if (label && current.conditions.length < 100) edit(active, { conditions: [...current.conditions, { label, cleared: false }] }, "");
            }}>
              <Input aria-label="Add a condition" maxLength={600} value={active.stale ? "" : active.draft?.condition ?? ""} placeholder="From the decision letter"
                onChange={event => edit(active, {}, event.target.value)} />
              <Btn type="submit" size="sm" disabled={!active.draft?.condition.trim() || current.conditions.length >= 100}>Add</Btn>
            </form>
            <label className={styles.field}>Decision notes
              <Textarea rows={3} maxLength={2000} placeholder="Source, date and decision details" value={current.note} onChange={event => edit(active, { note: event.target.value })} />
            </label>
          </fieldset>
        </section>
        <section className={cx(card.card, styles.section)} aria-label="Client">
          <div className={card.cardHead}><h3>Loan {active.label} · client</h3><Status value={current.client} pending="Not sent" /></div>
          <fieldset className={styles.fields} disabled={active.locked || busy}>
            <label className={styles.check}><input type="checkbox" checked={current.processing_offer} onChange={event => edit(active, { processing_offer: event.target.checked })} />Processing offer included</label>
            <label className={styles.field}>How the client answered
              <Select value={current.response_basis} onChange={event => edit(active, { response_basis: event.target.value as LoanDecision["response_basis"] })}>
                <option value="signed">Signed paperwork</option>
                <option value="external">Told us outside the system</option>
                <option value="partner">Relayed by partner</option>
              </Select>
            </label>
          </fieldset>
          <p className={styles.meta}>Use the loan’s actions to record a delivery or answer. Check the terms version against the client’s paperwork.</p>
        </section>
        <section className={cx(card.card, styles.section)} aria-label="Closing">
          <div className={card.cardHead}><h3>Loan {active.label} · closing</h3><Status value={current.closing} pending="Not set" /></div>
          <div className={card.termsFacts}>
            <div>Conditions open <strong>{openConditions(current)}</strong></div>
            <div>Payoffs and takeout <strong>{money(pricing.payoffs == null || pricing.takeout == null ? null : pricing.payoffs + pricing.takeout)}</strong></div>
            <div>Origination and costs <strong>{money(pricing.fee == null ? null : pricing.fee + active.loan.closing_costs, 2)}</strong></div>
          </div>
          <fieldset className={styles.fields} disabled={active.locked || busy}>
            <label className={styles.field}>Closing date
              <Input type="date" value={current.closing_date ?? ""} onChange={event => edit(active, { closing_date: event.target.value || null })} />
            </label>
            <label className={styles.field}>Consulting fee, $
              <Input type="number" min="0" max="10000000000" step="0.01" value={Number.isFinite(current.consulting_fee) ? current.consulting_fee : ""}
                onChange={event => edit(active, { consulting_fee: event.target.valueAsNumber })} />
            </label>
            <label className={styles.check}><input type="checkbox" checked={current.ach_authorized} onChange={event => edit(active, { ach_authorized: event.target.checked })} />ACH fee authorization on file</label>
          </fieldset>
          <div className={card.cardActions}><Btn size="sm" onClick={() => onEdit(active.id)}>Review loan terms</Btn></div>
        </section>
      </div>
      <div className={styles.footer}>
        <span className={styles.meta}>{active.label} · {active.version ? `terms v${active.version}` : "draft"} · {nextDecisionLabel(current, active.loan.included)}</span>
        <div className={card.cardActions}>
          {active.draft && <Btn size="sm" disabled={busy} onClick={() => discard([active.id])}>Discard details</Btn>}
          <Btn size="sm" disabled={!active.draft || active.locked || busy} onClick={() => begin([active], "details")}>Save loan details</Btn>
          {active.steps.length > 0 && <PageActionMenu label="Record decision" showLabel disabled={busy} items={actions([active])} />}
        </div>
      </div>
    </div>

    <LoanHistory key={active.id} record={record} loanId={active.id} label={active.label} />
    <Drawer open={Boolean(review)} title="Review loan records" width="md" sub="These entries update the internal tracker only."
      onClose={() => { if (!saving.current) setReview(null); }}
      footer={<div className={card.cardActions}><Btn disabled={busy} onClick={() => setReview(null)}>Cancel</Btn>
        <Btn variant="pri" disabled={Boolean(blocked) || busy} onClick={() => void confirm()}>{busy ? "Saving…" : "Save records"}</Btn></div>}>
      <div className={styles.details}>
        {changed ? <p role="alert">The plan changed. Close this review and select the saved loans again.</p> : pending.map(({ row, issue, label, update }) =>
          <section key={row.id} className={cx(card.card, styles.section)}>
            <div className={card.cardHead}><h3>{row.label}</h3><CellChip tone="acc">Terms v{row.version}</CellChip></div>
            <strong>{label}</strong>
            {update && <>
              {["scheduled", "funded"].includes(update.decision.closing) && <label className={styles.field}>Closing date
                <Input type="date" disabled={busy} value={row.decision.closing_date ?? ""} onChange={event => edit(row, { closing_date: event.target.value || null })} />
              </label>}
              {update.decision.closing === "funded" && <p className={styles.warning}>This locks the saved loan and its funding record.</p>}
              <label className={styles.field}>Decision notes
                <Textarea rows={2} maxLength={2000} disabled={busy} value={row.decision.note} onChange={event => edit(row, { note: event.target.value })} />
              </label>
              {row.draft && <small>Includes your unsaved details for this loan.</small>}
            </>}
            {issue && <div role="alert" className={styles.warning}>{issue}</div>}
          </section>)}
        {failure && <div role="alert" className={card.tone_bad}>{failure}</div>}
      </div>
    </Drawer>
  </div>;
}
