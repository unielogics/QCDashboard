"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { useDealBudgetPreview } from "./useDealBudgetPreview";
import { dealBudgetDraftKey, type DealBudgetDraft } from "@/lib/dealBudget";
import { loanAmountFigures, switchLoanAmountMode, type LoanAmountMode } from "@/lib/loanAmountControl";

/** Bind the grouped amount control to the same deal-budget draft as every financing editor. */
export function useLoanAmountControl({ profileId, preview, grossAmount, onGrossAmountChange, disabled = false }: {
  profileId: string;
  preview: ReturnType<typeof useDealBudgetPreview>;
  grossAmount: number | null;
  onGrossAmountChange?: (amount: number | null) => void;
  disabled?: boolean;
}) {
  const client = useQueryClient();
  const pending = preview.pending || preview.isFetching || preview.budget.isPending;
  const calculation = preview.isError ? null : preview.data?.calculation;
  const figures = loanAmountFigures(preview.value, grossAmount, calculation, pending);
  const currentValue = () => {
    const draft = client.getQueryData<DealBudgetDraft | null>(dealBudgetDraftKey(profileId));
    return draft?.profileId === profileId ? draft.value : preview.value;
  };
  return {
    ...figures,
    currency: preview.value?.currency || "USD",
    pending,
    disabled,
    amountDisabled: disabled || figures.mode === "gross_loan" && !onGrossAmountChange,
    onModeChange: (mode: LoanAmountMode) => {
      if (disabled) return;
      const value = currentValue(); if (!value) return;
      const transition = switchLoanAmountMode(value, grossAmount, calculation, mode, pending);
      if (!transition) return;
      preview.updateBudget(transition.patch, { amountModeExplicit: true });
      if (mode === "gross_loan" && transition.grossAmount !== grossAmount) onGrossAmountChange?.(transition.grossAmount);
    },
    onAmountChange: (amount: number | null) => {
      if (disabled) return;
      const value = currentValue(), mode = value?.loan_amount_mode ?? "gross_loan";
      if (mode === "target_net") preview.updateBudget({ target_net_amount: amount }, { amountModeExplicit: true });
      else if (mode === "base_loan") preview.updateBudget({ base_loan_amount: amount }, { amountModeExplicit: true });
      else {
        if (value) preview.updateBudget({ loan_amount_mode: "gross_loan" }, { amountModeExplicit: true });
        onGrossAmountChange?.(amount);
      }
    },
  };
}
