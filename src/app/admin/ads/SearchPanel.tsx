"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import type { FilesOverviewRead } from "@/lib/filesOverview";
import { isSearchReport, searchPages, searchReportPath, searchSteps } from "@/lib/ultraFlexSearchReport";
import { span } from "./metrics";
import s from "./cockpit.module.css";
import styles from "./search.module.css";

const steps = Object.keys(searchSteps) as (keyof typeof searchSteps)[];

export function SearchPanel({ actor, period, today }: { actor: string; period: FilesOverviewRead["period"]; today: string }) {
  const api = useAuthedApi();
  const path = searchReportPath({ from: period.date_from, to: period.date_to },today);
  const query = useQuery({
    queryKey: ["ultraflex-search", actor, path],
    enabled: !!path, retry: false, staleTime: 60_000, refetchInterval: 300_000, gcTime: 300_000,
    queryFn: async ({signal}) => {
      if (!path) throw new Error("Outside the Search reporting window");
      const result = await api<unknown>(path, {signal, retryDelaysMs: []});
      if (signal.aborted) throw new DOMException("Scope changed","AbortError");
      if (!isSearchReport(result,period)) throw new Error("Invalid Search report");
      return result;
    },
  });
  if (query.error instanceof ApiError && [401,403,404].includes(query.error.status)) return null;
  const data = query.isError ? undefined : query.data;
  // No placeholder on older servers that do not implement this optional report.
  if (path && !data && !query.isError) return null;
  return <section className={s.breakdown} aria-label="Anonymous Search visits" aria-busy={query.isFetching}>
    <header className={s.flex}>
      <h2>Google Search · Opt-in visits</h2>
      <span className={s.note}>By opt-in date · {span(period,true)} · New York</span>
    </header>
    {!path ? <p className={s.note}>Opt-in visits are unavailable for this range. Select dates within the last 366 calendar days, including today in New York. This limit only applies to opt-in visits.</p> :
      !data ? <p role="alert" className={s.message}>Could not verify Search visits.
      <button type="button" className={s.action} onClick={() => void query.refetch()}>Retry</button>
    </p> : <>
      <p className={s.note}>Only visitors who opt in are counted. Visits before this report launched are unavailable. Search tags cannot confirm ad clicks. Visits do not count as saved applications or verified contacts.</p>
      {!data.rows.length && <p className={styles.empty} role="status">
        {data.groups_hidden ? "Small groups are hidden. Try a longer period." : "No opt-in visits recorded for these dates."}
      </p>}
      {data.rows.map(row => <article className={styles.row}
        key={[row.content,row.page,row.locale,row.device,row.campaign_id,row.ad_group_id,row.ad_id].join("/")}>
        <div>
          <strong>{row.content === "core_en" ? "English" : "Spanish"} campaign</strong>
          <p className={s.note}>{row.page ? [searchPages[row.page], row.locale === "en" ? "EN" : "ES",
            row.device === "wide" ? "Wide screen" : "Compact screen"].join(" · ") : "Combined to protect small groups"}</p>
          {row.page && <details className={styles.tags}>
            <summary>Source labels</summary>
            <div>{row.content}</div>
            <div>Campaign ID · {row.campaign_id ?? "Unavailable"}</div>
            <div>Ad group ID · {row.ad_group_id ?? "Unavailable"}</div>
            <div>Ad ID · {row.ad_id ?? "Unavailable"}</div>
          </details>}
        </div>
        <dl>{steps.map(step => {
          const n = row[step];
          return <div key={step}>
            <dt>{searchSteps[step]}</dt>
            <dd data-hidden={n === null}>{n === null ? "Hidden" : n.toLocaleString("en-US")}</dd>
            {n !== null && <i aria-hidden><i style={{width: n / row.visits * 100 + "%"}}/></i>}
          </div>;
        })}</dl>
      </article>)}
      {data.rows.length > 0 && <p className={s.note}>
        Each action counts once per visit in a tab for 30 minutes. Apply links lead to the amount step. Choosing Apply there opens contact details. Views count when a step is visible. Actions can occur independently. QC hides small counts and related values.
        {data.groups_hidden && " Some groups are combined or omitted."}
      </p>}
    </>}
  </section>;
}
