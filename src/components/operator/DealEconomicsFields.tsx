"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { Field, StatusLine } from "@/components/ds";
import { feeReviewMessage, formatFeeMoney, type FeeEconomics, type ProjectedFeeEconomics } from "@/lib/dealEconomics";
import styles from "./DealEconomics.module.css";

type Method = "fixed" | "percent";
export type DealEconomicsFieldsProps = {
  approvedAmount: number | null | undefined; acceptedAmount: string;
  originationFeePoints: string; consultingFee: string; estimatedCloseDate: string;
  onAcceptedAmountChange: (value: string) => void; onOriginationFeePointsChange: (value: string) => void;
  onConsultingFeeChange: (value: string) => void; onEstimatedCloseDateChange: (value: string) => void;
  profileId?: string | null; vertical?: "real_estate" | "main_street" | "dealer" | "mca";
  qcFeeCapPercent?: number | null; qcFeeReviewRequired?: boolean; qcFeeReviewReason?: string | null;
  feeLabel?: string | null; autoFocus?: boolean; feesReadOnly?: boolean; onEditFees?: () => void;
  closeDateDisabled?: boolean; closeDateHint?: string;
  feeEconomics?: FeeEconomics | ProjectedFeeEconomics | null; originationMethod?: Method; consultingMethod?: Method;
  onOriginationMethodChange?: (method: Method) => void; onConsultingMethodChange?: (method: Method) => void;
  preview?: { origination: number | null; consulting: number | null; total: number | null; basis: number | null; basisLabel: string };
  showMetadata?: boolean;
  showFacts?: boolean;
  originationDefaultPercent?: number;
  onUseOriginationDefault?: () => void;
};
const valueOf = (value: string) => value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;

export function DealEconomicsFields(props: DealEconomicsFieldsProps) {
  const money = (value: number | null | undefined) => formatFeeMoney(value, props.feeEconomics ? props.feeEconomics.currency : "USD");
  const accepted = valueOf(props.acceptedAmount);
  const basis = props.preview?.basis ?? accepted;
  const originationMethod = props.originationMethod ?? "percent", consultingMethod = props.consultingMethod ?? "fixed";
  const calc = (value: string, method: Method) => { const number = valueOf(value); return number == null ? null : method === "fixed" ? number : basis == null ? null : basis * number / 100; };
  const origination = props.preview ? props.preview.origination : calc(props.originationFeePoints, originationMethod);
  const consulting = props.preview ? props.preview.consulting : calc(props.consultingFee, consultingMethod);
  const total = props.preview ? props.preview.total : origination == null && consulting == null ? null : (origination ?? 0) + (consulting ?? 0);
  const basisLabel = props.preview?.basisLabel ?? (accepted == null ? "Amount not set" : "Accepted amount");
  const feeControls = [
    { key: "origination", title: props.feeLabel || "Origination fee", method: originationMethod, value: props.originationFeePoints, amount: origination, control: props.feeEconomics?.origination_pricing, onValue: props.onOriginationFeePointsChange, onMethod: props.onOriginationMethodChange },
    { key: "consulting", title: "Consulting fee", method: consultingMethod, value: props.consultingFee, amount: consulting, control: props.feeEconomics?.consulting_pricing, onValue: props.onConsultingFeeChange, onMethod: props.onConsultingMethodChange },
  ] as const;
  return <div className={styles.fields}>
    <section className={styles.hero} aria-label="Deal economics summary"><div><span>Projected QC earnings</span><strong>{money(total)}</strong><small>{basisLabel}{basis != null ? ` · ${money(basis)}` : ""}</small></div><div className={styles.breakdown}><span>Origination <b>{money(origination)}</b></span><span>Consulting <b>{money(consulting)}</b></span></div></section>
    {props.showFacts !== false ? <div className={styles.facts}><div><span>Approved</span><b>{props.approvedAmount == null ? "Not approved" : money(props.approvedAmount)}</b></div><div><span>Accepted</span><b>{accepted == null ? "Not recorded" : money(accepted)}</b></div><div><span>Pricing source</span><b>{props.feeEconomics?.source === "deal_budget" ? "Closing costs" : "File economics"}</b></div></div> : null}
    {props.showMetadata !== false ? <div className={styles.metadata}>
      <Field label="Accepted amount" hint="Record the client’s accepted amount when known." error={props.acceptedAmount.trim() && (accepted == null || accepted < 0) ? "Enter zero or a positive amount." : undefined}><div className="field box file-economics-points"><span className="sub">$</span><input type="number" min="0" step="0.01" value={props.acceptedAmount} onChange={event => props.onAcceptedAmountChange(event.target.value)} aria-label="Accepted amount" autoFocus={props.autoFocus} placeholder="Not recorded" /></div></Field>
      <Field label="Estimated closing" hint={props.closeDateHint ?? "Internal calendar milestone."}><input className="field" type="date" value={props.estimatedCloseDate} onChange={event => props.onEstimatedCloseDateChange(event.target.value)} aria-label="Expected closing date" disabled={props.closeDateDisabled} /></Field>
    </div> : null}
    <div className={styles.feeHeading}><div><h3>QC closing fees</h3><p>Saved closing fees paid to QC, in percentage or flat dollars.</p></div>{props.onEditFees ? <ActionIcon icon="pencil" label="Edit itemized closing costs" onClick={props.onEditFees} /> : null}</div>
    <div className={styles.pricing}>
      {feeControls.map(fee => { const readonly = props.feesReadOnly || fee.control?.editable === false || Boolean(props.feeEconomics && !fee.control); const label = fee.key === "origination" ? fee.method === "percent" ? "Origination fee percentage" : "Origination flat fee" : fee.method === "percent" ? "Consulting fee percentage" : "Consulting fee"; return <section key={fee.key} className={styles.price} aria-label={fee.title}>
        <div className={styles.priceHead}><b>{fee.title}</b><strong>{money(fee.amount)}</strong></div>
        <div role="group" aria-label={`${fee.key === "origination" ? "Origination" : "Consulting"} fee method`} className={styles.method}><button type="button" aria-pressed={fee.method === "percent"} disabled={readonly || !fee.onMethod} onClick={() => fee.onMethod?.("percent")}>Percentage</button><button type="button" aria-pressed={fee.method === "fixed"} disabled={readonly || !fee.onMethod} onClick={() => fee.onMethod?.("fixed")}>Flat fee</button></div>
        <div className="field box file-economics-points">{fee.method === "fixed" ? <span className="sub">$</span> : null}<input type="number" min="0" max={fee.method === "percent" ? 100 : undefined} step="0.01" value={fee.value} disabled={readonly} onChange={event => fee.onValue(event.target.value)} aria-label={label} placeholder={readonly ? "Itemized in closing costs" : "Not set"} />{fee.method === "percent" ? <span className="sub">%</span> : null}</div>
        {fee.key === "origination" && props.onUseOriginationDefault && props.originationDefaultPercent != null ? <button className={styles.defaultAction} type="button" disabled={readonly} onClick={props.onUseOriginationDefault}>Use program default ({props.originationDefaultPercent}%)</button> : null}
        {readonly ? <small>Review the individual rows in closing costs.</small> : fee.method === "percent" && basis == null ? <small>Enter an amount to preview this percentage.</small> : null}
      </section>; })}
    </div>
    {props.feeEconomics && props.feeEconomics.rows.length > 0 ? <details className={styles.items}><summary>Itemized fees · {props.feeEconomics.rows.length}</summary><div>{props.feeEconomics.rows.map(row => <div key={row.id}><span><b>{row.label}</b><small>{row.method === "percent" ? `${row.value ?? "—"}%` : "Flat fee"}{!row.enabled || row.applies === false ? " · excluded" : row.applies == null ? " · needs review" : ""}</small></span><strong>{money(row.amount)}</strong></div>)}</div></details> : null}
    {props.qcFeeCapPercent != null ? <p className={styles.note}>Configured program limit: {props.qcFeeCapPercent.toLocaleString()}% origination. Flat origination fees use their percentage equivalent.</p> : null}
    {props.qcFeeReviewRequired ? <StatusLine tone="warn">{feeReviewMessage(props.qcFeeReviewReason, props.qcFeeCapPercent)}</StatusLine> : null}
    <p className={styles.note}>Projection only. Fee collection is managed separately.</p>
  </div>;
}
