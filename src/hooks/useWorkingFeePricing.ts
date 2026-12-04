"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import type { FeePricingPatch, FeePricingRead } from "@/lib/dealEconomics";

export function useWorkingFeePricing(profileId: string | null | undefined) {
  const api = useAuthedApi(), viewer = useCurrentUser(), client = useQueryClient();
  const allowed = viewer.authReady === true && Boolean(viewer.authScope && profileId) && ["super_admin", "loan_exec"].includes(viewer.data?.role ?? "");
  const scope = allowed ? `${viewer.authScope}:${viewer.data?.role}:${profileId}` : null;
  const active = useRef(scope); active.current = scope;
  const lifetime = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const queryKey = ["file-fee-pricing", scope, profileId] as const;
  const path = `/application-profiles/${encodeURIComponent(profileId ?? "")}/fee-pricing`;
  useEffect(() => {
    active.current = scope;
    const controller = new AbortController(); lifetime.current = controller;
    return () => { controller.abort(); if (lifetime.current === controller) lifetime.current = null; };
  }, [scope]);
  const query = useQuery({ queryKey, enabled: allowed, retry: false, staleTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await api<FeePricingRead>(path, { signal });
      if (signal.aborted || active.current !== scope) throw new DOMException("The active file changed.", "AbortError");
      return result;
    },
  });
  async function save(patch: FeePricingPatch) {
    const controller = lifetime.current;
    const current = () => allowed && active.current === scope && lifetime.current === controller && Boolean(controller && !controller.signal.aborted);
    if (!current() || saving) throw new DOMException("The active file changed.", "AbortError");
    setSaving(true);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) throw new DOMException("The active file changed.", "AbortError");
      const result = await api<FeePricingRead>(path, { method: "PATCH", body: JSON.stringify(patch), signal: controller!.signal });
      if (!current()) throw new DOMException("The active file changed.", "AbortError");
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) throw new DOMException("The active file changed.", "AbortError");
      client.setQueryData(queryKey, result);
      for (const key of [["file-deal-budget", profileId], ["file-deal-budget-preview", profileId], ["financial-cockpit", profileId], ["operator-files"], ["operator-file"], ["ai-underwriter-leads"], ["ai-underwriter-lead"], ["payments", "summary", profileId], ["payments", "queue"], ["dashboard-report"], ["calendar-v2-workspace"]]) void client.invalidateQueries({ queryKey: key });
      return result;
    } finally { if (current()) setSaving(false); }
  }
  return { ...query, data: allowed && !query.isError ? query.data : undefined, allowed, saving, save };
}
