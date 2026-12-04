"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";


import { Fragment, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Linky, Loading, PageHeader, Panel, Row, Sub, Table, Td, Tr } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { WorkingCapitalProgramGuide } from "@/components/settings/WorkingCapitalProgramGuide";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { ApiError } from "@/lib/api";
import { factFields, fieldLabel, fieldValue, reviewPath, screenLabel, statusLabel, type WorkingCapitalQueue, type WorkingCapitalReview } from "./reviews";
import { VerificationForm, type Verification } from "./VerificationForm";
import styles from "./page.module.css";

const limit = 25;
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

export default function WorkingCapitalReviewsPage() {
  const api = useAuthedApi();
  const { data: user, isLoading: userLoading, error: userError } = useCurrentUser();
  const client = useQueryClient();
  const params = useSearchParams();
  const fromFile = params.get("file");
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState(() => params.get("review") || "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editingRevision, setEditingRevision] = useState(0);
  const allowed = user?.role === Role.SUPER_ADMIN || user?.role === Role.LOAN_EXEC;
  const queueKey = ["working-capital-reviews", user?.id, offset] as const;
  const queue = useQuery({
    queryKey: queueKey, enabled: allowed, retry: false,
    queryFn: () => api<WorkingCapitalQueue>(reviewPath + "?offset=" + offset + "&limit=" + limit),
  });
  const rows = queue.data?.items ?? [];
  const localRow = rows.find((row) => row.id === selectedId);
  const detailKey = ["working-capital-review", user?.id, selectedId] as const;
  const single = useQuery({
    queryKey: detailKey, enabled: allowed && Boolean(selectedId) && !localRow, retry: false,
    queryFn: () => api<WorkingCapitalReview>(reviewPath + "/" + encodeURIComponent(selectedId)),
  });
  const selected = localRow ?? single.data;
  function open(id: string) {
    setSelectedId(id); setEditing(false); setError(""); setNotice("");
  }
  async function save(row: WorkingCapitalReview, verification: Verification) {
    if (lock.current || !allowed) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const updated = await api<WorkingCapitalReview>(reviewPath + "/" + encodeURIComponent(row.id) + "/verification", { method: "PATCH", body: JSON.stringify({ ...verification, expected_revision: editingRevision }) });
      client.setQueryData<WorkingCapitalQueue>(queueKey, (old) => old && ({ ...old, items: old.items.map((item) => item.id === updated.id ? updated : item) }));
      client.setQueryData(detailKey, updated);
      setEditing(false); setNotice("Staff review saved.");
      await client.invalidateQueries({ queryKey: ["working-capital-reviews", user?.id] });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        const [, latest] = await Promise.all([queue.refetch(), single.refetch()]);
        if (latest.data && latest.data.revision !== editingRevision) {
          setEditing(false); setError("This review changed while you were editing. Check the latest facts and reopen verification.");
        } else setError(detail(cause));
      } else setError(detail(cause));
    }
    finally { lock.current = false; setBusy(false); }
  }
  if (userLoading) return <Loading>Checking access…</Loading>;
  if (userError) return <Callout tone="bad">{detail(userError)}</Callout>;
  if (!allowed) return <Panel title="Working capital reviews"><Sub>Underwriter or super-admin access is required.</Sub></Panel>;
  return <div className="grid">
    <PageHeader title="Working capital reviews" lede="Quidity Direct Working Capital" actions={<>
      {fromFile && /^[0-9a-f-]{36}$/i.test(fromFile) && <BtnLink href={"/files/" + encodeURIComponent(fromFile)}>Return to file</BtnLink>}
      <ActionIcon icon={"refresh"} label="Refresh" disabled={busy || queue.isFetching} onClick={() => void queue.refetch()} /></>} />
    {queue.isError && <Callout tone="bad">{detail(queue.error)}</Callout>}
    {selectedId && !localRow && single.isLoading && <Loading>Opening the selected application…</Loading>}
    {selectedId && !localRow && single.isError && <Callout tone="warn">{detail(single.error)} <Btn size="sm" onClick={() => void single.refetch()}>Retry opening application</Btn></Callout>}
    <Panel title="Applications" sub="Verify the financials, check the business activity, and record your decision.">
      {queue.isLoading ? <Loading>Loading applications…</Loading> : rows.length ? <Table keyboardScroll caption="Working capital applications" cols={[{ label: "Business" }, { label: "Received" }, { label: "Screening" }, { label: "Staff review" }]}>
          {rows.map((row) => <Tr key={row.id}><Td><Linky onClick={() => open(row.id)}>{row.business_name}</Linky></Td><Td>{date(row.created_at)}</Td><Td>{screenLabel(row.screen)}</Td><Td>{statusLabel(row.review_status)}</Td></Tr>)}
        </Table> : !queue.isError && <div className="empty">{offset ? "No more applications on this page." : "No working capital applications to review."}</div>}
      {(offset > 0 || queue.data?.has_more) && <Row><Btn size="sm" disabled={offset === 0 || busy || queue.isFetching} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Btn><Sub>Page {Math.floor(offset / limit) + 1}</Sub><Btn size="sm" disabled={!queue.data?.has_more || busy || queue.isFetching} onClick={() => setOffset(offset + limit)}>Next</Btn></Row>}
    </Panel>
    <Panel><GuideDisclosure /></Panel>
    <Drawer open={Boolean(selected)} onClose={() => { if (!busy) open(""); }} title={selected?.business_name || "Review application"} sub="Working capital underwriting" width="md"
      footer={<><Btn onClick={() => open("")} disabled={busy}>Close</Btn>
        {selected && !editing && <Btn variant="pri" disabled={queue.isError || queue.isFetching} onClick={() => { setNotice(""); setError(""); setEditingRevision(selected.revision); setEditing(true); }}>Verify application</Btn>}</>}>
      {selected && <div className={styles.review}>
        {error && <div role="alert"><Callout tone="bad">{error}</Callout></div>}
        {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
        <Row><CellChip tone={selected.review_status === "ready_for_underwriting" ? "ok" : "mut"}>{statusLabel(selected.review_status)}</CellChip><Sub>Received {date(selected.created_at)}</Sub></Row>
        {editing ? <><VerificationForm row={selected} busy={busy} save={(values) => save(selected, values)} />
          <Btn disabled={busy} onClick={() => { setEditing(false); setError(""); }}>Cancel edits</Btn></> : <>
          <section><h3>Business and contact</h3><Facts row={selected} keys={["full_name", "email", "phone", "industry_description", "sic_code", "naics_code", "business_activity_flags"]} /></section>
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
    </Drawer>
  </div>;
}
