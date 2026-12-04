"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { invalidateFundingOpportunityCaches } from "@/lib/fundingOpportunityCache";

// When each balance is from.
//
// A debt balance is carried forward from the day it was stated by the
// payments since. That day is the day the balance was saved unless someone
// knows better, and here the desk says so: one loan at a time, or every loan
// at once when the figures all came off the same statement. Where an uploaded
// schedule states the same balance, its own date is offered.
//
// Only the day changes. The balances, the working draft and the saved
// schedule are left as they are.

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Input, Loading, StatusLine, WarnLine } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { errorMessage } from "@/components/marketplace/shared";
import { useAuthedApi } from "@/hooks/useApi";
import { allOn, changedDates, dateProblem, loanNames, sourceWords, startBound, startsInFuture, suggestionWords, withSuggestions, type BalanceDateDraft, type BalanceDates } from "@/lib/balanceDates";
import { dayLabel } from "@/lib/debtToday";
import { money, type FinancialCockpit } from "@/lib/financialCockpit";
import styles from "./BalanceDatesDrawer.module.css";

export function BalanceDatesDrawer({ open, profileId, loanWords, onClose, onSaved }: {
  open: boolean;
  profileId: string;
  /** How the screen this was opened from names each loan's type, by debt row id, so one loan reads the same on both. */
  loanWords?: Record<string, string>;
  onClose: () => void;
  /** The days were saved and the file's figures were read again. */
  onSaved?: () => void | Promise<unknown>;
}) {
  const api = useAuthedApi();
  const queryClient = useQueryClient();
  const path = `/application-profiles/${encodeURIComponent(profileId)}/debt-schedule/balance-dates`;
  const dates = useQuery({
    queryKey: ["debt-balance-dates", profileId],
    queryFn: () => api<BalanceDates>(path),
    enabled: open,
    staleTime: 0,
    retry: false,
  });
  const [draft, setDraft] = useState<BalanceDateDraft>({});
  const [everyLoan, setEveryLoan] = useState("");
  /** The loans (by row id) "apply to every loan" left alone because they started after the day. */
  const [leftAlone, setLeftAlone] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: (body: { dates: Array<{ row_id: string; balance_as_of: string }> }) => api<FinancialCockpit>(path, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: async (cockpit) => {
      queryClient.setQueriesData({ queryKey: ["financial-cockpit", profileId] }, cockpit);
      invalidateFundingOpportunityCaches(queryClient, profileId);
      void queryClient.invalidateQueries({ queryKey: ["debt-balance-dates", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["desk-debt-paydowns"] });
      await onSaved?.();
      onClose();
    },
  });
  // A drawer opened again starts from what is on file, not from days typed and abandoned.
  useEffect(() => { if (open) { setDraft({}); setEveryLoan(""); setLeftAlone([]); save.reset(); } // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [open, profileId]);

  const data = dates.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const bounds = data ? { today: data.today.slice(0, 10), earliest: data.earliest.slice(0, 10) } : null;
  const valueOf = (id: string, current: string | null) => draft[id] ?? (current ? current.slice(0, 10) : "");
  const problems = bounds ? Object.fromEntries(rows.filter((row) => draft[row.id] != null).map((row) => [row.id, dateProblem(row, draft[row.id], bounds)])) : {};
  const changes = changedDates(rows.map((row) => ({ ...row, balance_as_of: row.balance_as_of ? row.balance_as_of.slice(0, 10) : null })), draft);
  const blocked = Object.values(problems).some(Boolean);
  const suggested = rows.filter((row) => row.suggestion && valueOf(row.id, row.balance_as_of) !== row.suggestion.day.slice(0, 10));
  const everyLoanProblem = everyLoan && bounds ? dateProblem({ originated_on: null }, everyLoan, bounds) : null;
  const names = useMemo(() => loanNames(rows), [rows]);
  const left = rows.filter((row) => leftAlone.includes(row.id)).map((row) => names[row.id]);

  return (
    <Drawer
      open={open}
      onClose={() => { if (!save.isPending) onClose(); }}
      title="When each balance is from"
      sub="Each balance is carried forward from this day by the payments since. Change it when a figure is older than the day it was saved, such as one read off last month's statement."
      width="lg"
      closeOnBackdrop={false}
      footer={
        <div className={styles.footer}>
          <span className="sub" role="status">
            {save.isPending ? "Saving…" : changes.length ? `${changes.length} ${changes.length === 1 ? "day" : "days"} changed. The balances themselves stay as they are.` : "Nothing changed yet."}
          </span>
          <Btn onClick={onClose} disabled={save.isPending}>Cancel</Btn>
          <Btn variant="pri" disabled={!changes.length || blocked || save.isPending} onClick={() => save.mutate({ dates: changes })}>Save dates</Btn>
        </div>
      }
    >
      {dates.isLoading ? <Loading>Reading the debt schedule…</Loading> : null}
      {dates.isError ? (
        <WarnLine>
          The balances could not be read.{" "}
          <ActionIcon icon="refresh" label={"Try again"} type="button" className="linky" onClick={() => void dates.refetch()} />
        </WarnLine>
      ) : null}
      {save.isError ? <StatusLine tone="bad">{errorMessage(save.error, "The dates could not be saved.")}</StatusLine> : null}
      {data && !rows.length ? <p className="sub">No loan on the debt schedule has a balance yet.</p> : null}
      {data && rows.length ? (
        <>
          <div className={styles.everyLoan}>
            <label htmlFor="balance-date-every-loan">Every balance is from</label>
            <Input id="balance-date-every-loan" type="date" min={bounds?.earliest} max={bounds?.today} value={everyLoan} onChange={(event) => { setEveryLoan(event.target.value); setLeftAlone([]); }} />
            <Btn size="sm" disabled={!everyLoan || Boolean(everyLoanProblem) || !bounds} onClick={() => { if (!bounds) return; const applied = allOn(rows, everyLoan, bounds, draft); setDraft(applied.draft); setLeftAlone(applied.skipped.map((row) => row.id)); }}>Apply to every loan</Btn>
            {suggested.length > 1 ? <Btn size="sm" onClick={() => setDraft((current) => withSuggestions(rows, current))}>Use the uploaded schedule&apos;s dates ({suggested.length})</Btn> : null}
            {everyLoanProblem ? <span className={styles.problem}>{everyLoanProblem}</span> : null}
            {left.length ? <span className={styles.leftAlone} role="status">{left.join(", ")} started after that day, so {left.length === 1 ? "its date was" : "their dates were"} left as {left.length === 1 ? "it was" : "they were"}.</span> : null}
          </div>
          <div className="tbl-wrap">
            <table className={`tbl ${styles.table}`} aria-label="The day each balance is from">
              <thead>
                <tr>
                  <th scope="col">Loan</th>
                  <th scope="col" className="r">Balance</th>
                  <th scope="col">From</th>
                  <th scope="col">Where the day came from</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const value = valueOf(row.id, row.balance_as_of);
                  const problem = problems[row.id];
                  const offered = row.suggestion && value !== row.suggestion.day.slice(0, 10) ? row.suggestion : null;
                  const touched = draft[row.id] != null && draft[row.id] !== (row.balance_as_of ? row.balance_as_of.slice(0, 10) : "");
                  const type = loanWords?.[row.id] || row.debt_type_label;
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.lender}</strong>
                        {type ? <small className="sub">{type}</small> : null}
                        {row.originated_on ? <small className="sub">Started {dayLabel(row.originated_on)}</small> : null}
                        {bounds && startsInFuture(row, bounds.today) ? <small className={styles.caution}>That start date has not come yet. Correct it on the debt schedule.</small> : null}
                      </td>
                      <td className="r num">{money(row.balance)}</td>
                      <td>
                        <Input
                          type="date"
                          aria-label={`The day the ${names[row.id]} balance is from`}
                          aria-invalid={problem ? true : undefined}
                          min={(bounds && startBound(row, bounds.today)) || bounds?.earliest}
                          max={bounds?.today}
                          value={value}
                          onChange={(event) => { setDraft((current) => ({ ...current, [row.id]: event.target.value })); setLeftAlone((current) => current.filter((id) => id !== row.id)); }}
                        />
                        {problem ? <small className={styles.problem} role="alert">{problem}</small> : null}
                      </td>
                      <td>
                        <span>{touched ? "Changed here, not saved yet" : sourceWords(row)}</span>
                        {offered ? (
                          <small className={styles.suggestion}>
                            {suggestionWords(offered)}{" "}
                            <button type="button" className="linky" onClick={() => setDraft((current) => ({ ...current, [row.id]: offered.day.slice(0, 10) }))}>Use {dayLabel(offered.day)}</button>
                          </small>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </Drawer>
  );
}
