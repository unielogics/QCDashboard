"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const FILE_STATUS_DELAY_MS = 5000;

export type DelayedFileStatusChange = {
  fileId: string;
  fileName: string;
  targetStatus: string;
  targetLabel: string;
  note?: string;
};

export type DelayedFileStatusState<T extends DelayedFileStatusChange = DelayedFileStatusChange> = {
  phase: "waiting" | "saving" | "success" | "error";
  change: T;
  scope: string;
  secondsLeft: number;
  remainingRatio: number;
  error?: string;
  focusReturnTarget?: HTMLElement | null;
};

/** No read, resolve or mutation starts until the full Undo window expires. */
export function useDelayedFileStatus<T extends DelayedFileStatusChange>({
  scope,
  onCommit,
}: {
  scope: string | null;
  onCommit: (change: T) => Promise<void>;
}) {
  const [state, setState] = useState<DelayedFileStatusState<T> | null>(null);
  const active = useRef<DelayedFileStatusState<T> | null>(null);
  const scopeRef = useRef(scope); scopeRef.current = scope;
  const commitRef = useRef(onCommit); commitRef.current = onCommit;
  const mounted = useRef(false);
  const revision = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = useCallback(() => {
    if (timeout.current !== null) clearTimeout(timeout.current);
    if (interval.current !== null) clearInterval(interval.current);
    timeout.current = null;
    interval.current = null;
  }, []);

  const clear = useCallback(() => {
    revision.current += 1;
    clearTimers();
    active.current = null;
    if (mounted.current) setState(null);
  }, [clearTimers]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      revision.current += 1;
      clearTimers();
      active.current = null;
    };
  }, [clearTimers]);

  useEffect(() => {
    if (active.current && active.current.scope !== scope) clear();
  }, [scope, clear]);

  const schedule = useCallback((change: T): boolean => {
    if (!mounted.current || !scope || scopeRef.current !== scope) return false;
    if (active.current?.scope === scope && ["waiting", "saving"].includes(active.current.phase)) return false;
    clearTimers();
    const job = ++revision.current;
    const deadline = performance.now() + FILE_STATUS_DELAY_MS;
    const focusReturnTarget = active.current?.phase === "error" && active.current.change === change
      ? active.current.focusReturnTarget
      : document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const initial: DelayedFileStatusState<T> = { phase: "waiting", change, scope, secondsLeft: 5, remainingRatio: 1, focusReturnTarget };
    active.current = initial;
    setState(initial);
    const current = () => mounted.current && revision.current === job && scopeRef.current === scope;
    const show = (next: DelayedFileStatusState<T>) => {
      if (!current()) return;
      active.current = next;
      setState(next);
    };
    const save = async () => {
      if (!current()) return;
      const remaining = deadline - performance.now();
      if (remaining > 0) {
        timeout.current = setTimeout(() => { void save(); }, remaining);
        return;
      }
      clearTimers();
      show({ ...initial, phase: "saving", secondsLeft: 0, remainingRatio: 0 });
      try {
        await commitRef.current(change);
        if (!current()) return;
        show({ ...initial, phase: "success", secondsLeft: 0, remainingRatio: 0 });
        timeout.current = setTimeout(() => { if (current()) clear(); }, 4000);
      } catch (error) {
        show({ ...initial, phase: "error", secondsLeft: 0, remainingRatio: 0, error: error instanceof Error ? error.message : "The status could not be saved. Try again." });
      }
    };
    interval.current = setInterval(() => {
      if (!current() || active.current?.phase !== "waiting") return;
      const remaining = Math.max(0, deadline - performance.now());
      show({ ...initial, secondsLeft: Math.max(1, Math.ceil(remaining / 1000)), remainingRatio: remaining / FILE_STATUS_DELAY_MS });
    }, 50);
    timeout.current = setTimeout(() => { void save(); }, FILE_STATUS_DELAY_MS);
    return true;
  }, [scope, clearTimers, clear]);

  const cancel = useCallback(() => {
    if (active.current?.phase === "waiting") clear();
  }, [clear]);
  const dismiss = useCallback(() => {
    if (active.current?.phase !== "saving") clear();
  }, [clear]);
  const retry = useCallback(() => {
    const previous = active.current;
    if (previous?.phase === "error" && previous.scope === scopeRef.current) schedule(previous.change);
  }, [schedule]);
  const visible = state?.scope === scope ? state : null;
  return { state: visible, schedule, cancel, dismiss, retry, busy: visible?.phase === "waiting" || visible?.phase === "saving" };
}
