"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Btn, Field } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { FeeAllocationEditor } from "@/components/payments/FeeAllocationEditor";
import { WorkingFeeEditor } from "./WorkingFeeEditor";
import { useAuthedApi, useCurrentUser, useUpdateOperatorFileEconomics } from "@/hooks/useApi";
import type { ApplicationProfile } from "@/lib/applicationProfile";
import { formatFeeMoney } from "@/lib/dealEconomics";
import type { OperatorFileForecastResult, UnifiedFileRow } from "@/lib/unifiedOperator";
import styles from "./DealEconomics.module.css";

export type FileEconomicsDrawerProps = { open: boolean; row: UnifiedFileRow | null; onClose: () => void; onSaved?: (result: OperatorFileForecastResult) => void; onFeesSaved?: () => void };
const number = (value: string) => value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

export function FileEconomicsDrawer(props: FileEconomicsDrawerProps) {
  const viewer = useCurrentUser();
  if (!props.open || !props.row) return null;
  if (!viewer.authReady || !viewer.authScope) return <Drawer open onClose={props.onClose} title="Deal economics" ariaLabel="Edit deal economics" width="lg"><p role="status">Checking file access…</p></Drawer>;
  return <EconomicsForm key={`${viewer.authScope}:${viewer.data?.role}:${props.row.source_kind}:${props.row.source_id}`} {...props} row={props.row} />;
}

function EconomicsForm({ row, onClose, onSaved, onFeesSaved }: FileEconomicsDrawerProps & { row: UnifiedFileRow }) {
  const update = useUpdateOperatorFileEconomics();
  const api = useAuthedApi(), viewer = useCurrentUser();
  const [saved, setSaved] = useState(row), [tab, setTab] = useState<"earnings" | "collection">("earnings");
  const [acceptedAmount, setAcceptedAmount] = useState(row.accepted_amount == null ? "" : String(row.accepted_amount));
  const [estimatedCloseDate, setEstimatedCloseDate] = useState(row.estimated_close_date?.slice(0, 10) ?? ""), [fundedAmount, setFundedAmount] = useState(row.funded_amount == null ? "" : String(row.funded_amount));
  const [error, setError] = useState(""), [metadataNotice, setMetadataNotice] = useState(""), [feeDirty, setFeeDirty] = useState(false), [refreshVersion, setRefreshVersion] = useState(0);
  const [resolving, setResolving] = useState(false), [feePending, setFeePending] = useState(false);
  const workingWriteGate = useRef(false);
  const mounted = useRef(false), lifetime = useRef<AbortController | null>(null), sending = useRef(false), tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  useEffect(() => { mounted.current = true; const controller = new AbortController(); lifetime.current = controller; return () => { mounted.current = false; controller.abort(); }; }, []);
  const accepted = number(acceptedAmount), acceptedChanged = accepted !== (saved.accepted_amount ?? null);
  const dateChanged = (estimatedCloseDate || null) !== (saved.estimated_close_date?.slice(0, 10) || null);
  const isFunded = (saved.pipeline_status ?? saved.underwriting_status) === "closed_won", funded = number(fundedAmount), fundedChanged = isFunded && funded !== (saved.funded_amount ?? null);
  const metadataDirty = acceptedChanged || dateChanged || fundedChanged;
  const acceptedValid = acceptedAmount.trim() === "" || accepted != null && accepted >= 0, fundedValid = fundedAmount.trim() === "" || funded != null && funded >= 0;
  async function resolveProfile() {
    if (resolving || !["super_admin", "loan_exec"].includes(viewer.data?.role ?? "") || saved.source_kind === "bucket") return;
    setResolving(true); setError("");
    try {
      const profile = await api<ApplicationProfile>("/application-profiles/resolve", { method: "POST", signal: lifetime.current?.signal, body: JSON.stringify({ source_kind: saved.source_kind, source_id: saved.source_id }) });
      if (mounted.current) setSaved(value => ({ ...value, profile_id: profile.id, intake_id: profile.intake_id ?? value.intake_id }));
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "The file profile could not be opened."); }
    finally { if (mounted.current) setResolving(false); }
  }
  const atomicFileId = saved.intake_id ?? (saved.source_kind === "intake" ? saved.source_id : null);
  async function saveMetadata() {
    if (!metadataDirty || !acceptedValid || !fundedValid || update.isPending || feePending || workingWriteGate.current || sending.current) return;
    sending.current = true; workingWriteGate.current = true; let refreshingFees = false; setError(""); setMetadataNotice("");
    try {
      const result = await update.mutateAsync({ sourceKind: saved.source_kind, sourceId: saved.source_id, signal: lifetime.current?.signal, body: {
        ...(acceptedChanged ? { accepted_amount: accepted } : {}), ...(dateChanged ? { estimated_close_date: estimatedCloseDate || null } : {}), ...(fundedChanged ? { funded_amount: funded } : {}),
      } });
      if (!mounted.current) return;
      setSaved(value => ({ ...value, ...result })); refreshingFees = true; setFeePending(true); setRefreshVersion(version => version + 1); setMetadataNotice("Amounts and timing saved."); onSaved?.(result);
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "The amounts and timing could not be saved."); }
    finally { sending.current = false; if (!refreshingFees) workingWriteGate.current = false; }
  }
  return <Drawer open onClose={onClose} title="Deal economics" sub={saved.title || saved.label} ariaLabel="Edit deal economics" width="lg" footer={<><span className="sp" /><Btn onClick={onClose}>Close</Btn></>}>
    <div className={styles.tabs} role="tablist" aria-label="Deal economics views">{(["earnings", "collection"] as const).map((name, index) => <button key={name} ref={element => { tabs.current[index] = element; }} id={`${id}-${name}-tab`} aria-controls={`${id}-${name}`} type="button" role="tab" tabIndex={tab === name ? 0 : -1} aria-selected={tab === name} onClick={() => setTab(name)} onKeyDown={event => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index; setTab(next === 0 ? "earnings" : "collection"); tabs.current[next]?.focus(); } }}>{name === "earnings" ? "Earnings" : "Collection"}</button>)}</div>
    <div id={`${id}-earnings`} role="tabpanel" aria-labelledby={`${id}-earnings-tab`} hidden={tab !== "earnings"}>
      {saved.profile_id ? <WorkingFeeEditor profileId={saved.profile_id} approvedAmount={saved.approved_amount} onDirty={setFeeDirty} onPending={setFeePending} writeGate={workingWriteGate} externalPending={update.isPending} refreshVersion={refreshVersion} onOpenAtomicBudget={atomicFileId ? () => { window.open(`/files/${encodeURIComponent(atomicFileId)}?workspace=terms`, "_blank", "noopener,noreferrer"); } : undefined} onSaved={read => { setSaved(value => ({ ...value, fee_economics: read.fee_economics, qc_fee_cap_percent: read.qc_fee_cap_percent })); onFeesSaved?.(); }} /> : <section className={styles.program} aria-label="Working fee profile"><div><strong>Working fee editing</strong><span>Open the canonical file profile to edit its program and fees.</span>{error ? <span role="alert">{error}</span> : null}</div><Btn disabled={resolving || saved.source_kind === "bucket" || !["super_admin", "loan_exec"].includes(viewer.data?.role ?? "")} onClick={() => void resolveProfile()}>{resolving ? "Opening file profile…" : "Enable working fee editing"}</Btn></section>}
      <details className={styles.metadataSection}><summary>Accepted amounts and closing timeline</summary><p className={styles.note}>These workflow records are separate from working fee pricing. Issued or accepted files may require their term-sheet and closing controls to change them.</p>
        <p className={styles.note}>Approved: {saved.approved_amount == null ? "Not approved" : formatFeeMoney(saved.approved_amount)} · Accepted: {saved.accepted_amount == null ? "Not recorded" : formatFeeMoney(saved.accepted_amount)} · Pricing source: {saved.fee_economics?.source === "deal_budget" ? "Closing costs" : "File economics"}</p>
        {error ? <p role="alert" className="warnline">{error}</p> : null}{metadataNotice ? <p role="status">{metadataNotice}</p> : null}
        <div className={styles.metadata}><Field label="Accepted amount" error={!acceptedValid ? "Enter zero or a positive amount." : undefined}><input className="field" type="number" min="0" step="0.01" value={acceptedAmount} onChange={event => setAcceptedAmount(event.target.value)} aria-label="Accepted amount" disabled={update.isPending || feePending} /></Field><Field label="Estimated closing"><input className="field" type="date" value={estimatedCloseDate} onChange={event => setEstimatedCloseDate(event.target.value)} aria-label="Expected closing date" disabled={update.isPending || feePending} /></Field>
          {isFunded ? <Field label="Funded amount" error={!fundedValid ? "Enter zero or a positive amount." : undefined}><input className="field" type="number" min="0" step="0.01" value={fundedAmount} onChange={event => setFundedAmount(event.target.value)} aria-label="Funded amount" disabled={update.isPending || feePending} /></Field> : null}</div>
        {metadataDirty ? <p className={styles.note}>Working fee previews continue to use saved file amounts until these changes are saved.</p> : null}
        <div className={styles.saveWorking}><span /><Btn disabled={!metadataDirty || !acceptedValid || !fundedValid || update.isPending || feePending} onClick={() => void saveMetadata()}>{update.isPending ? "Saving amounts…" : "Save amounts and timing"}</Btn></div>
      </details>
    </div>
    <div id={`${id}-collection`} role="tabpanel" aria-labelledby={`${id}-collection-tab`} hidden={tab !== "collection"} className={styles.collection}>
      {tab === "collection" ? <FeeAllocationEditor key={saved.profile_id} profileId={saved.profile_id} originationFee={saved.fee_economics?.origination_amount ?? saved.forecast_origination_earnings ?? 0} consultingFee={saved.fee_economics?.consulting_amount ?? saved.forecast_consulting_earnings ?? saved.forecast_consulting_fee ?? 0} authoritative sourceDirty={feeDirty || metadataDirty || feePending || update.isPending} compact /> : null}
    </div>
  </Drawer>;
}
