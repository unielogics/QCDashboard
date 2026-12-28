"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { duration, validIntake } from "@/lib/concierge";
import { responseOperator, responsePath, responsePrefix, type ResponseSummary } from "@/lib/leadResponse";
import { responseInbox, responseLink } from "@/lib/leadResponseLinks";
import type { LIVE_EVENT_DOM_NAME, LiveEventDetail } from "@/lib/liveInvalidation";
import { ResponseAccess, useResponseAccess } from "./LeadResponseContext";
import styles from "./LeadResponse.module.css";

const streamEvent: typeof LIVE_EVENT_DOM_NAME = "qc:live-event";

function isDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// Mount one fast count read in the signed-in shell. Permission is resolved by
// the server's current duty roster before rendering the queue or any alert.
export function LeadResponseProvider({ children }: { children: ReactNode }) {
  const { data: me, authScope, isError } = useCurrentUser();
  const eligible = !isError && !!authScope && responseOperator(me);
  const api = useAuthedApi();
  const client = useQueryClient();
  const alerts = useQuery({
    queryKey: [responsePrefix, authScope, me?.id, me?.role, "alerts", eligible],
    enabled: eligible,
    queryFn: ({ signal }) => api<ResponseSummary>(responsePath + "/alerts", { signal }),
    retry: false, gcTime: 0, refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    refetchInterval: query => isDenied(query.state.error) ? false : 10_000,
  });
  const [stale, setStale] = useState(0);
  useEffect(() => {
    if (!eligible || !alerts.dataUpdatedAt) return;
    const id = window.setTimeout(() => setStale(alerts.dataUpdatedAt), 25_000);
    return () => window.clearTimeout(id);
  }, [eligible, alerts.dataUpdatedAt]);
  useEffect(() => {
    if (!eligible || isDenied(alerts.error)) return;
    let timer: number | undefined;
    function refresh(event: Event) {
      const type = (event as CustomEvent<LiveEventDetail>).detail?.type;
      if (timer || !["notification.created", "sync.required", "lead_response.updated"].includes(type)) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void client.invalidateQueries({ queryKey: [responsePrefix, authScope] });
      }, 250);
    }
    window.addEventListener(streamEvent, refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener(streamEvent, refresh); };
  }, [eligible, authScope, alerts.error, client]);
  const duty = eligible && me && authScope && alerts.data && !alerts.isError && !alerts.isPaused
    && alerts.dataUpdatedAt > stale && Number.isFinite(Date.parse(alerts.data.now))
    ? { actorId: me.id, authScope, summary: alerts.data } : undefined;
  const access = { duty, loading: eligible && alerts.isLoading,
    retry: eligible && !isDenied(alerts.error) ? () => void alerts.refetch() : undefined };
  return <ResponseAccess.Provider value={access}>{children}</ResponseAccess.Provider>;
}

export function LeadResponseAlert() {
  const { duty } = useResponseAccess();
  const summary = duty?.summary;
  if (!summary?.open || !summary.next_id || !validIntake(summary.next_id)) return null;
  return <aside className={styles.alert} data-urgent={summary.urgent > 0 || summary.missed > 0}>
    <Link prefetch={false} href={responseInbox}>
      <strong role="status">{summary.open} awaiting response · {summary.unclaimed} unclaimed</strong>
      <span>{summary.missed} overdue · Oldest {duration(summary.oldest_seconds)}</span>
    </Link>
    <Link prefetch={false} className="btn" href={responseLink(summary.next_id)}>Review next</Link>
  </aside>;
}
