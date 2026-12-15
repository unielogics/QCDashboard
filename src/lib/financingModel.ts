import { coverageCurrencyComparable } from "./coverageReview";
import { isExcludedDscrAddBack } from "./cockpitSimulation";
import { currentMetrics } from "./financialsOverview";
import { money, multiple, type FinancialCockpit, type FinancialPlanWrite } from "./financialCockpit";
import type { FinancingLoan, FinancingPlan, FinancingRecord } from "./financingPlan";
import type { FinancingProjection } from "./financingProjection";
import type { PublicFundingProgram, FundingProgramCommercialTerms } from "./fundingPrograms";
import { addLoanMonths } from "./loanDates";
import { recordedLoanCadence } from "./loanTermsSync";
import type { OperatingEvaluation } from "./operatingPlan";

export type ProgramOption = { key: string; name: string; terms?: FundingProgramCommercialTerms | null };
export const letter = (index: number) => String.fromCharCode(65 + index);
export function loanName(plan: FinancingPlan, loan: FinancingLoan) {
  return letter(plan.loans.findIndex(item => item.id === loan.id)) + " · " + (loan.name.trim() || "Untitled loan");
}

type FilingSettings = FinancingRecord["new_loan_ucc_by_program"];

export function newLoanUcc(settings: FilingSettings, key: string | null): boolean | null {
  const value = key ? settings?.[key] : null;
  return typeof value === "boolean" ? value : null;
}

export function newLoanUccLabel(value: boolean | null) {
  return value === null ? "UCC filing not set" : value ? "New UCC planned" : "No new UCC planned";
}

export function plannedUccCount(loans: FinancingLoan[], settings: FilingSettings, decisions: FinancingRecord["decisions"]) {
  let planned = 0, unset = 0, active = 0;
  for (const loan of loans) {
    const decision = decisions[loan.id];
    if (!loan.included || decision?.closing === "lost" ||
        (decision && [decision.desk, decision.lender, decision.client].includes("declined"))) continue;
    active++;
    const value = newLoanUcc(settings, loan.program_key);
    if (value === null) unset++;
    else if (value) planned++;
  }
  return { planned, unset, active };
}

// The active catalog carries Settings' readiness for the published versions.
// File recommendations and old selections are not evidence that a program is still available.
export function publishedFinancingPrograms(catalog: PublicFundingProgram[]) {
  const programs = new Map<string, ProgramOption>();
  for (const item of catalog) {
    const terms = item.commercial_terms;
    const ready = item.blueprint_readiness;
    if (ready?.status !== "ready" || !ready.criteria_version || !ready.terms_version ||
        terms?.status !== "published" || ready.terms_version !== terms.version ||
        !["screening", "payment", "capacity", "future_planning"].every(key => ready.capabilities?.[key] === true)) continue;
    const rates = pricedRate(terms);
    if (rates?.minimum_pricing == null || rates.maximum_pricing == null) continue;
    programs.set(item.program_key, { key: item.program_key, name: item.name, terms });
  }
  return [...programs.values()];
}

function pricedRate(t?: FundingProgramCommercialTerms | null) {
  if (t?.pricing_basis !== "interest_rate") return null;
  const config = t.analysis_config;
  if (config?.pricing_mode !== "indexed") return t;
  const { index_rate_pct: index, minimum_margin_pct: min, maximum_margin_pct: max } = config;
  return index == null || min == null || max == null ? null : {
    minimum_pricing: Number((index + min).toFixed(6)),
    maximum_pricing: Number((index + max).toFixed(6)),
  };
}

export function newFinancingLoan(request: number | null, program?: ProgramOption): FinancingLoan {
  const terms = program?.terms;
  const term = Math.min(480, terms?.maximum_term_months ?? Math.max(36, terms?.minimum_term_months ?? 0));
  return {
    id: crypto.randomUUID(), name: program?.name.slice(0, 100) || "Private loan", funder: "", program_key: program?.key ?? null,
    included: false, amount_mode: "typed", amount: request ?? 0, funds: 0, fee_pct: 0, closing_costs: 0, reserve_pct: 0, fee_basis: "loan",
    rate_pct: pricedRate(terms)?.minimum_pricing ?? 0, term_months: term, io_months: 0, extra_monthly: 0,
    structure: term < 36 && terms?.analysis_config?.amortization !== "level_payment" ? "simple_interest" : "amortizing", frequency: "monthly", start_month: 1, takeout_id: null,
    stackable: false, linked_ids: [], debt_ids: [], collateral: [],
  };
}

// The first visit can seed a standard loan. Retain nonstandard repayment schedules
// exclusively in the original editor rather than silently changing their cash flows.
export function importFilePlan(cockpit: FinancialCockpit): FinancingPlan {
  const r = cockpit.plan?.record;
  if (!r) return { loans: [], basis: "documented", funding_date: null, income_override: null, override_note: "", add_backs: [] };
  const p = cockpit.proposed_terms;
  const useRecord = r.new_loan_amount != null;
  const candidate = useRecord ? null : p?.active_proposal !== false && p?.source !== "recorded_reference" ? p : null;
  const amount = useRecord ? r.new_loan_amount : candidate?.amount;
  const rate = useRecord ? r.new_loan_rate_pct : candidate?.rate_pct;
  const term = useRecord ? r.new_loan_term_months : candidate?.term_months;
  const cadence = (useRecord ? recordedLoanCadence(r, cockpit.plan.terms_link?.recorded) : candidate?.payments_per_year) ?? 12;
  const config = useRecord ? r.new_loan_repayment_config : candidate?.repayment_config;
  const structure = useRecord ? r.new_loan_structure : candidate?.structure;
  const io = useRecord ? r.new_loan_interest_only : candidate?.interest_only;
  const loans: FinancingLoan[] = [];
  const ioMonths = (useRecord ? r.new_loan_interest_only_months : candidate?.interest_only_months) ?? 0;
  if (amount && rate != null && term && term <= 480 && !config?.balloons?.length && (!config?.amortization_months || config.amortization_months === term - ioMonths)
    && r.new_loan_maturity_mode !== "manual" && r.new_payment_source !== "manual" && !p?.payment_note
    && [12, 51.96, 252].includes(cadence)) {
    loans.push({
      ...newFinancingLoan(amount), name: (p?.program_name || p?.label || "File terms").slice(0, 100), program_key: p?.program_key ?? null,
      rate_pct: rate, term_months: term, included: true, frequency: cadence === 252 ? "daily" : cadence === 12 ? "monthly" : "weekly",
      structure: io || structure === "interest_only" ? "interest_only" : structure === "amortizing" || structure === "simple_interest" ? structure : term < 36 ? "simple_interest" : "amortizing",
      io_months: ioMonths, debt_ids: [...(r.retire ?? [])],
    });
  }
  return {
    loans, basis: "documented", funding_date: r.new_loan_expected_funding_date ?? null,
    income_override: r.overrides?.income_annual ?? null, override_note: r.overrides?.income_note ?? "",
    add_backs: (r.add_backs ?? []).filter(row => !isExcludedDscrAddBack(row.kind)).map(row => ({ label: row.label || row.kind.replaceAll("_", " "), amount: Math.round(row.amount_monthly * 1200) / 100 })),
  };
}

export function financingInputs(cockpit: FinancialCockpit, evaluation: OperatingEvaluation | null | undefined, plan: FinancingPlan) {
  const current = currentMetrics(cockpit);
  const debt = cockpit.debt?.service;
  const headline = cockpit.dscr?.headline;
  const currencies = [debt?.currency, cockpit.baseline?.debt_service?.currency, headline?.denominator_currency].filter(Boolean);
  const sourceConflict = debt?.identity_association_conflict || debt?.declaration_conflict ||
    ["conflicting_accepted_schedule", "unconfirmed_accepted_schedule"].includes(debt?.currency_basis ?? "");
  const usd = !sourceConflict && currencies.every(code => code === "USD");
  const baseline = usd ? debt?.monthly ?? cockpit.baseline?.debt_service?.current_monthly ??
    (current.debt_service != null ? current.debt_service / 12 : cockpit.dscr?.no_debt ? 0 : null) : null;
  const incomeCurrency = cockpit.baseline?.source?.currency ?? cockpit.ebitda?.headline?.currency ?? headline?.numerator_currency;
  const candidate = headline ?? cockpit.dscr?.candidates?.find(row => row.numerator != null && Number.isFinite(row.numerator));
  const review = candidate && cockpit.metric_review?.calculations?.find(row => row.key === "dscr." + candidate.key);
  const comparable = usd && (!incomeCurrency || incomeCurrency === "USD") && candidate?.currency_status !== "mismatch" &&
    review?.currency_comparable !== false && review?.currency_status !== "mismatch" && candidate?.currency_comparable !== false &&
    ((cockpit.dscr && coverageCurrencyComparable(cockpit)) ||
      (currencies.length > 0 && incomeCurrency === "USD"));
  const sourceEbitda = comparable ? current.ebitda ?? null : null;
  const documented = usd ? plan.income_override ?? sourceEbitda : null;
  const adjustments = plan.add_backs.reduce((total, item) => total + item.amount, 0);
  const adjusted = (value: number | null | undefined) => value == null ? null : value + adjustments;
  function projected(key: "proposed" | "approved") {
    if (!usd || evaluation?.baseline?.currency && evaluation.baseline.currency !== "USD") return null;
    const impact = evaluation?.totals?.[key];
    if (plan.income_override != null) return impact?.complete && impact.annual_impact != null ? adjusted(plan.income_override + impact.annual_impact) : null;
    if (!comparable || impact?.complete === false) return null;
    return adjusted(evaluation?.comparison?.[key]?.earnings ?? evaluation?.projection?.[key]?.earnings);
  }
  const earnings = { documented: adjusted(documented), working: projected("proposed"), reviewed: projected("approved") };
  return { baseline, documented, sourceEbitda, earnings, annual: earnings[plan.basis], usd };
}

export function updateFinancingLoan(plan: FinancingPlan, id: string, patch: Partial<FinancingLoan>): FinancingPlan {
  const current = plan.loans.find(row => row.id === id)!;
  const next = { ...current, ...patch };
  if (!next.stackable) next.linked_ids = [];
  return { ...plan, loans: plan.loans.map(row => {
    if (row.id === id) return next;
    if (next.linked_ids.includes(row.id) && !row.linked_ids.includes(id)) return { ...row, linked_ids: [...row.linked_ids, id] };
    if (!next.linked_ids.includes(row.id) && row.linked_ids.includes(id)) return { ...row, linked_ids: row.linked_ids.filter(key => key !== id) };
    return row;
  }) };
}

export function removeFinancingLoan(plan: FinancingPlan, id: string) {
  return { ...plan, loans: plan.loans.filter(row => row.id !== id).map(row => ({
    ...row, linked_ids: row.linked_ids.filter(key => key !== id), takeout_id: row.takeout_id === id ? null : row.takeout_id,
  })) };
}

export function checkProgram(loan: FinancingLoan, projection: FinancingProjection, program?: ProgramOption) {
  const t = program?.terms;
  const checks: { label: string; met: boolean | null }[] = [];
  const range = (name: string, value: number | null, min: number | null | undefined, max: number | null | undefined, format: (v:number) => string) => {
    if (min == null && max == null) return;
    const text = [min != null && "min " + format(min), max != null && "max " + format(max)].filter(Boolean).join(", ");
    checks.push({ label: name + " · " + text, met: value == null ? null : (min == null || value >= min) && (max == null || value <= max) });
  };
  range("Loan amount", projection.loans[loan.id].amount, t?.minimum_amount, t?.maximum_amount, v => money(v));
  range("Term", loan.term_months, t?.minimum_term_months, t?.maximum_term_months, v => v + " mo");
  range("Rate", loan.rate_pct, pricedRate(t)?.minimum_pricing, pricedRate(t)?.maximum_pricing, v => v + "%");
  const phase = projection.phases.findLast(row => row.start <= loan.start_month);
  range("Plan coverage at funding", loan.included ? phase?.coverage ?? null : null, t?.analysis_config?.minimum_dscr, null, multiple);
  const summary = checks.length ? checks.filter(row => row.met).length + " of " + checks.length + " met" : loan.program_key ? "Review criteria" : "Private terms";
  return { checks, summary };
}

export function fundingDate(plan: FinancingPlan, loan: FinancingLoan) {
  const start = plan.funding_date ?? "";
  return loan.start_month === 1 ? start : addLoanMonths(start, loan.start_month - 1);
}

export function underwritingDraft(plan: FinancingPlan, loan: FinancingLoan, amount: number): Partial<FinancialPlanWrite> {
  const date = fundingDate(plan, loan);
  return {
    retire: [...loan.debt_ids], terms_ref: null, new_payment_source: "manual_terms", new_payment_monthly: null,
    new_loan_amount: amount, new_loan_rate_pct: loan.rate_pct, new_loan_term_months: loan.term_months,
    new_loan_structure: loan.structure, new_loan_interest_only: loan.structure === "interest_only", new_loan_interest_only_months: loan.io_months,
    new_loan_payments_per_year: { daily: 252, weekly: 51.96, monthly: 12 }[loan.frequency], new_loan_repayment_config: null,
    new_loan_expected_funding_date: date || null, new_loan_maturity_date: addLoanMonths(date, loan.term_months) || null, new_loan_maturity_mode: "automatic",
  };
}
