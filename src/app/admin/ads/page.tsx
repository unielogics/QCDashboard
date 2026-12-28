"use client";

import { useEffect, useState } from "react";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { ApplicationFunnel } from "@/components/operator/ApplicationFunnel";
import { FilesOverviewPeriodControl } from "@/components/operator/FilesOverview";
import { ReportTabs } from "@/components/operator/ReportTabs";
import { UltraFlexOfferReport } from "@/components/operator/UltraFlexOfferReport";
import { useCurrentUser } from "@/hooks/useApi";
import { useFilesOverview } from "@/hooks/useFilesOverview";
import { filesOverviewRange, filesOverviewRangeLabel, filesOverviewToday, type FilesOverviewPeriod, type FilesOverviewPaidCampaign } from "@/lib/filesOverview";
import { GOOGLE_CAMPAIGN_LABELS } from "@/lib/paidCampaign";
import styles from "./page.module.css";

const CREATIVES = {
  earnings_gap: "Earnings gap", tax_filing: "Tax filing", video_a: "Video A", image_b: "Image B",
  asset_en: "English asset", core_en: "English search",
};

function Campaign({ label, rows }: { label: string; rows: FilesOverviewPaidCampaign[] }) {
  return <section className={styles.campaign} aria-label={label}>
    <h3>{label}</h3>
    {!rows.length && <p>No tagged files for this period.</p>}
    {rows.map(row => <article key={row.campaign + "/" + row.content} className={styles.row}>
      <header>
        <strong>{row.campaign === "underwriting_secrets" ? "Playbook" : "UltraFlex"} · {CREATIVES[row.content]}</strong>
        <span>{row.campaign} / {row.content}</span>
      </header>
      <dl>
        {row.source === "google" ? (
          <div><dt>Tagged files</dt><dd>{row.tagged_files}</dd></div>
        ) : <>
          <div><dt>Playbook signups</dt><dd>{row.playbook_signups}</dd></div>
          <div><dt>Playbook type changes</dt><dd>{row.playbook_converted}</dd></div>
        </>}
        <div><dt>Staged starts</dt><dd>{row.application_starts}</dd></div>
        <div><dt>Applications received</dt><dd>{row.application_submissions}</dd></div>
        <div><dt>Funding confirmations</dt><dd>{row.funding_confirmations}</dd></div>
      </dl>
    </article>)}
  </section>;
}

export default function AdsPage() {
  const viewer = useCurrentUser();
  const [period, setPeriod] = useState<FilesOverviewPeriod>({ preset: "current_month" });
  const [today, setToday] = useState(filesOverviewToday);
  const range = filesOverviewRange(period, today);
  const report = useFilesOverview({}, range, "ads");
  const { data } = report;

  useEffect(() => {
    const refresh = () => setToday(filesOverviewToday());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  if (!viewer.authReady || viewer.isLoading) return <p role="status">Checking access…</p>;
  if (!report.allowed) return <p role="alert">Only authorized staff can view Ads.</p>;

  return <>
    <ReportTabs active="ads" />
    <div className={styles.toolbar}>
      <h1>Ads</h1>
      <FilesOverviewPeriodControl value={period} today={today} onChange={setPeriod} />
    </div>
    <ApplicationFunnel range={range} />
    <UltraFlexOfferReport range={range} />
    <section className={styles.report} aria-label="Campaigns" aria-busy={report.isFetching}>
      <h2>Files by campaign</h2>
      <p>{filesOverviewRangeLabel(range)} · New York dates</p>
      {report.isError ? <div role="alert" className={styles.alert}>
        Campaigns could not refresh.
        <ActionIcon icon="refresh" label="Retry campaigns" onClick={() => void report.refetch()} busy={report.isFetching} />
      </div> : !data ? <p role="status">Loading campaigns…</p> : <>
        {data.paid_campaigns && <Campaign label="Meta · Paid social" rows={data.paid_campaigns} />}
        {data.google_search_campaigns && <Campaign label={GOOGLE_CAMPAIGN_LABELS.ultraflex_search} rows={data.google_search_campaigns} />}
        {data.google_campaigns && <Campaign label={GOOGLE_CAMPAIGN_LABELS.ultraflex_pmax} rows={data.google_campaigns} />}
        {!data.paid_campaigns && !data.google_search_campaigns && !data.google_campaigns && <p>Campaign reporting is unavailable.</p>}
        <footer>
          <p>URL tags indicate the source. They cannot verify ad clicks or identify unique people. Each file counts once per stage.</p>
          <p>Starts exclude older drafts. Applications include submitted Playbook files and UltraFlex receipts. Funding requires a current confirmation.</p>
        </footer>
      </>}
    </section>
  </>;
}
