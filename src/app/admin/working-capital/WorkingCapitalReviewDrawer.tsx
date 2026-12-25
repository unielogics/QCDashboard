"use client";

import { Fragment, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Loading, Row, Sub } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { PublicPage } from "@/components/operator/PipelineReview";
import { ClientFollowUp } from "@/components/operator/ClientFollowUp";
import { WorkingCapitalProgramGuide } from "@/components/settings/WorkingCapitalProgramGuide";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { fileHref } from "@/lib/fileRoutes";
import { ApiError } from "@/lib/api";
import { reviewId } from "@/lib/pipelineReviews";
import { factFields, fieldLabel, fieldValue, reviewPath, screenLabel, statusLabel, type WorkingCapitalReview } from "./reviews";
import { VerificationForm, type Verification } from "./VerificationForm";
import styles from "./page.module.css";

const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const detail = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";
function Facts({ row, keys }: { row: WorkingCapitalReview; keys: string[] }) {
  return <dl>{keys.map((key) => <Fragment key={key}><dt>{fieldLabel(key)}</dt><dd>{fieldValue(row, key)}</dd></Fragment>)}</dl>;
}
function GuideDisclosure({ profileId }: { profileId?: string }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{profileId ? "Guidelines for this application" : "Program guidelines and industry reference"}</summary>
    {open && <WorkingCapitalProgramGuide inDesk profileId={profileId} />}
  </details>;
}

export function WorkingCapitalReviewDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useAuthedApi();
  const { data: user, authScope, authReady } = useCurrentUser();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editingRevision, setEditingRevision] = useState(0);
  const allowed = authReady && !!authScope && !!reviewId(id) && user?.account_status === "active"
    && (user.role === Role.SUPER_ADMIN || user.role === Role.LOAN_EXEC);
  const detailKey = ["working-capital-review", authScope, user?.role, id] as const;
  const single = useQuery({
    queryKey: detailKey, enabled: allowed, retry: false, gcTime: 0,
    refetchOnWindowFocus: !editing && !busy,
    queryFn: ({ signal }) => api<WorkingCapitalReview>(reviewPath + "/" + encodeURIComponent(id), { signal }),
  });
  const selected = single.data?.id === id && !single.isError ? single.data : undefined;
  async function save(row: WorkingCapitalReview, verification: Verification) {
    if (lock.current || !allowed) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const updated = await api<WorkingCapitalReview>(reviewPath + "/" + encodeURIComponent(row.id) + "/verification", {
        method: "PATCH", body: JSON.stringify({ ...verification, expected_revision: editingRevision }),
      });
      client.setQueryData(detailKey, updated);
      setEditing(false); setNotice("Staff review saved.");
      await client.invalidateQueries({ queryKey: ["operator-files"] });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        const latest = await single.refetch();
        if (latest.data && latest.data.revision !== editingRevision) {
          setEditing(false); setError("This review changed while you were editing. Check the latest facts and reopen verification.");
          await client.invalidateQueries({ queryKey: ["operator-files"] });
        } else setError(detail(cause));
      } else setError(detail(cause));
    }
    finally { lock.current = false; setBusy(false); }
  }
  if (!allowed) return null;
  return <Drawer open onClose={() => { if (!busy) onClose(); }} title={selected?.business_name || "Review application"}
    sub="Working capital underwriting" width="md" closeOnBackdrop={!busy && !editing}
    footer={<>
      <Btn onClick={onClose} disabled={busy}>Close</Btn>
      {selected?.intake_id && !busy && !editing && <BtnLink href={fileHref(selected.intake_id)}>Open file</BtnLink>}
      {selected && !editing && <Btn variant="pri" disabled={single.isFetching || busy}
        onClick={() => { setNotice(""); setError(""); setEditingRevision(selected.revision); setEditing(true); }}>Verify application</Btn>}
    </>}>
    {single.isLoading && <Loading>Opening the selected application…</Loading>}
    {!selected && !single.isLoading && <Callout tone="warn">{single.isError ? detail(single.error) : "Review unavailable."} <Btn size="sm" onClick={() => void single.refetch()}>Retry opening application</Btn></Callout>}
      {selected && <div className={styles.review}>
        {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
        {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
        <Row><CellChip tone={selected.review_status === "ready_for_underwriting" ? "ok" : "mut"}>{statusLabel(selected.review_status)}</CellChip><Sub>Received {date(selected.created_at)}</Sub></Row>
        <PublicPage source={selected} />
        {editing ? <><VerificationForm row={selected} busy={busy} save={(values) => save(selected, values)} />
          <Btn disabled={busy} onClick={() => { setEditing(false); setError(""); }}>Cancel edits</Btn></> : <>
          <section><h3>Business and contact</h3><Facts row={selected} keys={["full_name", "email", "phone", "industry_description", "sic_code", "naics_code", "business_activity_flags"]} /></section>
          <ClientFollowUp key={selected.intake_id} intakeId={selected.intake_id} disabled={busy} />
          {selected.industry_intelligence && <section><h3>Industry assessment</h3>
            <strong>{selected.industry_intelligence.financing.label || "Business activity awaiting classification"}</strong>
            <Sub>{selected.industry_intelligence.financing.status.replaceAll("_", " ")}</Sub>
            {selected.industry_intelligence.financing.review_note && <p>{selected.industry_intelligence.financing.review_note}</p>}
            {selected.industry_intelligence.financing.candidates.length > 0 && <p>Candidate NAICS: {selected.industry_intelligence.financing.candidates.map((item) => item.code + " " + item.label).join(" · ")}</p>}
            {selected.industry_intelligence.financing.restrictions.map((item) => <Callout key={item.label} tone="warn"><strong>{item.label} · {item.policy.replaceAll("_", " ")}</strong><p>{item.note}</p></Callout>)}
            {selected.industry_intelligence.processing && <div><h4>Merchant processing opportunity</h4><p>{selected.industry_intelligence.processing.insight}</p><strong>{selected.industry_intelligence.processing.question}</strong></div>}
          </section>}
          <section><h3>Screening result</h3><strong>{screenLabel(selected.screen)}</strong>
            {selected.reasons?.length > 0 && <ul>{selected.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
            <Facts row={selected} keys={factFields.filter((field) => field.type !== "text").map((field) => field.key)} /></section>
          <section><h3>Staff review</h3>
            {selected.profile_id && <GuideDisclosure key={selected.profile_id} profileId={selected.profile_id} />}
            {selected.verified_at && <Sub>Last verified {new Date(selected.verified_at).toLocaleString()}</Sub>}
            {selected.verification_note && <p>{selected.verification_note}</p>}
            {selected.review_blockers?.length > 0 && <><strong>Items to resolve</strong><ul>{selected.review_blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul></>}
            {!selected.verified_at && <Sub>Verify the application to record a disposition and supporting evidence.</Sub>}
          </section>
        </>}
      </div>}
  </Drawer>;
}
