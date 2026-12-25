"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Loading, Row } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { fileHref } from "@/lib/fileRoutes";
import { reviewId, type PlaybookLead } from "@/lib/pipelineReviews";
import type { UnifiedFileRow } from "@/lib/unifiedOperator";
import { AlertDelivery, PublicPage } from "./PipelineReview";
import { ClientFollowUp } from "./ClientFollowUp";

export function PlaybookReviewDrawer({ id, row, loading, onClose }: {
  id: string; row?: UnifiedFileRow; loading: boolean; onClose: () => void;
}) {
  const { data: user, authScope, authReady } = useCurrentUser();
  const api = useAuthedApi();
  const client = useQueryClient();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<PlaybookLead | null>(null);
  const [error, setError] = useState("");
  if (!(authReady && authScope && reviewId(id) && user?.account_status === "active"
    && (user.role === Role.SUPER_ADMIN || user.role === Role.LOAN_EXEC))) return null;
  const current = row?.intake_id === id ? row.playbook_lead : null;
  const lead = saved && current?.alert_id === saved.alert_id ? saved : current;
  async function acknowledge(alert: PlaybookLead) {
    if (lock.current || alert.acknowledged_at || !reviewId(alert.alert_id)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const updated = await api<PlaybookLead>(`/operator-files/${id}/playbook-review`, {
        method: "POST", body: JSON.stringify({ alert_id: alert.alert_id }),
      });
      setSaved(updated);
      await client.invalidateQueries({ queryKey: ["operator-files"] });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError("The lead changed. Check the latest activity before marking it reviewed.");
        await client.invalidateQueries({ queryKey: ["operator-files"] });
      } else setError(cause instanceof Error ? cause.message : "Could not mark this lead reviewed. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <Drawer open onClose={() => { if (!busy) onClose(); }} closeOnBackdrop={!busy}
    title={row?.title || row?.label || "Funding Playbook"} sub="Funding Playbook lead" width="md"
    footer={<>
      <Btn disabled={busy} onClick={onClose}>Close</Btn>
      {row && !busy && <BtnLink href={fileHref(id)}>Open file</BtnLink>}
      {lead && !lead.acknowledged_at && <Btn variant="pri" disabled={busy || !reviewId(lead.alert_id)}
        onClick={() => void acknowledge(lead)}>{busy ? "Saving…" : "Mark reviewed"}</Btn>}
    </>}>
    {loading ? <Loading>Opening lead…</Loading> : !row || !lead
      ? <Callout tone="warn">{row ? "This file no longer has an active Playbook lead." : "This lead is unavailable. Check the pipeline or the closed and archived files."}</Callout>
      : <div className="grid">
        {error && <div role="alert"><Callout tone="warn">{error}</Callout></div>}
        <Row>
          <CellChip tone={lead.acknowledged_at ? "ok" : "warn"}>{lead.acknowledged_at ? "Reviewed" : "Awaiting review"}</CellChip>
          <b>{lead.stage === "completed" ? "Playbook completed" : "Playbook signup"}</b>
          <time dateTime={lead.received_at}>{new Date(lead.received_at).toLocaleString()}</time>
        </Row>
        <section>
          <h3>Contact</h3>
          <div>{row.principal || row.client_name || "See file for contact information"}</div>
          {row.phone && <div>{row.phone}</div>}
        </section>
        <PublicPage source={row} />
        {user.role === Role.SUPER_ADMIN && <AlertDelivery alert={lead} />}
        {lead.acknowledged_at
          ? <div role="status"><Callout tone="ok">Reviewed {new Date(lead.acknowledged_at).toLocaleString()}</Callout></div>
          : <p>Mark reviewed to stop staff reminders for this activity. The file stays in its current stage.</p>}
        <ClientFollowUp key={lead.alert_id} intakeId={id} disabled={busy} />
        <p className="sub">Open the file to view responses or change the application type.</p>
      </div>}
  </Drawer>;
}
