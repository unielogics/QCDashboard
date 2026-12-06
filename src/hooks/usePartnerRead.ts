"use client";
import { isReferralPartner } from "@/lib/roleAccess";
import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePartnerApi } from "./usePartnerApi";
export function usePartnerRead<T>(path: string, enabled = true, fileId?: string) {
  const { call, identity, enabled: actorAllowed, viewer } = usePartnerApi(fileId);
  const allowed = actorAllowed && (!path.startsWith("/partner-workspace") || isReferralPartner(viewer.data?.role));
  const authorityRead = path.endsWith("/partner-authority"), reader = useId();
  // Authorization is checked anew for each mounted reader. Ordinary lists
  // share their scoped cache; a reopened editor never inherits an old grant.
  const query = useQuery({ queryKey: ["partner-workspace", identity, path, authorityRead ? reader : "shared"], queryFn: ({ signal }) => call<T>(path, { signal }), enabled: allowed && enabled, staleTime: authorityRead ? 0 : 15_000, gcTime: authorityRead ? 0 : 300_000, retry: false, refetchInterval: authorityRead && enabled ? 30_000 : false, refetchIntervalInBackground: false, refetchOnMount: authorityRead ? "always" : true });
  return { ...query, data: allowed && !query.isError ? query.data : undefined, identity };
}
