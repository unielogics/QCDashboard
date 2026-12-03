"use client";

// The coverage plan as the Financials tab opens on it: the loans on the debt
// schedule with a tick for each one the new loan pays off, and what those
// ticks do to the monthly payments, the payoff total and the coverage. The
// full plan (the new loan's terms, add-backs, overrides, the schedule) opens
// from the button.
//
// This card owns no state and works nothing out. The coverage card holds the
// plan and evaluates it; this draws what it is handed and reports the clicks.

import { useEffect, useRef, type ReactNode } from "react";
import { Btn, cx } from "@/components/ds";
import { PageActionMenu, type PageActionMenuItem } from "@/components/ds/PageActionMenu";
import { dayLabel, estimatedPayoffToday, finishLabel, repaidBasis, repaidLabel, repaidTone, standsOut, statedOnlyReason, statedShort, todayLine } from "@/lib/debtToday";
import { debtTypeLabel } from "@/lib/debtTypes";
import { money, multiple, type DebtOutlook, type Obligation } from "@/lib/financialCockpit";
import type { RefinanceSelectionTotals } from "@/lib/refinanceSelectionTotals";
import styles from "./FinancialsOverview.module.css";

export type CoveragePlanTag = { label: string; tone: "ok" | "warn" | "bad" | "mut" | "acc" | "outline" };

export type CoveragePlanCardProps = {
  obligations: Obligation[];
  /** The ids ticked for payoff, saved or not. */
  retire: string[];
  canEdit: boolean;
  dirty: boolean;
  busy: boolean;
  /** A plan is saved on the file. */
  hasPlan: boolean;
  totals: RefinanceSelectionTotals;
  /** The plan carries a new loan or a typed payment. Without one the cash freed is the payments that stop. */
  newLoanSet: boolean;
  /** The figures that depend on the new loan are being worked out, or could not be. What the ticks alone decide is shown at once. */
  waiting?: "calculating" | "unavailable" | null;
  coverage: { before: number | null; after: number | null; noDebtBefore: boolean; noDebtAfter: boolean; pending: boolean };
  /**
   * Set when earnings are zero or negative. A ratio then moves the wrong way as payments fall, so the card
   * compares the yearly amount the earnings fall short of the debt payments instead.
   */
  shortfall?: { before: number | null; after: number | null } | null;
  /**
   * Debt payments a month: as the file states them today, and the regular payments once the plan is in place.
   * The cash freed is the difference between the two, whatever the plan does to get there.
   */
  service: { before: number | null; after: number | null };
  /**
   * Set when recorded refinance terms fix how much of today's debt payments is left after the payoff. The
   * payments then follow that figure, not the ticks, and the card says so when the two are out of step.
   */
  fixed?: { monthly: number; label: string | null } | null;
  outlook?: DebtOutlook | null;
  /** Where the debt schedule itself stands (rows, requested, no debt). */
  scheduleTag?: CoveragePlanTag | null;
  error?: string | null;
  saved?: string | null;
  /** Why the plan cannot be saved as it stands. */
  blocker?: string | null;
  /** The way into the full plan, drawn as the card's primary action. */
  open: ReactNode;
  /** Other actions beside it (the loan terms). */
  actions?: ReactNode;
  /** Edit the source schedule through the table's Actions menu. */
  scheduleAction?: PageActionMenuItem;
  /** Open the drawer where the desk says which day each balance is from. */
  onBalanceDates?: () => void;
  /** What the desk can do while no loan is on file. */
  empty?: ReactNode;
  emptyText?: string | null;
  /** Said beside the buttons while ticks are unsaved. */
  unsavedHint?: string | null;
  onToggle: (id: string) => void;
  onPick: (ids: string[]) => void;
  onSave: () => void;
  /** Put the ticks back to what is saved. */
  onReset: () => void;
};

const perMonth = (value: number | null | undefined, sign: "" | "+" | "−" = "") =>
  value == null || !Number.isFinite(value) ? "—" : `${value === 0 ? "" : sign}${money(Math.abs(value))} / mo`;

/** How the card names a loan's type under its lender: "Advance · paid weekly", "Term loan". */
export function loanTypeWords(row: Obligation): string {
  const type = row.is_mca ? "Advance" : debtTypeLabel(row.category) || "Type not stated";
  return row.cadence && row.cadence !== "monthly" ? `${type} · paid ${row.cadence}` : type;
}

export function CoveragePlanCard(props: CoveragePlanCardProps) {
  const { obligations, retire, totals, coverage, service, canEdit, dirty, busy } = props;
  const editable = canEdit && !busy;
  // Bulk selection covers advances only; the other loan selections are independent.
  const advances = obligations.filter((row) => row.is_mca).map((row) => row.id);
  const allAdvancesPicked = advances.length > 0 && advances.every((id) => retire.includes(id));
  const someAdvancesPicked = advances.some((id) => retire.includes(id));
  const advanceCheckbox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (advanceCheckbox.current) advanceCheckbox.current.indeterminate = someAdvancesPicked && !allAdvancesPicked;
  }, [someAdvancesPicked, allAdvancesPicked]);
  const picked = totals.selectedCount;
  const tableActions: PageActionMenuItem[] = [
    ...(editable && picked > 0 ? [{ label: "Untick all", onSelect: () => props.onPick([]) }] : []),
    ...(props.scheduleAction ? [props.scheduleAction] : []),
    ...(props.onBalanceDates ? [{ label: "Balance dates", onSelect: props.onBalanceDates }] : []),
  ];
  const blocked = totals.needsReview || totals.monthlyUnknown > 0;
  const fixed = props.fixed ?? null;
  // What the ticked loans pay today, and what stops under the plan. They are the same unless recorded terms
  // fix the payments left after the payoff: then that figure decides, whatever is ticked.
  const ticked = totals.needsReview ? null : totals.monthlyRemoved;
  const stops = fixed && service.before != null ? Math.round((service.before - fixed.monthly) * 100) / 100 : ticked;
  const outOfStep = fixed != null && ticked != null && stops != null && Math.abs(ticked - stops) >= 1;
  const terms = fixed?.label || "the recorded terms";
  const added = props.newLoanSet ? totals.monthlyAdded : null;
  const waiting = props.waiting ? (props.waiting === "unavailable" ? "Not available" : "Calculating…") : null;
  const planService = coverage.pending || waiting ? null : service.after;
  // Cash freed is today's debt payments less the payments once the plan is in place. Measured from the file's own
  // figure, never from one the plan has already changed, so a recorded refinance does not read as money owed.
  // undefined = still being worked out; null = cannot be worked out.
  const freed: number | null | undefined = blocked ? null : waiting ? undefined : service.before == null || planService == null ? null : Math.round((service.before - planService) * 100) / 100;
  // What the two rows below do not explain (a monthly fee on the new loan, a debt-service figure the desk set).
  const other = freed == null || stops == null ? null : Math.round((stops - (added ?? 0) - freed) * 100) / 100;
  const payoffToday = estimatedPayoffToday(obligations, retire);
  const tag: CoveragePlanTag = dirty
    ? { label: "Unsaved changes", tone: "warn" }
    : props.hasPlan
      ? { label: "Plan saved", tone: "ok" }
      : { label: "No plan yet", tone: "mut" };
  const scale = Math.max(service.before ?? 0, service.after ?? 0) || 1;
  const share = (value: number | null) => (value == null || value <= 0 ? 0 : Math.max(2, Math.round((value / scale) * 100)));
  const coverageBefore = coverage.noDebtBefore ? "No debt" : multiple(coverage.before);
  const coverageAfter = coverage.pending ? "Needs review" : waiting ?? (coverage.noDebtAfter ? "No debt left" : multiple(coverage.after));
  const shortfall = props.shortfall ?? null;
  const since = dayLabel(props.outlook?.as_of_earliest);

  return (
    <section className={cx(styles.card, styles.coverage)} aria-label="Coverage plan">
      <div className={styles.planHead}>
        <div>
          <h2>Coverage plan</h2>
          <p>Tick the loans the new loan pays off. The payments that stop, the payoff total and the coverage follow your ticks.</p>
        </div>
        <div className={styles.cardActions}>
          {props.scheduleTag ? <span className={cx(styles.tag, styles[`tag_${props.scheduleTag.tone}`])}>{props.scheduleTag.label}</span> : null}
          <span className={cx(styles.tag, styles[`tag_${tag.tone}`])}>{tag.label}</span>
          {props.actions}
          {props.open}
        </div>
      </div>

      {obligations.length ? (
        <div className={styles.coverageBody}>
          <div className={styles.coverageLoans}>
            {tableActions.length ? <div className={styles.coverageTableActions} role="toolbar" aria-label="Debt schedule actions"><PageActionMenu label="Actions" showLabel items={tableActions} /></div> : null}
            <div className={styles.tableWrap} style={{ marginTop: 0 }}>
              <table className={cx(styles.table, styles.pick)} aria-label="Loans on the debt schedule">
                <thead>
                  <tr>
                    <th scope="col" className={styles.pickBox}>
                      <input ref={advanceCheckbox} type="checkbox" aria-label="Tick every advance" checked={allAdvancesPicked} disabled={!editable || advances.length === 0} title={advances.length ? "Select or clear all advances; other loan selections stay unchanged" : "No advances on this debt schedule"} onChange={(event) => props.onPick(event.target.checked ? [...new Set([...retire, ...advances])] : retire.filter((id) => !advances.includes(id)))} />
                    </th>
                    <th scope="col">Loan</th>
                    <th scope="col" className={styles.end}>Per month</th>
                    <th scope="col" className={styles.end}>Balance</th>
                    <th scope="col" className={styles.end}>Repaid</th>
                  </tr>
                </thead>
                <tbody>
                  {obligations.map((row) => {
                    const on = retire.includes(row.id);
                    const today = row.today ?? null;
                    const quoted = row.payoff != null && row.balance != null && Math.abs(row.payoff - row.balance) >= 1;
                    const stated = statedShort(today);
                    const moved = todayLine(today);
                    const reason = moved ? null : statedOnlyReason(today);
                    const flag = standsOut(today);
                    const finish = finishLabel(today);
                    const tone = repaidTone(today);
                    return (
                      <tr key={row.id} className={cx(on && styles.on, !row.in_debt_service && styles.muted)}>
                        <td className={styles.pickBox}>
                          <input type="checkbox" checked={on} disabled={!editable} aria-label={`Pay off ${row.lender}`} onChange={() => props.onToggle(row.id)} />
                        </td>
                        <td>
                          {row.lender}{" "}
                          <span className={styles.loanSub}>
                            {loanTypeWords(row)}
                            {row.in_debt_service ? "" : " · not in debt service"}
                            {row.payoff_requires_review ? " · payoff needs review" : ""}
                          </span>
                          {flag ? <> <span className={cx(styles.loanSub, today?.paid_off ? styles.tone_ok : styles.tone_warn)}>{flag}</span></> : null}
                        </td>
                        <td className={styles.end}>{row.monthly == null ? "—" : money(row.monthly)}</td>
                        <td className={styles.end}>
                          {row.balance == null ? "Unknown" : money(row.balance)}
                          {/* Each on its own line; the spaces keep them apart for a reader that ignores the layout. */}
                          {quoted ? <> <span className={cx(styles.loanSub, styles.oneLine)}>payoff {money(row.payoff)}</span></> : null}
                          {stated ? <> <span className={cx(styles.loanSub, styles.oneLine)}>{stated}</span></> : null}
                          {moved ? <> <span className={cx(styles.loanSub, styles.oneLine, today?.paid_off && styles.tone_ok)}>{moved}</span></> : null}
                          {reason ? <> <span className={cx(styles.loanSub, today?.status === "not_started" && styles.tone_warn)}>{reason}</span></> : null}
                        </td>
                        <td className={cx(styles.end, tone && styles[`tone_${tone}`])} title={repaidBasis(today)}>
                          {repaidLabel(today)}
                          {finish ? <> <span className={cx(styles.loanSub, styles.oneLine)}>{finish}</span></> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {props.outlook && props.outlook.tracked > 0 ? (
              <p className={styles.note} style={{ margin: 0 }}>
                {props.outlook.paid_since >= 1
                  ? `Balances are as stated${since ? ` (the oldest on ${since})` : ""}. After the payments since, they stand at about ${money(props.outlook.estimated_total)} today, ${money(props.outlook.paid_since)} lower.`
                  : "Balances are as stated. No payment has come due since."}
              </p>
            ) : null}
          </div>

          <div className={cx(styles.result, styles.num)} aria-label="What the plan does" role="group">
            <div className={styles.resultHead}>
              <span>{picked ? `${picked} ${picked === 1 ? "loan" : "loans"} paid off by the new loan` : "No loan ticked yet"}</span>
              <strong className={cx(styles.freed, freed != null && freed > 0 ? styles.tone_ok : freed != null && freed < 0 ? styles.tone_bad : freed === undefined ? styles.tone_mut : undefined)}>
                {freed === undefined ? waiting : freed == null ? (picked || props.newLoanSet ? "Needs details" : money(0)) : `${freed < 0 ? "−" : ""}${money(Math.abs(freed))}`}
              </strong>
              <span>{freed != null && freed < 0 ? "more to pay each month" : !props.newLoanSet && picked ? "cash freed each month, before the new loan's payment" : "cash freed each month"}</span>
            </div>
            <div className={styles.resultRows}>
              <div><span>Payments that stop</span><b>{totals.needsReview ? "Needs review" : perMonth(stops, "−")}{fixed && !totals.needsReview ? <small>set by {terms}</small> : null}</b></div>
              <div><span>New loan payment</span><b>{!props.newLoanSet ? "Not set yet" : waiting ?? perMonth(totals.monthlyAdded, "+")}</b></div>
              {other != null && Math.abs(other) >= 1 ? <div><span>Other monthly changes in the plan</span><b>{perMonth(other, other > 0 ? "+" : "−")}</b></div> : null}
              <div>
                <span>Payoff total</span>
                <b>
                  {totals.needsReview ? "Needs review" : totals.payoffTotal == null ? "Unknown" : money(totals.payoffTotal)}
                  {payoffToday != null && totals.payoffTotal != null && Math.abs(payoffToday - totals.payoffTotal) >= 1 ? <small>about {money(payoffToday)} today</small> : null}
                  {totals.payoffUnknown > 0 ? <small>{totals.payoffUnknown} payoff {totals.payoffUnknown === 1 ? "amount" : "amounts"} unknown</small> : null}
                </b>
              </div>
              {shortfall ? (
                <div>
                  <span>Short of covering debt, a year</span>
                  <b>
                    {shortfall.before == null ? "—" : money(shortfall.before)} → {coverage.pending ? "Needs review" : waiting ?? (shortfall.after == null ? "—" : money(shortfall.after))}
                    <small>Earnings are negative, so the ratio ({coverageBefore} today) is not a fair comparison.</small>
                  </b>
                </div>
              ) : (
                <div><span>Coverage (DSCR)</span><b>{coverageBefore} → {coverageAfter}</b></div>
              )}
            </div>
            <div className={styles.pairBars} aria-label="Debt payments a month, today and with the plan">
              <div className={styles.today}><span>Today</span><span><i style={{ width: `${share(service.before)}%` }} /></span><span>{service.before == null ? "—" : money(service.before)}</span></div>
              <div className={styles.planned}><span>Plan</span><span><i style={{ width: `${share(planService)}%` }} /></span><span>{planService == null ? "—" : money(planService)}</span></div>
            </div>
            {outOfStep ? (
              <p className={cx(styles.note, styles.tone_warn)}>
                The ticked loans pay {money(ticked)} a month today, but {terms} keep {money(fixed?.monthly)} a month of the old payments, which stops {money(stops)}. Change the remaining debt service in the loan terms to match the ticks.
              </p>
            ) : null}
            {totals.monthlyUnknown > 0 ? <p className={styles.note}>{totals.monthlyUnknown} ticked {totals.monthlyUnknown === 1 ? "loan has" : "loans have"} no monthly payment on file, so the cash freed cannot be worked out yet.</p> : null}
            {!props.newLoanSet && picked ? <p className={styles.note}>Set the new loan in the coverage plan to see what is left after its payment.</p> : null}
          </div>
        </div>
      ) : (
        <div className={styles.empty} style={{ marginTop: 0 }}>
          <span>{props.emptyText || "No loans on the debt schedule yet. Enter it, ask the borrower for it, or record that the business carries no debt."}</span>
          {props.empty}
        </div>
      )}

      {props.error ? <p className={cx(styles.note, styles.tone_bad)} style={{ margin: 0 }} role="alert">{props.error}</p> : null}
      {obligations.length && canEdit ? (
        <div className={styles.coverageFoot}>
          <Btn size="sm" variant={dirty ? "pri" : "default"} disabled={!dirty || busy || Boolean(props.blocker)} onClick={props.onSave}>{busy ? "Saving…" : "Save plan"}</Btn>
          {dirty ? <Btn size="sm" disabled={busy} onClick={props.onReset}>Discard changes</Btn> : null}
          <p className={styles.note} role="status">
            {props.blocker
              ? props.blocker
              : dirty
                ? props.unsavedHint || "Not saved yet. Saving makes the debt service, the offer and the package read this plan."
                : props.saved || "The new loan, add-backs and overrides are set in the full plan."}
          </p>
        </div>
      ) : null}
    </section>
  );
}
