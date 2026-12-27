"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import { isOfferReport, offerReportPath, type OfferCohort } from "@/lib/ultraflexOffer";
import styles from "./UltraFlexOfferReport.module.css";

const SOURCES = {
  facebook: "Facebook", instagram: "Instagram", google: "Google Performance Max", meta: "Meta · placement unknown", unattributed: "Unattributed",
} as const;
const CREATIVES = { video_a: "Video A", image_b: "Image B", asset_en: "English asset", "": "" };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (value: number | null, denominator?: number) =>
  denominator === 0 ? "N/A" : value === null ? "Unknown" : usd.format(value);

function Cohort({ row }: { row: OfferCohort }) {
  const label = [SOURCES[row.source], CREATIVES[row.content]].filter(Boolean).join(" · ");
  return <article className={styles.row} aria-label={label}>
    <header>
      <h3>{label}</h3>
      {row.campaign && <span>{row.campaign} / {row.content}</span>}
    </header>
    <dl>
      <div><dt>Landing visits</dt><dd>{row.landing_visits.toLocaleString("en-US")}</dd></div>
      <div><dt>Apply now clicks</dt><dd>{row.apply_clicks?.toLocaleString("en-US") ?? "No data"}</dd></div>
      <div><dt>Applications started</dt><dd>{row.application_starts.toLocaleString("en-US")}</dd></div>
      <div><dt>Submitted</dt><dd>{row.application_submissions.toLocaleString("en-US")}</dd></div>
      <div><dt>Confirmed funding</dt><dd>{row.funding_confirmations.toLocaleString("en-US")}</dd></div>
      <div><dt>Matched spend</dt><dd>{money(row.spend_usd)}</dd></div>
      <div><dt>Cost per start</dt><dd>{money(row.cost_per_lead_usd, row.application_starts)}</dd></div>
      <div><dt>Cost per submission</dt><dd>{money(row.cost_per_submission_usd, row.application_submissions)}</dd></div>
      <div><dt>Cost per funding</dt><dd>{money(row.cost_per_funded_usd, row.funding_confirmations)}</dd></div>
    </dl>
  </article>;
}

export function UltraFlexOfferReport({ range }: { range: FilesOverviewRange }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const api = useAuthedApi(), viewer = useCurrentUser();
  const { role, id: actor } = viewer.data ?? {};
  const allowed = viewer.authReady && Boolean(viewer.authScope && actor) && (role === "super_admin" || role === "loan_exec");
  const path = offerReportPath(range);
  const query = useQuery({
    queryKey: ["ultraflex-offer", viewer.authScope, actor, role, path],
    enabled: allowed && open && Boolean(path),
    retry: false,
    staleTime: 60_000,
    refetchInterval: open ? 300_000 : false,
    queryFn: async ({ signal }) => {
      if (!allowed || !path || !open) throw new Error("Report unavailable");
      const result = await api<unknown>(path, { signal, retryDelaysMs: [] });
      if (signal.aborted) throw new DOMException("Report scope changed", "AbortError");
      if (!isOfferReport(result, range)) throw new Error("Invalid offer report");
      return result;
    },
  });
  if (!allowed) return null;
  const data = query.isError ? undefined : query.data;
  return <section aria-label="UltraFlex offer" className={styles.panel}>
    <h2>
      <button type="button" aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        UltraFlex offer <span>Visits, clicks, applications and costs</span>
        <Icon name={open ? "chevU" : "chevD"} size={16} />
      </button>
    </h2>
    <div id={id} hidden={!open} aria-busy={query.isFetching}>
      {open && (!path ? <p role="status">Choose valid dates to see offer activity.</p> :
        query.isError ? <p role="alert">Offer reporting is unavailable. <ActionIcon icon="refresh" label="Retry offer report" onClick={() => void query.refetch()} busy={query.isFetching} /></p> :
        !data ? <p role="status">Loading offer activity…</p> : <>
          <p>Offer visits from <strong>{data.period.date_from} to {data.period.date_to}</strong> · {data.period.timezone}. Later outcomes stay with the original visit.</p>
          {data.rows.length ? <>
            {data.rows.map(row => <Cohort key={row.source + "/" + row.content} row={row} />)}
            <p>Apply now clicks count once per landing visit. They measure activity on the QC site. Each application file counts once per stage.</p>
            <p>Cost per start uses applications started. Qualified lead counts and costs are unavailable. Unknown means there is no matching spend data. N/A means the stage has no files.</p>
            <p>The same files may appear below by creation date. Keep these counts separate.</p>
          </> : <p>No UltraFlex offer activity for these dates.</p>}
        </>)}
    </div>
  </section>;
}
