import type { CockpitAccount, CockpitDebtRow, CockpitMonth, FinancialCockpit, Obligation } from "./financialCockpit";
import type { MetricSourceRef } from "./financialMetrics";
import { metricAmountLabel, metricCurrency } from "./financialMetrics";
import type { PlanSummary } from "./financialsOverview";
import type { OperatingEvaluation } from "./operatingPlan";
import type { FileWorkspaceRequest } from "./fileWorkspace";
import type { SheetKind } from "@/components/sheet/types";
import type { IntelligenceModel, IntakeResponse } from "./intake";
import { coveragePlanComparison } from "./coveragePlanComparison";
import { evidenceRequirementIdentity, leadCockpitNonDocumentMissingRows, type LeadCockpitReadiness } from "./leadCockpitDocuments";

export type FinancialIntelligenceMetric = {
  value: number | null; label: string; unit: "currency" | "ratio"; currency: string | null;
  status: "available" | "provisional" | "unavailable" | "pending";
  detail: string; period: string | null; sourceRefs: MetricSourceRef[];
};
export type FinancialIntelligenceObservation = {
  id: string; title: string; detail: string; sourceRefs: MetricSourceRef[]; action?: FileWorkspaceRequest;
};
export type FinancialIntelligenceCandidate = FinancialIntelligenceObservation & {
  amount: number | null; currency: string | null; status: "review_only" | "already_included"; disclaimer: string;
  includedIn: "baseline" | "saved_plan" | null;
};
export type FinancialIntelligenceFormAction = {
  id: string; label: string; state: "not_started" | "working_draft" | "published" | "client_submitted" | "available" | "needs_review" | "pending";
  detail: string; action: FileWorkspaceRequest; requestKind?: SheetKind; canRequest?: boolean; exists: boolean;
};
export type FinancialIntelligenceDebtRow = {
  id: string; lender: string; category: string; balance: number | null; monthly: number | null;
  currency: string | null; inDscr: boolean; balanceAsOf: string | null; sourceRefs: MetricSourceRef[];
};
export type FinancialIntelligence = {
  source: "current" | "snapshot" | "unavailable";
  status: "available" | "pending" | "needs_review" | "unavailable";
  metrics: Record<"dscr" | "plannedDscr" | "annualEbitda" | "annualNoi" | "monthlyDebt" | "debtBalance" | "monthlyDeposits" | "monthlyWithdrawals" | "monthlyNet", FinancialIntelligenceMetric>;
  debt: { rows: FinancialIntelligenceDebtRow[]; complete: boolean; currency: string | null; detail: string };
  bank: { months: CockpitMonth[]; accounts?: CockpitAccount[] };
  earnings: { years: Array<{ label: string; value: number | null; currency: string | null; accepted: boolean; sourceRefs: MetricSourceRef[] }>; detail: string };
  plan: { exists: boolean; state: FinancialIntelligenceFormAction["state"]; version: number | null; reviewed: boolean; action: FileWorkspaceRequest };
  strengths: FinancialIntelligenceObservation[]; risks: FinancialIntelligenceObservation[];
  addbacks: FinancialIntelligenceCandidate[]; clarifications: FinancialIntelligenceObservation[];
  forms: FinancialIntelligenceFormAction[];
};
export type FinancialIntelligenceOptions = {
  planSummary?: PlanSummary | null; operatingEvaluation?: OperatingEvaluation | null;
  legacy?: IntelligenceModel | null; response?: IntakeResponse | null; readiness?: LeadCockpitReadiness | null; pending?: boolean;
};

const finite = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const positiveAmount = (value: unknown) => { const amount = finite(value); return amount != null && amount >= 0 ? amount : null; };
const formsAction = (kind: SheetKind): FileWorkspaceRequest => ({ tool: "forms", kind, view: "form" });
const planAction: FileWorkspaceRequest = { tool: "operating-plan" };
const uniqueRefs = (refs: MetricSourceRef[]) => [...new Map(refs.map(ref => [JSON.stringify(ref), ref])).values()];
const observation = (id: string, title: string, detail: string, sourceRefs: MetricSourceRef[] = [], action?: FileWorkspaceRequest): FinancialIntelligenceObservation => ({ id, title, detail, sourceRefs, ...(action ? { action } : {}) });
const metric = (label: string, value: unknown = null, options: Partial<Omit<FinancialIntelligenceMetric, "label" | "value">> = {}): FinancialIntelligenceMetric => {
  const amount = finite(value);
  return { label, value: amount, unit: "currency", currency: null, status: amount == null ? "unavailable" : "available", detail: "Not available from current saved sources.", period: null, sourceRefs: [], ...options };
};

type Presence = { state?: "not_started" | "working_draft" | "published" | "client_submitted"; has_saved_draft?: boolean; has_published_version?: boolean };
type WithFormPresence = FinancialCockpit & { financial_forms?: Partial<Record<SheetKind, Presence[]>> };
const formPresences = (cockpit: FinancialCockpit | null | undefined, kind: SheetKind): Presence[] | undefined => (cockpit as WithFormPresence | null | undefined)?.financial_forms?.[kind];
function earningsPlan(cockpit: FinancialCockpit | null | undefined, options: FinancialIntelligenceOptions): FinancialIntelligence["plan"] {
  const saved = cockpit?.operating_plan;
  const presence = (saved as typeof saved & { form_presence?: Presence })?.form_presence ?? formPresences(cockpit, "operating_plan")?.find(row => row.has_saved_draft || row.has_published_version || row.state !== "not_started");
  const evaluation = options.planSummary?.evaluation ?? options.operatingEvaluation ?? saved?.evaluation;
  const exists = Boolean(presence?.has_saved_draft || presence?.has_published_version || presence?.state && presence.state !== "not_started"
    || options.planSummary?.has_plan || saved?.available || saved?.version_id || saved?.version_number);
  const state = presence?.state && (presence.state !== "not_started" || !exists) ? presence.state
    : exists ? saved?.version_id || saved?.version_number || options.planSummary?.version_id || options.planSummary?.version_number || presence?.has_published_version ? "published" : "working_draft"
      : formPresences(cockpit, "operating_plan") ? "not_started" : "needs_review";
  return { exists, state, version: options.planSummary?.version_number ?? saved?.version_number ?? null,
    reviewed: exists && evaluation?.all_actions_reviewed === true, action: planAction };
}

/** A read-only projection of saved server calculations. Never solves a loan or applies a candidate. */
export function buildFinancialIntelligence(cockpit: FinancialCockpit | null | undefined, options: FinancialIntelligenceOptions = {}): FinancialIntelligence {
  const plan = earningsPlan(cockpit, options);
  const model: FinancialIntelligence = {
    source: cockpit ? "current" : options.legacy || options.response ? "snapshot" : "unavailable",
    status: options.pending ? "pending" : cockpit ? "available" : "unavailable",
    metrics: { dscr: metric("Current DSCR", null, { unit: "ratio" }), plannedDscr: metric("Saved plan DSCR", null, { unit: "ratio" }),
      annualEbitda: metric("Annual EBITDA"), annualNoi: metric("Annual NOI"), monthlyDebt: metric("Monthly responsibility"), debtBalance: metric("Reported debt balance"),
      monthlyDeposits: metric("Average monthly deposits"), monthlyWithdrawals: metric("Average monthly withdrawals"), monthlyNet: metric("Average monthly bank net") },
    debt: { rows: [], complete: false, currency: null, detail: "Confirm the current debt schedule." }, bank: { months: [] },
    earnings: { years: [], detail: "Tax-derived source EBITDA by year; separate from the current selected source and saved plan." }, plan,
    strengths: [], risks: [], addbacks: [], clarifications: [], forms: [],
  };
  if (cockpit) populateCurrent(model, cockpit, options);
  else if (options.legacy) {
    // Snapshot numbers retain their original meaning; do not promote revenue, deposits or an ambiguously annual debt burden.
    model.metrics.dscr = metric("Historical DSCR estimate", options.legacy.dscr.raw, { unit: "ratio", status: "provisional", detail: "Earlier AI review snapshot; current saved financial sources are not connected here." });
    model.strengths = options.legacy.strengths.map((text, index) => observation(`snapshot-strength-${index}`, text, "Earlier AI review observation; confirm against current evidence."));
    model.risks = options.legacy.risks.map((text, index) => observation(`snapshot-risk-${index}`, text, "Earlier AI review observation; confirm against current evidence."));
  }
  populateForms(model, cockpit, options);
  const missing = leadCockpitNonDocumentMissingRows(options.legacy?.missing ?? [], options.readiness ?? null);
  const savedIdentities = new Set(model.forms.filter(form => form.exists).map(form => evidenceRequirementIdentity(form.label)));
  for (const [index, row] of missing.entries()) {
    const identity = evidenceRequirementIdentity(row.title);
    if (savedIdentities.has(identity)) continue;
    const form = model.forms.find(item => evidenceRequirementIdentity(item.label) === identity);
    model.clarifications.push(observation(`snapshot-gap-${index}`, row.title, `Earlier review: ${row.detail}`, [], form?.action));
  }
  if (options.pending) {
    model.status = "pending";
    for (const key of ["dscr", "plannedDscr", "annualEbitda", "annualNoi", "monthlyDebt", "debtBalance"] as const) {
      model.metrics[key] = { ...model.metrics[key], value: null, status: "pending", detail: "Refreshing saved financial changes." };
    }
  }
  return model;
}

function populateCurrent(model: FinancialIntelligence, cockpit: FinancialCockpit, options: FinancialIntelligenceOptions) {
  const baseline = cockpit.baseline;
  const current = baseline?.unavailable ? undefined : baseline?.metrics?.current;
  const earnings = cockpit.ebitda?.headline;
  const noi = cockpit.noi?.headline;
  const source = baseline?.source;
  const refs = uniqueRefs([...(earnings?.source_refs ?? []), ...(source?.file_id ? [{ file_id: source.file_id, file_name: source.file_name ?? source.label ?? null,
    accepted: source.accepted, currency: source.currency, basis: source.basis, period_start: source.period_start, period_end: source.period_end }] : [])]);
  const currency = metricCurrency(source?.currency ?? earnings?.currency, refs);
  const period = earnings?.period ?? source?.year ?? ([source?.period_start, source?.period_end].filter(Boolean).join(" – ") || null);
  const provisional = baseline?.unavailable === true || source?.accepted === false || earnings?.provisional === true || earnings?.complete === false || cockpit.ebitda?.source_selection?.stale === true;
  const detail = [source?.label || earnings?.label || "Selected saved earnings source", source?.basis || earnings?.basis,
    provisional ? "Needs source review" : null, !currency ? "Currency unconfirmed" : null].filter(Boolean).join(" · ");
  const taxEstimate = earnings?.kind === "tax_estimate";
  const annualized = source?.annualized === true || (earnings?.annualization_factor != null && earnings.annualization_factor !== 1);
  const annualEarnings = baseline?.unavailable ? null : current?.ebitda ?? earnings?.annualized_value ?? earnings?.value;
  model.metrics.annualEbitda = metric(taxEstimate ? "Tax-derived annual earnings" : annualized ? "Annualized source EBITDA" : "Annual EBITDA", annualEarnings,
    { currency, period, sourceRefs: refs, detail, ...(provisional ? { status: "provisional" } : {}) });
  model.metrics.annualNoi = metric(noi?.tax_derived_estimate ? "Tax-derived annual NOI" : "Annual NOI", baseline?.unavailable ? null : current?.noi ?? noi?.annualized_value ?? noi?.value,
    { currency: metricCurrency(noi?.currency ?? source?.currency, noi?.source_refs ?? refs), period: noi?.period ?? period,
      sourceRefs: uniqueRefs(noi?.source_refs ?? refs), detail: noi?.label || detail,
      ...(provisional || noi?.provisional ? { status: "provisional" } : {}) });
  const dscr = cockpit.dscr?.headline;
  const debtCurrency = metricCurrency(cockpit.debt?.service?.currency === undefined ? "USD" : cockpit.debt.service.currency);
  const ratioValue = finite(dscr?.value ?? current?.dscr);
  const denominator = finite(dscr?.annual_debt_service ?? cockpit.dscr?.annual_debt_service ?? current?.debt_service);
  const invalidRatio = dscr?.currency_comparable === false || dscr?.currency_status === "mismatch" || dscr?.currency_status === "unknown"
    || Boolean(currency && debtCurrency && currency !== debtCurrency)
    || cockpit.debt?.service?.currency === null
    || ratioValue != null && (denominator == null || denominator <= 0)
    || (finite(dscr?.numerator) != null && dscr!.numerator! <= 0 && (finite(dscr?.value) ?? 0) > 0);
  model.metrics.dscr = metric("Current DSCR", invalidRatio || baseline?.unavailable || cockpit.dscr?.no_debt ? null : dscr?.value ?? current?.dscr,
    { unit: "ratio", currency: null, period: dscr?.period ?? period, sourceRefs: refs,
      detail: invalidRatio ? dscr?.currency_note || "Reconcile the earnings and debt-service basis before using coverage." : cockpit.dscr?.no_debt ? "No debt service to cover; no ratio applies." : dscr?.note || detail,
      ...(provisional || dscr?.confidence === "proxy" || dscr?.confidence === "statement_unverified" ? { status: "provisional" } : {}) });
  const operating = options.planSummary?.evaluation ?? options.operatingEvaluation ?? cockpit.operating_plan?.evaluation;
  const appliedOperating = cockpit.plan?.evaluation?.operating_plan;
  // Server-reviewed plan comparison is separate from the current source. Never treat a proposed earnings target as actual EBITDA.
  const approved = operating?.all_actions_reviewed && operating?.comparison?.approved;
  const planValue = model.plan.exists && approved ? approved.dscr
    : appliedOperating?.applied ? appliedOperating.projected_dscr
      : cockpit.plan?.evaluation?.active ? cockpit.plan.evaluation.headline_after : baseline?.metrics?.with_terms?.dscr;
  model.metrics.plannedDscr = metric(approved ? "Reviewed earnings plan DSCR" : "Saved loan plan DSCR", invalidRatio || baseline?.unavailable ? null : planValue,
    { unit: "ratio", period, sourceRefs: refs, detail: approved ? "Reviewed saved earnings illustration; separate from current source earnings." : "Saved financing scenario on current earnings; not a lending approval.",
      ...(invalidRatio || provisional ? { status: "provisional" } : {}) });
  populateDebt(model, cockpit);
  populateBank(model, cockpit);
  const yearSources = new Map((cockpit.ebitda?.revenue_trend?.periods ?? []).map(row => [String(row.year), row]));
  model.earnings.years = [...(cockpit.tax?.years ?? [])].sort((a, b) => a.year.localeCompare(b.year)).map(row => ({
    label: `${row.year} · tax-derived EBITDA`, value: finite(row.ebitda), accepted: row.accepted,
    currency: metricCurrency((row as typeof row & { currency?: string | null }).currency ?? (yearSources.get(row.year)?.file_id === row.file_id ? yearSources.get(row.year)?.currency : undefined)
      ?? (row.file_id === source?.file_id ? source?.currency : undefined)),
    sourceRefs: row.file_id ? [{ file_id: row.file_id, file_name: yearSources.get(row.year)?.file_id === row.file_id ? yearSources.get(row.year)?.file_name ?? null
      : row.file_id === source?.file_id ? source?.file_name ?? null : null, accepted: row.accepted, period_start: row.period_start, period_end: row.period_end }] : [],
  }));
  if (model.metrics.annualEbitda.value != null && model.metrics.annualEbitda.value < 0) {
    model.risks.push(observation("negative-earnings", "Current source earnings are negative", "Reducing payments can release cash but does not increase EBITDA. Review the saved earnings plan and operating changes.", refs, planAction));
  } else if (model.metrics.annualEbitda.value != null && !provisional) {
    model.strengths.push(observation("source-earnings", "Current earnings source is on file", detail, refs, formsAction("p_and_l")));
  }
  if (invalidRatio || provisional) model.clarifications.push(observation("earnings-review", "Confirm the current earnings basis", model.metrics.dscr.detail, refs, formsAction("p_and_l")));
  if (model.metrics.dscr.value != null && model.metrics.dscr.value < (cockpit.dscr?.thresholds?.acceptable ?? 1)) {
    model.risks.push(observation("coverage-shortfall", "Current debt coverage is below the file threshold", `${model.metrics.dscr.value.toFixed(2)}x current coverage versus the file's ${(cockpit.dscr?.thresholds?.acceptable ?? 1).toFixed(2)}x minimum coverage threshold. Review current earnings and the debt schedule; this is not an approval decision.`, refs, { tool: "coverage" }));
  } else if (model.metrics.dscr.value != null && !provisional && !invalidRatio) {
    model.strengths.push(observation("coverage-supported", "Current earnings cover scheduled debt service",
      `${model.metrics.dscr.value.toFixed(2)}x coverage on the selected saved source; the file's healthy reference is ${(cockpit.dscr?.thresholds?.healthy ?? 1.25).toFixed(2)}x. Program requirements and review still apply.`, refs, { tool: "coverage" }));
  }
  if (model.plan.exists) model.strengths.push(observation("saved-earnings-plan", model.plan.state === "working_draft" ? "Earnings plan draft is saved" : "Earnings plan is on file",
    model.plan.reviewed ? "Reviewed changes are available separately from the current source." : "Open the existing plan to review and reconcile it; another PDF is not needed to start.", refs, planAction));
  populateCandidates(model, cockpit, refs, currency, operating);
  populateEvidenceClarifications(model, cockpit);
  if (model.risks.length || model.clarifications.length || provisional || invalidRatio) model.status = "needs_review";
}

function populateDebt(model: FinancialIntelligence, cockpit: FinancialCockpit) {
  const debt = cockpit.debt;
  const service = debt?.service;
  type Row = CockpitDebtRow & { status?: string; duplicate_of_id?: string | null; currency?: string | null; source_refs?: MetricSourceRef[] };
  const rows = (debt?.rows ?? []).filter(row => !(row as Row).duplicate_of_id && (!(row as Row).status || (row as Row).status === "active")) as Row[];
  const canonical = service?.schedule_authoritative || service?.source === "accepted_debt_schedule" || service?.source === "debt_schedule_rows" && rows.every(row => row.origin !== "ai_draft");
  const noDebt = service?.declared_none === true && service?.declaration_conflict !== true;
  const obligations = rows.map(row => ({ id: `row:${row.id}`, kind: "row", lender: row.lender, category: row.category, is_mca: row.is_mca,
    monthly: row.monthly_payment, balance: row.balance, payoff: row.payoff_amount, count_in_dscr: row.count_in_dscr, in_debt_service: row.count_in_dscr,
    currency: row.currency, source: row.source, origin: row.origin, linked_payee_key: null, linked_payee: null, observed_monthly: null, cadence: null } as Obligation));
  const comparison = coveragePlanComparison({ obligations, existingDebtKnown: Boolean(canonical), noDebtDeclared: noDebt, currency: service?.currency,
    sourceIntegrity: service?.identity_association_conflict !== true && !service?.declaration_conflict,
    retire: [], evaluation: {}, newLoanSet: false });
  const currency = comparison.currency;
  const seen = new Set<string>();
  model.debt.rows = rows.filter(row => !seen.has(row.id) && Boolean(seen.add(row.id))).map(row => ({ id: row.id, lender: row.lender,
    category: row.category_label || row.category, balance: positiveAmount(row.balance), monthly: positiveAmount(row.monthly_payment), currency: metricCurrency(row.currency ?? currency),
    inDscr: row.count_in_dscr, balanceAsOf: row.balance_as_of ?? null, sourceRefs: row.source_refs ?? [] }));
  model.debt.complete = comparison.current.monthly.complete && comparison.current.balance.complete;
  model.debt.currency = currency;
  model.debt.detail = noDebt && !rows.length ? "No debt declared on the current file." : model.debt.complete
    ? "All current saved obligations; includes rows excluded from the DSCR denominator." : comparison.reasons[0] || "Complete missing payment and balance fields on the current debt schedule.";
  model.metrics.monthlyDebt = metric("Monthly responsibility", comparison.current.monthly.amount, { currency, detail: model.debt.detail });
  model.metrics.debtBalance = metric("Reported debt balance", comparison.current.balance.amount, { currency, detail: "Entered balances, not a payoff quote or a projected current-balance estimate." });
  if (!model.debt.complete) model.clarifications.push(observation("debt-review", "Confirm the current debt schedule", model.debt.detail, [], formsAction("debt_schedule")));
  const reconciliation = debt?.reconciliation;
  if ((reconciliation?.matches ?? 0) > 0) model.strengths.push(observation("debt-matches", "Scheduled payments have statement matches", `${reconciliation.matches} debt payment${reconciliation.matches === 1 ? "" : "s"} matched across ${reconciliation.months_read} statement months. Matches support reconciliation, not payoff confirmation.`, [], formsAction("debt_schedule")));
  if ((reconciliation?.differs ?? 0) > 0 || (reconciliation?.unmatched_observed?.length ?? 0) > 0) model.clarifications.push(observation("debt-differences", "Reconcile debt payments with bank activity", `${reconciliation?.differs ?? 0} schedule differences and ${reconciliation?.unmatched_observed?.length ?? 0} unmatched observed payees. Confirm identity and payment terms before adding obligations.`, [], formsAction("debt_schedule")));
  const outlook = debt?.outlook;
  if (outlook && ["ready", "soon"].includes(outlook.status) && outlook.signals?.length) {
    model.clarifications.push(observation("debt-outlook", "Estimated debt-paydown activity to confirm", `${outlook.headline} Estimate dated ${outlook.on}; confirm current lender balances and closing payoffs. Estimated paydown does not replace reported balances or establish lending eligibility.`, [], formsAction("debt_schedule")));
  }
}

function populateBank(model: FinancialIntelligence, cockpit: FinancialCockpit) {
  const bank = cockpit.bank;
  model.bank.months = [...(bank?.months ?? [])].sort((a, b) => a.month.localeCompare(b.month));
  model.bank.accounts = bank?.accounts?.filter(account => account.counted);
  const summary = bank?.summary;
  const refs = uniqueRefs(model.bank.months.flatMap(month => month.file_ids.map(id => ({ file_id: id, file_name: null, accepted: month.accepted }))));
  const currency = metricCurrency((summary as typeof summary & { currency?: string | null })?.currency ?? (bank as typeof bank & { currency?: string | null })?.currency);
  const provisional = !summary?.months || summary.accepted_months < summary.months || (summary.gaps?.length ?? 0) > 0;
  const detail = `${summary?.months ?? 0} statement months · ${summary?.accepted_months ?? 0} accepted. Deposits can include transfers and financing; bank net is not EBITDA.${currency ? "" : " Currency unconfirmed."}`;
  const options = { currency, sourceRefs: refs, period: [summary?.first_month, summary?.last_month].filter(Boolean).join(" – ") || null, detail,
    ...(provisional ? { status: "provisional" as const } : {}) };
  model.metrics.monthlyDeposits = metric("Average monthly deposits", summary?.avg_deposits, options);
  model.metrics.monthlyWithdrawals = metric("Average monthly withdrawals", summary?.avg_withdrawals, options);
  model.metrics.monthlyNet = metric("Average monthly bank net", summary?.avg_net, options);
  if ((finite(summary?.avg_net) ?? 0) < 0) model.risks.push(observation("bank-outflow", "Bank withdrawals exceed deposits", `${metricAmountLabel(summary?.avg_net, currency, 0)} average monthly bank net across ${summary?.months ?? 0} statement months. Review transfers, financing and recurring obligations before treating this as operating loss.`, refs));
  else if (finite(summary?.avg_net) != null && !provisional) model.strengths.push(observation("bank-inflow", "Accepted statements show nonnegative average net movement", `${metricAmountLabel(summary?.avg_net, currency, 0)} average monthly bank net. This is cash movement, not revenue or EBITDA.`, refs));
  if ((summary?.accepted_months ?? 0) >= (summary?.required_months || 1) && !(summary?.gaps?.length)) model.strengths.push(observation("bank-coverage", "Required statement coverage is accepted", `${summary.accepted_months} accepted statement months; ${summary.required_months} required. Period: ${options.period}.`, refs));
  else if ((summary?.months ?? 0) > 0) model.clarifications.push(observation("bank-coverage-gap", "Confirm statement coverage", `${summary?.accepted_months ?? 0} accepted of ${summary?.required_months ?? 0} required months.${summary?.gaps?.length ? ` Gaps: ${summary.gaps.join(", ")}.` : " Review unaccepted or missing statements."}`, refs));
  if (finite(summary?.deposit_trend_pct) != null && summary.months > 1) {
    const pct = summary.deposit_trend_pct!;
    const row = observation("bank-deposit-trend", `Statement deposits ${pct < 0 ? "decreased" : pct > 0 ? "increased" : "were unchanged"}`, `${Math.abs(pct).toFixed(1)}% source-calculated deposit change across the available statement series. Transfers and financing may affect deposits; this is not a revenue growth measure.`, refs);
    (pct < 0 ? model.risks : provisional ? model.clarifications : model.strengths).push(row);
  }
  if ((summary?.nsf_total ?? 0) > 0 || (summary?.negative_days_total ?? 0) > 0) model.risks.push(observation("bank-risk", "Statements show balance or returned-payment pressure",
    `${summary?.nsf_total ?? 0} NSF items; ${summary?.negative_days_total ?? 0} negative account-days. Review the source statements.`, refs));
}

function populateCandidates(model: FinancialIntelligence, cockpit: FinancialCockpit, refs: MetricSourceRef[], currency: string | null, evaluation?: OperatingEvaluation | null) {
  const seen = new Set<string>();
  const add = (key: string, title: string, amount: unknown, included: boolean, sourceRefs: MetricSourceRef[], detail: string, includedIn: "baseline" | "saved_plan" = "baseline") => {
    const value = positiveAmount(amount);
    if (value == null || value === 0 || !sourceRefs.some(ref => ref.file_id || ref.version_id) || seen.has(key)) return;
    seen.add(key);
    model.addbacks.push({ ...observation(key, title, detail, sourceRefs, planAction), amount: value, currency,
      status: included ? "already_included" : "review_only", includedIn: included ? includedIn : null,
      disclaimer: included ? includedIn === "saved_plan" ? "Already modeled in the reviewed saved plan, separate from historical source earnings; do not count it again." : "Already in the selected earnings basis; do not add it again."
        : "Candidate for staff review only. Evidence and baseline treatment must be confirmed; no adjustment has been applied." });
  };
  const figures = cockpit.baseline?.figures;
  if (!cockpit.baseline?.unavailable && figures) {
    // These are the selected baseline's own bridge components, not additional earning opportunities.
    add("depreciation", "Depreciation and amortization", figures.depreciation_amortization, true, refs, "Shown in the selected source's EBITDA bridge.");
    add("interest", "Source interest", figures.interest, true, refs, "Source financing costs are part of the saved earnings calculation; refinancing relief is not an extra EBITDA add-back.");
  }
  for (const calculation of cockpit.metric_review?.calculations ?? []) {
    if (!calculation.selected || !calculation.recipe || calculation.recipe.stale) continue;
    for (const component of calculation.recipe.components) {
      const key = /depreciation|amortization/i.test(component.input_key) ? "depreciation" : /interest/i.test(component.input_key) ? "interest" : null;
      if (key) add(key, component.label, component.value, component.included, component.source_refs ?? calculation.source_refs,
        component.included ? "This component is already included in the selected calculation." : "The selected calculation excludes this source component; confirm its treatment before considering an adjustment.");
    }
  }
  for (const action of evaluation?.actions ?? []) {
    if (!/one.?time|add.?back|depreciation|interest/i.test(action.kind) || ["rejected", "excluded"].includes(action.review_state)) continue;
    const key = /depreciation/i.test(action.kind) ? "depreciation" : /interest/i.test(action.kind) ? "interest" : `plan:${action.id}`;
    add(key, action.label, action.net_annual_impact, action.included_in_approved_projection,
      action.source_file_ids.map(id => ({ file_id: id, file_name: null })), "Existing saved-plan proposal. Confirm one-time nature, supporting evidence and whether the expense is already in the baseline.", "saved_plan");
  }
}

function populateForms(model: FinancialIntelligence, cockpit: FinancialCockpit | null | undefined, options: FinancialIntelligenceOptions) {
  const add = (id: SheetKind, label: string, exists: boolean, reviewed: boolean, detail: string) => {
    // No headline is not proof that an unpublished form does not exist. Open the
    // saved workspace first rather than creating another client request.
    const presences = formPresences(cockpit, id);
    const existing = presences?.find(row => row.has_saved_draft || row.has_published_version || row.state && row.state !== "not_started");
    const state = options.pending && !cockpit ? "pending" : existing?.state || (exists && reviewed ? "available" : !exists && presences ? "not_started" : "needs_review");
    model.forms.push({ id, label, state, exists: Boolean(exists || existing), detail: existing ? `Existing ${state.replaceAll("_", " ")} on file. ${detail}` : detail,
      action: formsAction(id), requestKind: id, canRequest: state === "not_started" });
  };
  add("debt_schedule", "Debt schedule", Boolean(cockpit?.debt?.rows?.length || cockpit?.debt?.schedule?.voided || cockpit?.debt?.service?.declared_none), model.debt.complete, "Open the existing form to enter or reconcile current obligations; an uploaded PDF is optional.");
  add("p_and_l", "Profit and loss", Boolean(cockpit?.profit_and_loss || cockpit?.baseline?.source?.kind === "profit_and_loss"), cockpit?.profit_and_loss?.accepted === true, "Enter financial results in the existing form or review the saved source.");
  add("balance_sheet", "Balance sheet", Boolean(cockpit?.balance_sheet), cockpit?.balance_sheet?.accepted === true, "Enter the current assets and liabilities or review the saved form.");
  for (const [kind, label] of [["pfs", "Personal financial statement"], ["real_estate_schedule", "Real estate schedule"]] as const) {
    if (formPresences(cockpit, kind) !== undefined || options.readiness?.requirements.some(row => evidenceRequirementIdentity(row.label) === evidenceRequirementIdentity(label))) {
      add(kind, label, false, false, "Open existing owner or property forms. One saved receipt does not establish completion for every owner or property.");
      if (kind === "pfs") {
        const form = model.forms.at(-1)!;
        form.canRequest = false;
        form.detail = "Open the existing personal financial statement and use its owner-specific request or share action. A room-wide request cannot safely choose the private owner form.";
      }
    }
  }
  model.forms.push({ id: "operating_plan", label: "Operating expenses and earnings plan", state: model.plan.state, exists: model.plan.exists,
    detail: model.plan.exists ? model.plan.state === "working_draft" ? "A saved draft is already on file. Continue it and review the source; do not request another copy." : "An earnings plan is already on file. Open it to review or update the saved version."
      : "Start or check the existing earnings plan form; a PDF is not required to begin.", action: planAction, requestKind: "operating_plan", canRequest: model.plan.state === "not_started" && !options.pending });
}

function populateEvidenceClarifications(model: FinancialIntelligence, cockpit: FinancialCockpit) {
  type EvidenceFile = { file_id: string; file_name?: string | null; content_hash?: string | null; analysis_id?: string | null; eligible_for_guidance?: boolean };
  type ExpenseCandidate = { key: string; category?: string; label?: string; current_amount?: number | null; cadence?: string; source_file_ids?: string[]; source_note?: string; warning?: string };
  const evidence = (cockpit as FinancialCockpit & { operating_evidence?: { files?: EvidenceFile[]; expense_candidates?: ExpenseCandidate[] } }).operating_evidence;
  const inventory = new Map((evidence?.files ?? []).filter(file => file.eligible_for_guidance).map(file => [file.file_id, file]));
  const seen = new Set<string>();
  for (const candidate of evidence?.expense_candidates ?? []) {
    const category = candidate.category ?? "";
    // Ordinary payroll/rent/processing fees are not add-backs. Only existing,
    // explicitly identified unusual or owner-related activity warrants this ask.
    if (!/one.?time|non.?recurr|owner|related.?party/i.test(`${category} ${candidate.label ?? ""}`)) continue;
    const sourceRefs: MetricSourceRef[] = (candidate.source_file_ids ?? []).flatMap(id => {
      const file = inventory.get(id);
      return file ? [{ file_id: id, file_name: file.file_name ?? null, content_hash: file.content_hash, analysis_id: file.analysis_id }] : [];
    });
    if (!sourceRefs.length) continue;
    const key = `${category}:${candidate.label}:${sourceRefs.map(ref => ref.file_id).sort().join(":")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    model.clarifications.push(observation(`expense:${candidate.key}`, `Clarify ${candidate.label || "unusual source activity"}`,
      [candidate.source_note, candidate.warning, "Confirm business purpose, recurring versus one-time treatment, and whether this is already in the earnings baseline. No add-back has been applied."].filter(Boolean).join(" "), sourceRefs, planAction));
  }
}
