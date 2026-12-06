import type { QueryClient } from "@tanstack/react-query";
import { ApiError, type ApiOptions } from "./api";
import { partnerViewerKey } from "./partnerWorkspace";

type Viewer = Parameters<typeof partnerViewerKey>[0];
type Call = <T>(path: string, options?: ApiOptions) => Promise<T>;
/** Session-owned draft writes may outlive their page, but never a firm or permission change. */
export function partnerDraftTaskCall(api: Call, client: QueryClient, viewer: Viewer): Call {
  const expected = partnerViewerKey(viewer), key = ["auth-me", viewer.authScope];
  return async <T,>(path: string, options: ApiOptions = {}): Promise<T> => {
    const current = () => Boolean(expected && client.getQueryState(key)?.status !== "error" && partnerViewerKey({ authReady: true, authScope: viewer.authScope, data: client.getQueryData(key) }) === expected);
    const controller = new AbortController(), abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    const unsubscribe = client.getQueryCache().subscribe(() => { if (!current()) controller.abort(); });
    try {
      if (!current() || options.signal?.aborted) throw new ApiError(403, "The active partner firm or permissions changed. Reopen the draft from your current workspace.");
      const result = await api<T>(path, { ...options, signal: controller.signal });
      if (!current()) throw new ApiError(403, "The active partner firm or permissions changed.");
      if (controller.signal.aborted) throw new DOMException("The draft operation was cancelled.", "AbortError");
      return result;
    } catch (error) {
      if (!current()) throw new ApiError(403, "The active partner firm or permissions changed.");
      throw error;
    } finally { unsubscribe(); options.signal?.removeEventListener("abort", abort); }
  };
}
