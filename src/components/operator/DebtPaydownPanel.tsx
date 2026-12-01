"use client";

// Files whose debts have paid down enough to be worth another look.
//
// A debt schedule states each balance on one day and the balances fall every
// day after. Once a week the backend carries every file's debts forward from
// the day each balance was stated (services/debt_outlook.py) and this panel
// lists the files that stand out: an advance past halfway, a debt that should
// be paid off by now, a debt about to finish, or balances well down. Closed
// and lost files are listed too, because a file turned away for too much debt
// is the one worth finding again.
//
// The figures are estimates from the schedule's own payments. Nothing on a
// file is changed by this list; "Update now" only repeats the arithmetic.
//
// The day a file begins to stand out the desk gets a notice and the file gets
// a line on its timeline. For a week after, the file is marked new here and
// comes first, so the notice and the list say the same thing.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, CellChip, Empty, Loading, Panel, WarnLine, type ChipTone } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { useHoldInView } from "@/hooks/useHoldInView";
import { dayLabel } from "@/lib/debtToday";
import { money, type DebtOutlookSignal } from "@/lib/financialCockpit";
import { fileHref } from "@/lib/fileRoutes";
import { fileWorkspaceHref } from "@/lib/fileWorkspace";

export type DebtPaydownFile = {
  profile_id: string;
  intake_id: string;
  business_name: string | null;
  full_name: string | null;
  variant: string | null;
  workspace_state: "active" | "closed" | "archived";
  workspace_state_reason: string | null;
  status: "ready" | "soon" | "watch" | "unknown";
  ready_since: string | null;
  /** Began to stand out within the last week. The backend decides, and lists these first. */
  is_new?: boolean;
  computed_on: string | null;
  debts: number;
  tracked: number;
  as_of_earliest: string | null;
  stated_total: number | null;
  estimated_total: number | null;
  paid_since: number | null;
  monthly_stated: number | null;
  monthly_freed: number | null;
  headline: string | null;
  signals: DebtOutlookSignal[];
};

export type DebtPaydownList = {
  computed_at: string | null;
  ready: number;
  soon: number;
  /** How many of the files began to stand out within the last week. */
  new?: number;
  thresholds: { advance_paid_pct: number; balance_down_pct: number; payoff_soon_days: number };
  files: DebtPaydownFile[];
};

const QUERY_KEY = ["desk-debt-paydowns"] as const;
const SHOWN = 6;

export function statusChip(file: Pick<DebtPaydownFile, "status">): { label: string; tone: ChipTone } {
  return file.status === "ready" ? { label: "Worth another look", tone: "ok" } : { label: "A debt is about to finish", tone: "acc" };
}

/** "Stated $180,000 · about $131,400 today" for one file. */
export function totalsLine(file: Pick<DebtPaydownFile, "stated_total" | "estimated_total" | "as_of_earliest">): string {
  if (file.stated_total == null) return "";
  const since = dayLabel(file.as_of_earliest);
  const stated = `Stated ${money(file.stated_total)}${since ? ` (from ${since})` : ""}`;
  return file.estimated_total == null || Math.abs(file.stated_total - file.estimated_total) < 1 ? stated : `${stated} · about ${money(file.estimated_total)} today`;
}

export function updatedLine(list: Pick<DebtPaydownList, "computed_at" | "new"> | undefined): string {
  const at = list?.computed_at ? new Date(list.computed_at) : null;
  const fresh = list?.new ? ` ${list.new} new this week.` : "";
  if (!at || Number.isNaN(at.getTime())) return `Worked out once a week from each file's debt schedule.${fresh}`;
  return `Worked out once a week from each file's debt schedule. Last on ${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}.${fresh}`;
}

export function DebtPaydownPanel({ id }: { id?: string }) {
  const api = useAuthedApi();
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api<DebtPaydownList>("/operator-files/debt-paydowns"),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const refresh = useMutation({
    mutationFn: () => api<DebtPaydownList>("/operator-files/debt-paydowns/refresh", { method: "POST" }),
    onSuccess: (next) => queryClient.setQueryData(QUERY_KEY, next),
  });
  const files = list.data?.files ?? [];
  const shown = all ? files : files.slice(0, SHOWN);
  const limits = list.data?.thresholds;
  // A notice about several files at once leads here by the panel's own anchor. The browser
  // looks for the anchor before the desk has drawn, and the desk above this panel keeps growing
  // as it loads, so the panel is held in view until the page settles or the person takes over.
  const [linked, setLinked] = useState(false);
  useEffect(() => { setLinked(Boolean(id) && window.location.hash === `#${id}`); }, [id]);
  useHoldInView(id, linked);

  return (
    <Panel
      id={id}
      title="Paydowns worth another look"
      sub={updatedLine(list.data)}
      actions={<Btn size="sm" disabled={refresh.isPending || list.isLoading} onClick={() => refresh.mutate()}>{refresh.isPending ? "Updating…" : "Update now"}</Btn>}
    >
      {list.isLoading ? <Loading>Reading the debt schedules…</Loading> : null}
      {list.isError ? (
        <WarnLine>
          The list could not be loaded.{" "}
          <button type="button" className="linky" onClick={() => void list.refetch()}>Try again</button>
        </WarnLine>
      ) : null}
      {refresh.isError ? <WarnLine>The update did not finish. The list shows the last weekly reading.</WarnLine> : null}
      {!list.isLoading && !list.isError && files.length === 0 ? (
        <Empty icon="trend" title="No file stands out yet">
          A file appears here when an advance is {limits ? `${Math.round(limits.advance_paid_pct)}%` : "half"} repaid, a debt should be paid off by now or finishes within {limits?.payoff_soon_days ?? 60} days, or its balances are down {limits ? `${Math.round(limits.balance_down_pct)}%` : "a fifth"} since they were stated.
        </Empty>
      ) : null}
      {shown.map((file) => {
        const chip = statusChip(file);
        const name = file.business_name || file.full_name || "File";
        const since = file.status === "ready" ? dayLabel(file.ready_since) : "";
        return (
          <div key={file.profile_id} className="paydown-row">
            <div className="paydown-row-main">
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Link href={fileHref(file.intake_id)} className="linky" style={{ fontWeight: 800 }}>{name}</Link>
                <CellChip tone={chip.tone}>{chip.label}</CellChip>
                {file.is_new ? <CellChip tone="acc">New this week</CellChip> : null}
                {file.workspace_state === "closed" ? <CellChip tone="mut">Closed file</CellChip> : null}
              </div>
              {file.headline ? <span>{file.headline}</span> : null}
              <span className="sub num">
                {totalsLine(file)}
                {file.monthly_freed ? ` · ${money(file.monthly_freed)} a month should have stopped` : ""}
                {since ? ` · standing out since ${since}` : ""}
              </span>
            </div>
            <a className="btn sm" href={fileWorkspaceHref(file.intake_id, { tool: "coverage" })} target="_blank" rel="noopener noreferrer">Coverage plan</a>
          </div>
        );
      })}
      {files.length > SHOWN ? (
        <div className="row mt" style={{ justifyContent: "center" }}>
          <Btn size="sm" onClick={() => setAll((value) => !value)}>{all ? "Show fewer" : `Show all ${files.length}`}</Btn>
        </div>
      ) : null}
    </Panel>
  );
}
