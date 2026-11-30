"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { standingFinished, standingPollMs, type ReviewStanding } from "@/lib/reviewStanding";

/**
 * Ask where one file's review stands, and keep asking: often while a review is
 * on its way or running, seldom once it has settled, and not at all while the
 * tab is in the background.
 *
 * `onFinished` fires when the file shows a newer review than it did at the last
 * look, so the page can load it. The first look never fires it.
 */
export function useReviewStanding({ fileId, enabled, read, onFinished }: {
  fileId: string | null | undefined;
  enabled: boolean;
  read: (signal: AbortSignal) => Promise<ReviewStanding>;
  onFinished?: (now: ReviewStanding, before: ReviewStanding) => void;
}): ReviewStanding | null {
  const readRef = useRef(read);
  readRef.current = read;
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;
  const query = useQuery({
    queryKey: ["review-standing", fileId],
    queryFn: ({ signal }) => readRef.current(signal),
    enabled: Boolean(fileId) && enabled,
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
    refetchOnWindowFocus: true,
    // Stop asking once the server refuses (no access to it, or a backend that predates it).
    refetchInterval: (current) => current.state.status === "error" ? false : standingPollMs(current.state.data?.state),
  });
  const last = useRef<{ fileId: string | null | undefined; standing: ReviewStanding } | null>(null);
  useEffect(() => {
    const next = query.data;
    if (!next) return;
    // Another file's last answer is not this file's "before".
    const held = last.current;
    const before = held && held.fileId === fileId ? held.standing : null;
    last.current = { fileId, standing: next };
    if (before && standingFinished(before, next)) finishedRef.current?.(next, before);
  }, [query.data, fileId]);
  return query.data ?? null;
}
