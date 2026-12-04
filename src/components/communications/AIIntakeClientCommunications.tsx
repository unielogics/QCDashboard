"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, Callout, CellChip, Field, Input, Lbl, Select, Sub, Textarea, WarnLine, cx } from "@/components/ds";
import { ChatComposer } from "@/components/ds/ChatComposer";
import { DocumentFileSelect } from "@/components/ds/DocumentFileSelect";
import { loadDocumentPickerPreview } from "@/lib/documentPickerPreview";
import { InlineImageStrip } from "@/components/InlineImages";
import type { InlineImage } from "@/lib/inlineImages";
import { MESSAGE_IMAGE_ACCEPT, outgoingDeliveryWarning, smsImageDeliveryNotice } from "@/lib/messageImages";
import { MessageImageDrafts, MessageImagePicker, useMessageImages, useMessageImageCapabilities } from "./MessageImages";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { smsStatusWords } from "@/lib/smsConsentWords";
import { SmsConsentControls, useSmsConsent, type SmsConsentState } from "./SmsConsentControls";
import { MessageDeliveryStatus } from "./MessageDeliveryStatus";
import { communicationDelivery, isDefiniteDeliveryRejection, type CommunicationDelivery, type CommunicationDeliveryRecovery } from "@/lib/communicationDelivery";
import { ApiError } from "@/lib/api";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { LIVE_MESSAGE_POLL_MS, LIVE_MESSAGE_QUERY_OPTIONS } from "@/lib/communications";
import { CommunicationUnreadBadge } from "./CommunicationUnreadBadge";
import unreadStyles from "./CommunicationUnreadBadge.module.css";
import { useVisibleMessageReceipts } from "./useVisibleMessageReceipts";
import type { ClientSmsMessage, ClientThreadMessage, ClientThreadResponse, LeadCockpitAdapter } from "@/components/admin/LeadCockpit";

type CommunicationContact = {
  id: string;
  kind: "client" | "owner";
  name: string;
  email: string | null;
  phone: string | null;
  is_primary: boolean;
  owner_id: string | null;
  credit_required: boolean;
};

type EmailThread = {
  id: string;
  subject: string;
  owner_user_id: string | null;
  owner_name: string | null;
  owner_email: string | null;
  to_email: string;
  cc_emails: string[];
  participant_names: string[];
  last_message_at: string | null;
  unread_count: number;
  can_reply: boolean;
  created_at: string;
};

type EmailMessage = {
  id: string;
  thread_id: string;
  direction: "inbound" | "outbound";
  subject: string | null;
  body: string;
  sender: string | null;
  recipient: string | null;
  cc_emails: string[];
  provider: string | null;
  delivery_status: string;
  delivery_detail: string | null;
  attachment_names?: string[];
  images?: InlineImage[];
  delivery?: CommunicationDelivery | null;
  retry_of_message_id?: string | null;
  created_at: string;
};

type EmailThreadDetail = { thread: EmailThread; messages: EmailMessage[]; delivery_warning?: string | null; delivery?: CommunicationDelivery | null; dispatch_id?: string | null };
type EmailAttempt = {
  key: string; source: "compose" | "reply" | "history"; path: string; payload?: Record<string, unknown>;
  threadId?: string; messageId?: string; delivery: CommunicationDelivery; recoveryMissing?: boolean; rejected?: boolean;
};
const deliveryRecord = (state: ReturnType<typeof communicationDelivery>): CommunicationDelivery => ({ status: state.status, label: state.label, reason: state.reason, action: state.action, can_retry: state.can_retry });
const sendingDelivery: CommunicationDelivery = { status: "sending", label: "Sending…", reason: null, action: "refresh", can_retry: false };

type EmailAttachmentKind = "merchant_offer" | "production_term_sheet" | "evidence_file";

type EmailAttachmentOption = {
  kind: EmailAttachmentKind;
  id: string;
  label: string;
  file_name: string;
  content_type: string;
  size_bytes: number | null;
  expected_version: number | null;
  created_at?: string | null;
  preview_path?: string | null;
};

type EmailAttachmentOptions = {
  direct_client_contact_suppressed: boolean;
  suppression_reason: string | null;
  options: EmailAttachmentOption[];
};

type EmailAttachmentRef =
  | { kind: "merchant_offer"; offer_id: string; expected_version: number }
  | { kind: "production_term_sheet"; term_sheet_id: string; expected_version: number }
  | { kind: "evidence_file"; file_id: string };

type CommunicationLinkOption = {
  key: string;
  kind: "business_banking" | "financial_form" | "credit_authorization";
  label: string;
  form_kind: string | null;
  owner_id: string | null;
  recipient_contact_id: string | null;
  enabled: boolean;
  disabled_reason: string | null;
};

type CommunicationLink = {
  label: string;
  url: string;
  expires_at: string | null;
  required_recipient_contact_id: string | null;
  required_recipient_email: string | null;
  exclusive_recipient: boolean;
};

function when(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function attachmentOptionKey(option: EmailAttachmentOption): string {
  return `${option.kind}:${option.id}`;
}

function attachmentRef(option: EmailAttachmentOption): EmailAttachmentRef {
  if (option.kind === "evidence_file") return { kind: option.kind, file_id: option.id };
  if (option.expected_version == null) throw new Error(`${option.label} does not have a sendable version.`);
  if (option.kind === "merchant_offer") {
    return { kind: option.kind, offer_id: option.id, expected_version: option.expected_version };
  }
  return { kind: option.kind, term_sheet_id: option.id, expected_version: option.expected_version };
}

function attachmentKindLabel(kind: EmailAttachmentKind): string {
  if (kind === "merchant_offer") return "Merchant offer";
  if (kind === "production_term_sheet") return "Loan term sheet";
  return "File";
}

function EmailAttachmentPicker({
  profileId,
  context,
  options,
  selected,
  onChange,
  disabled = false,
  loading = false,
  error = false,
}: {
  profileId: string;
  context: "email" | "reply";
  options: EmailAttachmentOption[];
  selected: EmailAttachmentOption[];
  onChange: (next: EmailAttachmentOption[]) => void;
  disabled?: boolean;
  loading?: boolean;
  error?: boolean;
}) {
  const api = useAuthedApi();
  const user = useCurrentUser();
  const selectedKeys = new Set(selected.map(attachmentOptionKey));
  const featured = options.filter((option) => option.kind !== "evidence_file");
  const files = options.filter((option) => option.kind === "evidence_file");
  const availableFiles = files.filter((option) => !selectedKeys.has(attachmentOptionKey(option)));
  const contextLabel = context === "email" ? "email" : "reply";

  const toggle = (option: EmailAttachmentOption) => {
    const key = attachmentOptionKey(option);
    onChange(selectedKeys.has(key) ? selected.filter((item) => attachmentOptionKey(item) !== key) : [...selected, option]);
  };

  return <fieldset className="email-attachment-picker" disabled={disabled}>
    <legend><Icon name="paperclip" size={13} />Attachments</legend>
    <div className="email-attachment-controls">
      <div className="email-attachment-featured">
        {featured.map((option) => {
          const isSelected = selectedKeys.has(attachmentOptionKey(option));
          const sendable = option.expected_version != null;
          return <button
            key={attachmentOptionKey(option)}
            type="button"
            className={cx("email-attachment-toggle", isSelected && "on")}
            aria-pressed={isSelected}
            aria-label={`${isSelected ? "Remove" : "Attach"} ${attachmentKindLabel(option.kind)} to ${contextLabel}`}
            title={sendable ? option.label : `${option.label} is not ready to send`}
            disabled={disabled || !sendable}
            onClick={() => toggle(option)}
          >
            <Icon name="paperclip" size={13} />
            {attachmentKindLabel(option.kind)}
            {isSelected ? <span aria-hidden="true">✓</span> : null}
          </button>;
        })}
      </div>
      <DocumentFileSelect
        value=""
        ariaLabel={`Tag a file for this ${contextLabel}`}
        scopeKey={`${user.authScope ?? user.data?.id ?? ""}:${profileId}:${context}`}
        disabled={disabled || loading || !availableFiles.length}
        loading={loading}
        allowClear={false}
        placeholder={loading ? "Loading files…" : availableFiles.length ? "Tag a file…" : files.length ? "All files tagged" : "No file-room files"}
        options={availableFiles.map(option => ({ id: option.id, fileName: option.file_name, uploadedAt: option.created_at, contentType: option.content_type, sizeBytes: option.size_bytes, previewPath: option.preview_path, meta: option.label !== option.file_name ? option.label : null }))}
        loadPreview={(option, signal) => loadDocumentPickerPreview(api, option, signal)}
        onChange={(id) => {
          const option = availableFiles.find((item) => item.id === id);
          if (option) onChange([...selected, option]);
        }}
      />
    </div>
    {selected.length ? <div className="email-attachment-chips" aria-label={`Selected ${contextLabel} attachments`}>
      {selected.map((option) => <span key={attachmentOptionKey(option)} className="email-attachment-chip">
        <Icon name="paperclip" size={12} />
        <span>{option.label || option.file_name}</span>
        <button type="button" disabled={disabled} onClick={() => toggle(option)} aria-label={`Remove ${option.label || option.file_name}`}><Icon name="close" size={11} /></button>
      </span>)}
    </div> : null}
    {error ? <span className="email-attachment-error" role="status">Attachments are unavailable right now. You can still send the email without them.</span> : null}
  </fieldset>;
}

type TimelineItem =
  | { key: string; createdAt: string; type: "portal"; message: ClientThreadMessage; sms: ClientSmsMessage | null }
  | { key: string; createdAt: string; type: "sms"; sms: ClientSmsMessage };

export function AIIntakeClientConversation({
  adapter,
  intakeId,
  profileId,
  clientName,
  preferSms = false,
}: {
  adapter: LeadCockpitAdapter;
  intakeId: string;
  profileId: string | null;
  clientName?: string | null;
  /** Opened to text the client: turn SMS on for this file when consent is on file, so the reply goes out by text. */
  preferSms?: boolean;
}) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const [response, setResponse] = useState<ClientThreadResponse>({ messages: [] });
  const [draft, setDraft] = useState("");
  const images = useMessageImages(`intake:${intakeId}`);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [deliveryWarning, setDeliveryWarning] = useState("");
  const [retryingSms, setRetryingSms] = useState<string | null>(null);
  const [smsRetryIssue, setSmsRetryIssue] = useState<{ portalId: string; key: string; delivery: CommunicationDelivery } | null>(null);
  const smsRetryKeys = useRef(new Map<string, string>());
  const [showConsent, setShowConsent] = useState(false);
  const smsPreferenceApplied = useRef(false);
  const [resuming, setResuming] = useState(false);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const hasPositionedTimeline = useRef(false);
  const clientThreadRequestVersion = useRef(0);

  const smsConsent = useSmsConsent(profileId);

  const adopt = (next: ClientThreadResponse) => setResponse(next);
  const adoptAuthoritative = (next: ClientThreadResponse) => {
    clientThreadRequestVersion.current += 1;
    adopt(next);
    const latest = [...(next.sms_messages || [])].reverse().find((message) => message.direction === "outbound");
    setDeliveryWarning(outgoingDeliveryWarning(next) || outgoingDeliveryWarning({ detail: latest?.detail }) || "");
  };

  useEffect(() => {
    let alive = true;
    let refreshInFlight = false;

    const refresh = async (initial = false) => {
      if (refreshInFlight) return;
      refreshInFlight = true;
      const requestVersion = ++clientThreadRequestVersion.current;
      if (initial) setLoading(true);
      try {
        const next = await adapter.loadClientThread();
        if (alive && requestVersion === clientThreadRequestVersion.current) adopt(next);
      } catch (reason) {
        if (alive && initial) setError(reason instanceof Error ? reason.message : "Could not load the client conversation.");
      } finally {
        refreshInFlight = false;
        if (alive && initial) setLoading(false);
      }
    };

    void refresh(true);
    const timer = window.setInterval(() => void refresh(), LIVE_MESSAGE_POLL_MS);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      alive = false;
      clientThreadRequestVersion.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [adapter]);

  const state = smsConsent.data ?? response.sms_state ?? null;
  const useSms = Boolean(smsConsent.data?.delivery_enabled);
  const sendBySms = Boolean(useSms && state?.can_send);
  const imageCapabilities = useMessageImageCapabilities(sendBySms);
  const imageDeliveryBlocked = images.images.length > 0 && sendBySms && (!imageCapabilities.data || imageCapabilities.data.sms.image_delivery === "unavailable");

  const smsPreference = useMutation({
    mutationFn: (enabled: boolean) => apiCall<SmsConsentState>(`/application-profiles/${profileId}/communications/sms-preference`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),
    onSuccess: (next) => {
      qc.setQueryData(["application-sms-consent", profileId], next);
    },
  });

  // Opened from "Text" on the contact card: the point is to send a text, so
  // switch SMS on for the file when the client has agreed to receive them.
  useEffect(() => {
    if (!preferSms || smsPreferenceApplied.current || !profileId || !smsConsent.data) return;
    smsPreferenceApplied.current = true;
    if (smsConsent.data.can_send && !smsConsent.data.delivery_enabled) smsPreference.mutate(true);
  }, [preferSms, profileId, smsConsent.data, smsPreference]);

  // The thread response carries a lighter state; the grants and the client's
  // first-screen choice only come with the full consent query.
  const fullSmsState = smsConsent.data ?? null;
  const smsStatus = smsStatusWords(fullSmsState ? { ...state, ...fullSmsState } : state);

  const timeline = useMemo<TimelineItem[]>(() => {
    const latestByPortal = new Map<string, ClientSmsMessage>();
    const unlinked: ClientSmsMessage[] = [];
    for (const sms of response.sms_messages ?? []) {
      if (sms.portal_message_id) latestByPortal.set(sms.portal_message_id, sms);
      else if (sms.direction === "inbound" || sms.context.startsWith("intake_client")) unlinked.push(sms);
    }
    return [
      ...response.messages.map((message) => ({ key: `portal:${message.id}`, createdAt: message.created_at, type: "portal" as const, message, sms: latestByPortal.get(message.id) ?? null })),
      ...unlinked.map((sms) => ({ key: `sms:${sms.id}`, createdAt: sms.created_at, type: "sms" as const, sms })),
    ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [response]);
  const smsReadReceipt = useVisibleMessageReceipts(timelineRef, { intakeId, channel: "sms" }, (response.sms_messages ?? []).filter((message) => message.direction === "inbound").map((message) => message.id), !loading);
  const latestTimelineKey = timeline.at(-1)?.key ?? null;

  useLayoutEffect(() => {
    const container = timelineRef.current;
    if (!container || loading) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: hasPositionedTimeline.current ? "smooth" : "auto",
    });
    hasPositionedTimeline.current = true;
  }, [loading, latestTimelineKey]);

  async function send() {
    const text = draft.trim();
    if ((!text && !images.images.length) || sending || imageDeliveryBlocked) return;
    setSending(true);
    setError("");
    try {
      const imageIds = await images.flush(sendBySms ? imageCapabilities.data?.sms.max_total_bytes : undefined);
      adoptAuthoritative(await adapter.replyClientThread(text, sendBySms, imageIds));
      setDraft("");
      images.reset();
      if (profileId) void qc.invalidateQueries({ queryKey: ["application-sms-consent", profileId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Reply failed.");
    } finally {
      setSending(false);
    }
  }

  async function retrySms(messageId: string) {
    if (retryingSms) return;
    setError("");
    const key = smsRetryKeys.current.get(messageId) || crypto.randomUUID();
    smsRetryKeys.current.set(messageId, key);
    setRetryingSms(messageId);
    try {
      const next = await apiCall<ClientThreadResponse>(`/admin/ai-underwriter-leads/${intakeId}/client-thread/${messageId}/sms-retry`, { method: "POST", headers: { "Idempotency-Key": key } });
      adoptAuthoritative(next);
      const latest = [...(next.sms_messages ?? [])].reverse().find(message => message.portal_message_id === messageId && message.direction === "outbound");
      const delivery = communicationDelivery({ channel: "sms", status: latest?.status || "uncertain", detail: latest?.detail, delivery: next.delivery ?? latest?.delivery });
      if (delivery.pending || delivery.uncertain) setSmsRetryIssue({ portalId: messageId, key, delivery: deliveryRecord(delivery) });
      else { smsRetryKeys.current.delete(messageId); setSmsRetryIssue(null); }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "SMS retry failed.");
      setSmsRetryIssue({ portalId: messageId, key, delivery: isDefiniteDeliveryRejection(reason)
        ? { status: "blocked", label: "Couldn’t deliver", reason: reason instanceof Error ? reason.message : "The request was rejected.", action: "refresh", can_retry: false }
        : { status: "uncertain", label: "Delivery unconfirmed", reason: "Check this send’s status before trying again.", action: "refresh", can_retry: false } });
    } finally { setRetryingSms(null); }
  }

  async function checkSmsDelivery() {
    if (!smsRetryIssue || retryingSms) return;
    setRetryingSms(smsRetryIssue.portalId); setError("");
    try {
      const recoveryPath = profileId
        ? `/application-profiles/${profileId}/communications/deliveries/${smsRetryIssue.key}`
        : `/admin/ai-underwriter-leads/${intakeId}/client-thread/deliveries/${smsRetryIssue.key}`;
      const result = await apiCall<CommunicationDeliveryRecovery>(recoveryPath);
      const delivery = communicationDelivery({ channel: "sms", status: result.delivery.status, delivery: result.delivery });
      let refreshed = false;
      try { adoptAuthoritative(await adapter.loadClientThread()); refreshed = true; }
      catch (reason) { setError(reason instanceof Error ? reason.message : "Message history could not be refreshed."); }
      if (delivery.accepted || delivery.failed) {
        smsRetryKeys.current.delete(smsRetryIssue.portalId);
        setSmsRetryIssue(refreshed ? null : { ...smsRetryIssue, delivery: result.delivery });
      } else setSmsRetryIssue({ ...smsRetryIssue, delivery: result.delivery });
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 404) setSmsRetryIssue({ ...smsRetryIssue, delivery: { status: "failed", label: "Couldn’t deliver", reason: "No send was recorded. Retry this same message.", action: "retry", can_retry: true } });
      else setError(reason instanceof Error ? reason.message : "Delivery status could not be checked.");
    } finally { setRetryingSms(null); }
  }

  function refreshClientThread() {
    void adapter.loadClientThread().then(adoptAuthoritative).catch(reason => setError(reason instanceof Error ? reason.message : "Message history could not be refreshed."));
  }

  async function resumeAI() {
    if (!adapter.resumeClientThreadAI || resuming) return;
    setResuming(true);
    try { adoptAuthoritative(await adapter.resumeClientThreadAI()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not hand the conversation back."); }
    finally { setResuming(false); }
  }

  const pauseMinutes = response.ai_paused_until
    ? Math.max(0, Math.ceil((new Date(response.ai_paused_until).getTime() - Date.now()) / 60000))
    : 0;

  return (
    <section className="ai-intake-client-comms">
      <WarnLine>
        This is the <strong>client-facing</strong> conversation{clientName ? ` with ${clientName}` : ""}. Every reply goes to the secure portal; SMS can mirror the same reply when consent is active.
      </WarnLine>

      {response.ai_paused_until ? <Callout tone="warn" icon={<Icon name="user" size={16} />}>
        <b>You have the conversation.</b> The AI is standing by for about {pauseMinutes} {pauseMinutes === 1 ? "minute" : "minutes"}.
        {adapter.resumeClientThreadAI ? <Btn size="sm" onClick={() => void resumeAI()} disabled={resuming}>{resuming ? "Handing back…" : "Hand back to AI"}</Btn> : null}
      </Callout> : null}

      <div className="ai-intake-client-thread">
        <div ref={timelineRef} className="ai-intake-client-timeline" aria-live="polite">
          {loading ? <div className="empty"><span className="spinner solo" />Loading client conversation…</div> : null}
          {!loading && timeline.length === 0 ? <div className="empty">No client messages yet.</div> : null}
          {timeline.map((item) => {
            if (item.type === "sms") {
              const inbound = item.sms.direction === "inbound";
              return <article key={item.key} data-communication-message-id={inbound ? item.sms.id : undefined} className={cx("msg", inbound ? "client-ch" : "mine", "transport-sms-only")}>
                <div className="msg-h"><span className="msg-who">{inbound ? clientName || "Client" : "You"}</span><CellChip tone="pet">SMS</CellChip></div>
                {item.sms.body ? <div className="msg-b">{item.sms.body}</div> : null}
                <InlineImageStrip images={item.sms.images} />
                <div className="msg-delivery"><span>{when(item.sms.created_at)}</span><MessageDeliveryStatus channel="sms" status={item.sms.status} detail={item.sms.detail} direction={item.sms.direction} delivery={item.sms.delivery} onRefresh={refreshClientThread} onResolveConsent={() => setShowConsent(true)} /></div>
              </article>;
            }
            const message = item.message;
            const isAI = message.role === "assistant";
            const isClient = !isAI && (message.sender_kind ? message.sender_kind === "client" : !(message.author_name || "").toLowerCase().startsWith("underwriter"));
            const label = isAI ? "AI" : message.author_name || (isClient ? clientName || "Client" : "You");
            return <article key={item.key} data-communication-message-id={item.sms?.direction === "inbound" ? item.sms.id : undefined} className={cx("msg", isAI ? "ai" : isClient ? "client-ch" : "mine")}>
              <div className="msg-h"><span className="msg-who">{label}</span><CellChip tone="acc">Portal</CellChip>{item.sms ? <CellChip tone="pet">SMS</CellChip> : null}</div>
              <div className="msg-b">{message.content}</div>
              <InlineImageStrip images={message.images || item.sms?.images} />
              <div className="msg-delivery"><span>{when(message.created_at)}</span>{item.sms && <MessageDeliveryStatus channel="sms" status={item.sms.status} detail={item.sms.detail} direction={item.sms.direction}
                delivery={smsRetryIssue?.portalId === message.id ? smsRetryIssue.delivery : item.sms.delivery}
                canRetry={state?.can_send && ["failed", "blocked"].includes(item.sms.status)} retrying={retryingSms === message.id} disabled={Boolean(retryingSms)} retryDisabled={!state?.can_send}
                onRetry={() => void retrySms(message.id)} onResolveConsent={() => setShowConsent(true)}
                onRefresh={() => { if (smsRetryIssue?.portalId === message.id) void checkSmsDelivery(); else refreshClientThread(); }} />}</div>
            </article>;
          })}
        </div>

        <div className="ai-intake-client-composer">
          {smsReadReceipt.error ? <Callout tone="bad">Messages loaded, but read status could not be saved. <Btn size="sm" onClick={smsReadReceipt.retry}>Retry read status</Btn></Callout> : null}
          {smsRetryIssue && !response.messages.some(message => message.id === smsRetryIssue.portalId) ? <MessageDeliveryStatus channel="sms" status={smsRetryIssue.delivery.status} delivery={smsRetryIssue.delivery} variant="notice" retrying={Boolean(retryingSms)}
            retryDisabled={!state?.can_send} onRetry={() => void retrySms(smsRetryIssue.portalId)} onRefresh={() => void checkSmsDelivery()} onResolveConsent={() => setShowConsent(true)} /> : null}
          <Lbl>Reply on behalf (as underwriter)</Lbl>
          {deliveryWarning ? <Callout tone="warn">{deliveryWarning}</Callout> : null}
          <ChatComposer
            value={draft}
            onChange={setDraft}
            onSend={() => void send()}
            sending={sending}
            disabled={loading}
            sendDisabled={imageDeliveryBlocked}
            onFiles={images.add}
            accept={MESSAGE_IMAGE_ACCEPT}
            attachments={images.images.length || images.error ? <MessageImageDrafts draft={images} disabled={sending} /> : undefined}
            allowEmpty={images.images.length > 0}
            placeholder="Write a text message"
            sendLabel={sendBySms ? "Send to portal and SMS" : "Send to portal"}
            notice={images.images.length > 0 && sendBySms ? smsImageDeliveryNotice(imageCapabilities.data) : undefined}
            hint="Enter sends · Shift + Enter adds a line · Paste or attach an image"
            autoFocus
          />
          {images.images.length > 0 && sendBySms && imageCapabilities.isError ? <Callout tone="warn">The SMS image provider could not be checked. <Btn size="sm" onClick={() => void imageCapabilities.refetch()}>Retry provider check</Btn></Callout> : null}
          <div className="sms-delivery-row">
            <button
              type="button"
              role="switch"
              aria-checked={useSms}
              className={cx("sms-delivery-toggle", useSms && "on")}
              disabled={!profileId || smsPreference.isPending || (!useSms && !state?.can_send)}
              onClick={() => smsPreference.mutate(!useSms)}
              title={useSms ? "SMS stays on for this file until you turn it off" : state?.can_send ? "Keep sending client replies by SMS" : state?.blocked_reason || "SMS unavailable"}
            ><span aria-hidden="true" /><Icon name="phone" size={14} />Also send by SMS</button>
            <span className="sub">{state?.phone || "No mobile number"}{useSms && state?.can_send ? " · stays on for this file" : ""}</span>
            <CellChip tone={smsStatus.tone}>{smsStatus.text}</CellChip>
            {profileId ? <ActionIcon icon="shieldChk" label="Text consent: who agreed and how" pressed={showConsent} onClick={() => setShowConsent((value) => !value)} /> : null}
          </div>
          {smsPreference.isError ? <Callout tone="bad">{smsPreference.error instanceof Error ? smsPreference.error.message : "The SMS preference could not be saved."}</Callout> : null}
          {error ? <Callout tone="bad" icon={<Icon name="alert" size={15} />}>{error}</Callout> : null}
        </div>
      </div>

      <SmsConsentControls profileId={profileId} clientName={clientName} query={smsConsent} state={state}
        open={showConsent} onOpenChange={setShowConsent} showTrigger={false}
        onChanged={async () => adoptAuthoritative(await adapter.loadClientThread())} />
    </section>
  );
}

export function AIIntakeEmailWorkspace({
  profileId,
  intakeId,
  clientName,
  contactSuppressed = false,
  offerSelectionCount = 0,
  onComposeOffer,
  startComposing = false,
  initialThreadId = null,
  onThreadNavigate,
}: {
  profileId: string;
  intakeId: string | null;
  clientName?: string | null;
  contactSuppressed?: boolean;
  offerSelectionCount?: number;
  onComposeOffer?: () => void;
  /** Opened to email the client: start on a new message, addressed to the file's primary contact. */
  startComposing?: boolean;
  /** A notification's exact file email. An inaccessible target never falls back. */
  initialThreadId?: string | null;
  onThreadNavigate?: (threadId: string) => void;
}) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(initialThreadId);
  const [composing, setComposing] = useState(initialThreadId ? false : startComposing);
  const [toContactId, setToContactId] = useState("");
  const [ccContactIds, setCcContactIds] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [composeAttachments, setComposeAttachments] = useState<EmailAttachmentOption[]>([]);
  const [replyAttachments, setReplyAttachments] = useState<EmailAttachmentOption[]>([]);
  const [deliveryWarning, setDeliveryWarning] = useState("");
  const [attempt, setAttempt] = useState<EmailAttempt | null>(null);
  const attemptRef = useRef<EmailAttempt | null>(null);
  const [checkingDelivery, setCheckingDelivery] = useState(false);
  const [deliveryCheckError, setDeliveryCheckError] = useState("");
  const composeImages = useMessageImages(`profile-email:${profileId}:compose:${composing}`);
  const replyImages = useMessageImages(`profile-email:${profileId}:reply:${selectedThreadId || ""}`);
  const [linkKey, setLinkKey] = useState("");
  const [recipientLock, setRecipientLock] = useState<string | null>(null);
  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  const emailTimelineRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (initialThreadId) { setSelectedThreadId(initialThreadId); setComposing(false); } }, [initialThreadId]);

  const contacts = useQuery({
    queryKey: ["application-communication-contacts", profileId],
    queryFn: () => apiCall<CommunicationContact[]>(`/application-profiles/${profileId}/communications/contacts`),
  });
  const threads = useQuery({
    queryKey: ["application-email-threads", profileId],
    queryFn: () => apiCall<EmailThread[]>(`/application-profiles/${profileId}/communications/email/threads`),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
  const links = useQuery({
    queryKey: ["application-communication-links", profileId],
    queryFn: () => apiCall<CommunicationLinkOption[]>(`/application-profiles/${profileId}/communications/links`),
  });
  const attachmentOptions = useQuery({
    queryKey: ["application-email-attachments", profileId],
    queryFn: () => apiCall<EmailAttachmentOptions>(`/application-profiles/${profileId}/communications/email/attachments`),
  });
  const detail = useQuery({
    queryKey: ["application-email-thread", profileId, selectedThreadId],
    enabled: Boolean(selectedThreadId && !composing),
    queryFn: () => apiCall<EmailThreadDetail>(`/application-profiles/${profileId}/communications/email/threads/${selectedThreadId}`),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
  const emailReadReceipt = useVisibleMessageReceipts(emailTimelineRef, { intakeId: intakeId ?? "", channel: "email", ...(selectedThreadId ? { threadId: selectedThreadId } : {}) }, (detail.data?.messages ?? []).filter((message) => message.direction === "inbound").map((message) => message.id), !composing && Boolean(intakeId && selectedThreadId && detail.data && !detail.isError));

  const availableContacts = useMemo(() => contacts.data ?? [], [contacts.data]);
  // Offer PDFs must go through the immutable offer-delivery workflow so the
  // 48-hour deadline, secure inbox copy, exact snapshot hash, and decisions
  // cannot be bypassed from an ordinary email or reply. The legacy email API
  // remains compatible, but this live picker is intentionally evidence-only.
  const evidenceAttachmentOptions = useMemo(
    () => (attachmentOptions.data?.options ?? []).filter((option) => option.kind === "evidence_file"),
    [attachmentOptions.data?.options],
  );
  const directContactSuppressed = contactSuppressed || Boolean(attachmentOptions.data?.direct_client_contact_suppressed);
  const suppressionReason = attachmentOptions.data?.suppression_reason || "Direct client email is suppressed on this referral-managed file. Route communication through the referring professional.";
  useEffect(() => {
    if (toContactId || !availableContacts.length) return;
    const primary = availableContacts.find((item) => item.is_primary && item.email) ?? availableContacts.find((item) => item.email);
    if (primary) setToContactId(primary.id);
  }, [availableContacts, toContactId]);
  useEffect(() => {
    if (selectedThreadId || composing || !threads.data?.length) return;
    setSelectedThreadId((threads.data.find((thread) => thread.unread_count > 0) ?? threads.data[0]).id);
  }, [threads.data, selectedThreadId, composing]);
  useEffect(() => {
    if (!threads.isLoading && !threads.isError && !threads.data?.length && !initialThreadId) setComposing(true);
  }, [threads.isLoading, threads.isError, threads.data, initialThreadId]);
  const latestEmailMessageId = detail.data?.messages.at(-1)?.id ?? null;
  useLayoutEffect(() => {
    const timeline = emailTimelineRef.current;
    if (timeline) timeline.scrollTop = timeline.scrollHeight;
  }, [latestEmailMessageId]);

  function rememberAttempt(next: EmailAttempt | null) {
    attemptRef.current = next; setAttempt(next); setDeliveryCheckError("");
  }
  function clearAcceptedDraft(source: EmailAttempt["source"], threadId?: string) {
    if (source === "compose") {
      if (threadId) setSelectedThreadId(threadId);
      setComposing(false); setSubject(""); setBody(""); setCcContactIds([]); setComposeAttachments([]); setLinkKey(""); setRecipientLock(null);
      composeImages.reset();
    } else if (source === "reply") {
      setReply(""); setReplyAttachments([]); replyImages.reset();
    }
  }
  function adoptEmailResult(next: EmailThreadDetail, submitted: EmailAttempt) {
    const last = [...next.messages].reverse().find(message => message.direction === "outbound");
    const warning = outgoingDeliveryWarning(next);
    const delivery = communicationDelivery({ channel: "email", status: last?.delivery_status || (warning ? "sent" : "uncertain"), detail: last?.delivery_detail, delivery: next.delivery ?? last?.delivery });
    setDeliveryWarning(warning || "");
    qc.setQueryData(["application-email-thread", profileId, next.thread.id], next);
    void qc.invalidateQueries({ queryKey: ["application-email-threads", profileId] });
    if (delivery.accepted) {
      clearAcceptedDraft(submitted.source, next.thread.id);
      rememberAttempt(null);
    } else rememberAttempt({ ...submitted, threadId: next.thread.id, messageId: last?.id ?? submitted.messageId, delivery: deliveryRecord(delivery) });
  }
  function failedRequest(reason: unknown) {
    const submitted = attemptRef.current;
    if (!submitted) return; // Upload/validation failed before provider handoff.
    const rejected = isDefiniteDeliveryRejection(reason);
    rememberAttempt({ ...submitted, rejected, delivery: rejected
      ? { status: "blocked", label: "Couldn’t deliver", reason: reason instanceof Error ? reason.message : "The request was rejected. Review the message before sending again.", action: "none", can_retry: false }
      : { status: "uncertain", label: "Delivery unconfirmed", reason: "The provider may have accepted this message. Check its status before sending again.", action: "refresh", can_retry: false } });
  }
  async function postEmail(submitted: EmailAttempt) {
    if (directContactSuppressed) throw new Error(suppressionReason);
    const active = { ...submitted, delivery: sendingDelivery, rejected: false, recoveryMissing: false };
    rememberAttempt(active);
    return { result: await apiCall<EmailThreadDetail>(submitted.path, {
      method: "POST", headers: { "Idempotency-Key": submitted.key },
      ...(submitted.payload ? { body: JSON.stringify(submitted.payload) } : {}),
    }), submitted: active };
  }
  const createThread = useMutation({
    mutationFn: async () => {
      if (directContactSuppressed) throw new Error(suppressionReason);
      rememberAttempt(null);
      const image_ids = await composeImages.flush(), key = crypto.randomUUID();
      return postEmail({ key, source: "compose", path: `/application-profiles/${profileId}/communications/email/threads`, delivery: sendingDelivery,
        payload: { to_contact_id: toContactId, cc_contact_ids: ccContactIds, subject: subject.trim(), body: body.trim(), attachments: composeAttachments.map(attachmentRef), image_ids, idempotency_key: key } });
    },
    onSuccess: ({ result, submitted }) => adoptEmailResult(result, submitted), onError: failedRequest,
  });
  const sendReply = useMutation({
    mutationFn: async () => {
      if (directContactSuppressed) throw new Error(suppressionReason);
      rememberAttempt(null);
      const image_ids = await replyImages.flush(), key = crypto.randomUUID();
      return postEmail({ key, source: "reply", threadId: selectedThreadId ?? undefined, path: `/application-profiles/${profileId}/communications/email/threads/${selectedThreadId}/messages`, delivery: sendingDelivery,
        payload: { body: reply.trim(), attachments: replyAttachments.map(attachmentRef), image_ids, idempotency_key: key } });
    },
    onSuccess: ({ result, submitted }) => adoptEmailResult(result, submitted), onError: failedRequest,
  });
  // Stored failed messages are retried with a new durable child attempt. A
  // network-unknown original POST is recovered or repeated with its SAME key.
  const retrySend = useMutation({
    mutationFn: ({ messageId, threadId, source = "history" }: { messageId: string; threadId: string; source?: EmailAttempt["source"] }) => postEmail({
      key: crypto.randomUUID(), source, threadId, messageId,
      path: `/application-profiles/${profileId}/communications/email/threads/${threadId}/messages/${messageId}/retry`, delivery: sendingDelivery,
    }),
    onSuccess: ({ result, submitted }) => adoptEmailResult(result, submitted), onError: failedRequest,
  });
  const repeatMissingSend = useMutation({
    mutationFn: () => { const submitted = attemptRef.current; if (!submitted?.recoveryMissing) throw new Error("Check the message’s delivery status first."); return postEmail(submitted); },
    onSuccess: ({ result, submitted }) => adoptEmailResult(result, submitted), onError: failedRequest,
  });
  async function checkEmailDelivery() {
    const submitted = attemptRef.current;
    if (!submitted || checkingDelivery) return;
    if (submitted.rejected) { void threads.refetch(); return; }
    setCheckingDelivery(true); setDeliveryCheckError("");
    try {
      const recovered = await apiCall<CommunicationDeliveryRecovery>(`/application-profiles/${profileId}/communications/deliveries/${submitted.key}`);
      const delivery = communicationDelivery({ channel: "email", status: recovered.delivery.status, delivery: recovered.delivery });
      const threadId = recovered.thread_id || submitted.threadId;
      if (threadId) {
        // A history refresh failure must never turn a recorded dispatch into an
        // unrecorded send and enable another provider handoff.
        try {
          const next = await apiCall<EmailThreadDetail>(`/application-profiles/${profileId}/communications/email/threads/${threadId}`);
          qc.setQueryData(["application-email-thread", profileId, threadId], next);
        } catch (reason) { setDeliveryCheckError(reason instanceof Error ? reason.message : "Email history could not be refreshed."); }
      }
      void qc.invalidateQueries({ queryKey: ["application-email-threads", profileId] });
      if (delivery.accepted) { clearAcceptedDraft(submitted.source, threadId); rememberAttempt(null); }
      else rememberAttempt({ ...submitted, threadId, messageId: recovered.message_id || submitted.messageId, delivery: recovered.delivery });
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 404) rememberAttempt({ ...submitted, recoveryMissing: true,
        delivery: { status: "failed", label: "Couldn’t deliver", reason: "No send was recorded. Retry this same message.", action: "retry", can_retry: true } });
      else setDeliveryCheckError(reason instanceof Error ? reason.message : "Delivery status could not be checked.");
    } finally { setCheckingDelivery(false); }
  }
  function retryCurrentAttempt() {
    const submitted = attemptRef.current;
    if (!submitted) return;
    if (submitted.recoveryMissing) repeatMissingSend.mutate();
    else if (submitted.messageId && submitted.threadId) retrySend.mutate({ messageId: submitted.messageId, threadId: submitted.threadId, source: submitted.source });
  }
  const deliveryBusy = createThread.isPending || sendReply.isPending || retrySend.isPending || repeatMissingSend.isPending || checkingDelivery;
  const uncertainAttempt = attempt && communicationDelivery({ channel: "email", status: attempt.delivery.status, delivery: attempt.delivery });
  const uncertainLocked = Boolean(uncertainAttempt?.uncertain || uncertainAttempt?.pending);
  const composeLocked = deliveryBusy || uncertainLocked || Boolean(attempt && !attempt.rejected && attempt.source === "compose");
  const replyLocked = deliveryBusy || uncertainLocked || Boolean(attempt && !attempt.rejected && attempt.source === "reply");
  const attemptVisibleInHistory = attempt?.source === "history" && detail.data?.messages.some(message => message.id === attempt.messageId);
  const addLink = useMutation({
    mutationFn: () => {
      const option = (links.data ?? []).find((item) => item.key === linkKey);
      if (!option) throw new Error("Choose a link to insert.");
      return apiCall<CommunicationLink>(`/application-profiles/${profileId}/communications/links`, {
        method: "POST",
        body: JSON.stringify({ kind: option.kind, form_kind: option.form_kind, owner_id: option.owner_id }),
      });
    },
    onSuccess: (created) => {
      const input = composeRef.current;
      const start = input?.selectionStart ?? body.length;
      const end = input?.selectionEnd ?? start;
      const prefix = start > 0 && body[start - 1] !== "\n" ? "\n" : "";
      const suffix = end < body.length && body[end] !== "\n" ? "\n" : "";
      const insertion = `${prefix}${created.label}: ${created.url}${suffix}`;
      setBody((current) => `${current.slice(0, start)}${insertion}${current.slice(end)}`);
      if (created.exclusive_recipient && created.required_recipient_contact_id) {
        setToContactId(created.required_recipient_contact_id);
        setCcContactIds([]);
        setRecipientLock(created.required_recipient_contact_id);
      }
      requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + insertion.length, start + insertion.length); });
    },
  });

  const resetCompose = () => {
    if (uncertainLocked || deliveryBusy) return;
    rememberAttempt(null);
    setComposing(false); setSubject(""); setBody(""); setCcContactIds([]); setComposeAttachments([]); setLinkKey(""); setRecipientLock(null);
    if (!selectedThreadId && threads.data?.[0]) setSelectedThreadId(threads.data[0].id);
    composeImages.reset();
  };
  const selectedContact = availableContacts.find((item) => item.id === toContactId);

  return <section className={cx("ai-intake-email-workspace", directContactSuppressed && "contact-suppressed")}>
    {directContactSuppressed ? <div className="email-contact-suppression"><Callout tone="warn" icon={<Icon name="alert" size={15} />}><b>Client email is disabled.</b> {suppressionReason}</Callout></div> : null}
    <aside className="ai-intake-email-list">
      <div className="ai-intake-email-list-head"><div><Lbl>Email</Lbl><Sub>{clientName || "Client"} and verified file owners</Sub></div><div className="ai-intake-email-list-actions">{onComposeOffer ? <Btn size="sm" disabled={directContactSuppressed || uncertainLocked || deliveryBusy || offerSelectionCount === 0} title={directContactSuppressed ? suppressionReason : offerSelectionCount ? "Draft one email with the current client offers" : "Record a sendable offer in Underwriting first"} onClick={onComposeOffer}><Icon name="spark" size={13} />Offer email{offerSelectionCount > 1 ? ` (${offerSelectionCount})` : ""}</Btn> : null}<Btn size="sm" variant="pri" disabled={directContactSuppressed || uncertainLocked || deliveryBusy} title={directContactSuppressed ? suppressionReason : undefined} onClick={() => { rememberAttempt(null); setComposing(true); }}><Icon name="plus" size={13} />New email</Btn></div></div>
      {threads.isLoading ? <div className="empty"><span className="spinner solo" />Loading email…</div> : null}
      {threads.isError ? <Callout tone="bad">Email conversations could not be loaded. <Btn size="sm" onClick={() => void threads.refetch()}>Retry email list</Btn></Callout> : null}
      {!threads.isLoading && !threads.isError && !threads.data?.length ? <div className="empty">No email conversations yet.</div> : null}
      {(threads.isError ? [] : threads.data ?? []).map((thread) => <button key={thread.id} type="button" disabled={composeLocked || replyLocked} className={cx("ai-intake-email-thread-row", selectedThreadId === thread.id && !composing && "on")} onClick={() => { rememberAttempt(null); setSelectedThreadId(thread.id); setComposing(false); setReply(""); setReplyAttachments([]); onThreadNavigate?.(thread.id); }}>
        <span><b>{thread.subject}</b><small>{thread.participant_names.join(", ") || thread.to_email}</small></span>
        <div className={unreadStyles.threadMeta}><time>{when(thread.last_message_at || thread.created_at)}</time><CommunicationUnreadBadge count={thread.unread_count} channel="email" /></div>
      </button>)}
    </aside>

    <div className="ai-intake-email-main">
      {deliveryWarning ? <Callout tone="warn">{deliveryWarning}</Callout> : null}
      {attempt && (attempt.source !== "history" || !attemptVisibleInHistory) ? <div className="grid g8">
        <MessageDeliveryStatus channel="email" status={attempt.delivery.status} delivery={attempt.delivery} variant="notice"
          retrying={deliveryBusy} disabled={deliveryBusy} retryDisabled={directContactSuppressed}
          onRetry={attempt.recoveryMissing || attempt.messageId && attempt.threadId ? retryCurrentAttempt : undefined}
          onRefresh={() => void checkEmailDelivery()}
          onReviewContact={() => { rememberAttempt(null); setComposing(true); }} />
        {!uncertainLocked && !deliveryBusy && !attempt.rejected && attempt.source !== "history" ? <div><ActionIcon icon="pencil" label="Edit draft" onClick={() => rememberAttempt(null)} /></div> : null}
      </div> : null}
      {deliveryCheckError ? <Callout tone="bad">{deliveryCheckError}</Callout> : null}
      {composing ? <div className="ai-intake-email-compose">
        <header><div><Lbl>New email</Lbl><Sub>Recipients are limited to contacts verified on this file.</Sub></div>{recipientLock ? <CellChip tone="warn">Private credit recipient locked</CellChip> : null}</header>
        <Field label="To">
          <Select aria-label="To" value={toContactId} onChange={(event) => setToContactId(event.target.value)} disabled={directContactSuppressed || composeLocked || Boolean(recipientLock)}>
            <option value="">Choose a recipient</option>
            {availableContacts.map((contact) => <option key={contact.id} value={contact.id} disabled={!contact.email}>{contact.name}{contact.email ? ` — ${contact.email}` : " — no email"}</option>)}
          </Select>
        </Field>
        <Field label="Cc" hint={recipientLock ? "Credit authorization links cannot be copied to anyone else." : "Optional verified file contacts."}>
          <div className="email-cc-choices">
            {availableContacts.filter((contact) => contact.email && contact.id !== toContactId).map((contact) => <label key={contact.id}><input type="checkbox" disabled={directContactSuppressed || composeLocked || Boolean(recipientLock)} checked={ccContactIds.includes(contact.id)} onChange={(event) => setCcContactIds((current) => event.target.checked ? [...current, contact.id] : current.filter((id) => id !== contact.id))} />{contact.name}</label>)}
            {!availableContacts.some((contact) => contact.email && contact.id !== toContactId) ? <span className="sub">No additional file contacts have email addresses.</span> : null}
          </div>
        </Field>
        <Field label="Subject"><Input aria-label="Subject" value={subject} maxLength={200} disabled={directContactSuppressed || composeLocked} onChange={(event) => setSubject(event.target.value)} placeholder="Email subject" /></Field>
        <Field label="Message">
          <textarea ref={composeRef} className="field" rows={10} value={body} disabled={directContactSuppressed || composeLocked} onPaste={composeImages.onPaste} onChange={(event) => setBody(event.target.value)} placeholder="Write your email…" aria-label="Message" />
        </Field>
        <MessageImagePicker draft={composeImages} disabled={directContactSuppressed || composeLocked} />
        <EmailAttachmentPicker
          profileId={profileId}
          context="email"
          options={evidenceAttachmentOptions}
          selected={composeAttachments}
          onChange={setComposeAttachments}
          disabled={directContactSuppressed || composeLocked}
          loading={attachmentOptions.isLoading}
          error={attachmentOptions.isError}
        />
        <div className="email-link-toolbar">
          <Select value={linkKey} disabled={directContactSuppressed || composeLocked} onChange={(event) => setLinkKey(event.target.value)} aria-label="Secure link to insert">
            <option value="">Add a secure link…</option>
            {(links.data ?? []).map((option) => <option key={option.key} value={option.key} disabled={!option.enabled || Boolean(recipientLock && option.recipient_contact_id && option.recipient_contact_id !== recipientLock)}>{option.label}{option.disabled_reason ? ` — ${option.disabled_reason}` : ""}</option>)}
          </Select>
          <Btn disabled={directContactSuppressed || composeLocked || !linkKey || addLink.isPending} onClick={() => addLink.mutate()}><Icon name="link" size={14} />{addLink.isPending ? "Creating link…" : "Insert link"}</Btn>
          <span className="sub">A fresh secure link is inserted at the cursor.</span>
        </div>
        {addLink.isError ? <Callout tone="bad">{addLink.error instanceof Error ? addLink.error.message : "The secure link could not be created."}</Callout> : null}
        {createThread.isError && !attempt ? <Callout tone="bad">{createThread.error instanceof Error ? createThread.error.message : "The email could not be sent."}</Callout> : null}
        <div className="email-compose-actions"><Btn disabled={deliveryBusy || uncertainLocked} onClick={resetCompose}>Cancel</Btn><Btn variant="pri" disabled={directContactSuppressed || composeLocked || !selectedContact?.email || !subject.trim() || (!body.trim() && !composeImages.images.length)} onClick={() => createThread.mutate()}><Icon name="send" size={14} />{createThread.isPending ? "Sending…" : "Send email"}</Btn></div>
      </div> : selectedThreadId ? <div className="ai-intake-email-detail">
        {detail.isLoading ? <div className="empty"><span className="spinner solo" />Loading thread…</div> : null}
        {detail.isError ? <Callout tone="bad">{detail.error instanceof Error ? detail.error.message : "Email thread unavailable."} <Btn size="sm" onClick={() => void detail.refetch()}>Retry requested email</Btn></Callout> : null}
        {emailReadReceipt.error ? <Callout tone="bad">Messages loaded, but read status could not be saved. <Btn size="sm" onClick={emailReadReceipt.retry}>Retry read status</Btn></Callout> : null}
        {!detail.isError && detail.data ? <>
          <header className="ai-intake-email-detail-head"><div><h3>{detail.data.thread.subject}</h3><Sub>To {detail.data.thread.to_email}{detail.data.thread.cc_emails.length ? ` · Cc ${detail.data.thread.cc_emails.join(", ")}` : ""}</Sub></div><CellChip tone={detail.data.thread.can_reply ? "ok" : "mut"}>{detail.data.thread.owner_name || detail.data.thread.owner_email || "Firm mailbox"}</CellChip></header>
          <div ref={emailTimelineRef} className="ai-intake-email-messages">
            {detail.data.messages.map((message) => <article key={message.id} data-communication-message-id={message.direction === "inbound" ? message.id : undefined} className={cx("email-message", message.direction)}>
              <div className="email-message-head"><b>{message.direction === "outbound" ? "You" : message.sender || "Client"}</b><span>{when(message.created_at)}</span></div>
              <p>{message.body}</p>
              <InlineImageStrip images={message.images} />
              {message.attachment_names?.length ? <div className="email-message-attachments" aria-label="Attachments">{message.attachment_names.map((name, index) => <span key={`${name}:${index}`} className="email-attachment-chip"><Icon name="paperclip" size={12} /><span>{name}</span></span>)}</div> : null}
              <div className="email-message-meta"><MessageDeliveryStatus channel="email" status={message.delivery_status} detail={message.delivery_detail} direction={message.direction}
                delivery={attempt?.source === "history" && attempt.messageId === message.id ? attempt.delivery : message.delivery}
                canRetry={detail.data.thread.can_reply && message.direction === "outbound" && message.delivery_status === "failed"}
                retrying={retrySend.isPending && retrySend.variables?.messageId === message.id}
                disabled={deliveryBusy} retryDisabled={directContactSuppressed || !detail.data.thread.can_reply || Boolean(attempt && attempt.messageId !== message.id)}
                onRetry={attempt && attempt.source !== "history" && attempt.messageId === message.id ? undefined : () => retrySend.mutate({ messageId: message.id, threadId: message.thread_id })}
                onRefresh={attempt && attempt.source !== "history" && attempt.messageId === message.id ? undefined : () => { if (attempt?.source === "history" && attempt.messageId === message.id) void checkEmailDelivery(); else void detail.refetch(); }}
              />{message.provider ? <span>{message.provider}</span> : null}</div>
            </article>)}
          </div>
          {detail.data.thread.can_reply ? <div className="ai-intake-email-reply">
            <Textarea rows={4} value={reply} disabled={directContactSuppressed || replyLocked} onPaste={replyImages.onPaste} onChange={(event) => setReply(event.target.value)} placeholder="Reply by email…" aria-label="Email reply" />
            <MessageImagePicker draft={replyImages} disabled={directContactSuppressed || replyLocked} />
            <EmailAttachmentPicker profileId={profileId} context="reply" options={evidenceAttachmentOptions} selected={replyAttachments} onChange={setReplyAttachments} disabled={directContactSuppressed || replyLocked} loading={attachmentOptions.isLoading} error={attachmentOptions.isError} />
            {sendReply.isError && !attempt ? <Callout tone="bad">{sendReply.error instanceof Error ? sendReply.error.message : "Reply failed."}</Callout> : null}
            <div className="row"><span className="sub">Replies sync here when the connected mailbox receives them.</span><span className="sp" /><Btn variant="pri" disabled={directContactSuppressed || replyLocked || (!reply.trim() && !replyImages.images.length)} onClick={() => sendReply.mutate()}><Icon name="send" size={14} />{sendReply.isPending ? "Sending…" : "Send reply"}</Btn></div>
          </div> : <Callout tone="mut">This thread belongs to {detail.data.thread.owner_name || detail.data.thread.owner_email || "another mailbox"}. Start a new email to reply from your mailbox.</Callout>}
        </> : null}
      </div> : <div className="empty">Choose an email thread or start a new email.</div>}
    </div>
  </section>;
}
