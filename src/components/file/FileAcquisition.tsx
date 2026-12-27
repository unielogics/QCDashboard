"use client";

import { Select } from "@/components/ds";
import { acquisitionForDisplay, SOURCE_LABELS, type AcquisitionSource, type FileAcquisition } from "@/lib/fileAcquisition";
import styles from "./FileAcquisition.module.css";

export function AcquisitionFilter({ value, onChange }: {
  value?: AcquisitionSource;
  onChange: (source?: AcquisitionSource) => void;
}) {
  return <Select aria-label="Acquisition source" value={value ?? ""}
    onChange={event => onChange((event.target.value || undefined) as AcquisitionSource | undefined)}>
    <option value="">All sources</option>
    {Object.entries(SOURCE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </Select>;
}

const evidenceText = {
  url_tagged: "URL tag · ad click unverified",
  recorded: "Recorded by QC",
  unknown: "Acquisition source unavailable",
};

type Props = { value?: FileAcquisition | null };
export function SourceBadge({ value }: Props) {
  const item = acquisitionForDisplay(value);
  if (!item) return null;
  const label = SOURCE_LABELS[item.source];
  const hint = [evidenceText[item.evidence], item.utm_content, item.ad_id && "Ad ID " + item.ad_id].filter(Boolean).join(" · ");
  return <span className={styles.badge} data-evidence={item.evidence} title={hint} aria-label={label + " · " + hint}>
    {label}{item.evidence === "url_tagged" && <small>Tagged</small>}
  </span>;
}

export function AcquisitionDetails({ value }: Props) {
  const item = acquisitionForDisplay(value);
  if (!item) return null;
  const funnel = item.funnel === "playbook" ? "Funding Playbook" : item.funnel === "ultraflex" ? "UltraFlex" : null;
  const created = item.acquired_at && new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(item.acquired_at));
  const fields = [
    ["First recorded by QC", created], ["Funnel", funnel], ["Campaign", item.utm_campaign],
    ["Creative", item.utm_content], ["Campaign ID", item.campaign_id], ["Ad set ID", item.adset_id],
    ["Ad group ID", item.ad_group_id], ["Ad ID", item.ad_id ?? (item.evidence === "url_tagged" ? "Not provided" : null)],
  ].filter(([, val]) => val);
  return <details className={styles.details}>
    <summary>Acquisition <SourceBadge value={item} />{item.ad_id && <span>Ad ID {item.ad_id}</span>}</summary>
    <div>{evidenceText[item.evidence]}</div>
    <dl>{fields.map(([name, val]) => <div key={name}><dt>{name}</dt><dd>{val}</dd></div>)}</dl>
  </details>;
}
