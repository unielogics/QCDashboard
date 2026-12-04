"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, Field } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { DealEconomicsFields } from "@/components/operator/DealEconomicsFields";
import { FeeAllocationEditor } from "@/components/payments/FeeAllocationEditor";
import { useCurrentUser, useUpdateOperatorFileEconomics } from "@/hooks/useApi";
import type { FeeEconomics, FeePricingPatch } from "@/lib/dealEconomics";
import { type OperatorFileForecastResult, type UnifiedFileRow } from "@/lib/unifiedOperator";
import styles from "./DealEconomics.module.css";

export type FileEconomicsDrawerProps = { open: boolean; row: UnifiedFileRow | null; onClose: () => void; onSaved?: (result: OperatorFileForecastResult) => void };
type Method = "fixed" | "percent";
const number = (value: string) => value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const initial = (fee: FeeEconomics | null | undefined, category: "origination" | "consulting", fallback: number | null | undefined) => {
  const control = category === "origination" ? fee?.origination_pricing : fee?.consulting_pricing;
  return { method: control?.method ?? (category === "origination" ? "percent" : "fixed") as Method, value: (fee ? control?.value : fallback) == null ? "" : String(fee ? control?.value : fallback) };
};

export function FileEconomicsDrawer(props: FileEconomicsDrawerProps) {
  const viewer = useCurrentUser();
  if (!props.open || !props.row) return null;
  if (!viewer.authReady || !viewer.authScope) return <Drawer open onClose={props.onClose} title="Deal economics" ariaLabel="Edit deal economics" width="lg"><p role="status">Checking file access…</p></Drawer>;
  return <EconomicsForm key={`${viewer.authScope}:${viewer.data?.role}:${props.row.source_kind}:${props.row.source_id}`} {...props} row={props.row} />;
}

function EconomicsForm({ row, onClose, onSaved }: FileEconomicsDrawerProps & { row: UnifiedFileRow }) {
  const update = useUpdateOperatorFileEconomics();
  const [saved, setSaved] = useState(row), [tab, setTab] = useState<"earnings" | "collection">("earnings");
  const [acceptedAmount, setAcceptedAmount] = useState(row.accepted_amount == null ? "" : String(row.accepted_amount));
  const [origination, setOrigination] = useState(() => initial(row.fee_economics, "origination", row.forecast_fee_points));
  const [consulting, setConsulting] = useState(() => initial(row.fee_economics, "consulting", row.forecast_consulting_fee));
  const [estimatedCloseDate, setEstimatedCloseDate] = useState(row.estimated_close_date?.slice(0, 10) ?? "");
  const [fundedAmount, setFundedAmount] = useState(row.funded_amount == null ? "" : String(row.funded_amount));
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(false), lifetime = useRef<AbortController | null>(null), sending = useRef(false), tabs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => { mounted.current = true; const controller = new AbortController(); lifetime.current = controller; return () => { mounted.current = false; controller.abort(); }; }, []);
  const fees = saved.fee_economics;
  const accepted = number(acceptedAmount), acceptedValid = acceptedAmount.trim() === "" || accepted != null && accepted >= 0;
  const acceptedChanged = accepted !== (saved.accepted_amount ?? null);
  const oldOrigination = initial(fees, "origination", saved.forecast_fee_points), oldConsulting = initial(fees, "consulting", saved.forecast_consulting_fee);
  const changed = (draft: typeof origination, previous: typeof origination) => draft.method !== previous.method || number(draft.value) !== number(previous.value);
  const originationChanged = changed(origination, oldOrigination), consultingChanged = changed(consulting, oldConsulting);
  const feeDirty = originationChanged || consultingChanged;
  const basis = acceptedAmount.trim() !== "" ? accepted : fees?.amount_basis === "proposal_amount" ? fees.basis_amount : null;
  const basisLabel = acceptedAmount.trim() !== "" ? "Accepted amount" : basis != null ? "Proposal estimate" : "Amount not set";
  function categoryAmount(category: "origination" | "consulting", draft: typeof origination) {
    const control = category === "origination" ? fees?.origination_pricing : fees?.consulting_pricing;
    if (fees && (!control || !control.editable)) {
      if (acceptedChanged && fees.rows.some(value => value.category === category && value.method === "percent" && value.basis === "loan_amount" && value.applies !== false)) return null;
      return category === "origination" ? fees.origination_amount : fees.consulting_amount;
    }
    const value = number(draft.value);
    if (value == null) return fees && !fees.rows.some(row => row.category === category && row.enabled && row.applies !== false) ? 0 : null;
    if (fees && fees.currency !== "USD" && draft.method === "percent") return null;
    return draft.method === "fixed" ? cents(value) : basis == null ? null : cents(basis * value / 100);
  }
  const originationAmount = categoryAmount("origination", origination), consultingAmount = categoryAmount("consulting", consulting);
  const configured = feeDirty || Boolean(fees?.rows.length) || origination.value.trim() !== "" || consulting.value.trim() !== "";
  const total = !configured || originationAmount == null && consultingAmount == null || fees && (originationAmount == null || consultingAmount == null) ? null : cents((originationAmount ?? 0) + (consultingAmount ?? 0));
  const validPrice = (price: typeof origination) => price.value.trim() === "" || number(price.value) != null && number(price.value)! >= 0 && (price.method !== "percent" || number(price.value)! <= 100);
  const cap = saved.qc_fee_cap_percent;
  const pricingBasis = fees?.pricing_loan_amount;
  const equivalent = origination.method === "percent" ? number(origination.value) : pricingBasis != null && pricingBasis > 0 && number(origination.value) != null ? number(origination.value)! / pricingBasis * 100 : null;
  const overCap = originationChanged && cap != null && equivalent != null && equivalent > cap + 0.000001;
  const isFunded = (saved.pipeline_status ?? saved.underwriting_status) === "closed_won", funded = number(fundedAmount);
  const fundedValid = !isFunded || fundedAmount.trim() === "" || funded != null && funded >= 0;
  const canSave = acceptedValid && validPrice(origination) && validPrice(consulting) && fundedValid && !overCap && !update.isPending;
  const changeMethod = (category: "origination" | "consulting", method: Method) => {
    const current = category === "origination" ? origination : consulting;
    if (method === current.method) return;
    const amount = category === "origination" ? originationAmount : consultingAmount;
    const value = amount == null ? "" : method === "fixed" ? String(amount) : basis != null && basis > 0 ? String(Math.round(amount / basis * 1000000) / 10000) : "";
    (category === "origination" ? setOrigination : setConsulting)({ method, value });
  };
  async function save() {
    if (!canSave || sending.current) return;
    sending.current = true; setError(null);
    try {
      const feePricing: FeePricingPatch | undefined = fees && feeDirty ? { expected_budget_revision: fees.budget_revision,
        ...(originationChanged ? { origination: { ...(fees.origination_pricing?.row_id ? { row_id: fees.origination_pricing.row_id } : {}), method: origination.method, value: number(origination.value) } } : {}),
        ...(consultingChanged ? { consulting: { ...(fees.consulting_pricing?.row_id ? { row_id: fees.consulting_pricing.row_id } : {}), method: consulting.method, value: number(consulting.value) } } : {}),
      } : undefined;
      const result = await update.mutateAsync({ sourceKind: saved.source_kind, sourceId: saved.source_id, signal: lifetime.current?.signal, body: {
        accepted_amount: accepted, estimated_close_date: estimatedCloseDate || null,
        ...(feePricing ? { fee_pricing: feePricing } : !fees && feeDirty ? { forecast_fee_points: number(origination.value), forecast_consulting_fee: number(consulting.value) } : {}),
        ...(isFunded ? { funded_amount: funded } : {}),
      } });
      if (!mounted.current) return;
      setSaved(value => ({ ...value, ...result })); onSaved?.(result);
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Unable to save these deal economics."); }
    finally { sending.current = false; }
  }
  const editCosts = () => { const request = saved.intake_id ?? (saved.source_kind === "intake" ? saved.source_id : null); if (request) window.open(`/files/${encodeURIComponent(request)}?workspace=terms`, "_blank", "noopener,noreferrer"); };
  return <Drawer open onClose={() => { if (!update.isPending) onClose(); }} title="Deal economics" sub={saved.title || saved.label} ariaLabel="Edit deal economics" width="lg" closeOnBackdrop={!update.isPending}
    footer={<><span className="sp" /><Btn onClick={onClose} disabled={update.isPending}>Cancel</Btn>{tab === "earnings" ? <Btn variant="pri" onClick={() => void save()} disabled={!canSave}>{update.isPending ? "Saving…" : "Save deal economics"}</Btn> : null}</>}>
    <div className={styles.tabs} role="tablist" aria-label="Deal economics views">{(["earnings", "collection"] as const).map((name, index) => <button key={name} ref={element => { tabs.current[index] = element; }} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)} onKeyDown={event => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index; setTab(next === 0 ? "earnings" : "collection"); tabs.current[next]?.focus(); } }}>{name === "earnings" ? "Earnings" : "Collection"}</button>)}</div>
    {error ? <div className="warnline" role="alert" style={{ marginBottom: 16 }}>{error}</div> : null}
    {tab === "earnings" ? <div role="tabpanel" aria-label="Earnings"><DealEconomicsFields approvedAmount={saved.approved_amount} acceptedAmount={acceptedAmount} originationFeePoints={origination.value} consultingFee={consulting.value} estimatedCloseDate={estimatedCloseDate}
      onAcceptedAmountChange={setAcceptedAmount} onOriginationFeePointsChange={value => setOrigination(current => ({ ...current, value }))} onConsultingFeeChange={value => setConsulting(current => ({ ...current, value }))} onEstimatedCloseDateChange={setEstimatedCloseDate}
      originationMethod={origination.method} consultingMethod={consulting.method} onOriginationMethodChange={fees ? method => changeMethod("origination", method) : undefined} onConsultingMethodChange={fees ? method => changeMethod("consulting", method) : undefined}
      feeEconomics={fees} qcFeeCapPercent={saved.qc_fee_cap_percent} qcFeeReviewRequired={saved.qc_fee_review_required} qcFeeReviewReason={saved.qc_fee_review_reason} feeLabel={saved.fee_label} onEditFees={editCosts}
      preview={{ origination: originationAmount, consulting: consultingAmount, total, basis, basisLabel }} />
      {overCap ? <p className="warnline" role="alert">Origination pricing exceeds the configured {cap}% program limit.</p> : null}
      {!validPrice(origination) || !validPrice(consulting) ? <p className="warnline" role="alert">Enter a valid nonnegative fee; percentages must be no more than 100%.</p> : null}
      {isFunded ? <Field label="Funded amount" hint="Final funded amount; the earnings basis stays separate." error={!fundedValid ? "Enter a valid funded amount." : undefined}><input className="field" type="number" min="0" step="0.01" value={fundedAmount} onChange={event => setFundedAmount(event.target.value)} aria-label="Funded amount" /></Field> : null}
    </div> : <div role="tabpanel" aria-label="Collection" className={styles.collection}><FeeAllocationEditor key={saved.profile_id} profileId={saved.profile_id} originationFee={fees?.origination_amount ?? saved.forecast_origination_earnings ?? 0} consultingFee={fees?.consulting_amount ?? saved.forecast_consulting_earnings ?? saved.forecast_consulting_fee ?? 0} authoritative sourceDirty={feeDirty || acceptedChanged} compact /></div>}
  </Drawer>;
}
