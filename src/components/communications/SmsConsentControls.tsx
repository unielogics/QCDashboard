"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, BtnLink, Callout, CellChip, Field, Input, Loading } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi } from "@/hooks/useApi";
import { LIVE_MESSAGE_QUERY_OPTIONS } from "@/lib/communications";
import { activeGrants, consentKindLabel, grantWords, smsStatusWords, type SmsStateLike } from "@/lib/smsConsentWords";
import styles from "./SmsConsentControls.module.css";

export type SmsConsentGrant = {
  id: string;
  phone_e164: string;
  consent_kind: string;
  granted: boolean;
  method: string;
  disclosure_version: string;
  consenter_name: string | null;
  captured_by_name: string | null;
  created_at: string;
  revoked_at: string | null;
};

export type SmsConsentState = SmsStateLike & {
  delivery_enabled: boolean;
  marketing_consented: boolean;
  blocked_reason: string | null;
  grants: SmsConsentGrant[];
  direct_client_contact_suppressed?: boolean;
  suppression_reason?: string | null;
};

type SmsDisclosure = {
  version: string;
  brand: string;
  transactional: string;
  marketing: string;
  legal: string;
  terms_url: string;
  privacy_url: string;
};

export const smsConsentKey = (profileId: string | null, scopeKey?: string) => scopeKey
  ? ["application-sms-consent", profileId, scopeKey] as const
  : ["application-sms-consent", profileId] as const;

/** Every communication surface reads the same consent source and refresh rules. */
export function useSmsConsent(profileId: string | null, options: { scopeKey?: string; enabled?: boolean } = {}) {
  const api = useAuthedApi();
  return useQuery({
    queryKey: smsConsentKey(profileId, options.scopeKey),
    queryFn: ({ signal }) => api<SmsConsentState>(`/application-profiles/${profileId}/communications/sms-consent`, { signal }),
    enabled: Boolean(profileId) && options.enabled !== false,
    retry: false,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export type SmsConsentQuery = ReturnType<typeof useSmsConsent>;

export type SmsConsentControlsProps = {
  profileId: string | null;
  clientName?: string | null;
  scopeKey?: string;
  query?: SmsConsentQuery;
  state?: SmsStateLike | null;
  suppressed?: boolean;
  suppressionReason?: string | null;
  contactHref?: string | null;
  onChanged?: (next: SmsConsentState) => void | Promise<void>;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
  triggerLabel?: string;
};

/** Review and record the client's actual opt-in; this never changes SMS mirroring. */
export function SmsConsentControls(props: SmsConsentControlsProps) {
  if (!props.profileId) return null;
  return <ConsentControls key={`${props.scopeKey ?? ""}:${props.profileId}`} {...props} profileId={props.profileId} />;
}

function ConsentControls({ profileId, clientName, scopeKey, query: providedQuery, state: fallbackState, suppressed = false,
  suppressionReason, contactHref, onChanged, open, defaultOpen = false, onOpenChange, showTrigger = true,
  triggerLabel = "Review text consent" }: SmsConsentControlsProps & { profileId: string }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const ownQuery = useSmsConsent(profileId, { scopeKey, enabled: !providedQuery });
  const consent = providedQuery ?? ownQuery;
  const state = consent.data ?? fallbackState ?? null;
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const isOpen = open ?? localOpen;
  const cardRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(isOpen);
  const [manual, setManual] = useState(false);
  const [consenterName, setConsenterName] = useState(clientName ?? "");
  const [transactional, setTransactional] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [notice, setNotice] = useState("");
  const [refreshWarning, setRefreshWarning] = useState("");
  const formId = useId();
  const currentPhone = useRef(state?.phone);
  currentPhone.current = state?.phone;
  const previousPhone = useRef(state?.phone);
  const status = smsStatusWords(state);
  const canonical = consent.data;
  const grants = activeGrants(canonical?.grants).filter(grant => grant.phone_e164 === canonical?.phone);
  const blockedByContact = suppressed || canonical?.direct_client_contact_suppressed === true;
  const contactReason = suppressionReason || canonical?.suppression_reason || "Direct client contact is disabled for this file. Route communications through the referring professional.";
  const canCapture = Boolean(canonical?.phone && !canonical.transactional_consented && !canonical.opted_out && !blockedByContact && !consent.isError);

  useEffect(() => {
    const justOpened = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (!justOpened) return;
    const frame = window.requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      cardRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  function changeOpen(next: boolean) {
    if (open === undefined) setLocalOpen(next);
    onOpenChange?.(next);
    if (!next) { setManual(false); setTransactional(false); setMarketing(false); setAcceptedLegal(false); }
  }

  useEffect(() => {
    if (previousPhone.current === state?.phone) return;
    previousPhone.current = state?.phone;
    setManual(false); setTransactional(false); setMarketing(false); setAcceptedLegal(false);
    setConsenterName(clientName ?? ""); setNotice(""); setRefreshWarning("");
  }, [state?.phone, clientName]);

  const disclosure = useQuery({
    queryKey: ["application-sms-disclosure", profileId, scopeKey ?? ""],
    queryFn: ({ signal }) => api<SmsDisclosure>(`/application-profiles/${profileId}/communications/sms-disclosure`, { signal }),
    enabled: isOpen && manual && canCapture,
    retry: false,
  });

  async function notifyChanged(next: SmsConsentState, recorded = false) {
    try { await onChanged?.(next); setRefreshWarning(""); }
    catch { setRefreshWarning(recorded ? "Text consent was recorded, but the message status could not be refreshed." : "Consent status was checked, but the message status could not be refreshed."); }
  }

  async function refreshStatus() {
    const result = await consent.refetch();
    if (result.data && !result.isError) await notifyChanged(result.data);
  }

  const capture = useMutation({
    mutationFn: (payload: { phone: string; transactional: boolean; marketing: boolean; accepted_legal: boolean; consenter_name: string }) => api<SmsConsentState>(`/application-profiles/${profileId}/communications/sms-consent`, {
      method: "POST", body: JSON.stringify({ ...payload, method: "rep_attested" }),
    }),
    onMutate: async () => { setNotice(""); setRefreshWarning(""); await cache.cancelQueries({ queryKey: smsConsentKey(profileId, scopeKey), exact: true }); },
    onSuccess: async next => {
      await cache.cancelQueries({ queryKey: smsConsentKey(profileId, scopeKey), exact: true });
      if (next.phone !== currentPhone.current) { await consent.refetch(); return; }
      cache.setQueryData(smsConsentKey(profileId, scopeKey), next);
      setManual(false); setTransactional(false); setMarketing(false); setAcceptedLegal(false);
      setNotice("Text consent recorded.");
      await notifyChanged(next, true);
    },
  });

  if (!showTrigger && !isOpen) return null;
  return <div className={styles.controls}>
    {showTrigger && <div className={styles.actions}>
      <Btn size="sm" aria-expanded={isOpen} aria-controls={formId} onClick={() => changeOpen(!isOpen)}><Icon name="shieldChk" size={14} />{isOpen ? "Hide text consent" : triggerLabel}</Btn>
      <ActionIcon icon="refresh" label="Refresh consent status" busy={consent.isFetching} disabled={consent.isFetching || capture.isPending} onClick={() => void refreshStatus()} />
    </div>}
    {isOpen && <section ref={cardRef} id={formId} className={`sms-consent-card ${styles.card}`} aria-label="Text consent" tabIndex={-1}>
      <div className={styles.header}><div><strong>Text consent</strong><p className={styles.note}>{state?.phone ? `Who agreed to texts for ${state.phone}, and how.` : "Review the client's mobile number and permission to receive texts."}</p></div>
        <CellChip tone={status.tone}>{status.text}</CellChip><ActionIcon icon="x" label="Close text consent" disabled={capture.isPending} onClick={() => changeOpen(false)} /></div>
      {consent.isLoading && <Loading>Checking current text consent.</Loading>}
      {consent.isError && <Callout tone="bad">{consent.error instanceof Error ? consent.error.message : "Text consent could not be checked."} <ActionIcon icon="refresh" label="Retry consent check" busy={consent.isFetching} disabled={consent.isFetching} onClick={() => void refreshStatus()} /></Callout>}
      {!consent.isLoading && !consent.isError && !state?.phone && <Callout tone="warn">Add or correct the client's mobile number on the file, then refresh consent status. <BtnLink size="sm" href={contactHref || `/files/${encodeURIComponent(profileId)}`}>Review file contact</BtnLink><ActionIcon icon="refresh" label="Refresh consent status" busy={consent.isFetching} disabled={consent.isFetching} onClick={() => void refreshStatus()} /></Callout>}
      {blockedByContact && <Callout tone="warn">{contactReason}</Callout>}
      {state?.opted_out && <Callout tone="bad">This number opted out of text messages. The client must give a fresh opt-in through the consent process before texting can resume. Staff cannot override this opt-out.<ActionIcon icon="refresh" label="Refresh consent status" busy={consent.isFetching} disabled={consent.isFetching} onClick={() => void refreshStatus()} /></Callout>}
      {state?.phone && !state.provider_available && !consent.isError && <Callout tone="warn">SMS delivery is unavailable{state.transactional_consented ? "; the client's recorded consent is still on file" : ""}. {canonical?.blocked_reason && !/consent|opted out/i.test(canonical.blocked_reason) ? canonical.blocked_reason : "Check the messaging provider, then refresh its status."}<ActionIcon icon="refresh" label="Recheck SMS availability" busy={consent.isFetching} disabled={consent.isFetching} onClick={() => void refreshStatus()} /></Callout>}
      {grants.length > 0 ? <ul className="consent-proof">{grants.map(grant => <li key={grant.id}><Icon name="check" size={13} /><span><b>{consentKindLabel(grant.consent_kind)}</b><small>{grantWords(grant)}</small></span></li>)}</ul>
        : state?.phone && !state.opted_out && !consent.isError && <p className={styles.note}>{state.transactional_consented ? "Transactional text consent is active for this mobile number." : canonical?.onboarding_choice && !canonical.onboarding_choice.transactional ? "The client declined texts when they started the application. Record consent only if they have since given a fresh, explicit opt-in." : "Transactional text consent has not been recorded for this mobile number."}</p>}
      {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
      {refreshWarning && <Callout tone="warn">{refreshWarning} <ActionIcon icon="refresh" label="Refresh message status" busy={consent.isFetching} disabled={consent.isFetching} onClick={() => void refreshStatus()} /></Callout>}
      {canCapture && <div className="sms-consent-fallback">
        <p className={styles.note}>Record consent the owner of {canonical!.phone} has already given after hearing the disclosure. Reviewing this panel does not grant consent or turn on SMS mirroring.</p>
        {!manual ? <div><Btn size="sm" onClick={() => { capture.reset(); setTransactional(false); setMarketing(false); setAcceptedLegal(false); setManual(true); }}>Record consent given by phone</Btn></div> : <>
          {disclosure.isLoading && <Loading>Loading disclosure.</Loading>}
          {disclosure.isError && <Callout tone="bad">{disclosure.error instanceof Error ? disclosure.error.message : "The text disclosure could not be loaded."} <ActionIcon icon="refresh" label="Retry disclosure" onClick={() => void disclosure.refetch()} /></Callout>}
          {disclosure.data && !disclosure.isError && <fieldset className={styles.form} disabled={capture.isPending}>
            <legend className={styles.legend}>Record the client's agreement</legend>
            <label className="consent-choice"><input type="checkbox" checked={transactional} onChange={event => setTransactional(event.target.checked)} /><span><b>Application messages</b><small>{disclosure.data.transactional}</small></span></label>
            <label className="consent-choice"><input type="checkbox" checked={marketing} onChange={event => setMarketing(event.target.checked)} /><span><b>Optional marketing messages</b><small>{disclosure.data.marketing}</small></span></label>
            <label className="consent-choice"><input type="checkbox" checked={acceptedLegal} onChange={event => setAcceptedLegal(event.target.checked)} /><span><b>Terms and privacy accepted</b><small>{disclosure.data.legal}</small></span></label>
            <p className={styles.note}><a href={disclosure.data.terms_url} target="_blank" rel="noopener noreferrer">Terms</a> · <a href={disclosure.data.privacy_url} target="_blank" rel="noopener noreferrer">Privacy policy</a></p>
            <Field label="Consenter name"><Input aria-label="Consenter name" value={consenterName} maxLength={160} onChange={event => setConsenterName(event.target.value)} placeholder="Full legal name" /></Field>
            {capture.isError && <div role="alert"><Callout tone="bad">{capture.error instanceof Error ? capture.error.message : "Consent could not be recorded. Your selections have been kept."}</Callout></div>}
            <div className={styles.actions}><Btn disabled={capture.isPending} onClick={() => { setManual(false); setTransactional(false); setMarketing(false); setAcceptedLegal(false); }}>Cancel</Btn><Btn variant="pri" disabled={capture.isPending || disclosure.isFetching || !acceptedLegal || !transactional || !consenterName.trim() || !canCapture} onClick={() => {
              if (!canCapture || !canonical?.phone || !acceptedLegal || !transactional || !consenterName.trim() || capture.isPending || disclosure.isFetching) return;
              capture.mutate({ phone: canonical.phone, transactional, marketing, accepted_legal: acceptedLegal, consenter_name: consenterName.trim() });
            }}>{capture.isPending ? "Recording…" : "Record consent"}</Btn></div>
          </fieldset>}
        </>}
      </div>}
    </section>}
  </div>;
}
