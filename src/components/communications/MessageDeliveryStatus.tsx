"use client";

import { Btn, BtnLink, CellChip, cx } from "@/components/ds";
import { communicationDelivery, type DeliveryInput } from "@/lib/communicationDelivery";
import styles from "./MessageDeliveryStatus.module.css";

/** One delivery vocabulary and recovery control for file and loan messages. */
export function MessageDeliveryStatus({
  retrying = false, disabled = false, retryDisabled = false, variant = "inline", onRetry, onRefresh,
  onResolveConsent, contactHref, onReviewContact, className, ...input
}: DeliveryInput & {
  retrying?: boolean;
  disabled?: boolean;
  /** A sending prerequisite must not disable a read-only status check. */
  retryDisabled?: boolean;
  variant?: "inline" | "notice";
  onRetry?: () => void;
  onRefresh?: () => void;
  onResolveConsent?: () => void;
  contactHref?: string | null;
  onReviewContact?: () => void;
  className?: string;
}) {
  const state = communicationDelivery(input);
  const busy = disabled || retrying;
  return <div className={cx(styles.status, variant === "notice" && styles.notice, className)}
    role={variant === "notice" ? state.failed ? "alert" : "status" : undefined}
    data-tone={state.tone} data-delivery-status={state.status} data-delivery-action={state.action}>
    <CellChip tone={state.tone}>{retrying ? "Sending…" : state.label}</CellChip>
    {state.reason && <span className={styles.reason}>{state.reason}</span>}
    {state.can_retry && onRetry ? <Btn size="sm" disabled={busy || retryDisabled} onClick={onRetry}>{retrying ? "Sending…" : "Retry send"}</Btn>
      : state.action === "resolve_consent" && onResolveConsent ? <Btn size="sm" disabled={busy} onClick={onResolveConsent}>Review consent</Btn>
        : state.action === "review_contact" && onReviewContact ? <Btn size="sm" disabled={busy} onClick={onReviewContact}>Review contact</Btn>
          : state.action === "review_contact" && contactHref ? <BtnLink size="sm" href={contactHref}>Review contact</BtnLink>
            : null}
    {onRefresh && (state.action !== "none" || state.uncertain || state.pending) && <Btn size="sm" disabled={busy} onClick={onRefresh}>{state.uncertain || state.pending ? "Check delivery status" : "Refresh status"}</Btn>}
  </div>;
}
