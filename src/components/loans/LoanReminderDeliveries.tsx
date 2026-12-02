"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, Empty, Panel, Sub, Table, Td, Tr } from "@/components/ds";
import { MessageDeliveryStatus } from "@/components/communications/MessageDeliveryStatus";
import { SmsConsentControls, useSmsConsent } from "@/components/communications/SmsConsentControls";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { communicationDelivery, isDefiniteDeliveryRejection, type CommunicationDelivery } from "@/lib/communicationDelivery";
import type { LoanCollectionActivity, LoanCollectionDeliveryResult, LoanCollectionNotification } from "@/lib/loanCollections";
import { calendarDate, servicingPath, stateLabel, type ServicingDetail } from "@/lib/loanServicing";
import type { User } from "@/lib/types";
import styles from "./LoanCollectionPolicy.module.css";

type RetryAttempt = {
  idempotency_key: string;
  expected_dispatch_id: string;
  phase: "sending" | "uncertain" | "retryable";
  delivery: CommunicationDelivery;
};
type RetryAttempts = Record<string, RetryAttempt>;
const uncertainDelivery: CommunicationDelivery = {
  status: "uncertain", label: "Delivery unconfirmed", action: "refresh", can_retry: false,
  reason: "The retry result could not be confirmed. Check delivery status before trying again.",
};
const failureText = (error: unknown) => error instanceof Error ? error.message : "Delivery status could not be checked.";
const attemptTime = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleString("en-US", {
  timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function restoreAttempts(storageKey: string): RetryAttempts {
  if (typeof window === "undefined") return {};
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([, item]) => item && typeof item === "object"
      && typeof item.idempotency_key === "string" && typeof item.expected_dispatch_id === "string")
      .map(([id, item]) => [id, { idempotency_key: item.idempotency_key, expected_dispatch_id: item.expected_dispatch_id,
        phase: "uncertain", delivery: uncertainDelivery }]));
  } catch { return {}; }
}

/** Automated notices use the same consent and provider-recovery controls as
 * manual messages. A lost retry response is recovered by its original key. */
export function LoanReminderDeliveries({ loan, user, activity, page, onPage, onRefresh, settingsBusy = false }: {
  loan: ServicingDetail;
  user: User;
  activity: LoanCollectionActivity;
  page: number;
  onPage: (page: number) => void;
  onRefresh: () => Promise<{ data?: LoanCollectionActivity; isError?: boolean }>;
  settingsBusy?: boolean;
}) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const base = `${servicingPath}/${encodeURIComponent(loan.id)}/collection-notifications`;
  const activityKey = ["loan-collection-activity", user.id, loan.id];
  const storageKey = `loan-reminder-retries:v1:${user.id}:${loan.id}:${loan.profile_id}`;
  const [attempts, setAttempts] = useState<RetryAttempts>(() => restoreAttempts(storageKey));
  const attemptsRef = useRef(attempts);
  const locks = useRef(new Set<string>());
  const mounted = useRef(true);
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consentOpen, setConsentOpen] = useState(false);
  const consent = useSmsConsent(loan.profile_id, { scopeKey: user.id });
  const smsState = consent.data;
  const suppressed = smsState?.direct_client_contact_suppressed === true;
  const smsRetryBlocked = consent.isLoading || consent.isError || !smsState || !smsState.can_send || suppressed;
  const missingConsent = Boolean(smsState?.phone && !smsState.transactional_consented && !smsState.opted_out && !suppressed);
  const contactHref = loan.file?.href || loan.contact?.href || null;
  const hasSmsNotices = activity.policy.sms_enabled || activity.notifications.some(entry => entry.channel === "sms");
  const consentReason = consent.isError ? "Current text consent could not be checked. Refresh its status before retrying a text."
    : suppressed ? smsState?.suppression_reason || "Direct client contact is restricted on this file."
      : smsState?.blocked_reason || (!smsState?.phone ? "Add or correct the client's mobile number on the file." : !smsState.can_send ? "Review text consent and messaging availability before retrying a text." : null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  function adoptAttempt(id: string, next: RetryAttempt | null) {
    const updated = { ...attemptsRef.current };
    if (next) updated[id] = next; else delete updated[id];
    attemptsRef.current = updated;
    if (mounted.current) setAttempts(updated);
    try {
      if (Object.keys(updated).length) sessionStorage.setItem(storageKey, JSON.stringify(updated));
      else sessionStorage.removeItem(storageKey);
    } catch { /* Recovery remains available through the server's activity metadata. */ }
  }
  function rowError(id: string, error = "") {
    if (mounted.current) setErrors(current => ({ ...current, [id]: error }));
  }
  function applyResult(entry: LoanCollectionNotification, result: LoanCollectionDeliveryResult, submitted?: RetryAttempt) {
    if (result.notification.id !== entry.id || result.notification.profile_id && result.notification.profile_id !== loan.profile_id) {
      throw new Error("The delivery result does not belong to this loan notice. Reload its activity before continuing.");
    }
    const isCurrentDispatch = result.dispatch_id === result.notification.dispatch_id;
    const notification = { ...result.notification, delivery: isCurrentDispatch ? result.delivery : result.notification.delivery };
    cache.setQueriesData<LoanCollectionActivity>({ queryKey: activityKey }, current => current ? {
      ...current, notifications: current.notifications.map(item => item.id === entry.id ? notification : item),
    } : current);
    const delivery = communicationDelivery({ channel: entry.channel, status: result.delivery.status, delivery: result.delivery });
    if (isCurrentDispatch && (delivery.uncertain || delivery.pending)) {
      const pending = submitted ?? attemptsRef.current[entry.id];
      if (pending) adoptAttempt(entry.id, { ...pending, phase: "uncertain", delivery: result.delivery });
    } else adoptAttempt(entry.id, null);
    void cache.invalidateQueries({ queryKey: ["unified-communication-contacts"] });
    void cache.invalidateQueries({ queryKey: ["unified-communication-threads"] });
  }
  async function retry(entry: LoanCollectionNotification) {
    const previous = attemptsRef.current[entry.id];
    if (locks.current.has(entry.id) || previous && previous.phase !== "retryable" || settingsBusy
      || entry.channel === "sms" && smsRetryBlocked || !entry.dispatch_id
      || previous && previous.expected_dispatch_id !== entry.dispatch_id
      || !communicationDelivery({ channel: entry.channel, status: entry.status, delivery: entry.delivery }).can_retry) return;
    const submitted: RetryAttempt = { idempotency_key: previous?.idempotency_key ?? crypto.randomUUID(), expected_dispatch_id: previous?.expected_dispatch_id ?? entry.dispatch_id, phase: "sending",
      delivery: { status: "sending", label: "Sending…", action: "refresh", can_retry: false } };
    locks.current.add(entry.id); adoptAttempt(entry.id, submitted); rowError(entry.id);
    try {
      const result = await api<LoanCollectionDeliveryResult>(`${base}/${encodeURIComponent(entry.id)}/retry`, {
        method: "POST", body: JSON.stringify({ idempotency_key: submitted.idempotency_key, expected_dispatch_id: submitted.expected_dispatch_id }),
      });
      if (mounted.current) applyResult(entry, result, submitted);
    } catch (error) {
      if (isDefiniteDeliveryRejection(error)) {
        adoptAttempt(entry.id, null); rowError(entry.id, failureText(error));
        if (mounted.current) void onRefresh();
      } else adoptAttempt(entry.id, { ...submitted, phase: "uncertain", delivery: uncertainDelivery });
    } finally { locks.current.delete(entry.id); }
  }
  async function refresh(entry: LoanCollectionNotification) {
    if (locks.current.has(entry.id)) return;
    locks.current.add(entry.id); rowError(entry.id);
    if (mounted.current) setChecking(current => ({ ...current, [entry.id]: true }));
    try {
      const pending = attemptsRef.current[entry.id];
      const key = pending?.idempotency_key || entry.dispatch_key;
      let missingClaim = false;
      if (key) {
        try {
          const result = await api<LoanCollectionDeliveryResult>(`${base}/deliveries/${encodeURIComponent(key)}`);
          if (mounted.current) applyResult(entry, result, pending);
        } catch (error) {
          if (error instanceof ApiError && error.status === 404 && pending) missingClaim = true;
          else throw error;
        }
      }
      if (mounted.current) {
        const [activityResult, consentResult] = await Promise.all([onRefresh(), entry.channel === "sms" ? consent.refetch() : Promise.resolve(null)]);
        if (consentResult?.isError || activityResult.isError) {
          throw new Error("Some delivery or consent status could not be refreshed. Check again before retrying.");
        }
        if (missingClaim && pending) {
          const current = activityResult.data?.notifications.find(item => item.id === entry.id);
          if (!current) throw new Error("This notice is unavailable in the refreshed activity. Check its status again before retrying.");
          if (current.dispatch_id !== pending.expected_dispatch_id) adoptAttempt(entry.id, null);
          else if (current.delivery && communicationDelivery({ channel: current.channel, status: current.status, delivery: current.delivery }).can_retry) {
            adoptAttempt(entry.id, { ...pending, phase: "retryable", delivery: current.delivery });
          } else adoptAttempt(entry.id, null);
        }
      }
    } catch (error) { rowError(entry.id, failureText(error)); }
    finally {
      locks.current.delete(entry.id);
      if (mounted.current) setChecking(current => ({ ...current, [entry.id]: false }));
    }
  }
  const count = activity.notification_count ?? activity.notifications.length;
  const sending = Object.values(attempts).some(attempt => attempt.phase === "sending");
  return <>
    <Panel title="Reminder delivery permissions" sub="Uses the same client consent as other messages" bodyClass={styles.deliveryPermissions}>
      {hasSmsNotices && consentReason && <MessageDeliveryStatus channel="sms" status="blocked" variant="notice"
        delivery={{ status: "blocked", label: "SMS needs attention", reason: consentReason, action: missingConsent ? "resolve_consent" : !smsState?.phone ? "review_contact" : "refresh", can_retry: false }}
        onResolveConsent={() => setConsentOpen(true)} onReviewContact={() => setConsentOpen(true)}
        onRefresh={async () => { await Promise.all([consent.refetch(), onRefresh()]); }} />}
      <SmsConsentControls profileId={loan.profile_id} scopeKey={user.id} query={consent} clientName={loan.borrower_name}
        open={consentOpen} onOpenChange={setConsentOpen} suppressed={suppressed} suppressionReason={smsState?.suppression_reason}
        contactHref={contactHref} onChanged={async () => { const result = await onRefresh(); if (result && typeof result === "object" && "isError" in result && result.isError) throw new Error("Reminder activity could not be refreshed."); }} />
      <p className={styles.hint}>Reviewing or recording consent does not enable reminders or send a notice. Save this loan's reminder settings separately.</p>
    </Panel>
    <Panel title="Reminder delivery activity" noPad>
      {activity.notifications.length ? <Table keyboardScroll className={styles.remindersTable} caption="Payment reminder deliveries" cols={[{ label: "Scheduled" }, { label: "Installment" }, { label: "Channel" }, { label: "Delivery" }]}>{activity.notifications.map(entry => {
        const attempt = attempts[entry.id];
        const delivery = attempt?.delivery ?? entry.delivery;
        const busy = attempt?.phase === "sending";
        return <Tr key={entry.id}><Td>{calendarDate(entry.scheduled_on)}</Td><Td>Installment {entry.sequence}<Sub>{stateLabel(entry.kind)}</Sub></Td><Td>{entry.channel === "sms" ? "SMS" : "Email"}</Td><Td>
          <div className={styles.notificationDelivery}>
            <MessageDeliveryStatus channel={entry.channel} status={entry.status} detail={entry.detail} delivery={delivery}
              retrying={busy} disabled={busy || checking[entry.id]}
              retryDisabled={settingsBusy || entry.channel === "sms" && smsRetryBlocked}
              onRetry={entry.dispatch_id && (!attempt || attempt.phase === "retryable") ? () => void retry(entry) : undefined}
              onRefresh={() => void refresh(entry)} onResolveConsent={() => setConsentOpen(true)} contactHref={contactHref} />
            {errors[entry.id] && <p className={styles.deliveryError} role="alert">{errors[entry.id]}</p>}
            {attempt?.phase === "retryable" && <p className={styles.hint}>The retry was not recorded. You can try again.</p>}
            <details className={styles.noticeDetails}><summary>Delivery details</summary>
              <dl><dt>Recipient</dt><dd>{entry.recipient || "Not recorded"}</dd>{entry.subject && <><dt>Subject</dt><dd>{entry.subject}</dd></>}
                <dt>Created</dt><dd>{attemptTime(entry.created_at)}</dd></dl>
              {entry.body && <p>{entry.body}</p>}
              {entry.attempts?.length ? <ol>{entry.attempts.map(item => <li key={item.id}><time dateTime={item.created_at}>{attemptTime(item.created_at)}</time>
                <MessageDeliveryStatus channel={entry.channel} status={item.status} detail={item.detail} delivery={item.delivery} />
                {item.provider_message_id && <small>Provider reference: {item.provider_message_id}</small>}</li>)}</ol> : <p className={styles.hint}>No detailed delivery attempts were retained for this notice.</p>}
            </details>
          </div>
        </Td></Tr>;
      })}</Table> : <Empty title="No reminders sent">Delivery results will appear after reminders are enabled and a scheduled date is reached.</Empty>}
      {count > 25 && <div className={styles.pager}><span>Page {page + 1} of {Math.ceil(count / 25)}</span><Btn size="sm" disabled={sending || !page} onClick={() => onPage(page - 1)}>Previous reminders</Btn><Btn size="sm" disabled={sending || (page + 1) * 25 >= count} onClick={() => onPage(page + 1)}>Next reminders</Btn></div>}
    </Panel>
  </>;
}
