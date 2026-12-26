import { incompleteUltraFlex, ultraFlexGuide, ultraFlexPercentage, ultraFlexStage, type UltraFlexProgressRow } from "@/lib/ultraFlexProgress";
import styles from "./UltraFlexProgress.module.css";

export function UltraFlexProgressBar({ stage, value }: { stage?: string | null; value?: number | null }) {
  const pct = ultraFlexPercentage(stage, value);
  if (pct === null) return <span className="sub">Completion unavailable</span>;
  return <div className={styles.meter}>
    <div className={styles.track} role="progressbar" aria-label="UltraFlex application completion"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={pct + "% of application milestones saved"}>
      <span style={{ width: pct + "%" }} />
    </div>
    <strong>{pct}%</strong>
  </div>;
}

/** Internal Files and Pipeline rows. Only render allowlisted labels, never a raw referral. */
export function UltraFlexProgressSummary({ source }: { source: UltraFlexProgressRow }) {
  const stage = source.ultraflex_progress_stage;
  const label = ultraFlexStage(stage);
  const incomplete = incompleteUltraFlex(stage);
  const guide = ultraFlexGuide(source.ultraflex_guide_source);
  const saved = source.ultraflex_last_saved_at ? new Date(source.ultraflex_last_saved_at) : null;
  if (!label && !guide) return null;
  return <div className={styles.summary}>
    {label && <>
      <strong>UltraFlex · {incomplete ? "Incomplete" : label}</strong>
      <UltraFlexProgressBar stage={stage} value={source.ultraflex_completion_pct} />
      {incomplete && <span>{label}</span>}
      {saved && Number.isFinite(+saved) && <time dateTime={saved.toISOString()}>Saved {saved.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</time>}
    </>}
    {guide && <span>Guide · {guide}</span>}
  </div>;
}
