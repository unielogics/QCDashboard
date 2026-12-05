"use client";

import { Icon } from "@/components/design-system/Icon";
import { projectedFeeEconomics, formatFeeMoney, formatClosingMilestoneDate, type ClosingMilestone, type FeeEconomicsSource } from "@/lib/dealEconomics";
import styles from "./FileFeeEconomics.module.css";

/** Displays server-calculated categories; the bar is a composition, not a fee calculation. */
export function FileFeeEconomics({ row, onEdit, name, compact = false, actionLabel, hint }: { row: FeeEconomicsSource; onEdit?: () => void; name?: string; compact?: boolean; actionLabel?: string; hint?: string }) {
  const model = projectedFeeEconomics(row);
  const { origination, consulting } = model;
  const total = origination != null && consulting != null ? origination + consulting : null;
  const showBar = total != null && Number.isFinite(total) && total > 0 && origination! >= 0 && consulting! >= 0;
  const parts = [
    { key: "origination", label: "Origination", pricing: model.originationPricing, amount: origination },
    { key: "consulting", label: "Consulting", pricing: model.consultingPricing, amount: consulting },
  ];
  const explanation = `${model.basisLabel}${model.basisAmount != null ? ` · ${formatFeeMoney(model.basisAmount, model.currency)}` : ""}. Origination ${formatFeeMoney(origination, model.currency)}; consulting ${formatFeeMoney(consulting, model.currency)}. Projection only; not collected revenue.`;
  const headline = <><span className={styles.amount}><small>Projected earnings {onEdit ? <Icon name="pencil" size={10} aria-hidden="true" /> : null}</small><strong>{formatFeeMoney(model.total, model.currency)}</strong></span><span className={styles.rate}><small>Origination</small><b>{model.originationPricing}</b></span></>;
  return <div className={`${styles.economics}${compact ? ` ${styles.compact}` : ""}`}>
    {onEdit ? <button type="button" className={styles.headline} title={explanation} aria-label={actionLabel ?? `Edit projected earnings${name ? ` for ${name}` : ""}: ${formatFeeMoney(model.total, model.currency)}, ${model.originationPricing} origination`} onClick={event => { event.stopPropagation(); onEdit(); }}>{headline}</button> : <div className={styles.headline} title={explanation}>{headline}</div>}
    {!compact && showBar && <div className={styles.bar} role="img" aria-label={`Projected fee breakdown: origination ${formatFeeMoney(origination, model.currency)}, consulting ${formatFeeMoney(consulting, model.currency)}`}>
      <span className={styles.origination} style={{ width: `${origination! / total! * 100}%` }} />
      <span className={styles.consulting} style={{ width: `${consulting! / total! * 100}%` }} />
    </div>}
    {!compact && <dl className={styles.categories}>{parts.map(part => <div key={part.key}>
      <dt><i className={styles[part.key]} aria-hidden="true" />{part.label} {part.key === "consulting" ? <span>{part.pricing}</span> : null}</dt>
      <dd>{part.amount == null ? "—" : formatFeeMoney(part.amount, model.currency)}</dd>
    </div>)}</dl>}
    {hint ? <small className={styles.note}>{hint}</small> : model.needsAmount ? <small className={styles.note}>Set loan amount to project earnings.</small> : !model.complete && (row.projected_fee_economics || row.fee_economics) ? <small className={styles.note}>Incomplete pricing{model.knownSubtotal == null ? "." : ` · ${formatFeeMoney(model.knownSubtotal, model.currency)} known subtotal.`}</small> : null}
  </div>;
}

export function FileClosingMilestone({ milestone }: { milestone?: ClosingMilestone | null }) {
  const date = formatClosingMilestoneDate(milestone?.date);
  return date && milestone ? <span className={styles.note} title={milestone.label}>{milestone.label} · <time dateTime={milestone.date!}>{date}</time></span> : null;
}
