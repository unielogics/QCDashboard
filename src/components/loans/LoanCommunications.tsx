"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useEffect, useId, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Empty, Loading, Panel } from "@/components/ds";
import { ChatComposer } from "@/components/ds/ChatComposer";
import { AIIntakeEmailWorkspace } from "@/components/communications/AIIntakeClientCommunications";
import { SmsConsentControls, useSmsConsent, type SmsConsentState } from "@/components/communications/SmsConsentControls";
import { MessageDeliveryStatus } from "@/components/communications/MessageDeliveryStatus";
import { useAuthedApi } from "@/hooks/useApi";
import { LIVE_MESSAGE_QUERY_OPTIONS } from "@/lib/communications";
import { communicationDelivery, isDefiniteDeliveryRejection, type CommunicationDelivery, type CommunicationDeliveryRecovery } from "@/lib/communicationDelivery";
import { ApiError } from "@/lib/api";
import { smsStatusWords } from "@/lib/smsConsentWords";
import { servicingPath } from "@/lib/loanServicing";
import type { ServicingDetail } from "@/lib/loanServicing";
import type { User } from "@/lib/types";
import styles from "./LoanCommunications.module.css";

type SmsState = {
  phone: string | null;
  can_send: boolean;
  transactional_consented: boolean;
  opted_out: boolean;
  provider_available: boolean;
  blocked_reason: string | null;
};

type CommunicationContext = {
  loan_id: string;
  profile_id: string;
  intake_id: string | null;
  direct_client_contact_suppressed: boolean;
  suppression_reason: string | null;
  sms_state: SmsState;
};

type SmsMessage = {
  id: string;
  direction: "inbound" | "outbound";
  phone_e164: string;
  body: string | null;
  status: string;
  detail: string | null;
  created_at: string;
  delivery?: CommunicationDelivery;
  dispatch_id?: string | null;
  retry_of_message_id?: string | null;
};

type SmsConversation = {
  messages: SmsMessage[];
  sms_state: SmsState;
  delivery_warning: string | null;
  delivery_result: { ok: boolean; detail: string } | null;
  delivery?: CommunicationDelivery;
  dispatch_id?: string | null;
};

type SmsAttempt = { body: string; idempotency_key: string; messageId?: string; phase: "sending" | "failed" | "uncertain"; delivery?: CommunicationDelivery; replay?: boolean };

const errorText = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
const messageTime = (value: string) => new Date(value).toLocaleString("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
});

/** The established file email workspace keeps its older query keys. Give each
 * account and facility its own cache so changing accounts cannot reuse them. */
function LoanEmail({ context, loan }: { context: CommunicationContext; loan: ServicingDetail }) {
  const [emailCache] = useState(() => new QueryClient());
  useEffect(() => () => { emailCache.clear(); }, [emailCache]);
  return <QueryClientProvider client={emailCache}>
    <AIIntakeEmailWorkspace profileId={context.profile_id} intakeId={context.intake_id}
      clientName={loan.borrower_name} contactSuppressed={context.direct_client_contact_suppressed} />
  </QueryClientProvider>;
}

function LoanSms({ context, loan, user, active, refreshContext }: { context: CommunicationContext; loan: ServicingDetail; user: User; active: boolean; refreshContext: () => Promise<unknown> }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const endpoint = `${servicingPath}/${encodeURIComponent(loan.id)}/communications/sms`;
  const key = ["servicing-sms", user.id, loan.id, loan.profile_id];
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [deliveryWarning, setDeliveryWarning] = useState("");
  const [consentOpen, setConsentOpen] = useState(false);
  const [attempt, setAttempt] = useState<SmsAttempt | null>(null);
  const attemptRef = useRef<SmsAttempt | null>(null);
  const requestLock = useRef(false);
  const openedForPhone = useRef<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const consent = useSmsConsent(loan.profile_id, { scopeKey: user.id, enabled: active });
  const timeline = useRef<HTMLDivElement>(null);
  const conversation = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<SmsConversation>(endpoint, { signal }),
    enabled: active,
    retry: false,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
  const state = consent.data ?? conversation.data?.sms_state ?? context.sms_state;
  const suppressed = consent.data?.direct_client_contact_suppressed ?? context.direct_client_contact_suppressed;
  const blockedReason = suppressed
    ? consent.data?.suppression_reason || context.suppression_reason || "Direct client contact is disabled for this file."
    : consent.isError ? "Current text consent could not be checked. Refresh its status before sending."
      : state.blocked_reason || (!state.phone ? "Add the client's mobile number to the file to send a text." : !state.can_send ? "Review this client's text consent and SMS availability." : null);
  const missingConsent = Boolean(state.phone && !state.transactional_consented && !state.opted_out && !suppressed);
  const consentStatus = smsStatusWords(state);
  const currentAttemptMessage = attempt?.messageId ? conversation.data?.messages.find(message => message.id === attempt.messageId) : undefined;
  const currentDelivery: CommunicationDelivery | undefined = attempt?.phase === "sending"
    ? { status: "sending", label: "Sending…", action: "refresh", can_retry: false }
    : attempt?.phase === "uncertain" || attempt?.replay ? attempt.delivery
      : currentAttemptMessage?.delivery ?? attempt?.delivery;
  const unresolved = attempt?.phase === "sending" || attempt?.phase === "uncertain";
  function adoptAttempt(next: SmsAttempt | null) { attemptRef.current = next; setAttempt(next); }
  useEffect(() => {
    if (active && missingConsent && state.phone && openedForPhone.current !== state.phone) {
      openedForPhone.current = state.phone; setConsentOpen(true);
    }
  }, [active, missingConsent, state.phone]);
  useEffect(() => {
    if (!attempt || !currentDelivery || !communicationDelivery({ channel: "sms", status: currentDelivery.status, delivery: currentDelivery }).accepted) return;
    setDraft(current => current.trim() === attempt.body ? "" : current);
    attemptRef.current = null; setAttempt(null); setFeedback("Text accepted for delivery.");
  }, [attempt, currentDelivery]);
  const send = useMutation({
    mutationFn: (submitted: SmsAttempt) => api<SmsConversation>(submitted.messageId ? `${endpoint}/${encodeURIComponent(submitted.messageId)}/retry` : endpoint, {
      method: "POST", body: JSON.stringify(submitted.messageId ? { idempotency_key: submitted.idempotency_key } : { body: submitted.body, idempotency_key: submitted.idempotency_key }),
    }),
    onSuccess: (data, submitted) => {
      cache.setQueryData(key, data);
      setDeliveryWarning(data.delivery_warning || "");
      const message = data.messages.find(item => item.dispatch_id && item.dispatch_id === data.dispatch_id)
        ?? data.messages.slice().reverse().find(item => item.direction === "outbound" && item.body === submitted.body);
      const delivery = data.delivery ?? message?.delivery ?? {
        status: data.delivery_result?.ok ? "sent" : message?.status || "failed",
        label: data.delivery_result?.ok ? "Sent" : "Couldn’t deliver",
        reason: data.delivery_result?.ok ? null : data.delivery_result?.detail,
        action: "refresh" as const, can_retry: false,
      };
      const outcome = communicationDelivery({ channel: "sms", status: delivery.status, delivery });
      if (outcome.accepted) {
        setDraft(current => current.trim() === submitted.body ? "" : current);
        adoptAttempt(null);
        setFeedback("Text accepted for delivery.");
        void cache.invalidateQueries({ queryKey: ["unified-communication-contacts"] });
        void cache.invalidateQueries({ queryKey: ["unified-communication-threads"] });
      } else {
        adoptAttempt({ ...submitted, messageId: message?.id ?? submitted.messageId, delivery, phase: outcome.uncertain || outcome.pending ? "uncertain" : "failed", replay: false });
        setFeedback("");
      }
    },
    onError: (problem, submitted) => {
      if (isDefiniteDeliveryRejection(problem)) {
        adoptAttempt(null); setRecoveryError(errorText(problem, "The message was not accepted. Your draft has been kept."));
        void consent.refetch(); void refreshContext();
      } else {
        adoptAttempt({ ...submitted, phase: "uncertain", delivery: { status: "uncertain", label: "Delivery unconfirmed", reason: "The send result could not be confirmed. Your draft is kept; check delivery status before sending again.", action: "refresh", can_retry: false } });
      }
    },
    onSettled: () => { requestLock.current = false; },
  });
  function submit(body: string, messageId?: string, sameAttempt?: SmsAttempt) {
    if (requestLock.current || attemptRef.current?.phase === "uncertain" || blockedReason || !state.can_send || !consent.data || conversation.isError || !conversation.data) return;
    requestLock.current = true; setFeedback(""); setDeliveryWarning(""); setRecoveryError("");
    const next: SmsAttempt = sameAttempt ? { ...sameAttempt, phase: "sending" } : { body, messageId, idempotency_key: crypto.randomUUID(), phase: "sending" };
    adoptAttempt(next); send.mutate(next);
  }
  async function refreshStatus() {
    if (refreshing || send.isPending) return;
    setRefreshing(true); setRecoveryError("");
    try {
      const pending = attemptRef.current;
      if (pending && pending.phase === "uncertain") {
        try {
          const recovery = await api<CommunicationDeliveryRecovery>(`/application-profiles/${encodeURIComponent(loan.profile_id)}/communications/deliveries/${encodeURIComponent(pending.idempotency_key)}`);
          if (recovery.loan_id && recovery.loan_id !== loan.id) throw new Error("This delivery belongs to another loan. Reload the communication history.");
          const outcome = communicationDelivery({ channel: "sms", status: recovery.delivery.status, delivery: recovery.delivery });
          if (outcome.accepted) {
            setDraft(current => current.trim() === pending.body ? "" : current); adoptAttempt(null); setFeedback("Text accepted for delivery.");
          } else adoptAttempt({ ...pending, messageId: recovery.sms_message_id ?? pending.messageId, delivery: recovery.delivery, phase: outcome.uncertain || outcome.pending ? "uncertain" : "failed" });
        } catch (problem) {
          if (problem instanceof ApiError && problem.status === 404) adoptAttempt({ ...pending, phase: "failed", replay: true, delivery: { status: "failed", label: "Send not recorded", reason: "No send was recorded for this request. Retry uses the same request key to prevent duplicates.", action: "retry", can_retry: true } });
          else throw problem;
        }
      }
      const results = await Promise.all([consent.refetch(), refreshContext(), conversation.refetch()]);
      if (results.some(result => result && typeof result === "object" && "isError" in result && result.isError)) throw new Error("Some message or consent status could not be refreshed. Your draft has been kept.");
    } catch (problem) { setRecoveryError(errorText(problem, "Delivery status could not be checked.")); }
    finally { setRefreshing(false); }
  }
  function retryMessage(message: SmsMessage) {
    if (!communicationDelivery({ channel: "sms", status: message.status, delivery: message.delivery }).can_retry) return;
    submit(message.body || "", message.id);
  }
  function retryAttempt() {
    const pending = attemptRef.current;
    if (!pending || !currentDelivery?.can_retry) return;
    // Without a stored message, replay the original request key. With a known
    // failed message, create a child retry instead of repeating the first send.
    submit(pending.body, pending.messageId, pending.replay || !pending.messageId ? pending : undefined);
  }
  const latestId = conversation.data?.messages.at(-1)?.id;
  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [latestId]);
  return <div className={styles.sms}>
    <div className={styles.recipient}><div><strong>{loan.borrower_name || loan.business_name || "Client"}</strong>
      <span>{state.phone || "No mobile number on file"}</span></div>
      <CellChip tone={suppressed ? "bad" : consentStatus.tone}>{suppressed ? "Contact restricted" : consentStatus.text}</CellChip></div>
    {blockedReason && <MessageDeliveryStatus channel="sms" status="blocked" variant="notice" delivery={{ status: "blocked", label: "Cannot send yet", reason: blockedReason, can_retry: false, action: missingConsent ? "resolve_consent" : !state.phone ? "review_contact" : "refresh" }}
      onResolveConsent={() => setConsentOpen(true)} contactHref={loan.file?.href || `/files/${encodeURIComponent(loan.profile_id)}`} onRefresh={() => void refreshStatus()} disabled={refreshing} />}
    <SmsConsentControls profileId={loan.profile_id} scopeKey={user.id} query={consent} state={state} clientName={loan.borrower_name}
      open={consentOpen} onOpenChange={setConsentOpen} suppressed={suppressed} suppressionReason={context.suppression_reason}
      contactHref={loan.file?.href} onChanged={async (_next: SmsConsentState) => { await refreshStatus(); }} />
    {conversation.isLoading ? <Loading>Loading text messages.</Loading> : conversation.isError ? <Callout tone="bad">
      {errorText(conversation.error, "Text messages could not be loaded.")} <Btn size="sm" onClick={() => void conversation.refetch()}>Retry texts</Btn>
    </Callout> : <div ref={timeline} className={styles.timeline} role="log" aria-label="Loan text messages">
      {!conversation.data?.messages.length ? <Empty title="No text messages yet">{blockedReason ? "Resolve the requirement above to start texting this client." : "Compose a text to the client below."}</Empty> : conversation.data.messages.map((message) => <article key={message.id} className={message.direction === "outbound" ? styles.outbound : styles.inbound}>
        <header><strong>{message.direction === "inbound" ? loan.borrower_name || "Client" : "Staff"}</strong></header>
        <p>{message.body || "Media message"}</p>
        <MessageDeliveryStatus channel="sms" status={message.status} detail={message.detail} delivery={message.delivery} direction={message.direction}
          variant={attempt?.phase === "failed" && attempt.messageId === message.id ? "notice" : "inline"}
          onRetry={() => retryMessage(message)} onRefresh={() => void refreshStatus()} onResolveConsent={() => setConsentOpen(true)} contactHref={loan.file?.href}
          retrying={send.isPending && send.variables?.messageId === message.id} disabled={send.isPending || refreshing} retryDisabled={Boolean(blockedReason) || Boolean(unresolved)} />
        <footer><time dateTime={message.created_at}>{messageTime(message.created_at)}</time></footer>
      </article>)}
    </div>}
    {feedback && <div role="status"><Callout tone="ok">{feedback}</Callout></div>}
    {attempt && (attempt.phase !== "failed" || !currentAttemptMessage) && <MessageDeliveryStatus channel="sms" status={currentDelivery?.status || (unresolved ? "uncertain" : "failed")} delivery={currentDelivery} variant="notice"
      onRetry={retryAttempt} onRefresh={() => void refreshStatus()} onResolveConsent={() => setConsentOpen(true)} contactHref={loan.file?.href}
      retrying={send.isPending} disabled={refreshing} retryDisabled={Boolean(blockedReason)} />}
    {attempt && !send.isPending && <div className={styles.draftRecovery}><span>{unresolved ? "The earlier message may still arrive. Starting another message opens an empty draft." : "Your draft has been kept. Retry the saved message above, or edit the draft to write a new message."}</span><Btn size="sm" disabled={refreshing} onClick={() => { adoptAttempt(null); setDraft(""); setFeedback(""); setDeliveryWarning(""); setRecoveryError(""); send.reset(); }}>Start another message</Btn></div>}
    {deliveryWarning && <Callout tone="warn">{deliveryWarning}</Callout>}
    {recoveryError && <Callout tone="bad">{recoveryError} <ActionIcon icon="refresh" label="Refresh status" busy={refreshing} disabled={refreshing} onClick={() => void refreshStatus()} /></Callout>}
    <div className={styles.composer}>
      <ChatComposer value={draft} onChange={setDraft} onSend={() => {
        if (draft.trim().length > 1600 || unresolved) return;
        if (attempt?.phase === "failed" && draft.trim() === attempt.body) { retryAttempt(); return; }
        submit(draft.trim());
      }} placeholder="Write a text to the client" sendLabel="Send SMS" sending={send.isPending}
        disabled={conversation.isLoading || conversation.isError || consent.isLoading || consent.isError || !consent.data || !state.can_send || Boolean(blockedReason) || Boolean(unresolved)}
        sendDisabled={draft.trim().length > 1600 || (attempt?.phase === "failed" && draft.trim() === attempt.body && !currentDelivery?.can_retry)} hint={`${draft.length}/1600 characters · Sends to the client's mobile number.`} />
      {draft.trim().length > 1600 && <p className={styles.error}>Keep this text within 1,600 characters.</p>}
    </div>
  </div>;
}

function LoanCommunicationWorkspace({ loan, user }: { loan: ServicingDetail; user: User }) {
  const api = useAuthedApi();
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const tabsId = useId();
  const context = useQuery({
    queryKey: ["servicing-communication-context", user.id, loan.id, loan.profile_id],
    queryFn: async ({ signal }) => {
      const result = await api<CommunicationContext>(`${servicingPath}/${encodeURIComponent(loan.id)}/communications/context`, { signal });
      if (result.loan_id !== loan.id || result.profile_id !== loan.profile_id) throw new Error("This loan's communication context changed. Reload the loan before sending.");
      return result;
    },
    retry: false,
  });
  return <section aria-label="Loan communications">
    <Panel title="Communications" sub="Email and text messages stay with the loan's client file." bodyClass={styles.body}>
      <div className={styles.tabs} role="tablist" aria-label="Loan communication channels" onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "email" : event.key === "End" ? "sms" : channel === "email" ? "sms" : "email";
        setChannel(next); document.getElementById(`${tabsId}-${next}-tab`)?.focus();
      }}>
        {([['email', 'Email'], ['sms', 'SMS']] as const).map(([key, label]) => <button type="button" key={key}
          role="tab" id={`${tabsId}-${key}-tab`} aria-controls={`${tabsId}-${key}-panel`} aria-selected={channel === key}
          tabIndex={channel === key ? 0 : -1} onClick={() => setChannel(key)}>{label}</button>)}
      </div>
      {context.isLoading ? <Loading>Loading client communications.</Loading> : context.isError || !context.data ? <Callout tone="bad">
        {errorText(context.error, "Client communications could not be loaded.")} <Btn size="sm" onClick={() => void context.refetch()}>Retry communications</Btn>
      </Callout> : <>
        <div role="tabpanel" id={`${tabsId}-email-panel`} aria-labelledby={`${tabsId}-email-tab`} hidden={channel !== "email"}>
          <LoanEmail context={context.data} loan={loan} />
        </div>
        <div role="tabpanel" id={`${tabsId}-sms-panel`} aria-labelledby={`${tabsId}-sms-tab`} hidden={channel !== "sms"}>
          <LoanSms context={context.data} loan={loan} user={user} active={channel === "sms"} refreshContext={() => context.refetch()} />
        </div>
      </>}
    </Panel>
  </section>;
}

/** Remount drafts and scoped caches whenever either the staff account or loan changes. */
export function LoanCommunications({ loan, user }: { loan: ServicingDetail; user: User }) {
  return <LoanCommunicationWorkspace key={`${user.id}:${loan.id}:${loan.profile_id}`} loan={loan} user={user} />;
}
