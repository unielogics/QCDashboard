"use client";

import { useState } from "react";
import { Btn, BtnLink, Callout, CellChip } from "@/components/ds";
import { conciergeLink, validIntake } from "@/lib/concierge";
import { api } from "@/lib/api";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { QUIDITY_PURPOSES } from "@/lib/quiditySubmission";
import { incompleteUltraFlex, ultraFlexChecklist, ultraFlexGuide, ultraFlexStage, type UltraFlexSavedProgress } from "@/lib/ultraFlexProgress";
import { UltraFlexProgressBar } from "./UltraFlexProgressBar";
import styles from "./UltraFlexProgress.module.css";
import { apiErrorMessage } from "./leadFile";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function UltraFlexDraftProgress({ progress, contact, profileId, intakeId, canSend }: {
  intakeId?: string;
  progress: UltraFlexSavedProgress;
  contact?: { email?: string | null; phone?: string | null };
  profileId?: string | null;
  canSend: boolean;
}) {
  const { getToken } = useConsoleAuth();
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const stage = progress.stage;
  const guide = ultraFlexGuide(progress.guide_source);
  const incomplete = incompleteUltraFlex(stage);
  const canResume = canSend && !!profileId && (incomplete || stage === "enhanced");
  const steps = ultraFlexChecklist(progress);
  const savedCount = steps?.filter(step => step.complete).length;
  const saved = progress.last_saved_at ? new Date(progress.last_saved_at) : null;
  const uses = QUIDITY_PURPOSES.filter(([value]) => progress.use_of_funds?.includes(value)).map(([, label]) => label);
  async function send() {
    if (!canResume || sending) return;
    setSending(true);
    setMessage("");
    setFailed(false);
    try {
      const authToken = (await getToken()) ?? undefined;
      await api(`/admin/funding-programs/ultraflex-cases/${profileId}/resume-email`, {
        method:"POST", authToken,
      });
      setMessage("Resume instructions sent to the applicant's saved email.");
    } catch (error) {
      setFailed(true);
      setMessage(apiErrorMessage(error, "The resume email could not be sent."));
    } finally {
      setSending(false);
    }
  }

  return <section aria-label="UltraFlex application progress">
    <Callout tone="acc"><div className={styles.body}>
      <div className={styles.header}>
        <strong>UltraFlex application progress{incomplete && " · Incomplete"}</strong>
        <UltraFlexProgressBar stage={stage} value={progress.completion_pct} />
      </div>
      <div className={styles.row}>
        <p>{ultraFlexStage(stage) ?? "Stage unavailable"}{saved && !Number.isNaN(saved.valueOf()) ? ` · Last saved ${saved.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}` : ""}</p>
        {guide && <p>Guide · {guide}</p>}
      </div>
      <div className={styles.row}>
        {incomplete && contact?.email && <span>{contact.email}</span>}
        {typeof progress.email_verified === "boolean" && <CellChip tone={progress.email_verified ? "ok" : "mut"}>{progress.email_verified ? "Email verified" : "Email unverified"}</CellChip>}
        {incomplete && contact?.phone && <span>{contact.phone}</span>}
        {typeof progress.sms_verified === "boolean" && <CellChip tone={progress.sms_verified ? "ok" : "mut"}>{progress.sms_verified ? "Mobile verified" : "Mobile unverified"}</CellChip>}
        {intakeId && validIntake(intakeId) && <BtnLink href={conciergeLink(intakeId)}>Application concierge</BtnLink>}
        {canResume ? <Btn disabled={sending} onClick={() => void send()}>{sending ? "Sending…" : "Send resume email"}</Btn> : null}
      </div>
      {(progress.annual_revenue != null || uses.length > 0) && <div className={styles.row}>
        {progress.annual_revenue != null && <p>Estimated annual revenue · {currency.format(Number(progress.annual_revenue))}</p>}
        {uses.length > 0 && <p>Use of funds · {uses.join(", ")}</p>}
      </div>}
      {steps && <details className={styles.details}>
        <summary>Application checklist · {savedCount} of {steps.length} saved</summary>
        <ul className={styles.list}>
          {steps.map(item => <li key={item.key}>
            <span aria-hidden="true" data-done={item.complete || undefined}>{item.complete ? "✓" : "○"}</span>
            <span className="sr-only">{item.complete ? "Saved" : "Pending"} </span>{item.label}
          </li>)}
        </ul>
        <p className="sub">Each milestone counts equally. Completion measures saved application details through submission. Document checks, owner permissions and lender decisions are separate.</p>
      </details>}
      {message ? <p role={failed ? "alert" : "status"}>{message}</p> : null}
    </div></Callout>
  </section>;
}
