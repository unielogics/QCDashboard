import type { ReactNode } from "react";
import styles from "./LoanScheduleReview.module.css";

const ratio = (value?: number | null) => value == null || !Number.isFinite(value) ? "Unavailable" : `${value.toFixed(2)}×`;

export function LoanCoverageImpact({ before, after, basis, pending, error, noDebtLeft, reason, children }: {
  before?: number | null;
  after?: number | null;
  basis?: string;
  pending?: boolean;
  error?: boolean;
  noDebtLeft?: boolean;
  reason?: string | null;
  children?: ReactNode;
}) {
  return <section className={styles.impact} aria-label="Financials coverage comparison">
    <div className={styles.impactHead}><h4>Debt-service coverage</h4>{basis && <span>{basis}</span>}</div>
    <dl>
      <div><dt>Before financing</dt><dd>{ratio(before)}</dd></div>
      <div><dt>With these terms</dt><dd aria-live="polite">{error ? "Unavailable" : pending ? "Updating…" : noDebtLeft ? "No debt left" : ratio(after)}</dd></div>
    </dl>
    {error ? <p>The financial projection could not be loaded.</p>
      : !pending && (reason || ((!noDebtLeft && after == null) || before == null)) ? <p>{reason || "Review the earnings and debt-service inputs in Financials to calculate coverage."}</p> : null}
    {children}
  </section>;
}
