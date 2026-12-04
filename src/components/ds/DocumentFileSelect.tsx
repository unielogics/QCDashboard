"use client";

import { ActionIcon } from "./ActionIcon";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BucketFileReviewPanel, type BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import { Icon } from "@/components/design-system/Icon";
import { documentFileOptions, documentFileUploadLabel, type DocumentFileOption, type DocumentFileOrder } from "@/lib/documentFileSelect";
import { Btn, Callout, cx } from "./index";
import { Drawer } from "./Drawer";
import styles from "./DocumentFileSelect.module.css";

export type { DocumentFileOption, DocumentFileOrder } from "@/lib/documentFileSelect";
export type DocumentFileSelectProps = {
  value: string | null | undefined;
  options: readonly DocumentFileOption[];
  onChange: (id: string) => void;
  ariaLabel: string;
  placeholder?: string;
  clearLabel?: string;
  allowClear?: boolean;
  selectedOption?: DocumentFileOption | null;
  disabled?: boolean;
  loading?: boolean;
  id?: string;
  className?: string;
  scopeKey?: string;
  loadPreview?: (file: DocumentFileOption, signal: AbortSignal) => Promise<BucketFileReview>;
  query?: string;
  onQueryChange?: (query: string) => void;
  order?: DocumentFileOrder;
  onOrderChange?: (order: DocumentFileOrder) => void;
  /** The server filters/sorts the complete inventory before paginating it. */
  manualFiltering?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
};

export function DocumentFileSelect(props: DocumentFileSelectProps) {
  const { value, options, ariaLabel, disabled, loading, placeholder = "Choose an uploaded file…", selectedOption, className, id, scopeKey = "" } = props;
  const [openScope, setOpenScope] = useState<string | null>(null);
  const open = openScope === scopeKey && !disabled;
  const selected = options.find(file => file.id === value) || (selectedOption?.id === value ? selectedOption : null);
  useEffect(() => { setOpenScope(null); }, [disabled, scopeKey]);
  return <div className={cx(styles.field, className)}>
    <button id={id} type="button" className={styles.trigger} aria-label={ariaLabel} aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => setOpenScope(scopeKey)}>
      <span><b>{selected?.fileName || (value ? "Selected file · unavailable" : placeholder)}</b>{selected ? <small>{documentFileUploadLabel(selected.uploadedAt)}{selected.disabled ? " · unavailable" : ""}</small> : loading ? <small>Loading files…</small> : null}</span><Icon name="chevD" size={15} aria-hidden="true" />
    </button>
    {open ? <FilePicker key={scopeKey} {...props} onClose={() => setOpenScope(null)} /> : null}
  </div>;
}

function FilePicker({ value, options, onChange, ariaLabel, clearLabel = "No file selected", allowClear = true, selectedOption, loading, scopeKey = "", loadPreview, query: controlledQuery, onQueryChange, order: controlledOrder, onOrderChange, manualFiltering, hasMore, onLoadMore, loadingMore, onClose }: DocumentFileSelectProps & { onClose: () => void }) {
  const [query, setQuery] = useState(""), [order, setOrder] = useState<DocumentFileOrder>("newest");
  const search = controlledQuery ?? query, sort = controlledOrder ?? order;
  const files = useMemo(() => manualFiltering ? [...options] : documentFileOptions(options, search, sort), [manualFiltering, options, search, sort]);
  const initial = options.find(file => file.id === value) || (selectedOption?.id === value ? selectedOption : null);
  const [candidate, setCandidate] = useState<DocumentFileOption | null>(initial || (!value ? files.find(file => !file.disabled) || null : null));
  const [draftId, setDraftId] = useState(value || candidate?.id || ""), [mobilePreview, setMobilePreview] = useState(false), [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<{ key: string; review?: BucketFileReview; error?: string; denied?: boolean } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null), loader = useRef(loadPreview); loader.current = loadPreview;
  const currentOption = options.find(file => file.id === draftId);
  const activeFile = currentOption || candidate;
  const key = JSON.stringify([scopeKey, activeFile?.id, activeFile?.contentHash, activeFile?.contentType, activeFile?.fileName, activeFile?.uploadedAt, activeFile?.previewPath, activeFile?.bucketId, attempt]);
  const unavailable = Boolean(draftId && (currentOption?.disabled || !currentOption && (!manualFiltering || !candidate || candidate.disabled)));
  useEffect(() => { const frame = requestAnimationFrame(() => searchInput.current?.focus()); return () => cancelAnimationFrame(frame); }, []);
  useEffect(() => {
    if (!activeFile || unavailable || !loader.current) { setPreview(null); return; }
    const controller = new AbortController(); setPreview({ key });
    const timer = setTimeout(() => { void Promise.resolve().then(() => loader.current!(activeFile, controller.signal)).then(review => {
      if (controller.signal.aborted) return;
      if (review.file.id !== activeFile.id) throw new Error("The preview does not match the selected file.");
      setPreview({ key, review: { ...review, annotations: [] } });
    }).catch(error => { if (!controller.signal.aborted) setPreview({ key, error: error instanceof Error ? error.message : "The preview could not be loaded.", denied: [401, 403, 404].includes(Number(error?.status)) }); }); }, 120);
    return () => { clearTimeout(timer); controller.abort(); };
    // The key binds the source metadata; rebuilding an equivalent option object must not reread it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, unavailable]);
  const activePreview = preview?.key === key ? preview : null;
  const canUse = !loading && !activePreview?.denied && (draftId ? Boolean(activeFile) && !unavailable && (!loadPreview || Boolean(activePreview?.review)) : allowClear);
  const highlight = (file: DocumentFileOption | null) => { setCandidate(file); setDraftId(file?.id || ""); };
  const updateQuery = (next: string) => { setQuery(next); onQueryChange?.(next); };
  const updateOrder = (next: DocumentFileOrder) => { setOrder(next); onOrderChange?.(next); };
  const browse = (event: KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (event.currentTarget === searchInput.current && ["Home", "End"].includes(event.key)) return;
    const choices = files.filter(file => !file.disabled); if (!choices.length) return;
    event.preventDefault();
    const index = choices.findIndex(file => file.id === draftId), next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : event.key === "ArrowDown" ? Math.min(index + 1, choices.length - 1) : Math.max(index - 1, 0);
    highlight(choices[next]);
    requestAnimationFrame(() => { const row = list.current?.querySelector<HTMLElement>(`[data-file-index="${files.indexOf(choices[next])}"]`); row?.focus(); row?.scrollIntoView({ block: "nearest" }); });
  };
  return <Drawer open onClose={onClose} title={ariaLabel} sub="Find a file, review its preview, then use it." ariaLabel={`${ariaLabel} file picker`} width="xl" bodyClass={styles.body} footer={<><span className={styles.footerSelection}>{draftId ? activeFile?.fileName || "Selected file · unavailable" : clearLabel}</span><Btn onClick={onClose}>Cancel</Btn><Btn variant="pri" disabled={!canUse} onClick={() => { onChange(draftId); onClose(); }}>{draftId ? "Use file" : "Use no file"}</Btn></>}>
    <div className={styles.mobileTabs} role="group" aria-label="File picker view"><Btn size="sm" aria-pressed={!mobilePreview} onClick={() => setMobilePreview(false)}>Files</Btn><Btn size="sm" aria-pressed={mobilePreview} onClick={() => setMobilePreview(true)}>Preview</Btn></div>
    <div className={styles.workspace}>
      <section className={cx(styles.files, mobilePreview && styles.mobileHidden)} aria-label="File results">
        <label className={styles.search}>Search by filename<input className="field" ref={searchInput} value={search} onChange={event => updateQuery(event.target.value)} onKeyDown={browse} placeholder="Type a filename…" aria-label={`Search ${ariaLabel} by filename`} autoComplete="off" /></label>
        <div className={styles.sort} role="group" aria-label="Sort by upload date"><small>Upload date</small><Btn size="sm" aria-pressed={sort === "newest"} onClick={() => updateOrder("newest")}>Newest</Btn><Btn size="sm" aria-pressed={sort === "oldest"} onClick={() => updateOrder("oldest")}>Oldest</Btn></div>
        {loading ? <p className={styles.message} role="status">Loading files…</p> : null}
        <div ref={list} role="listbox" aria-label={`${ariaLabel} files`} aria-busy={loading || undefined} className={styles.results}>
          {allowClear ? <button type="button" role="option" aria-selected={!draftId} className={cx(styles.option, !draftId && styles.active)} onClick={() => highlight(null)}><span>{clearLabel}</span></button> : null}
          {files.map((file, index) => <button type="button" role="option" aria-selected={draftId === file.id} aria-disabled={file.disabled || loading || undefined} disabled={file.disabled || loading} key={file.id} data-file-index={index} tabIndex={draftId === file.id ? 0 : -1} className={cx(styles.option, draftId === file.id && styles.active)} onKeyDown={browse} onFocus={() => { if (!file.disabled) highlight(file); }} onClick={() => highlight(file)}><b>{file.fileName}</b><small>{documentFileUploadLabel(file.uploadedAt)}</small>{file.meta ? <small>{file.meta}</small> : null}{file.disabled ? <small>Unavailable</small> : null}</button>)}
        </div>
        {!loading && !files.length ? <p className={styles.message} role="status">{search.trim() ? "No matching filenames." : "No files are available."}</p> : null}
        {hasMore && onLoadMore ? <Btn disabled={loading || loadingMore} onClick={onLoadMore}>{loadingMore ? "Loading more…" : "Load more files"}</Btn> : null}
        {value ? <small className={styles.current}>Current selection: {initial?.fileName || "Selected file · unavailable"}. Browsing does not change it.</small> : null}
      </section>
      <section className={cx(styles.preview, !mobilePreview && styles.mobileHiddenPreview)} aria-label="Document preview">
        <div className={styles.previewHeading}><strong>{activeFile?.fileName || (draftId ? "Selected file · unavailable" : "Document preview")}</strong>{activeFile ? <small>{documentFileUploadLabel(activeFile.uploadedAt)}</small> : null}</div>
        {unavailable ? <Callout tone="warn">This file is unavailable. Choose an available file or cancel to keep the current selection.</Callout> : !activeFile ? <p className={styles.message}>Choose a file to preview it here.</p> : !loadPreview ? <p className={styles.message}>Preview is unavailable here. Open the source document to review it.</p> : activePreview?.error ? <div className={styles.message} role="alert"><p>{activePreview.error}</p><ActionIcon icon="refresh" label="Retry preview" onClick={() => setAttempt(value => value + 1)} /></div> : activePreview?.review ? <BucketFileReviewPanel key={key} embedded annotationsEnabled={false} reviewKey={key} loadReview={async () => activePreview.review!} onClose={() => {}} title="Document preview" /> : <p className={styles.message} role="status">Loading preview…</p>}
      </section>
    </div>
  </Drawer>;
}
