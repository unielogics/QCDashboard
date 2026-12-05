"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { Btn, Callout } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Drawer } from "@/components/ds/Drawer";
import { useSessionActivity } from "@/components/shell/SessionActivityProvider";
import { useWorkingFeePricing } from "@/hooks/useWorkingFeePricing";
import { useCurrentUser } from "@/hooks/useApi";
import { DealEconomicsFields } from "./DealEconomicsFields";
import { WorkingFeePrograms } from "./WorkingFeePrograms";
import { feeBasisLabel, type FeeCategory, type FeePricingControl, type FeePricingRead } from "@/lib/dealEconomics";
import styles from "./DealEconomics.module.css";

type Price = { method: "fixed" | "percent"; value: string };
export type WorkingFeeWriteGate = { current: boolean };
const numeric = (value: string) => value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const draft = (control: FeePricingControl | null | undefined, category: FeeCategory): Price => ({ method: control?.method ?? (category === "origination" ? "percent" : "fixed"), value: control?.value == null ? "" : String(control.value) });
const differs = (a: Price, b: Price) => a.method !== b.method || numeric(a.value) !== numeric(b.value);

type WorkingFeeEditorProps = {
  profileId: string; approvedAmount?: number | null; onSaved?: (read: FeePricingRead) => void; onDirty?: (dirty: boolean) => void; onPending?: (pending: boolean) => void; writeGate?: WorkingFeeWriteGate; externalPending?: boolean; refreshVersion?: number; onOpenAtomicBudget?: () => void; onOpenLoanAmount?: () => void;
};
export function WorkingFeeEditor(props: WorkingFeeEditorProps) {
  const viewer = useCurrentUser();
  if (!viewer.authReady || !viewer.authScope) return <p role="status">Checking working fee access…</p>;
  return <ScopedWorkingFeeEditor key={`${viewer.authScope}:${viewer.data?.role}:${props.profileId}`} {...props} />;
}
function ScopedWorkingFeeEditor({ profileId, approvedAmount, onSaved, onDirty, onPending, writeGate, externalPending = false, refreshVersion = 0, onOpenAtomicBudget, onOpenLoanAmount }: WorkingFeeEditorProps) {
  const pricing = useWorkingFeePricing(profileId);
  const { add: addActivity } = useSessionActivity();
  const [base, setBase] = useState<FeePricingRead | null>(null), [origination, setOrigination] = useState<Price>({ method: "percent", value: "" }), [consulting, setConsulting] = useState<Price>({ method: "fixed", value: "" });
  const [notice, setNotice] = useState(""), [error, setError] = useState(""), [review, setReview] = useState<FeePricingRead | null>(null);
  const [success, setSuccess] = useState("");
  const localWriteGate = useRef(false), gate = writeGate ?? localWriteGate;
  const [refreshing, setRefreshing] = useState(false), [programPending, setProgramPending] = useState(false);
  const [requiresAtomicBudget, setRequiresAtomicBudget] = useState(false);
  const mounted = useRef(false), initialized = useRef(false), handledRefresh = useRef(refreshVersion), saving = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!success) return; const timer = window.setTimeout(() => setSuccess(""), 3000); return () => window.clearTimeout(timer); }, [success]);
  function load(read: FeePricingRead) {
    setBase(read); setOrigination(draft(read.fee_economics.origination_pricing, "origination")); setConsulting(draft(read.fee_economics.consulting_pricing, "consulting")); setReview(null);
  }
  useEffect(() => {
    if (initialized.current || !pricing.data || pricing.isFetching) return;
    initialized.current = true; load(pricing.data);
  }, [pricing.data, pricing.isFetching]);
  const fees = base?.fee_economics;
  const projection = base?.projected_fee_economics ?? fees;
  const oldOrigination = draft(fees?.origination_pricing, "origination"), oldConsulting = draft(fees?.consulting_pricing, "consulting");
  const originationDirty = differs(origination, oldOrigination), consultingDirty = differs(consulting, oldConsulting), dirty = Boolean(base && (originationDirty || consultingDirty));
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  const currentDraft = useRef({ origination, consulting, originationDirty, consultingDirty }); currentDraft.current = { origination, consulting, originationDirty, consultingDirty };
  async function refresh(reason: "manual" | "program" | "amounts") {
    if (reason === "manual" && gate.current) return;
    if (reason !== "program") gate.current = true;
    setRefreshing(true); onPending?.(true); setError("");
    try {
      const result = await pricing.refetch();
      if (!mounted.current) return;
      if (result.isError || !result.data) throw result.error || new Error("Working fees could not be refreshed.");
      const read = result.data, current = currentDraft.current;
      if (reason === "manual" && (current.originationDirty || current.consultingDirty)) { setReview(read); setNotice("Current pricing is ready. Choose how to apply it to your unsaved fee draft."); return; }
      setBase(read); setReview(null);
      if (!current.originationDirty) setOrigination(draft(read.fee_economics.origination_pricing, "origination"));
      if (!current.consultingDirty) setConsulting(draft(read.fee_economics.consulting_pricing, "consulting"));
      if (current.originationDirty || current.consultingDirty) setNotice("The file basis and program policy were refreshed. Your unsaved fee edits were retained; review the payout and any configured limit before saving.");
      else if (reason === "program") { setNotice(""); setSuccess("Program updated. The current default and working fee amounts are shown below."); }
      else setNotice("Working pricing refreshed.");
      if (reason === "program") addActivity?.({ id: `fee-program:${profileId}:${read.fee_economics.budget_revision}:${Date.now()}`, title: "Funding program updated", body: "Current program policy and working fee defaults refreshed. Issued versions are unchanged.", profileId });
      onSaved?.(read);
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Working fees could not be refreshed."); }
    finally { if (mounted.current) { setRefreshing(false); if (reason !== "program") { gate.current = false; onPending?.(false); } } }
  }
  useEffect(() => {
    if (handledRefresh.current === refreshVersion) return;
    handledRefresh.current = refreshVersion; void refresh("amounts");
    // A saved amount refresh uses the latest draft through currentDraft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshVersion]);
  const basis = projection?.basis_amount ?? null;
  function categoryAmount(category: FeeCategory, price: Price) {
    if (!fees) return null;
    const control = fees[`${category}_pricing`];
    if (!control?.editable) return fees[`${category}_amount`];
    const value = numeric(price.value);
    if (value == null) return !fees.rows.some(row => row.category === category && row.enabled && row.applies !== false) ? 0 : null;
    if (price.method === "percent" && fees.currency !== "USD") return null;
    return price.method === "fixed" ? cents(value) : basis == null ? null : cents(basis * value / 100);
  }
  const originationAmount = categoryAmount("origination", origination), consultingAmount = categoryAmount("consulting", consulting);
  const total = originationAmount == null || consultingAmount == null ? null : cents(originationAmount + consultingAmount);
  const valid = (price: Price) => price.value.trim() === "" || numeric(price.value) != null && numeric(price.value)! >= 0 && (price.method !== "percent" || numeric(price.value)! <= 100);
  const equivalent = origination.method === "percent" ? numeric(origination.value) : fees?.pricing_loan_amount && numeric(origination.value) != null ? numeric(origination.value)! / fees.pricing_loan_amount * 100 : null;
  const overCap = base?.qc_fee_cap_percent != null && equivalent != null && equivalent > base.qc_fee_cap_percent + 0.000001;
  const changedRead = Boolean(base && pricing.data && pricing.data.fee_economics.budget_revision !== base.fee_economics.budget_revision);
  const busy = pricing.saving || refreshing || programPending || externalPending;
  const canSave = pricing.allowed && dirty && !busy && !pricing.isFetching && !pricing.isError && !review && !changedRead && valid(origination) && valid(consulting) && !overCap;
  function changeMethod(category: FeeCategory, method: Price["method"]) {
    const current = category === "origination" ? origination : consulting;
    if (current.method === method) return;
    const amount = categoryAmount(category, current);
    const value = amount == null ? "" : method === "fixed" ? String(amount) : basis != null && basis > 0 ? String(Math.round(amount / basis * 1000000) / 10000) : "";
    (category === "origination" ? setOrigination : setConsulting)({ method, value }); setError(""); setNotice("");
  }
  async function save() {
    if (!canSave || !base || saving.current || gate.current) return;
    saving.current = true; gate.current = true; onPending?.(true); setError(""); setNotice(""); setRequiresAtomicBudget(false);
    try {
      const result = await pricing.save({ expected_budget_revision: base.fee_economics.budget_revision,
        ...(originationDirty ? { origination: { row_id: fees?.origination_pricing?.row_id, method: origination.method, value: numeric(origination.value) } } : {}),
        ...(consultingDirty ? { consulting: { row_id: fees?.consulting_pricing?.row_id, method: consulting.method, value: numeric(consulting.value) } } : {}),
      });
      if (!mounted.current) return;
      load(result); onSaved?.(result); setSuccess("Working fees saved. Previously issued terms and signed payment records keep their saved values.");
      addActivity?.({ id: `working-fees:${profileId}:${result.fee_economics.budget_revision}`, title: "Working fees saved", body: "Current pricing updated. Previously issued terms and signed payment records keep their saved values.", profileId });
    } catch (cause) { if (mounted.current) {
      const body = cause instanceof ApiError && cause.body && typeof cause.body === "object" ? cause.body as { detail?: unknown } : null;
      const detail = body?.detail && typeof body.detail === "object" ? body.detail as { code?: string; message?: string } : null;
      const atomic = cause instanceof ApiError && cause.status === 409 && (detail?.code === "fee_pricing_requires_atomic_principal" || /principal|target.net|budget.{0,20}loan/i.test(cause.message));
      setRequiresAtomicBudget(atomic);
      setError(atomic ? detail?.message || cause.message : cause instanceof ApiError && cause.status === 409 ? "Working pricing changed. Refresh it before saving; your draft has been retained." : cause instanceof Error ? cause.message : "The working fees could not be saved.");
    } }
    finally { saving.current = false; if (mounted.current) { gate.current = false; onPending?.(false); } }
  }
  if (!pricing.allowed) return <Callout tone="mut">Working fee editing is available to authorized underwriting staff.</Callout>;
  return <section className={styles.workingFees} aria-label="Working program and fees">
    <WorkingFeePrograms profileId={profileId} disabled={busy} defaultPercent={base?.default_origination_percent} cap={base?.qc_fee_cap_percent} writeGate={gate} onPending={pending => { setProgramPending(pending); onPending?.(pending); }} onSaved={() => refresh("program")} onRefreshPricing={() => void refresh("manual")} refreshingPricing={pricing.isFetching || refreshing} />
    {error || pricing.isError ? <Callout tone="warn">{error || "Working pricing could not be loaded. Retry to check current fees."}</Callout> : null}
    {requiresAtomicBudget && onOpenAtomicBudget ? <div className={styles.utilityActions}><ActionIcon icon="pencil" label="Edit budget and shared loan" onClick={onOpenAtomicBudget} /></div> : basis == null && fees?.rows.some(row => row.enabled && row.applies !== false && row.method === "percent") && (onOpenLoanAmount || onOpenAtomicBudget) ? <div className={styles.utilityActions}><ActionIcon icon="pencil" label="Set loan amount" onClick={onOpenLoanAmount || onOpenAtomicBudget} /></div> : null}
    {notice ? <p role="status" className={styles.note}>{notice}</p> : null}
    {success ? <p role="status" className={styles.note}>{success}</p> : null}
    {review ? <Callout tone="warn">Review the current program and amount basis before keeping your draft.<div className={styles.reviewActions}><Btn onClick={() => { setBase(review); setReview(null); setNotice("Your draft now uses current pricing policy. Review the payout and save when ready."); }}>Keep draft with current pricing</Btn><Btn onClick={() => { load(review); setNotice("Current saved pricing loaded."); }}>Load latest working fees</Btn></div></Callout> : null}
    {changedRead && !review ? <Callout tone="warn">The saved working fees changed. Refresh before saving your draft.</Callout> : null}
    {!base ? <p role="status">{pricing.isFetching ? "Loading working fees…" : "Working fee data is unavailable."}</p> : <>
      <DealEconomicsFields approvedAmount={approvedAmount} acceptedAmount={fees?.amount_basis === "accepted_amount" && basis != null ? String(basis) : ""} originationFeePoints={origination.value} consultingFee={consulting.value} estimatedCloseDate=""
        onAcceptedAmountChange={() => {}} onEstimatedCloseDateChange={() => {}} onOriginationFeePointsChange={value => setOrigination(current => ({ ...current, value }))} onConsultingFeeChange={value => setConsulting(current => ({ ...current, value }))}
        originationMethod={origination.method} consultingMethod={consulting.method} onOriginationMethodChange={method => changeMethod("origination", method)} onConsultingMethodChange={method => changeMethod("consulting", method)}
        feeEconomics={fees && projection ? { ...fees, currency: projection.currency } : fees} feesReadOnly={busy || pricing.isFetching || Boolean(review)} qcFeeCapPercent={base.qc_fee_cap_percent} showMetadata={false} showFacts={false}
        originationDefaultPercent={base.default_origination_percent} onUseOriginationDefault={fees?.origination_pricing?.editable && (origination.method !== "percent" || numeric(origination.value) !== base.default_origination_percent) ? () => { setOrigination({ method: "percent", value: String(base.default_origination_percent) }); setNotice("Program default previewed. Review the dollar payout and save working fees to apply it."); setError(""); } : undefined}
        preview={{ origination: originationAmount, consulting: consultingAmount, total, basis, basisLabel: feeBasisLabel(projection!.amount_basis) }} />
      {overCap ? <p className="warnline" role="alert">Origination pricing exceeds the configured {base.qc_fee_cap_percent}% program limit.</p> : null}
      {!valid(origination) || !valid(consulting) ? <p className="warnline" role="alert">Enter a nonnegative fee; percentage values must be at most 100.</p> : null}
      <div className={styles.saveWorking}><span>{dirty ? "Unsaved working fee changes" : `Saved pricing · revision ${fees!.budget_revision}`}</span><Btn variant="pri" disabled={!canSave} onClick={() => void save()}>{pricing.saving ? "Saving working fees…" : "Save working fees"}</Btn></div>
    </>}
  </section>;
}

export function WorkingFeeDrawer({ open, profileId, onClose, onSaved, onOpenAtomicBudget }: { open: boolean; profileId: string; onClose: () => void; onSaved?: (read: FeePricingRead) => void; onOpenAtomicBudget?: () => void }) {
  return <Drawer open={open} onClose={onClose} title="Program and working fees" ariaLabel="Edit working fees" width="lg"><WorkingFeeEditor key={profileId} profileId={profileId} onSaved={onSaved} onOpenAtomicBudget={onOpenAtomicBudget} /></Drawer>;
}
