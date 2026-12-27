"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import { GOOGLE_CAMPAIGN_LABELS } from "@/lib/paidCampaign";
import { applicationStartCost, isOfferReport, offerReportPath, type OfferCohort } from "@/lib/ultraflexOffer";
import styles from "./UltraFlexOfferReport.module.css";

const SOURCES = {
  facebook: "Facebook", instagram: "Instagram", meta: "Meta · placement unknown", unattributed: "Unattributed",
} as const;
const CREATIVES = { video_a: "Video A", image_b: "Image B", asset_en: "English asset", core_en: "English search", "": "" };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (value: number | null, denominator?: number) =>
  denominator === 0 ? "N/A" : value === null ? "Unknown" : usd.format(value);

function Cohort({ row }: { row: OfferCohort }) {
  const screened = row.bank_prequalified_submissions;
  const source = row.source === "google" ? GOOGLE_CAMPAIGN_LABELS[row.campaign] : SOURCES[row.source];
  const label = [source, CREATIVES[row.content]].filter(Boolean).join(" · ");
  return <article className={styles.row} aria-label={label}>
    <header>
      <h3>{label}</h3>
      {row.campaign && <span>{row.campaign} / {row.content}</span>}
    </header>
    <dl>
      <div><dt>Landing visits</dt><dd>{row.landing_visits.toLocaleString("en-US")}</dd></div>
      <div><dt>QC Apply Now clicks</dt><dd>{row.apply_clicks?.toLocaleString("en-US") ?? "No data"}</dd></div>
      <div><dt>Applications started</dt><dd>{row.application_starts.toLocaleString("en-US")}</dd></div>
      <div><dt>Applications submitted</dt><dd>{row.application_submissions.toLocaleString("en-US")}</dd></div>
      <div><dt>Bank-prequalified submissions</dt><dd>{screened?.toLocaleString("en-US") ?? "Unknown"}</dd></div>
      <div><dt>Funded loans</dt><dd>{row.funding_confirmations.toLocaleString("en-US")}</dd></div>
      <div className={styles.spend}><dt>Matched spend</dt><dd>{money(row.spend_usd)}</dd></div>
      <div><dt>Cost per application start</dt><dd>{money(applicationStartCost(row), row.application_starts)}</dd></div>
      <div><dt>Cost per submitted application</dt><dd>{money(row.cost_per_submission_usd, row.application_submissions)}</dd></div>
      <div><dt>Cost per bank-prequalified submission</dt><dd>{screened == null ? "Unknown" : money(row.cost_per_bank_prequalified_submission_usd ?? null, screened)}</dd></div>
      <div><dt>Cost per funded loan</dt><dd>{money(row.cost_per_funded_usd, row.funding_confirmations)}</dd></div>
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
        UltraFlex offer <span>Website visits, Apply Now clicks and application costs</span>
        <Icon name={open ? "chevU" : "chevD"} size={16} />
      </button>
    </h2>
    <div id={id} hidden={!open} aria-busy={query.isFetching}>
      {open && (!path ? <p role="status">Choose valid dates to see offer activity.</p> :
        query.isError ? <p role="alert">Offer reporting is unavailable. <ActionIcon icon="refresh" label="Retry offer report" onClick={() => void query.refetch()} busy={query.isFetching} /></p> :
        !data ? <p role="status">Loading offer activity…</p> : <>
          <p>Offer visits from <strong>{data.period.date_from} to {data.period.date_to}</strong> · {data.period.timezone}. Later outcomes stay with the original visit.</p>
          {data.rows.length ? <>
            {data.rows.map(row => <Cohort key={[row.source, row.medium, row.campaign, row.content].join("/")} row={row} />)}
            <p>QC counts Apply Now once per website visit. Ad platforms count clicks on the ad separately. Each file counts once per stage.</p>
            <p>Bank-prequalified submissions passed the final bank screen without a manual hold. Qualified lead counts and costs are unavailable.</p>
            <p>Each cost divides matched spend by its stage count. Unknown means missing spend or incomplete evidence. N/A means no files reached that stage.</p>
            <p>Ad platform credit is unverified. The same files may appear below by creation date. Keep these counts separate.</p>
          </> : <p>No UltraFlex offer activity for these dates.</p>}
        </>)}
    </div>
  </section>;
}
