"use client";

import { useState } from "react";
import { Btn, Callout, CellChip } from "@/components/ds";
import { api } from "@/lib/api";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { QUIDITY_PURPOSES } from "@/lib/quiditySubmission";
import { apiErrorMessage } from "./leadFile";

type Progress = {
  stage?: string;
  last_saved_at?: string;
  email_verified?: boolean;
  sms_verified?: boolean;
  pin_configured?: boolean;
  annual_revenue?: string | number | null;
  use_of_funds?: string[];
};

const stages: Record<string, string> = {
  started:"Business and contact", verification:"Contact verification", pin:"Secure access",
  banking:"Bank statements", application:"Owners and final review", enhanced:"Enhanced review",
  submitted:"Submitted",
};
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function UltraFlexDraftProgress({ progress, profileId, canSend }: {
  progress: Progress;
  profileId?: string | null;
  canSend: boolean;
}) {
  const { getToken } = useConsoleAuth();
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const stage = progress.stage ?? "started";
  const saved = progress.last_saved_at ? new Date(progress.last_saved_at) : null;
  const uses = QUIDITY_PURPOSES.filter(([value]) => progress.use_of_funds?.includes(value)).map(([, label]) => label);
  async function send() {
    if (!profileId || sending) return;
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
    <Callout tone="acc">
      <strong>UltraFlex application progress</strong>
      <p>{stages[stage] ?? "In progress"}{saved && !Number.isNaN(saved.valueOf()) ? ` · Last saved ${saved.toLocaleString()}` : ""}</p>
      {progress.annual_revenue != null ? <p>Estimated annual revenue · {currency.format(Number(progress.annual_revenue))}</p> : null}
      {uses.length ? <p>Use of funds · {uses.join(", ")}</p> : null}
      <div className="row">
        <CellChip tone={progress.email_verified ? "ok" : "mut"}>{progress.email_verified ? "Email verified" : "Email unverified"}</CellChip>
        <CellChip tone={progress.sms_verified ? "ok" : "mut"}>{progress.sms_verified ? "Mobile verified" : "Mobile unverified"}</CellChip>
        {canSend && profileId && stage !== "submitted" ? <Btn disabled={sending} onClick={() => void send()}>{sending ? "Sending…" : "Send resume email"}</Btn> : null}
      </div>
      {message ? <p role={failed ? "alert" : "status"}>{message}</p> : null}
    </Callout>
  </section>;
}
