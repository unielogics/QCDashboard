import { ApiError } from "@/lib/api";

export type CommunicationChannel = "sms" | "email";
export type DeliveryAction = "retry" | "resolve_consent" | "review_contact" | "contact_support" | "refresh" | "none";

/** The server checks the current recipient, consent and previous handoffs. */
export interface CommunicationDelivery {
  status: string;
  label: string;
  reason?: string | null;
  action: DeliveryAction;
  can_retry: boolean;
}

export interface DeliveryInput {
  channel: CommunicationChannel;
  status: string;
  detail?: string | null;
  direction?: "inbound" | "outbound";
  delivery?: CommunicationDelivery | null;
  canRetry?: boolean;
}

const accepted = new Set(["sent", "accepted", "provider_accepted", "submitted", "delivered", "opened", "received", "queued"]);
const pending = new Set(["sending", "processing", "pending", "claimed", "retrying"]);
const uncertain = new Set(["uncertain", "unknown", "sent_not_recorded", "delivery_unknown"]);
const failed = new Set(["failed", "blocked", "undelivered", "rejected", "bounced", "complained"]);

export function communicationDelivery(input: DeliveryInput) {
  const status = (input.delivery?.status || input.status || "unknown").toLowerCase();
  const inbound = input.direction === "inbound";
  const isUncertain = uncertain.has(status);
  const isPending = pending.has(status);
  const isAccepted = inbound || accepted.has(status);
  const isFailure = !inbound && failed.has(status);
  const canRetry = isFailure && !isAccepted && !isPending && !isUncertain && Boolean(input.delivery?.can_retry ?? input.canRetry);
  const defaultLabel = inbound ? "Received"
    : status === "delivered" ? "Delivered"
      : status === "opened" ? "Opened"
        : status === "queued" ? "Queued"
          : isAccepted ? "Sent"
            : isPending ? "Sending…"
              : isUncertain ? "Delivery unconfirmed"
                : isFailure ? "Couldn’t deliver" : "Delivery status unavailable";
  const requestedAction = input.delivery?.action;
  const action: DeliveryAction = inbound ? "none"
    : canRetry ? "retry"
      : requestedAction === "retry" ? "refresh"
        : requestedAction ?? (isUncertain || isPending || isFailure ? "refresh" : "none");
  const tone: "ok" | "warn" | "bad" | "mut" | "acc" = inbound ? "acc"
    : isUncertain || isPending || status === "queued" ? "warn"
      : isFailure ? "bad" : isAccepted ? "ok" : "mut";
  return {
    status,
    label: input.delivery?.label || defaultLabel,
    reason: input.delivery?.reason || input.detail || (isUncertain ? "The provider may have accepted this message. Check its status before sending again." : null),
    action,
    can_retry: canRetry,
    accepted: isAccepted,
    pending: isPending,
    uncertain: isUncertain,
    failed: isFailure,
    tone,
  };
}

export function deliveryAccepted(input: DeliveryInput): boolean {
  return communicationDelivery(input).accepted;
}

/** Conflict/timeouts may represent an already-claimed request: recover its key. */
export function isDefiniteDeliveryRejection(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 400 && error.status < 500
    && ![408, 409, 425, 429].includes(error.status);
}

export interface CommunicationDeliveryRecovery {
  dispatch_id: string;
  delivery: CommunicationDelivery;
  thread_id?: string | null;
  message_id?: string | null;
  sms_message_id?: string | null;
  loan_id?: string | null;
}
