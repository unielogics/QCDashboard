"use client";

import { useEffect, useId, useRef, useState } from "react";
import { UnifiedThreadConversation } from "@/components/communications/UnifiedThreadConversation";
import { Icon } from "@/components/design-system/Icon";
import { useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import styles from "./FileInternalNotesPanel.module.css";

export type FileInternalNotesPanelProps = {
  intakeId: string;
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  id?: string;
};

/** Keep a file's note composer mounted while its panel is collapsed. */
export function FileInternalNotesPanel({ intakeId, open, onOpenChange, className, id }: FileInternalNotesPanelProps) {
  const user = useCurrentUser();
  const authScope = user.authReady === false ? null : user.authScope ?? user.data?.id ?? null;
  const scope = authScope ? `${authScope}:${intakeId}` : null;
  const [mountedScope, setMountedScope] = useState<string | null>(open ? scope : null);
  useEffect(() => { if (open && scope) setMountedScope(scope); }, [scope, open]);
  return <section id={id} className={[styles.panel, className].filter(Boolean).join(" ")} hidden={!open} aria-label="Internal file notes">
    <header className={styles.header}>
      <h3>Internal notes</h3>
      {onOpenChange ? <button type="button" onClick={() => onOpenChange(false)} aria-label="Collapse internal notes">Collapse</button> : null}
    </header>
    <p className={styles.description}>Selected notes can inform future staff AI replies.</p>
    <div className={styles.body}>
      {scope && mountedScope === scope ? <UnifiedThreadConversation key={scope} threadId={`intake:${intakeId}:internal`} compact active={open} emptyLabel="No internal notes yet." /> : null}
    </div>
  </section>;
}

/** A nonmodal file-scoped notes dock; opening it never changes the page grid. */
export function FileInternalNotesDock({ intakeId, open, onOpenChange, className }: Omit<FileInternalNotesPanelProps, "onOpenChange" | "id"> & { onOpenChange: (open: boolean) => void }) {
  const user = useCurrentUser();
  const panelId = useId(), trigger = useRef<HTMLButtonElement>(null);
  const permitted = user.authReady !== false && (user.data?.role === Role.SUPER_ADMIN || user.data?.role === Role.LOAN_EXEC);
  const close = () => {
    onOpenChange(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  if (!permitted) return null;
  return <aside className={[styles.dock, className].filter(Boolean).join(" ")} aria-label="File internal notes access"
    onKeyDown={event => { if (open && event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <FileInternalNotesPanel intakeId={intakeId} id={panelId} open={open} onOpenChange={close} className={styles.dockedPanel} />
    <button ref={trigger} type="button" className={styles.toggle} aria-expanded={open} aria-controls={panelId}
      aria-label={open ? "Close internal notes" : "Expand internal notes"} onClick={() => open ? close() : onOpenChange(true)}>
      <Icon name="chat" size={16} aria-hidden="true" /><span>Internal notes</span><Icon name={open ? "chevD" : "chevU"} size={14} aria-hidden="true" />
    </button>
  </aside>;
}
