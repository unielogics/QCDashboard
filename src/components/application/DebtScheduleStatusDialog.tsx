"use client";

import { Btn } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import type { FinancialDebtRow } from "@/lib/financialWorkspaceApi";
import { financialDebtChoiceLabel } from "@/lib/financialWorkspaceEntry";

export type ScheduleChange = { op: "mark_paid_off" | "delete" | "restore"; row: FinancialDebtRow };

/** Confirm the exact account even when two loans share the same lender. */
export function DebtScheduleStatusDialog({ change, rows, onClose, onConfirm }: {
  change: ScheduleChange;
  rows: FinancialDebtRow[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { row, op } = change;
  const label = op === "restore" ? "Restore to schedule" : op === "mark_paid_off" ? "Mark as already paid off" : "Remove from schedule";
  return <Drawer open width="md" title={label} sub={financialDebtChoiceLabel(row, rows.findIndex((item) => item.id === row.id) + 1)}
    onClose={onClose} footer={<>
      <Btn onClick={onClose}>Cancel</Btn>
      <span className="sp" />
      <Btn variant="pri" onClick={onConfirm}>{label}</Btn>
    </>}>
    <div className="grid g8">
      {op === "restore" ? <p>The recorded balance and payment will return to the active schedule. Review them before saving a version.</p> : <>
        {op === "mark_paid_off" ? <p>Use this only if the business has already repaid this debt. For a future payoff, select the debt in the financing plan.</p> : null}
        <p>This removes the balance from the working total and the payment from current debt service. The row and its documents stay in history and can be restored.</p>
      </>}
      <p className="sub">This changes the working draft. Save a version separately to publish the schedule.</p>
    </div>
  </Drawer>;
}
