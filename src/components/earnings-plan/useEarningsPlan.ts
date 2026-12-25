"use client";

/**
 * A plan session for the screens: the working copy, what the API knows, and the
 * engine's figures for the working copy. The session itself (autosave, the
 * revision check, retries) is lib/earningsPlan/session; this subscribes to it,
 * recomputes the figures when the plan or the baseline changes, and keeps a tab
 * from closing over something that has not been saved.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { PlanTransport } from "@/lib/earningsPlan/api";
import { evaluate } from "@/lib/earningsPlan/math";
import { PlanSession } from "@/lib/earningsPlan/session";
import type { PlanResult, PlanBaseline } from "@/lib/earningsPlan/types";

export type { PlanBusy, PlanFacts, SaveStatus } from "@/lib/earningsPlan/session";

export type ScheduleDebt = { monthly: number | null; working: boolean };

/** Only the display baseline changes. The draft, source confirmations and saved versions stay intact. */
export function scheduleBaseline(source: PlanBaseline, debt: ScheduleDebt): PlanBaseline {
  const monthly = source.source?.currency && source.source.currency !== "USD" ? null : debt.monthly;
  return {
    ...source,
    debt_service_current_monthly: monthly,
    debt_service_current: monthly == null ? null : Math.round(monthly * 1200) / 100,
    // Saved terms and released cash belong to the filed schedule. Applying them
    // to a working schedule could count the payoff of an excluded debt twice.
    ...(debt.working && {
      debt_service_with_terms: null, debt_service_with_terms_monthly: null,
      released_monthly: null, loan_operating_annual: null, terms_label: null,
    }),
  };
}

export function useEarningsPlan(transport: PlanTransport, debt?: ScheduleDebt) {
  const session = useMemo(() => new PlanSession(transport), [transport]);
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const { body, facts: original } = state;
  const monthly = debt?.monthly, working = debt?.working;
  const facts = useMemo(() => original && transport.viewer === "staff" && working !== undefined
    ? { ...original, baseline: scheduleBaseline(original.baseline, { monthly: monthly ?? null, working }) }
    : original, [original, transport.viewer, monthly, working]);

  useEffect(() => {
    session.start();
    const warn = (event: BeforeUnloadEvent) => { if (session.unsaved) { event.preventDefault(); event.returnValue = ""; } };
    // A tab sent to the background is the last sure moment to save.
    const hidden = () => { if (document.visibilityState === "hidden" && session.unsaved) void session.flush().catch(() => undefined); };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      session.dispose();
    };
  }, [session]);

  // The API ignores confirmations given to other source figures; so does the page.
  const counted = useMemo(() => (body && facts?.sourceChanged ? { ...body, source: { ...body.source, confirmations: {} } } : body), [body, facts?.sourceChanged]);
  const baseline = facts?.baseline, questions = facts?.questions;
  const goal = facts?.goal?.status === "set" ? facts.goal.amount : null;
  const result: PlanResult | null = useMemo(
    () => (counted && baseline ? evaluate(counted, baseline, { goal, questions: questions ?? [] }) : null),
    [counted, baseline, goal, questions],
  );

  return {
    ...state, facts, result,
    edit: session.edit, flush: session.flush, reload: session.reload, saveVersion: session.saveVersion,
    resync: session.resync, review: session.review, setGoal: session.setGoal,
  };
}

export type EarningsPlanState = ReturnType<typeof useEarningsPlan>;
