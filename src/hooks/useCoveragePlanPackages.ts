"use client";

import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { checkedCoveragePlanPackages, coveragePlanPackagesPath, coveragePlanPackageStaff, type CoveragePlanPackageList } from "@/lib/coveragePlanPackages";

export function useCoveragePlanPackages(profileId: string, enabled = true) {
  const user = useCurrentUser(), api = useAuthedApi(), client = useQueryClient();
  const staff = Boolean(user.authReady && coveragePlanPackageStaff(user.data?.role));
  const scope = staff ? `${user.authScope}:${profileId}` : null;
  const live = useRef(scope); live.current = scope;
  const queryKey = ["coverage-plan-packages", user.authScope ?? "", profileId];
  const query = useQuery({ queryKey, enabled: Boolean(scope) && enabled, retry: false, staleTime: 0, queryFn: async ({ signal }) => {
    const result = await api<CoveragePlanPackageList>(coveragePlanPackagesPath(profileId), { signal });
    if (!scope || live.current !== scope) throw new Error("The active file or signed-in account changed.");
    return checkedCoveragePlanPackages(result, profileId);
  } });
  const accessRevoked = query.error instanceof ApiError && [401, 403].includes(query.error.status);
  return { ...query, data: staff && !query.isError ? query.data : undefined, scope, staff, accessRevoked, api, client, queryKey };
}
