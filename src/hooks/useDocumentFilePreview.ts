"use client";

import { useCallback, useRef } from "react";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { loadDocumentFilePreview } from "@/lib/documentFilePreview";
import type { DocumentFileOption } from "@/lib/documentFileSelect";

/** Spread into DocumentFileSelect; only the highlighted document is authorized and read. */
export function useDocumentFilePreview({ profileId, bucketId }: { profileId?: string | null; bucketId?: string | null } = {}) {
  const api = useAuthedApi(), user = useCurrentUser();
  const scopeKey = JSON.stringify([user.authReady ? user.authScope : null, profileId || null, bucketId || null]);
  const live = useRef(scopeKey); live.current = scopeKey;
  const loadPreview = useCallback((file: DocumentFileOption, signal: AbortSignal) => {
    if (!user.authReady) throw new Error("Sign in before previewing this file.");
    return loadDocumentFilePreview(file, { profileId, bucketId }, api, () => live.current === scopeKey, signal);
  }, [api, bucketId, profileId, scopeKey, user.authReady]);
  return { scopeKey, loadPreview };
}
