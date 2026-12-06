"use client";

import { useCallback, useEffect, useRef } from "react";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { canUseReferralIntake } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import type { ApiOptions } from "@/lib/api";

/** Every read/write belongs to one authenticated actor and one file generation. */
export function usePartnerApi(fileId = "workspace") {
  const viewer = useCurrentUser(), api = useAuthedApi();
  const actorKey = partnerViewerKey(viewer);
  const enabled = Boolean(actorKey) && canUseReferralIntake(viewer.data?.role);
  const identity = enabled ? JSON.stringify([actorKey, fileId]) : "";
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
      const result = await apiRef.current<T>(path, { ...options, signal: controller.signal });
      if (active.current !== generation || controller.signal.aborted) throw new DOMException("The active partner file changed.", "AbortError");
      return result;
    } finally {
      generation.controller.signal.removeEventListener("abort", abort);
      options.signal?.removeEventListener("abort", abort);
    }
  }, [identity]);
  return { call, identity, enabled, viewer };
}
export const partnerError = (error: unknown) => error instanceof Error ? error.message : "This action could not be completed.";
export const isPartnerAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
