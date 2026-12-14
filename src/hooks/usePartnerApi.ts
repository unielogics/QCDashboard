"use client";

import { useCallback, useContext, useEffect, useRef } from "react";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { canUseReferralIntake } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import type { ApiOptions } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { PartnerCockpitFirm, partnerCockpitPath } from "@/lib/partnerCockpit";

/** Every read/write belongs to one authenticated actor and one file generation. */
export function usePartnerApi(fileId = "workspace") {
  const viewer = useCurrentUser(), api = useAuthedApi();
  const actorKey = partnerViewerKey(viewer);
  const firmId = useContext(PartnerCockpitFirm);
  const cockpit = Boolean(firmId) && viewer.data?.role === Role.SUPER_ADMIN
    && viewer.data.account_status === "active" && !viewer.data.needs_acknowledgment;
  const enabled = Boolean(actorKey) && (firmId ? cockpit : canUseReferralIntake(viewer.data?.role));
  const identity = enabled ? JSON.stringify(firmId ? [actorKey, fileId, firmId] : [actorKey, fileId]) : "";
  const active = useRef({ identity, controller: new AbortController() });
  if (active.current.identity !== identity) {
    active.current.controller.abort();
    active.current = { identity, controller: new AbortController() };
  }
  const apiRef = useRef(api); apiRef.current = api;
  useEffect(() => {
    if (active.current.controller.signal.aborted) active.current.controller = new AbortController();
    const generation = active.current;
    return () => generation.controller.abort();
  }, [identity]);
  const call = useCallback(async <T,>(path: string, options: ApiOptions = {}): Promise<T> => {
    const generation = active.current;
    if (!identity || generation.identity !== identity || generation.controller.signal.aborted) throw new DOMException("The active partner file changed.", "AbortError");
    const controller = new AbortController();
    const abort = () => controller.abort();
    generation.controller.signal.addEventListener("abort", abort, { once: true });
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    try {
      const url = firmId ? partnerCockpitPath(path, firmId) : path;
      const result = await apiRef.current<T>(url, { ...options, signal: controller.signal });
      if (active.current !== generation || controller.signal.aborted) throw new DOMException("The active partner file changed.", "AbortError");
      return result;
    } finally {
      generation.controller.signal.removeEventListener("abort", abort);
      options.signal?.removeEventListener("abort", abort);
    }
  }, [firmId, identity]);
  return { call, identity, enabled, viewer, cockpit };
}
export const partnerError = (error: unknown) => error instanceof Error ? error.message : "This action could not be completed.";
export const isPartnerAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
