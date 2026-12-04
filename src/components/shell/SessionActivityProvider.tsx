"use client";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { SessionActivityStore, type SessionActivity } from "@/lib/sessionActivity";

const SessionActivityContext = createContext<SessionActivityStore | null>(null);
const EMPTY: readonly SessionActivity[] = [];
const emptySubscribe = () => () => {};
const emptySnapshot = () => EMPTY;
/** Parent SessionProviders is keyed by principal/session/organisation. No disk storage. */
export function SessionActivityProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new SessionActivityStore());
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true; store.activate();
    return () => {
      mounted.current = false; store.deactivate();
      queueMicrotask(() => { if (!mounted.current) store.dispose(); });
    };
  }, [store]);
  return <SessionActivityContext.Provider value={store}>{children}</SessionActivityContext.Provider>;
}
/** Optional for isolated legacy surfaces; the signed-in app always supplies it. */
export function useSessionActivity() {
  const store = useContext(SessionActivityContext);
  const items = useSyncExternalStore(store?.subscribe ?? emptySubscribe, store?.getSnapshot ?? emptySnapshot, emptySnapshot);
  return { items, add: store?.add, markRead: store?.markRead, markAllRead: store?.markAllRead, dismiss: store?.dismiss };
}
