"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { fundingOpportunityStaff, normalizeFundingOpportunityDetail } from "@/lib/fundingOpportunity";

export function useFundingOpportunity(profileId: string | null | undefined) {
  const user = useCurrentUser(), api = useAuthedApi(), client = useQueryClient();
  const staff = Boolean(user.authReady && fundingOpportunityStaff(user.data?.role));
  const scope = staff && profileId ? `${user.authScope}:${profileId}` : null;
  const live = useRef(scope); live.current = scope;
  const queryKey = ["funding-opportunity", user.authScope ?? "", profileId ?? ""];
  const query = useQuery({
    queryKey, enabled: Boolean(scope), staleTime: 0, retry: false,
    queryFn: async ({ signal }) => {
      const result = await api<unknown>(`/operator-files/funding-opportunities/${encodeURIComponent(profileId!)}`, { signal });
      if (!scope || live.current !== scope) throw new Error("The active file or signed-in account changed.");
      return normalizeFundingOpportunityDetail(result, profileId!);
    },
    refetchInterval: item => item.state.data?.summary.state === "pending" ? 3_000 : false,
  });
  const accessRevoked = query.error instanceof ApiError && [401, 403].includes(query.error.status);
  useEffect(() => { if (accessRevoked) void client.invalidateQueries({ queryKey: ["auth-me"] }); }, [accessRevoked, client]);
  return { ...query, data: staff && !query.isError ? query.data : undefined, staff, scope, accessRevoked, api, client, queryKey };
}

/** One visible-tab list read, with the latest page/filter callback and full cleanup. */
export function useFundingOpportunityPolling(refresh: () => unknown, enabled: boolean, pending: boolean, scope: string | null | undefined) {
  const callback = useRef(refresh); callback.current = refresh;
  useEffect(() => {
    if (!enabled || !scope) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") callback.current(); }, pending ? 10_000 : 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, pending, scope]);
}
