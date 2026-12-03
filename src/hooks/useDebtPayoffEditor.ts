"use client";

import { useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { balanceEditStaff } from "@/lib/debtBalanceEdit";
import { checkedClosingPayoff, closingPayoffPath, type ClosingPayoffRead } from "@/lib/debtPayoffEdit";

export function useDebtPayoffEditor(profileId: string, rowId: string | null, enabled = true) {
  const user = useCurrentUser(), api = useAuthedApi(), client = useQueryClient();
  const scope = user.authReady && balanceEditStaff(user.data?.role) && rowId ? `${user.authScope}:${profileId}:${rowId}` : null;
  const live = useRef(scope); live.current = scope;
  const queryKey = useMemo(() => ["debt-payoff-editor", user.authScope ?? "", profileId, rowId ?? ""], [user.authScope, profileId, rowId]);
  const query = useQuery({ queryKey, enabled: Boolean(scope) && enabled, staleTime: 0, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, queryFn: async ({ signal }) => {
    const result = await api<ClosingPayoffRead>(closingPayoffPath(profileId, rowId!), { signal });
    if (signal.aborted || live.current !== scope) throw new Error("The active file or signed-in account changed.");
    return checkedClosingPayoff(result, profileId, rowId!);
  } });
  const accessRevoked = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  return { ...query, data: scope && !query.isError && !query.isFetching ? query.data : undefined, api, client, scope, queryKey, accessRevoked };
}
