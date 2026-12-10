"use client";

import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { quidityStatusPending, quidityStatusPresentation, quidityStatusReceivedDate, quidityStatusQueryKey, readQuidityStatus, type QuidityStatusSummary } from "@/lib/quidityStatus";
import styles from "./QuidityStatus.module.css";

export function QuidityStatusBadge({ profileId, onOpen }: { profileId: string; onOpen: () => void }) {
  const identity = useCurrentUser();
  const allowed = identity.authReady && (identity.data?.role === Role.SUPER_ADMIN || identity.data?.role === Role.LOAN_EXEC);
  if (!allowed) return null;
  return <ScopedBadge key={`${identity.authScope}:${identity.data?.role}:${profileId}`} profileId={profileId} authScope={identity.authScope} role={identity.data?.role} onOpen={onOpen} />;
}
function ScopedBadge({ profileId, authScope, role, onOpen }: { profileId: string; authScope: string | null; role: string | undefined; onOpen: () => void }) {
  const call = useAuthedApi();
  const query = useQuery({ queryKey: quidityStatusQueryKey(authScope, role, profileId),
    queryFn: async ({ signal }) => {
      try { return readQuidityStatus(await call(`/application-profiles/${profileId}/quidity/status`, { signal })); }
      catch (reason) { if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) return null; throw reason; }
    },
    retry: false, staleTime: 30_000, refetchOnWindowFocus: true,
    refetchInterval: state => !state.state.error && quidityStatusPending(state.state.data) ? 7000 : false,
  });
  const denied = query.data === null || query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const view = quidityStatusPresentation(query.data, query.isError), checking = query.isPending, receipt = quidityStatusReceivedDate(query.data);
  if (denied) return null;
  const parsed = receipt?.value ? new Date(receipt.value) : null;
  const receiptDate = parsed && Number.isFinite(parsed.getTime()) ? parsed.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Date not recorded";
  const text = checking ? "Checking status…" : view.label;
  return <button type="button" className={`${styles.badge} ${styles[checking ? "mut" : view.tone]}`} onClick={onOpen}
    aria-label={`Quidity${query.data ? ` ${query.data.environment}` : ""}: ${text}${receipt ? `. ${receipt.label}: ${receiptDate}` : ""}${view.warning ? `. ${view.warning}` : ""}. Open submission details.`}
    title={checking ? "Checking saved internal status. This does not refresh the provider." : view.description} aria-busy={checking || undefined}>
    <Icon name={checking ? "clock" : view.icon} size={15} aria-hidden="true" /><span><strong>Quidity{query.data?.environment === "sandbox" && <small>Sandbox</small>}</strong><span>{text}</span>{receipt && <small className={styles.receivedDate}>{receipt.label === "Application" ? "App" : "Received"}: {receiptDate}</small>}{view.warning && <small className={styles.refreshWarning}><Icon name="alert" size={11} aria-hidden="true" />{view.warning}</small>}</span>
  </button>;
}
export function usePublishQuidityStatus(profileId: string) {
  const identity = useCurrentUser(), client = useQueryClient();
  const key = useMemo(() => quidityStatusQueryKey(identity.authScope, identity.data?.role, profileId), [identity.authScope, identity.data?.role, profileId]);
  return useCallback((summary: QuidityStatusSummary | null | undefined, denied = false) => {
    if (!identity.authReady) return;
    if (denied) { void client.cancelQueries({ queryKey: key, exact: true }); client.setQueryData(key, null); return; }
    if (!summary) return;
    void client.cancelQueries({ queryKey: key, exact: true });
    client.setQueryData(key, summary);
  }, [client, identity.authReady, key]);
}
