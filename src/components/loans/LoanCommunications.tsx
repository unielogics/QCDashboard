"use client";

import { useEffect, useId, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Empty, Loading, Panel } from "@/components/ds";
import { ChatComposer } from "@/components/ds/ChatComposer";
import { AIIntakeEmailWorkspace } from "@/components/communications/AIIntakeClientCommunications";
import { useAuthedApi } from "@/hooks/useApi";
import { LIVE_MESSAGE_QUERY_OPTIONS } from "@/lib/communications";
import { servicingPath, stateLabel } from "@/lib/loanServicing";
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
};

type SmsConversation = {
  messages: SmsMessage[];
  sms_state: SmsState;
  delivery_warning: string | null;
  delivery_result: { ok: boolean; detail: string } | null;
};

const errorText = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
const messageTime = (value: string) => new Date(value).toLocaleString("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
});
const messageTone = (status: string) => ["failed", "blocked", "bounced", "undelivered"].includes(status) ? "bad" as const
  : ["sent", "delivered", "received"].includes(status) ? "ok" as const : "mut" as const;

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

function LoanSms({ context, loan, user, active }: { context: CommunicationContext; loan: ServicingDetail; user: User; active: boolean }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const endpoint = `${servicingPath}/${encodeURIComponent(loan.id)}/communications/sms`;
  const key = ["servicing-sms", user.id, loan.id, loan.profile_id];
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [deliveryWarning, setDeliveryWarning] = useState("");
  const timeline = useRef<HTMLDivElement>(null);
  const conversation = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<SmsConversation>(endpoint, { signal }),
    enabled: active,
    retry: false,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
  const state = conversation.data?.sms_state ?? context.sms_state;
  const blockedReason = context.direct_client_contact_suppressed
    ? context.suppression_reason || "Direct client contact is disabled for this file."
    : state.blocked_reason || (!state.phone ? "Add the client's mobile number to the file to send a text." : !state.can_send ? "SMS is unavailable until transactional consent and a sending provider are available." : null);
  const send = useMutation({
    mutationFn: (body: string) => api<SmsConversation>(endpoint, { method: "POST", body: JSON.stringify({ body }) }),
    onSuccess: (data) => {
      cache.setQueryData(key, data);
      setDeliveryWarning(data.delivery_warning || "");
      if (data.delivery_result?.ok) {
        setDraft("");
        setFeedback("Text accepted for delivery.");
        void cache.invalidateQueries({ queryKey: ["unified-communication-contacts"] });
        void cache.invalidateQueries({ queryKey: ["unified-communication-threads"] });
      } else {
        setFeedback(data.delivery_result?.detail || "The provider did not accept the text. Your draft has been kept.");
      }
    },
  });
  const latestId = conversation.data?.messages.at(-1)?.id;
  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [latestId]);
  return <div className={styles.sms}>
    <div className={styles.recipient}><div><strong>{loan.borrower_name || loan.business_name || "Client"}</strong>
      <span>{state.phone || "No mobile number on file"}</span></div>
      <CellChip tone={state.can_send && !context.direct_client_contact_suppressed ? "ok" : "warn"}>
        {state.can_send && !context.direct_client_contact_suppressed ? "SMS available" : "SMS unavailable"}
      </CellChip></div>
    {blockedReason && <Callout tone="warn">{blockedReason}</Callout>}
    {conversation.isLoading ? <Loading>Loading text messages.</Loading> : conversation.isError ? <Callout tone="bad">
      {errorText(conversation.error, "Text messages could not be loaded.")} <Btn size="sm" onClick={() => void conversation.refetch()}>Retry texts</Btn>
    </Callout> : <div ref={timeline} className={styles.timeline} role="log" aria-label="Loan text messages">
      {!conversation.data?.messages.length ? <Empty title="No text messages yet">Compose a text to the client below.</Empty> : conversation.data.messages.map((message) => <article key={message.id} className={message.direction === "outbound" ? styles.outbound : styles.inbound}>
        <header><strong>{message.direction === "inbound" ? loan.borrower_name || "Client" : "Staff"}</strong>
          <CellChip tone={messageTone(message.status)}>{stateLabel(message.status)}</CellChip></header>
        <p>{message.body || "Media message"}</p>
        <footer><time dateTime={message.created_at}>{messageTime(message.created_at)}</time>
          {message.detail && ["failed", "blocked", "undelivered"].includes(message.status) && <span>{message.detail}</span>}</footer>
      </article>)}
    </div>}
    {feedback && <div role="status"><Callout tone={send.data?.delivery_result?.ok ? "ok" : "bad"}>{feedback}</Callout></div>}
    {deliveryWarning && <Callout tone="warn">{deliveryWarning}</Callout>}
    {send.isError && <Callout tone="bad">{errorText(send.error, "The text could not be sent. Your draft has been kept.")}</Callout>}
    <div className={styles.composer}>
      <ChatComposer value={draft} onChange={setDraft} onSend={() => {
        if (draft.trim().length > 1600 || blockedReason || !state.can_send || !conversation.data || conversation.isError || send.isPending) return;
        setFeedback(""); setDeliveryWarning(""); send.mutate(draft.trim());
      }} placeholder="Write a text to the client" sendLabel="Send SMS" sending={send.isPending}
        disabled={conversation.isLoading || conversation.isError || !state.can_send || Boolean(blockedReason)}
        sendDisabled={draft.trim().length > 1600} hint={`${draft.length}/1600 characters · Sends to the client's mobile number.`} />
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
          <LoanSms context={context.data} loan={loan} user={user} active={channel === "sms"} />
        </div>
      </>}
    </Panel>
  </section>;
}

/** Remount drafts and scoped caches whenever either the staff account or loan changes. */
export function LoanCommunications({ loan, user }: { loan: ServicingDetail; user: User }) {
  return <LoanCommunicationWorkspace key={`${user.id}:${loan.id}:${loan.profile_id}`} loan={loan} user={user} />;
}
