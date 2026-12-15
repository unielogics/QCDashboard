import { Icon } from "@/components/design-system/Icon";
import {
  isMiddeskSync, type MiddeskProduct, type MiddeskProductKey, type MiddeskProductionUcc, type MiddeskSync,
} from "@/lib/middeskProduction";
import styles from "./MiddeskProductionResearch.module.css";

const labels: Record<MiddeskProductKey, string> = {
  web_analysis: "Web analysis", industry_classification: "Industry classification",
  tax_liens: "Tax liens", ucc_liens: "UCC liens", litigations: "Litigation", bankruptcies: "Bankruptcy",
};
const messages = {
  pending: "Automatic updates on",
  retrying: "Retrying automatically",
  complete: "Sync complete",
  attention: "Sync needs attention",
};
const eastern = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});

export function hasActiveSync(sync?: MiddeskSync | null) {
  return isMiddeskSync(sync) && (sync.state === "pending" || sync.state === "retrying");
}

function SyncTime({ at }: { at: string }) {
  return <time dateTime={at}>{eastern.format(new Date(at))} ET</time>;
}

export function MiddeskSyncStatus({ sync, products, ucc, stale }: {
  sync?: MiddeskSync | null;
  products: MiddeskProduct[];
  ucc: MiddeskProductionUcc | null;
  stale: boolean;
}) {
  if (!isMiddeskSync(sync)) return null;
  const { state, last_synced_at: last, next_sync_at: next } = sync;
  const active = hasActiveSync(sync);
  // Middesk can finish an order before returning the evidence. Only an explicit count (including zero) confirms results.
  const searches = new Map<MiddeskProductKey, Pick<MiddeskProduct, "status" | "count">>(products.map(row => [row.product, row]));
  if (ucc && ucc.status !== "not_ordered") searches.set("ucc_liens", { status: ucc.status, count: ucc.filing_count });
  const completed: string[] = [];
  const awaiting: string[] = [];
  let pending = 0;
  for (const [key, { status, count }] of searches) {
    if (status === "complete") (count == null ? awaiting : completed).push(labels[key]);
    if (status === "pending" || status === "submitting") pending++;
  }
  const warning = stale || state === "retrying" || state === "attention" || (!active && awaiting.length > 0);
  return <div className={styles.sync} data-tone={warning ? "warn" : active ? "active" : "done"}>
    <Icon name={warning ? "alert" : active ? "refresh" : "check"} size={17} aria-hidden="true" />
    <div role="status" aria-live="polite" aria-atomic="true">
      <strong>{stale ? "Showing saved results" : messages[state]}</strong>
      {pending > 0 && <span> · {pending} pending</span>}
      {awaiting.length > 0 && <div>{active ? "Awaiting results" : "Results unavailable"} · {awaiting.join(", ")}</div>}
      {completed.length > 0 && <div>Completed · {completed.join(", ")}</div>}
      {stale && active ? <div>Reconnecting to the dashboard automatically.</div> : null}
      {!stale && state === "attention" ? <div>Check the order in Middesk or refresh report status. Do not reorder.</div> : null}
    </div>
    <div className={styles.syncTimes}>
      <span>{last ? <>Last synced <SyncTime at={last} /></> : "No sync recorded yet"}</span>
      {!stale && active && next ? <span>{state === "retrying" ? "Next retry" : "Next check"} <SyncTime at={next} /></span> : null}
    </div>
  </div>;
}
