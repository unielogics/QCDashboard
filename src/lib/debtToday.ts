// How a debt's balance today is put into words.
//
// The backend carries each stated balance forward by the payments since the
// day it was stated (`DebtToday`). These functions only word that reading for
// the screens: the coverage plan card, the full plan's loan table and the desk's list.
// Nothing here estimates anything.

import { money, type DebtToday, type Obligation } from "@/lib/financialCockpit";

export type DebtTone = "ok" | "warn" | "bad" | "mut" | "acc";

/** "Sep 1, 2026" for a calendar day, in every time zone. */
export function dayLabel(value: string | null | undefined, withYear = true): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? "").trim());
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  if (!Number.isFinite(date.getTime()) || date.getMonth() + 1 !== Number(match[2])) return "";
  return date.toLocaleDateString("en-US", withYear ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" });
}

const hasEstimate = (today: DebtToday | null | undefined): today is DebtToday & { balance: number } =>
  Boolean(today && today.balance != null && Number.isFinite(today.balance) && (today.status === "estimated" || today.status === "interest_only"));

/** True when today's figure differs from the stated one by at least a dollar. */
export function balanceMoved(today: DebtToday | null | undefined): boolean {
  return hasEstimate(today) && today.stated_balance != null && Math.abs(today.stated_balance - today.balance) >= 1;
}

/** "about $31,200 today" when the balance has moved since it was stated; null when there is nothing to add. */
export function todayLine(today: DebtToday | null | undefined): string | null {
  if (!today) return null;
  if (hasEstimate(today)) {
    if (today.paid_off) return "should be paid off by now";
    return balanceMoved(today) ? `about ${money(today.balance)} today` : null;
  }
  return null;
}

/** Why a balance is shown as stated, in a few words; null when it is estimated or there is nothing to say. */
export function statedOnlyReason(today: DebtToday | null | undefined): string | null {
  switch (today?.status) {
    case "revolving": return "Revolving: moves with use";
    case "delinquent": return "Delinquent: payments not assumed";
    case "needs_date": return "No date for this balance";
    case "needs_payment": return "Needs a payment to carry forward";
    case "needs_rate": return "Needs an interest rate to carry forward";
    case "not_started": return "Start date has not come yet: check it";
    case "interest_only": return "Payment covers interest only";
    default: return null;
  }
}

/** What stands out about an estimated balance (should be gone, past maturity, off its origination track); null otherwise. */
export function standsOut(today: DebtToday | null | undefined): string | null {
  if (!today || !today.note) return null;
  return today.status === "estimated" || today.status === "interest_only" ? today.note : null;
}

/** "stated Sep 1" (the year only when it is not this one), for a line under a balance. */
export function statedShort(today: DebtToday | null | undefined): string | null {
  if (!today?.as_of) return null;
  const sameYear = today.as_of.slice(0, 4) === today.on.slice(0, 4);
  const day = dayLabel(today.as_of, !sameYear);
  return day ? `stated ${day}` : null;
}

/** "58% repaid": the share of the whole debt repaid by today, when it can be said. */
export function repaidLabel(today: DebtToday | null | undefined): string {
  if (!today || today.paid_pct == null || !Number.isFinite(today.paid_pct)) return "—";
  return `${Math.round(today.paid_pct)}%`;
}

/** What the share is measured against, for a tooltip. */
export function repaidBasis(today: DebtToday | null | undefined): string {
  if (today?.status === "not_started") return "The schedule's start date has not come yet, so nothing is counted as repaid.";
  if (!today || today.paid_pct == null) return "Needs the original amount to say how much is repaid.";
  const whole = today.paid_pct_basis === "payback" ? "the total payback (amount funded × factor)" : today.kind === "advance" ? "the amount funded (no factor on file, so this understates it)" : "the original amount";
  const doubt = today.paid_pct_doubtful ? " The balance does not match the payments since origination, so this share is not confirmed." : "";
  return `Share of ${whole} repaid by today${today.status === "estimated" ? ", counting the payments since the balance was stated" : ""}.${doubt}`;
}

export function repaidTone(today: DebtToday | null | undefined): DebtTone | undefined {
  if (!today || today.paid_pct == null) return undefined;
  if (today.paid_off) return "ok";
  // A share the schedule itself puts in doubt is printed plainly, not in green.
  if (today.paid_pct_doubtful) return undefined;
  return today.kind === "advance" && today.paid_pct >= 50 ? "ok" : undefined;
}

/** "finishes Mar 14, 2027" · "due by Sep 30" · "", for a line under the share repaid. */
export function finishLabel(today: DebtToday | null | undefined): string {
  if (!today?.payoff_on) return "";
  const sameYear = today.payoff_on.slice(0, 4) === today.on.slice(0, 4);
  const day = dayLabel(today.payoff_on, !sameYear);
  if (!day) return "";
  return today.paid_off ? `last payment due ${day}` : `finishes ${day}`;
}

/** The sum of today's figures for the ticked loans: the estimate where there is one, the stated payoff where there is not. Null when nothing moved. */
export function estimatedPayoffToday(obligations: Obligation[], retire: string[]): number | null {
  const picked = obligations.filter((row) => retire.includes(row.id));
  if (!picked.length || !picked.some((row) => balanceMoved(row.today))) return null;
  let total = 0;
  for (const row of picked) {
    const stated = row.payoff ?? row.balance;
    // A payoff letter is a quote for a day, so it stands as written; only a balance is carried forward.
    const quoted = row.payoff != null && row.balance != null && Math.abs(row.payoff - row.balance) >= 1;
    const value = !quoted && hasEstimate(row.today) ? row.today.balance : stated;
    if (value == null || !Number.isFinite(value)) return null;
    total += value;
  }
  return Math.round(total * 100) / 100;
}
