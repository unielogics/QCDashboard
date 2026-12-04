"use client";

import { useId, type ReactNode } from "react";
import { LOAN_AMOUNT_LABELS, type LoanAmountMode } from "@/lib/loanAmountControl";
import styles from "./LoanAmountControl.module.css";

export type LoanAmountControlProps = {
  mode: LoanAmountMode; amount: number | null; grossAmount: number | null; netAmount: number | null;
  available: Record<LoanAmountMode, boolean>; currency?: string; pending?: boolean; disabled?: boolean; amountDisabled?: boolean;
  onModeChange: (mode: LoanAmountMode) => void; onAmountChange: (amount: number | null) => void;
  grossAriaLabel?: string; grossLabel?: string; className?: string; labelSuffix?: ReactNode;
};

function money(amount: number | null, currency: string) {
  if (amount == null) return "Not available";
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`; }
}

export function LoanAmountControl({ mode, amount, grossAmount, netAmount, available, currency = "USD", pending = false, disabled, amountDisabled, onModeChange, onAmountChange, grossAriaLabel = "Total loan amount", grossLabel = "Total loan amount", className, labelSuffix }: LoanAmountControlProps) {
  const id = useId(), label = mode === "gross_loan" ? grossLabel : LOAN_AMOUNT_LABELS[mode];
  const counterpart = mode === "gross_loan" ? netAmount : grossAmount;
  return <section className={`${styles.control} ${className || ""}`} aria-label="Loan amount" aria-busy={pending || undefined}>
    <div className={styles.modes} role="group" aria-label="Loan amount basis" tabIndex={-1}>
      <button type="button" aria-pressed={mode === "target_net"} disabled={disabled || !available.target_net} onClick={() => onModeChange("target_net")}>Net to client</button>
      <button type="button" aria-pressed={mode === "gross_loan"} disabled={disabled || !available.gross_loan} onClick={() => onModeChange("gross_loan")}>Total loan amount</button>
    </div>
    <label className={styles.amount} htmlFor={id}><span>{label}{labelSuffix}</span><div><span className={styles.currency}>{currency}</span><input id={id} aria-label={mode === "gross_loan" ? grossAriaLabel : LOAN_AMOUNT_LABELS[mode]} inputMode="decimal" type="number" min={0} step="0.01" value={amount ?? ""} disabled={disabled || amountDisabled} onChange={event => onAmountChange(event.target.value === "" ? null : Number(event.target.value))} /></div></label>
    <div className={styles.counterpart} aria-live="polite"><span>{mode === "gross_loan" ? "Net to client at funding" : "Total loan amount"}</span><strong>{pending ? "Calculating…" : money(counterpart, currency)}</strong></div>
    <small className={styles.note}>{mode === "target_net" ? "The net target stays fixed as financed and deducted closing costs change." : mode === "base_loan" ? "Financed closing fees are added to the base; deducted costs still reduce client cash." : "Closing costs are included in this fixed total; they reduce the cash delivered to the client."} Separately paid costs are shown in the cost worksheet.</small>
    <details className={styles.advanced} open={mode === "base_loan" || undefined}><summary>Advanced amount options{mode === "base_loan" ? " · base loan selected" : ""}</summary><button type="button" aria-pressed={mode === "base_loan"} disabled={disabled || !available.base_loan} onClick={() => onModeChange("base_loan")}>Base loan + financed fees</button></details>
  </section>;
}
