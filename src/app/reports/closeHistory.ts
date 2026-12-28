import { LoanStage } from "@/lib/enums.generated";
import { isOverviewDate } from "@/lib/filesOverview";
import type { Loan } from "@/lib/types";

type RecordForChart = Pick<Loan, "stage" | "close_date" | "amount">;

// The loan register has close dates, not bank-disbursement timestamps.
// Count each funded-stage loan only in its own month. Never allocate YTD.
export function closeHistory(loans: RecordForChart[], today: string) {
  const end = new Date(today + "T12:00:00Z");
  const months = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + i, 1));
    const label = date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    return { key: date.toISOString().slice(0, 7), label, count: 0, cents: 0, incomplete: false };
  });
  let omitted = 0;
  for (const loan of loans) {
    if (loan.stage !== LoanStage.FUNDED) continue;
    const day = loan.close_date;
    if (!day || !isOverviewDate(day) || day > today) { omitted++; continue; }
    const month = months.find(m => m.key === day.slice(0, 7));
    if (!month) continue;
    month.count++;
    if (!Number.isFinite(loan.amount) || loan.amount < 0) month.incomplete = true;
    else month.cents += Math.round(loan.amount * 100);
  }
  return {
    omitted,
    months: months.map(m => ({ ...m, value: m.incomplete ? null : m.cents / 100 })),
  };
}
