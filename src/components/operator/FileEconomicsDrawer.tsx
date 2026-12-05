"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Btn } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { FeeAllocationEditor } from "@/components/payments/FeeAllocationEditor";
import { WorkingFeeEditor } from "./WorkingFeeEditor";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import type { ApplicationProfile } from "@/lib/applicationProfile";
import { economicsWorkflowHref } from "@/lib/dealEconomics";
import { fileWorkspaceHref } from "@/lib/fileWorkspace";
import { FileClosingMilestone } from "./FileFeeEconomics";
import type { OperatorFileForecastResult, UnifiedFileRow } from "@/lib/unifiedOperator";
import styles from "./DealEconomics.module.css";

export type FileEconomicsRow = Pick<UnifiedFileRow, "source_kind" | "source_id" | "label"> & Partial<UnifiedFileRow>;
export type FileEconomicsDrawerProps = { open: boolean; row: FileEconomicsRow | null; onClose: () => void; onSaved?: (result: OperatorFileForecastResult) => void; onFeesSaved?: () => void };

export function FileEconomicsDrawer(props: FileEconomicsDrawerProps) {
  const viewer = useCurrentUser();
  if (!props.open || !props.row) return null;
  if (!viewer.authReady || !viewer.authScope) return <Drawer open onClose={props.onClose} title="Deal economics" ariaLabel="Edit deal economics" width="lg"><p role="status">Checking file access…</p></Drawer>;
  return <EconomicsForm key={`${viewer.authScope}:${viewer.data?.role}:${props.row.source_kind}:${props.row.source_id}`} {...props} row={props.row} />;
}

function EconomicsForm({ row, onClose, onFeesSaved }: FileEconomicsDrawerProps & { row: FileEconomicsRow }) {
  const api = useAuthedApi(), viewer = useCurrentUser();
  const [saved, setSaved] = useState(row), [tab, setTab] = useState<"earnings" | "collection">("earnings");
  const [error, setError] = useState(""), [feeDirty, setFeeDirty] = useState(false), [feePending, setFeePending] = useState(false), [resolving, setResolving] = useState(false);
  const workingWriteGate = useRef(false), mounted = useRef(false), lifetime = useRef<AbortController | null>(null), tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  useEffect(() => { mounted.current = true; const controller = new AbortController(); lifetime.current = controller; return () => { mounted.current = false; controller.abort(); }; }, []);
  async function resolveProfile() {
    if (resolving || !["super_admin", "loan_exec"].includes(viewer.data?.role ?? "") || saved.source_kind === "bucket") return;
    setResolving(true); setError("");
    try {
      const profile = await api<ApplicationProfile>("/application-profiles/resolve", { method: "POST", signal: lifetime.current?.signal, body: JSON.stringify({ source_kind: saved.source_kind, source_id: saved.source_id }) });
      if (mounted.current) setSaved(value => ({ ...value, profile_id: profile.id, intake_id: profile.intake_id ?? value.intake_id }));
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "The file profile could not be opened."); }
    finally { if (mounted.current) setResolving(false); }
  }
  const workflowHref = economicsWorkflowHref(saved);
  const openLoanAmount = workflowHref ? () => { window.open(workflowHref, "_blank", "noopener,noreferrer"); } : undefined;
  const intakeId = saved.intake_id ?? (saved.source_kind === "intake" ? saved.source_id : null);
  const atomicHref = intakeId ? fileWorkspaceHref(intakeId, { tool: "terms" }) : workflowHref;
  const openAtomicBudget = atomicHref ? () => { window.open(atomicHref, "_blank", "noopener,noreferrer"); } : undefined;
  return <Drawer open onClose={onClose} title="Deal economics" sub={saved.title || saved.label} ariaLabel="Edit deal economics" width="lg" headerActions={workflowHref ? <ActionIcon icon="external" label="Open loan workflow" href={workflowHref} target="_blank" /> : undefined} footer={<><span className="sp" /><Btn onClick={onClose}>Close</Btn></>}>
    <div className={styles.tabs} role="tablist" aria-label="Deal economics views">{(["earnings", "collection"] as const).map((name, index) => <button key={name} ref={element => { tabs.current[index] = element; }} id={`${id}-${name}-tab`} aria-controls={`${id}-${name}`} type="button" role="tab" tabIndex={tab === name ? 0 : -1} aria-selected={tab === name} onClick={() => setTab(name)} onKeyDown={event => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index; setTab(next === 0 ? "earnings" : "collection"); tabs.current[next]?.focus(); } }}>{name === "earnings" ? "Earnings" : "Collection"}</button>)}</div>
    <div id={`${id}-earnings`} role="tabpanel" aria-labelledby={`${id}-earnings-tab`} hidden={tab !== "earnings"}>
      {saved.profile_id ? <WorkingFeeEditor profileId={saved.profile_id} onDirty={setFeeDirty} onPending={setFeePending} writeGate={workingWriteGate} onOpenAtomicBudget={openAtomicBudget} onOpenLoanAmount={openLoanAmount} onSaved={read => { setSaved(value => ({ ...value, fee_economics: read.fee_economics, projected_fee_economics: read.projected_fee_economics, closing_milestone: read.closing_milestone, qc_fee_cap_percent: read.qc_fee_cap_percent })); onFeesSaved?.(); }} /> : <section className={styles.program} aria-label="Working fee profile"><div><strong>Working fee editing</strong><span>Open the canonical file profile to edit its program and fees.</span>{error ? <span role="alert">{error}</span> : null}</div><Btn disabled={resolving || saved.source_kind === "bucket" || !["super_admin", "loan_exec"].includes(viewer.data?.role ?? "")} onClick={() => void resolveProfile()}>{resolving ? "Opening file profile…" : "Enable working fee editing"}</Btn></section>}
      <FileClosingMilestone milestone={saved.closing_milestone} />
    </div>
    <div id={`${id}-collection`} role="tabpanel" aria-labelledby={`${id}-collection-tab`} hidden={tab !== "collection"} className={styles.collection}>
      {tab === "collection" ? <FeeAllocationEditor key={saved.profile_id} profileId={saved.profile_id} originationFee={saved.fee_economics?.origination_amount ?? saved.forecast_origination_earnings ?? 0} consultingFee={saved.fee_economics?.consulting_amount ?? saved.forecast_consulting_earnings ?? saved.forecast_consulting_fee ?? 0} authoritative sourceDirty={feeDirty || feePending} compact /> : null}
    </div>
  </Drawer>;
}
