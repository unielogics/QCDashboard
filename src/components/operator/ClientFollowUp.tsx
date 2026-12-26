"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, CellChip, Sub } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { emailPreview } from "@/lib/emailPreview";
import { reviewId } from "@/lib/pipelineReviews";
import styles from "./ClientFollowUp.module.css";

const states = {
  preview: "Preview only", ineligible: "Ineligible", scheduled: "Scheduled",
  stopped: "Stopped", completed: "Completed", attention: "Needs attention",
} as const;

type Message = { step: number; subject: string; html: string; text: string; sent_at: string | null };
type Sequence = {
  status: keyof typeof states;
  reason: string | null;
  next_at: string | null;
  sent_count: number;
  reference: string;
  locale: string;
  emails: Message[];
};

const stamp = (value: string) => new Date(value).toLocaleString(undefined, {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

function EmailPreview({ message }: { message: Message }) {
  const [plain, setPlain] = useState(false);
  const srcDoc = useMemo(() => message.html && emailPreview(message.html).srcDoc, [message.html]);
  return <div className={styles.preview}>
    <div className={styles.line}>
      <Sub>Preview only · Links disabled</Sub>
      {srcDoc && <Btn size="sm" onClick={() => setPlain(value => !value)}>{plain ? "View design" : "Plain text"}</Btn>}
    </div>
    {plain || !srcDoc ? <div className={styles.text}>{message.text}</div>
      : <iframe title={`Email ${message.step} preview`} sandbox="" referrerPolicy="no-referrer" srcDoc={srcDoc} />}
  </div>;
}

export function ClientFollowUp({ intakeId, disabled = false }: { intakeId?: string | null; disabled?: boolean }) {
  const api = useAuthedApi();
  const client = useQueryClient();
  const { data: user, authScope, authReady } = useCurrentUser();
  const id = reviewId(intakeId);
  const allowed = !!id && authReady && !!authScope && user?.account_status === "active"
    && (user.role === Role.SUPER_ADMIN || user.role === Role.LOAN_EXEC);
  const path = `/operator-files/${id}/client-follow-up`;
  // Review saves invalidate the operator-files prefix in both drawers.
  const key = ["operator-files", "client-follow-up", authScope, user?.role, id] as const;
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const lock = useRef(false);
  const query = useQuery({
    queryKey: key, enabled: allowed, gcTime: 0, retry: false, refetchOnWindowFocus: !busy,
    queryFn: ({ signal }) => api<Sequence>(path, { signal, cache: "no-store", retryDelaysMs: [] }),
  });
  const sequence = query.data;
  if (!allowed || query.isError || !sequence || !Array.isArray(sequence.emails)) return null;
  const { status, emails, next_at: next } = sequence;
  const canStop = status === "scheduled" || status === "attention";

  async function stop() {
    if (!allowed || !canStop || !confirming || disabled || lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await api<Sequence>(path + "/stop", { method: "POST" });
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, result);
      setConfirming(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return <section className={styles.followUp} aria-label="Client email follow-up">
    <div className={styles.line}>
      <h3>Client email follow-up</h3>
      <span role="status"><CellChip tone={status === "attention" ? "warn" : status === "scheduled" ? "acc" : status === "completed" ? "ok" : "mut"}>{states[status]}</CellChip></span>
    </div>
    <Sub>{sequence.sent_count}{emails.length > 0 && <> of {emails.length}</>} sent{next && canStop && <> · Next email <time dateTime={next}>{stamp(next)}</time></>}</Sub>
    {sequence.reason && <div>{sequence.reason}</div>}
    {emails.length > 0 && <div className={styles.emails} lang={sequence.locale}>
      {emails.map(message => <div key={message.step}>
        <button type="button" className={styles.subject} aria-expanded={step === message.step}
          onClick={() => setStep(current => current === message.step ? null : message.step)}>
          <span aria-hidden>{step === message.step ? "▾" : "▸"}</span>
          <span>{message.step}. {message.subject}</span>
          {message.sent_at && <time dateTime={message.sent_at}>Sent {stamp(message.sent_at)}</time>}
        </button>
        {step === message.step && <EmailPreview message={message} />}
      </div>)}
    </div>}
    {canStop && !confirming && <div className={styles.line}>
      <Sub>Already contacted this client?</Sub>
      <Btn size="sm" disabled={disabled || query.isFetching} onClick={() => setConfirming(true)}>Stop follow-up</Btn>
    </div>}
    {canStop && confirming && <div className={styles.confirm}>
      <span>Stop the remaining client emails for this file? This cannot be undone here.</span>
      {failed && <div className={styles.error} role="alert">Could not confirm the stop. Check the status before trying again.</div>}
      <div className={styles.line}>
        <Btn size="sm" disabled={busy} onClick={() => { setConfirming(false); setFailed(false); }}>Cancel</Btn>
        <Btn size="sm" variant="pri" disabled={disabled || busy || query.isFetching} onClick={() => void stop()}>{busy ? "Stopping…" : "Confirm stop"}</Btn>
      </div>
    </div>}
  </section>;
}
