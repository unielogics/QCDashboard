"use client";

import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { filesOverviewParams, isFilesOverviewRead, type FilesOverviewRange, type FilesOverviewScope } from "@/lib/filesOverview";

export function useFilesOverview(scope: FilesOverviewScope, range: FilesOverviewRange) {
  const api = useAuthedApi(), viewer = useCurrentUser();
  const allowed = viewer.authReady && Boolean(viewer.authScope) && ["super_admin", "loan_exec"].includes(viewer.data?.role ?? "");
  const params = filesOverviewParams(scope, range);
  const identity = allowed ? `${viewer.authScope}:${viewer.data?.id}:${viewer.data?.role}:${params}` : null;
  const active = useRef(identity); active.current = identity;
  const query = useQuery({ queryKey: ["ai-underwriter-leads", "overview", identity], enabled: allowed, retry: false, staleTime: 0,
    refetchInterval: () => typeof document !== "undefined" && document.visibilityState === "visible" ? 60_000 : false,
    queryFn: async ({ signal }) => {
      const result = await api<unknown>(`/admin/ai-underwriter-leads/overview?${params}`, { signal });
      if (signal.aborted || active.current !== identity) throw new DOMException("The active reporting scope changed.", "AbortError");
      if (!isFilesOverviewRead(result) || result.period.date_from !== range.from || result.period.date_to !== range.to) throw new Error("The Files overview could not be confirmed. Retry to load current totals.");
      return result;
    },
  });
  return { ...query, data: allowed && !query.isError ? query.data : undefined, allowed };
}
