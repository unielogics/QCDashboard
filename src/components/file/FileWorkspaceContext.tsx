"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCurrentUser } from "@/hooks/useApi";
import { useSessionActivity } from "@/components/shell/SessionActivityProvider";
import { FileWorkspaceExitGuards, FILE_WORKSPACE_LABELS, fileWorkspaceHref, isFileWorkspaceSaved, type FileWorkspaceRequest, type FileWorkspaceSaved, type FileWorkspaceTool } from "@/lib/fileWorkspace";
import styles from "./FileWorkspaceContext.module.css";

type Scope = { intakeId: string; profileId?: string | null; pageMode: boolean; tool?: FileWorkspaceTool };
type Context = Scope & { href: (request: FileWorkspaceRequest) => string; saved: () => void; registerExit: (guard: () => Promise<void>) => () => void; exit: () => Promise<boolean>; navigate?: (request: FileWorkspaceRequest) => Promise<boolean>; navigating: boolean };
const WorkspaceContext = createContext<Context | null>(null);
export const FILE_WORKSPACE_CHANNEL = "qc-file-workspaces-v1";
export function FileWorkspaceProvider({ value, children, onNavigate }: { value: Scope; children: ReactNode; onNavigate?: (request: FileWorkspaceRequest) => void }) {
  const staff = useCurrentUser(), staffId = staff.data?.id, authScope = staff.authReady !== false ? staff.authScope ?? staffId ?? null : null;
  const scope = [authScope ?? "", value.intakeId, value.profileId ?? ""].join(":");
  const current = useRef(scope); current.current = scope;
  const { add: addActivity } = useSessionActivity();
  const [notice, setNotice] = useState<{ scope: string; eventId: string } | null>(null), channel = useRef<BroadcastChannel | null>(null);
  const [guards] = useState(() => new FileWorkspaceExitGuards());
  const [navigating, setNavigating] = useState(false), navigation = useRef(false), mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const registerExit = useCallback((guard: () => Promise<void>) => guards.register(scope, guard), [guards, scope]);
  const exit = useCallback(() => guards.exit(scope, () => mounted.current && current.current === scope), [guards, scope]);
  useEffect(() => { setNavigating(false); navigation.current = false; return () => guards.clear(scope); }, [guards, scope]);
  const navigate = useCallback(async (request: FileWorkspaceRequest) => {
    if (!value.pageMode || !onNavigate || navigation.current) return false;
    const captured = scope; navigation.current = true; setNavigating(true);
    try {
      if (!await exit() || !mounted.current || current.current !== captured) return false;
      onNavigate(request); return true;
    } finally {
      if (mounted.current && current.current === captured) { navigation.current = false; setNavigating(false); }
    }
  }, [exit, onNavigate, scope, value.pageMode]);
  useEffect(() => {
    setNotice(null);
    if (!authScope || !staffId || typeof BroadcastChannel === "undefined") return;
    const opened = new BroadcastChannel(FILE_WORKSPACE_CHANNEL), seen = new Set<string>(); channel.current = opened;
    opened.onmessage = event => {
      const row: unknown = event.data;
      if (current.current !== scope || !isFileWorkspaceSaved(row) || row.authScope !== authScope || row.intakeId !== value.intakeId || value.profileId && row.profileId !== value.profileId || seen.has(row.eventId)) return;
      seen.add(row.eventId); if (seen.size > 200) seen.delete(seen.values().next().value!);
      const recorded = addActivity?.({ id: "file-workspace:" + row.eventId, title: "Changes saved in another tab",
        body: FILE_WORKSPACE_LABELS[row.tool] + ". This tab and its drafts are unchanged.",
        href: fileWorkspaceHref(row.intakeId, { tool: row.tool }), profileId: row.profileId, intakeId: row.intakeId });
      if (recorded !== false) setNotice({ scope, eventId: row.eventId });
    };
    return () => { opened.close(); if (channel.current === opened) channel.current = null; };
  }, [addActivity, authScope, scope, staffId, value.intakeId, value.profileId]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(null), 3000); return () => window.clearTimeout(timer); }, [notice]);
  const saved = useCallback(() => {
    if (!authScope || !value.profileId || !value.tool || current.current !== scope) return;
    const message: FileWorkspaceSaved = { version: 1, type: "saved", eventId: crypto.randomUUID(), intakeId: value.intakeId, profileId: value.profileId, authScope, tool: value.tool };
    channel.current?.postMessage(message);
  }, [authScope, scope, value.intakeId, value.profileId, value.tool]);
  const href = useCallback((request: FileWorkspaceRequest) => fileWorkspaceHref(value.intakeId, request), [value.intakeId]);
  const context = useMemo(() => ({ intakeId: value.intakeId, profileId: value.profileId, pageMode: value.pageMode, tool: value.tool, href, saved, registerExit, exit,
    navigate: value.pageMode && onNavigate ? navigate : undefined, navigating }), [value.intakeId, value.profileId, value.pageMode, value.tool, href, saved, registerExit, exit, navigate, navigating, onNavigate]);
  return <WorkspaceContext.Provider value={context}>{notice?.scope === scope ? <div className={styles.notice} role="status"><strong>Changes were saved in another tab.</strong><p>This tab and its drafts are unchanged. Available in Alerts.</p><div className={styles.actions}><ActionIcon icon="refresh" label={"Refresh file in a new tab"} className="btn btn-sm" href={"/files/" + encodeURIComponent(value.intakeId)} target="_blank" rel="noopener noreferrer" /><button type="button" className="btn btn-sm" onClick={() => setNotice(null)}>Dismiss</button></div></div> : null}{children}</WorkspaceContext.Provider>;
}
export const useFileWorkspace = () => useContext(WorkspaceContext);
export function useFileWorkspaceDirty(dirty: boolean, busy = false) {
  const workspace = useFileWorkspace();
  useEffect(() => { if (!workspace?.pageMode) return; const warn = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ""; } }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [workspace?.pageMode, dirty, busy]);
}
export function FileWorkspaceBackLink() {
  const context = useFileWorkspace();
  if (!context) return null;
  const href = "/files/" + encodeURIComponent(context.intakeId);
  return <a className="btn btn-sm" href={href} onClick={event => { event.preventDefault(); void context.exit().then(ok => { if (ok) window.location.assign(href); }); }}>Back to file</a>;
}
export function FileWorkspaceLink({ children, className = "btn btn-sm", disabled, ...request }: FileWorkspaceRequest & { children: ReactNode; className?: string; disabled?: boolean }) {
  const context = useFileWorkspace();
  if (!context) return null;
  return <a className={className} href={disabled ? undefined : context.href(request)} target={context.navigate ? undefined : "_blank"} rel={context.navigate ? undefined : "noopener noreferrer"} aria-disabled={disabled || context.navigating || undefined}
    onClick={event => {
      if (disabled || context.navigating) { event.preventDefault(); return; }
      if (context.navigate && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) { event.preventDefault(); void context.navigate(request); }
    }}>{children}</a>;
}
