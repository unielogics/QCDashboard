"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { campaignCostsPath, isCampaignCostsRead } from "@/lib/campaignCosts";
import type { FilesOverviewRange } from "@/lib/filesOverview";

const FIVE_MINUTES = 5 * 60_000;

export function useCampaignCosts(range: FilesOverviewRange) {
  const api = useAuthedApi();
  const viewer = useCurrentUser();
  const { role, id } = viewer.data ?? {};
  const allowed = viewer.authReady && Boolean(viewer.authScope && id) && (role === "super_admin" || role === "loan_exec");
  const path = campaignCostsPath(range);
  const query = useQuery({
    queryKey: ["campaign-costs", viewer.authScope, id, role, path],
    enabled: allowed && Boolean(path),
    retry: false,
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    queryFn: async ({ signal }) => {
      if (!allowed || !path) throw new Error("Campaign costs unavailable");
      const result = await api<unknown>(path, { signal, retryDelaysMs: [] });
      if (signal.aborted) throw new DOMException("Report scope changed", "AbortError");
      if (!isCampaignCostsRead(result, range)) throw new Error("Campaign costs could not be verified");
      return result;
    },
  });
  return { ...query, allowed, rangeSupported: Boolean(path), data: allowed && path && !query.isError ? query.data : undefined };
}
