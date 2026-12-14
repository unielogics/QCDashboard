import type { FinancingDecisionWrite, FinancingRecord, LoanDecision } from "./financingPlan";
import { localCollectionDate } from "./loanCollections";

export const initialDecision: LoanDecision = {
  desk: "pending", lender: "pending", client: "pending", closing: "pending",
  conditions: [], response_basis: "signed", processing_offer: false,
  closing_date: null, consulting_fee: 0, ach_authorized: false, note: "",
};

const steps = {
  desk: ["Desk approval", { desk: "approved" }],
  exception: ["Desk approval with exception", { desk: "exception" }],
  deskDeclined: ["Desk decline", { desk: "declined" }],
  submitted: ["Lender submission", { lender: "submitted" }],
  prequalified: ["Lender pre-qualification", { lender: "prequalified" }],
  conditional: ["Conditional approval", { lender: "conditional" }],
  approved: ["Lender approval", { lender: "approved" }],
  lenderDeclined: ["Lender decline", { lender: "declined" }],
  sent: ["Client delivery", { client: "sent" }],
  accepted: ["Client acceptance", { client: "accepted" }],
  clientDeclined: ["Client decline", { client: "declined" }],
  scheduled: ["Closing scheduled", { closing: "scheduled" }],
  funded: ["Funding confirmed", { closing: "funded" }],
  lost: ["Closed lost", { closing: "lost" }],
} as const satisfies Record<string, readonly [string, Partial<LoanDecision>]>;

export type DecisionStep = keyof typeof steps;
export const decisionStepLabel = (step: DecisionStep) => steps[step][0];

export function openConditions(decision: LoanDecision) {
  return decision.conditions.filter(condition => !condition.cleared).length;
}

export function decisionSteps(d: LoanDecision, included: boolean): DecisionStep[] {
  if (d.closing === "funded" || d.closing === "lost") return [];
  if (d.desk === "pending" || d.desk === "declined") return ["desk", "exception", ...(d.desk === "pending" ? ["deskDeclined" as const] : []), "lost"];
  if (d.lender === "pending" || d.lender === "declined" || d.lender === "prequalified") {
    return ["submitted", ...(d.lender === "pending" ? ["prequalified" as const] : []), "conditional", "approved", "lenderDeclined", "lost"];
  }
  if (d.lender === "submitted") return ["approved", "conditional", "lenderDeclined", "lost"];
  if (d.client === "pending" && d.lender === "conditional") {
    return openConditions(d) ? ["lenderDeclined", "lost"] : ["approved", "lenderDeclined", "lost"];
  }
  if (!included || openConditions(d)) return ["lost"];
  if (d.client === "pending" || d.client === "declined") return ["sent", "lost"];
  if (d.client === "sent") return ["accepted", "clientDeclined", "lost"];
  return d.closing === "scheduled" ? ["funded", "lost"] : ["scheduled", "lost"];
}

export function nextDecisionStep(d: LoanDecision, included: boolean): DecisionStep | null {
  // A batch must never move a declined loan back into review without an explicit choice.
  if (d.desk === "declined" || d.lender === "declined" || d.client === "declined") return null;
  const first = decisionSteps(d, included)[0];
  return first && first !== "lost" && first !== "lenderDeclined" ? first : null;
}

export function nextDecisionLabel(d: LoanDecision, included: boolean) {
  if (d.closing === "funded") return "Funded";
  if (d.closing === "lost") return "Closed lost";
  if ([d.desk, d.lender, d.client].includes("declined")) return "Review decline";
  const next = nextDecisionStep(d, included);
  if (!next && openConditions(d)) return `Clear ${openConditions(d)} condition${openConditions(d) === 1 ? "" : "s"}`;
  if (next === "scheduled" && !d.closing_date) return "Set a closing date";
  return next ? decisionStepLabel(next) : "Include in plan";
}

export function decisionIssue(d: LoanDecision) {
  if (!d.note.trim() && [d.desk, d.lender, d.client, d.closing].some(s => ["exception", "declined", "lost", "funded"].includes(s))) {
    return "Add a note with the decision or funding details.";
  }
  if (["scheduled", "funded"].includes(d.closing) && !d.closing_date) return "Set the closing date.";
  if (d.closing === "funded" && d.closing_date && d.closing_date > localCollectionDate()) return "Funding cannot be recorded for a future date.";
  if (d.client !== "pending" && openConditions(d)) return "Clear lender conditions before recording client delivery.";
  if (!Number.isFinite(d.consulting_fee) || d.consulting_fee < 0 || d.consulting_fee > 1e10) return "Enter a valid consulting fee.";
  return null;
}

/** Capture the exact revision being reviewed. Never promote a selection to newer terms. */
export function reviewDecision(record: FinancingRecord, loanId: string, decision: LoanDecision, step: DecisionStep | "next" | "details") {
  const loan = record.plan?.loans.find(item => item.id === loanId);
  const version = record.versions[loanId];
  if (!loan || !version) return { issue: "Save the loan first." };
  if (record.decisions[loanId]?.closing === "funded") return { issue: "Funding is already recorded." };
  const action = step === "next" ? nextDecisionStep(decision, loan.included) : step;
  if (!action || (action !== "details" && !decisionSteps(decision, loan.included).includes(action))) {
    return { issue: nextDecisionLabel(decision, loan.included) };
  }
  const updated = action === "details" ? decision : { ...decision, ...steps[action][1] };
  const update: FinancingDecisionWrite = { loan_id: loan.id, version, decision: updated };
  return {
    issue: decisionIssue(updated),
    label: action === "details" ? "Loan details" : decisionStepLabel(action),
    update,
  };
}
