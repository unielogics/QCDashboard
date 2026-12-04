"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { BackgroundSaveStore, type BackgroundSaveTask } from "@/lib/backgroundSaves";
import { Btn } from "@/components/ds";
import styles from "./BackgroundSaveProvider.module.css";
import { useSessionActivity } from "./SessionActivityProvider";

const BackgroundSaves = createContext<BackgroundSaveStore | null>(null);

export function BackgroundSaveProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new BackgroundSaveStore());
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    store.activate();
    return () => {
      mounted.current = false;
      store.deactivate();
      // Strict Mode replays effects; a real session unmount aborts its work.
      queueMicrotask(() => { if (!mounted.current) store.dispose(); });
    };
  }, [store]);
  return <BackgroundSaves.Provider value={store}>{children}<BackgroundSaveFeedback /></BackgroundSaves.Provider>;
}

export function useBackgroundSaves() {
  const store = useContext(BackgroundSaves);
  if (!store) throw new Error("Background saves require the signed-in session provider.");
  const tasks = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return {
    tasks,
    start: store.start,
    findLatest: store.findLatest,
    isPendingProfile: store.isPendingProfile,
    retrySave: store.retrySave,
    retryRefresh: store.retryRefresh,
    dismiss: store.dismiss,
  };
}

function statusText(task: BackgroundSaveTask): string {
  if (task.status === "saving") return "Saving… You can continue working.";
  if (task.status === "refreshing") return "Saved. Updating the financial view…";
  if (task.status === "success") return "Saved and updated.";
  if (task.status === "saved_needs_refresh") return "Saved. The financial view still needs to refresh.";
  return "Not confirmed saved. Review your retained draft.";
}

function BackgroundSaveFeedback() {
  const { tasks, retrySave, retryRefresh, dismiss } = useBackgroundSaves();
  const { add } = useSessionActivity();
  const visible = tasks.filter(task => !task.dismissed).slice().reverse();
  useEffect(() => {
    for (const task of tasks) if (task.status === "success") add?.({ id: `background-save:${task.id}`, title: `${task.label} saved`,
      body: "Saved and updated.", href: task.reviewHref, profileId: task.profileId, createdAt: task.updatedAt });
    const timers = tasks.filter(task => task.status === "success" && !task.dismissed).map(task => window.setTimeout(() => dismiss(task.id), Math.max(0, task.updatedAt + 3000 - Date.now())));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [add, dismiss, tasks]);
  if (!visible.length) return null;
  return <aside className={styles.stack} aria-label="Background saves" aria-live="polite" aria-relevant="additions text">
    {visible.map(task => {
      const pending = task.status === "saving" || task.status === "refreshing";
      const blocking = pending || task.status === "saved_needs_refresh" || task.status === "save_error" && task.retryable;
      const failed = task.status === "save_error" || task.status === "saved_needs_refresh";
      const reviewHref = task.reviewHref?.startsWith("/") && !task.reviewHref.startsWith("//") ? task.reviewHref : null;
      return <section key={task.id} className={`${styles.task} ${task.status === "success" ? styles.success : failed ? styles.error : ""}`} aria-label={`${task.label} save status`}>
        <div className={styles.heading}><span className={pending ? styles.spinner : styles.marker} aria-hidden="true">{pending ? "" : task.status === "success" ? "✓" : "!"}</span><strong>{task.label}</strong>{!blocking ? <button type="button" className={styles.dismiss} aria-label={`Dismiss ${task.label} save status`} onClick={() => dismiss(task.id)}>×</button> : null}</div>
        <p>{statusText(task)}</p>
        {failed && task.error ? <p className={styles.detail}>{task.error}</p> : null}
        {failed ? <div className={styles.actions}>
          {reviewHref ? <Link className="btn sm" href={reviewHref}>Review</Link> : null}
          {task.status === "save_error" && task.retryable ? <Btn size="sm" onClick={() => retrySave(task.id)}>Confirm save</Btn> : null}
          {task.status === "saved_needs_refresh" ? <Btn size="sm" onClick={() => retryRefresh(task.id)}>Refresh view</Btn> : null}
        </div> : null}
      </section>;
    })}
  </aside>;
}
