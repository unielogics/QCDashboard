"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { useDocumentFilePreview } from "@/hooks/useDocumentFilePreview";
import { Icon } from "@/components/design-system/Icon";
import { useDevUser } from "@/hooks/useApi";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { documentVersionLabel } from "@/lib/documentVersions";
import { fetchLoanImagePreview, loanFileHasImagePreview, loanPreviewPosition, type LoanPreviewFile } from "@/lib/loanImagePreview";
import styles from "./LoanImagePreview.module.css";

type Target = { file: LoanPreviewFile; anchor: HTMLElement; focusTarget: HTMLElement; pinned: boolean; scope: string };
type PreviewContext = {
  profileId: string;
  show: (file: LoanPreviewFile, anchor: HTMLElement, options?: { pinned?: boolean; focusTarget?: HTMLElement; immediate?: boolean; fromFocus?: boolean }) => void;
  leave: () => void; cancelLeave: () => void; hide: () => void; consumeRestoredFocus: (element: HTMLElement) => boolean; escapeEpoch: number; activeId?: string; previewId: string;
};
const Context = createContext<PreviewContext | null>(null);
const nullToken = async () => null;

/** Preview is read-only local state, independent of worksheet selection and document mapping. */
export function LoanImagePreviewProvider({ profileId, contextKey, onOpenSource, children }: { profileId: string; contextKey: string; onOpenSource: (fileId: string, hash?: string) => void; children: ReactNode }) {
  const { getToken, isSignedIn } = useConsoleAuth(); const devUser = useDevUser();
  const scope = JSON.stringify([profileId, contextKey]);
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef(target); targetRef.current = target?.scope === scope ? target : null;
  const [result, setResult] = useState<{ key: string; url?: string; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [escapeEpoch, setEscapeEpoch] = useState(0);
  const [position, setPosition] = useState<ReturnType<typeof loanPreviewPosition>>();
  const panel = useRef<HTMLDivElement>(null);
  const delay = useRef<ReturnType<typeof setTimeout>>();
  const leaveDelay = useRef<ReturnType<typeof setTimeout>>();
  const generation = useRef(0);
  const restoredFocus = useRef<HTMLElement | null>(null);
  const consumeRestoredFocus = useCallback((element: HTMLElement) => { if (restoredFocus.current !== element) return false; restoredFocus.current = null; return true; }, []);
  const restoreFocus = useCallback((element: HTMLElement) => { requestAnimationFrame(() => { if (element.isConnected) { restoredFocus.current = element; element.focus({ preventScroll: true }); } }); }, []);
  const previewId = useId();
  const key = target?.scope === scope ? JSON.stringify([scope, target.file.file_id, target.file.content_hash ?? "", retry]) : "";
  const previewFile = target?.scope === scope ? target.file : undefined;
  const cancelLeave = useCallback(() => { clearTimeout(leaveDelay.current); clearTimeout(delay.current); }, []);
  const hide = useCallback(() => { cancelLeave(); generation.current += 1; setTarget(null); }, [cancelLeave]);
  const show = useCallback<PreviewContext["show"]>((file, anchor, options = {}) => {
    if (options.fromFocus && restoredFocus.current === anchor) { restoredFocus.current = null; return; }
    cancelLeave();
    if (!loanFileHasImagePreview(file)) { hide(); return; }
    const next = { file, anchor, focusTarget: options.focusTarget ?? anchor, pinned: options.pinned ?? false, scope };
    if (options.immediate || options.pinned) setTarget(next);
    else delay.current = setTimeout(() => setTarget(next), 180);
  }, [cancelLeave, hide, scope]);
  const leave = useCallback(() => { clearTimeout(delay.current); if (!targetRef.current?.pinned) leaveDelay.current = setTimeout(hide, 220); }, [hide]);
  useEffect(() => { hide(); }, [contextKey, hide, profileId]);
  useEffect(() => () => { clearTimeout(delay.current); clearTimeout(leaveDelay.current); generation.current += 1; }, []);
  useEffect(() => {
    if (!previewFile) return;
    const controller = new AbortController(); const request = ++generation.current; let ownedUrl = "";
    setResult({ key });
    void fetchLoanImagePreview({ profileId, file: previewFile, signal: controller.signal, getToken: isSignedIn ? getToken : nullToken, devUser }).then((blob) => {
      if (controller.signal.aborted || generation.current !== request) return;
      ownedUrl = URL.createObjectURL(blob); setResult({ key, url: ownedUrl });
    }).catch((error: unknown) => { if (!controller.signal.aborted && generation.current === request) setResult({ key, error: error instanceof Error ? error.message : "The preview could not be loaded." }); });
    return () => { controller.abort(); if (ownedUrl) URL.revokeObjectURL(ownedUrl); };
    // Identity includes the exact profile/source/hash; moving its anchor doesn't reread bytes.
  }, [devUser, getToken, isSignedIn, key, profileId, previewFile]);
  useLayoutEffect(() => {
    if (!target || target.scope !== scope || !panel.current) return;
    const element = panel.current;
    if (typeof element.showPopover === "function" && !element.matches(":popover-open")) element.showPopover();
    if (target.pinned && !element.contains(document.activeElement)) element.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const place = () => {
      if (!target.anchor.isConnected || target.anchor.closest("[inert], [aria-hidden=true]")) { hide(); return; }
      const anchor = target.anchor.getBoundingClientRect();
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      if (anchor.bottom < 0 || anchor.top > viewport.height || anchor.right < 0 || anchor.left > viewport.width) { hide(); return; }
      setPosition(loanPreviewPosition(anchor, viewport, { width: 720, height: element.scrollHeight || 840 }));
    };
    place();
    window.addEventListener("resize", place); document.addEventListener("scroll", place, true);
    const resize = new ResizeObserver(place); resize.observe(element);
    return () => { resize.disconnect(); window.removeEventListener("resize", place); document.removeEventListener("scroll", place, true); };
  }, [hide, target, scope]);
  useEffect(() => {
    if (!target) return;
    const outside = (event: Event) => { const node = event.target as Node; if (!target.anchor.contains(node) && !target.focusTarget.contains(node) && !panel.current?.contains(node) && !(node instanceof Element && node.closest("[data-loan-file-picker]"))) hide(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      const restore = target.pinned || panel.current?.contains(document.activeElement);
      hide(); setEscapeEpoch((epoch) => epoch + 1);
      if (restore) restoreFocus(target.focusTarget);
    };
    document.addEventListener("pointerdown", outside, true); document.addEventListener("focusin", outside); document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("focusin", outside); document.removeEventListener("keydown", escape, true); };
  }, [hide, restoreFocus, target]);
  const activeId = target?.scope === scope ? target.file.file_id : undefined;
  const value = useMemo(() => ({ profileId, show, hide, leave, cancelLeave, consumeRestoredFocus, escapeEpoch, previewId, activeId }), [profileId, show, hide, leave, cancelLeave, consumeRestoredFocus, escapeEpoch, previewId, activeId]);
  const current = result?.key === key ? result : null;
  return <Context.Provider value={value}>{children}{target?.scope === scope ? <div id={previewId} ref={panel} popover="manual" role="dialog" aria-label={`Image preview: ${target.file.file_name}`} data-loan-image-preview className={styles.preview} style={position} onPointerEnter={cancelLeave} onPointerLeave={leave} onFocus={cancelLeave}>
    <div className={styles.previewHeading}><strong>{target.file.file_name}</strong><button type="button" aria-label="Close image preview" onClick={() => { const restore = panel.current?.contains(document.activeElement); hide(); if (restore) restoreFocus(target.focusTarget); }}><Icon name="x" size={15} /></button></div>
    {current?.error ? <div className={styles.failure} role="status"><p>{current.error}</p><ActionIcon icon="refresh" label={"Retry preview"} onClick={() => { panel.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true }); setRetry((attempt) => attempt + 1); }} /></div> : current?.url ? <img src={current.url} alt={target.file.file_name} onError={() => setResult({ key, error: "This image could not be displayed. Retry the preview or open its original source." })} /> : <p className={styles.loading} role="status">Loading image preview…</p>}
    <div className={styles.previewFooter}><small>Preview only · no changes</small><ActionIcon icon="eye" label={"Open source"} onClick={() => { const file = target.file; hide(); onOpenSource(file.file_id, file.content_hash ?? undefined); }} /></div>
  </div> : null}</Context.Provider>;
}

export function LoanImageName({ file, disabled = false }: { file: LoanPreviewFile; disabled?: boolean }) {
  const preview = useContext(Context);
  if (!preview || !loanFileHasImagePreview(file)) return <strong>{file.file_name}</strong>;
  return <button type="button" className={styles.fileName} disabled={disabled} aria-label={`Preview image ${file.file_name}`} aria-haspopup="dialog" aria-controls={preview.activeId === file.file_id ? preview.previewId : undefined} onPointerEnter={(event) => { if (event.pointerType !== "touch") preview.show(file, event.currentTarget); }} onPointerLeave={preview.leave} onFocus={(event) => preview.show(file, event.currentTarget, { fromFocus: true })} onBlur={preview.leave} onClick={(event) => preview.show(file, event.currentTarget, { pinned: true })}>{file.file_name}<Icon name="eye" size={12} /></button>;
}

/** The same searchable, dated source picker is used throughout the file workspace. */
export function LoanFilePicker({ files, value, onChange, disabled, label = "Source document", linkedIds = [] }: { files: LoanPreviewFile[]; value: string; onChange: (fileId: string) => void; disabled?: boolean; label?: string; linkedIds?: string[] }) {
  const context = useContext(Context);
  const preview = useDocumentFilePreview({ profileId: context?.profileId });
  return <DocumentFileSelect {...preview} ariaLabel={label} value={value} onChange={onChange} disabled={disabled}
    placeholder="Choose an uploaded document" clearLabel="No source selected"
    options={files.map(file => ({ id: file.file_id, fileName: file.file_name, uploadedAt: file.created_at,
      contentType: file.content_type, contentHash: file.content_hash,
      meta: [file.document_version_number ? documentVersionLabel(file) : "", linkedIds.includes(file.file_id) ? "Linked to this loan" : ""].filter(Boolean).join(" · ") }))} />;
}
