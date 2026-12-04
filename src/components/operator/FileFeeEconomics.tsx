import { feeEconomicsPresentation, formatFeeMoney, type FeeEconomicsSource } from "@/lib/dealEconomics";
import styles from "./FileFeeEconomics.module.css";

/** Displays server-calculated categories; the bar is a composition, not a fee calculation. */
export function FileFeeEconomics({ row }: { row: FeeEconomicsSource }) {
  const model = feeEconomicsPresentation(row);
  const preview = model.preview && model.earnings == null;
  const origination = preview ? model.previewOrigination : model.origination, consulting = preview ? model.previewConsulting : model.consulting;
  const total = origination != null && consulting != null ? origination + consulting : null;
  const showBar = total != null && Number.isFinite(total) && total > 0 && origination! >= 0 && consulting! >= 0;
  const parts = [
    { key: "origination", label: "Origination", pricing: model.originationPricing, amount: origination },
    { key: "consulting", label: "Consulting", pricing: model.consultingPricing, amount: consulting },
  ];
  return <div className={styles.economics}>
    <div className={styles.headline}><small>{preview ? "Estimated QC payout" : "Expected QC earnings"}</small><strong>{formatFeeMoney(preview ? model.previewTotal : model.earnings, model.currency)}</strong></div>
    {showBar && <div className={styles.bar} role="img" aria-label={`${preview ? "Estimated" : "Accepted"} fee breakdown: origination ${formatFeeMoney(origination, model.currency)}, consulting ${formatFeeMoney(consulting, model.currency)}`}>
      <span className={styles.origination} style={{ width: `${origination! / total! * 100}%` }} />
      <span className={styles.consulting} style={{ width: `${consulting! / total! * 100}%` }} />
    </div>}
    <dl className={styles.categories}>{parts.map(part => <div key={part.key}>
      <dt><i className={styles[part.key]} aria-hidden="true" />{part.label} <span>{part.pricing}</span></dt>
      <dd>{part.amount == null ? "—" : formatFeeMoney(part.amount, model.currency)}</dd>
    </div>)}</dl>
    {model.preview && <small className={styles.note}>{model.previewLabel}{model.previewTotal == null ? " · incomplete" : ` · ${formatFeeMoney(model.previewTotal, model.currency)}`}. Percentage payouts remain estimates until terms are accepted.</small>}
    {!model.preview && !model.complete && row.fee_economics && <small className={styles.note}>Incomplete pricing{model.knownSubtotal == null ? "." : ` · ${formatFeeMoney(model.knownSubtotal, model.currency)} known subtotal.`}</small>}
  </div>;
}
