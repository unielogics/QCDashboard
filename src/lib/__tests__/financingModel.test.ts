import { initialDecision } from "../loanApprovals";
import { describe, expect, it } from "vitest";
import type { ProposedTerms } from "../financialCockpit";
import {
  checkProgram, financingInputs, fundingDate, importFilePlan, loanName, newFinancingLoan,
  newLoanUcc, newLoanUccLabel, plannedUccCount, publishedFinancingPrograms, removeFinancingLoan, underwritingDraft, updateFinancingLoan,
} from "../financingModel";
import type { FinancingPlan } from "../financingPlan";
import { projectFinancing } from "../financingProjection";
import type { FundingProgramCommercialTerms, PublicFundingProgram } from "../fundingPrograms";
import { bareCockpit, emptyCockpit, harborCockpit, harborPlanSummary } from "./fixtures/financialsOverviewFixture";

const blank = () => importFilePlan(emptyCockpit());
const proposal: ProposedTerms = {
  active_proposal: true, source: "term_sheet", program_key: "term", program_name: "Term loan", label: "Terms v1",
  amount: 80_000, rate_pct: 0, term_months: 24, interest_only: false, interest_only_months: 6,
  structure: "simple_interest", payments_per_year: 51.96, monthly_payment: null,
};

describe("new loan UCC planning", () => {
  const settings = { equipment: true, bridge: false };
  it("counts one new filing per included loan and keeps undecided programs distinct", () => {
    const loan = { ...newFinancingLoan(50000), included: true, program_key: "equipment" };
    expect(plannedUccCount([
      loan,
      { ...loan, id: "second" },
      { ...loan, id: "alternative", included: false },
      { ...loan, id: "no-filing", program_key: "bridge" },
      { ...loan, id: "private", program_key: null },
      { ...loan, id: "retired", program_key: "retired" },
      { ...loan, id: "declined" },
      { ...loan, id: "lost" },
    ], settings, {
      declined: { ...initialDecision, desk: "declined" },
      lost: { ...initialDecision, closing: "lost" },
    })).toEqual({ planned: 2, unset: 2, active: 5 });
    expect(plannedUccCount([loan], undefined, {})).toEqual({ planned: 0, unset: 1, active: 1 });
    expect(plannedUccCount([loan], { equipment: false }, {})).toEqual({ planned: 0, unset: 0, active: 1 });
  });
  it("shows separate labels for explicit yes, no and absent settings", () => {
    expect(newLoanUccLabel(newLoanUcc(settings, "equipment"))).toBe("New UCC planned");
    expect(newLoanUccLabel(newLoanUcc(settings, "bridge"))).toBe("No new UCC planned");
    expect(newLoanUccLabel(newLoanUcc(settings, "unknown"))).toBe("UCC filing not set");
  });
});

describe("financing plan imports", () => {
  it("opens a partial legacy file without fabricating a new proposal or debt baseline", () => {
    const partial = bareCockpit();
    expect(importFilePlan(partial)).toEqual(blank());
    expect(financingInputs(partial, null, blank())).toMatchObject({ baseline: null, documented: null, annual: null });
  });

  it("imports an active loan and copies assigned obligations independently of the existing record", () => {
    const cockpit = emptyCockpit();
    cockpit.proposed_terms = proposal;
    cockpit.plan.record.retire = ["row:1"];
    const p = importFilePlan(cockpit);
    expect(p.loans).toHaveLength(1);
    expect(p.loans[0]).toMatchObject({
      program_key: "term", name: "Term loan", included: true, amount: 80_000, rate_pct: 0, frequency: "weekly",
      structure: "simple_interest", term_months: 24, io_months: 6, debt_ids: ["row:1"],
    });
    p.loans[0].debt_ids.push("row:2");
    expect(cockpit.plan.record.retire).toEqual(["row:1"]);
  });

  it("leaves inactive references and nonstandard schedules in the original editor", () => {
    const cockpit = emptyCockpit();
    const alternatives: Partial<ProposedTerms>[] = [
      { active_proposal: false }, { source: "recorded_reference" }, { payment_note: "Lender-stated payment" },
      { rate_pct: null }, { payments_per_year: 25.98 }, { term_months: 600 },
      { repayment_config: { amortization_months: 60 } },
      { repayment_config: { amortization_months: 24 } }, // Six IO months leave only 18 for principal.
      { repayment_config: { balloons: [{ id: "event", month: 12, type: "amount", value: 1_000 }] } },
    ];
    for (const patch of alternatives) {
      cockpit.proposed_terms = { ...proposal, ...patch };
      expect(importFilePlan(cockpit).loans, JSON.stringify(patch)).toEqual([]);
    }
  });

  it("does not silently replace a manual maturity or payment override", () => {
    const cockpit = harborCockpit();
    cockpit.plan.record.new_loan_maturity_mode = "manual";
    expect(importFilePlan(cockpit).loans).toEqual([]);
    cockpit.plan.record.new_loan_maturity_mode = "automatic";
    cockpit.plan.record.new_payment_source = "manual";
    expect(importFilePlan(cockpit).loans).toEqual([]);
  });

  it("uses the exact adopted version for a legacy cadence and honors the interest-only flag", () => {
    const cockpit = emptyCockpit();
    const ref = { kind: "client_terms", id: "terms", version: 3, label: "Client terms v3" };
    cockpit.plan.record = {
      ...cockpit.plan.record, new_payment_source: "recorded_terms", terms_ref: ref,
      new_loan_amount: 100_000, new_loan_rate_pct: 9, new_loan_term_months: 36,
      new_loan_interest_only: true, new_loan_structure: "amortizing",
    };
    cockpit.plan.terms_link = {
      state: "mirrored", adopted_from: ref, plan_loan: null, differences: [], summary: "",
      recorded: { ...ref, amount: 100_000, rate_pct: 9, term_months: 36, interest_only: true, payments_per_year: 252,
        payment_monthly: null, treatment: "additive", retained_annual_debt_service: null },
    };
    expect(importFilePlan(cockpit).loans[0]).toMatchObject({ frequency: "daily", structure: "interest_only" });
    cockpit.plan.terms_link.recorded!.version = 4;
    expect(importFilePlan(cockpit).loans[0]?.frequency).not.toBe("daily");
  });

  it("annualizes eligible adjustments and leaves interest and depreciation out of EBITDA", () => {
    const cockpit = emptyCockpit();
    cockpit.plan.record.add_backs = [
      { kind: "one_time_expense", label: "Repair", amount_monthly: 100.01 },
      { kind: "interest_refinanced", amount_monthly: 1_000 }, { kind: "depreciation", amount_monthly: 500 },
    ];
    cockpit.plan.record.overrides = { income_annual: 120_000, income_note: "Annual statement", debt_service_monthly: null, debt_service_note: null };
    expect(importFilePlan(cockpit)).toMatchObject({
      add_backs: [{ label: "Repair", amount: 1_200.12 }], income_override: 120_000, override_note: "Annual statement",
    });
  });
});

describe("financing coverage inputs", () => {
  it("uses the USD baseline, keeps a documented loss signed and applies add-backs once per basis", () => {
    const cockpit = harborCockpit();
    const evaluation = harborPlanSummary().evaluation!;
    const p: FinancingPlan = { ...blank(), add_backs: [{ label: "One-time repair", amount: 500 }], basis: "working" };
    const values = financingInputs(cockpit, evaluation, p);
    expect(values).toMatchObject({
      baseline: 64_800, documented: -22_377, annual: 183_396.64,
      earnings: { documented: -21_877, working: 183_396.64, reviewed: -21_877 },
    });
    evaluation.totals.proposed.complete = false;
    expect(financingInputs(cockpit, evaluation, p).annual).toBeNull();
    expect(financingInputs(cockpit, evaluation, { ...p, basis: "reviewed" }).annual).toBe(-21_877);
  });

  it("uses only complete annual operating impacts on top of an override", () => {
    const cockpit = harborCockpit();
    const evaluation = harborPlanSummary().evaluation!;
    const p: FinancingPlan = { ...blank(), basis: "working", income_override: 0, override_note: "Break even" };
    expect(financingInputs(cockpit, evaluation, p).sourceEbitda).toBe(-22_377);
    expect(financingInputs(cockpit, evaluation, p).earnings).toEqual({ documented: 0, working: 205_273.64, reviewed: 0 });
    evaluation.totals.proposed.complete = false;
    expect(financingInputs(cockpit, evaluation, p).annual).toBeNull();
    evaluation.baseline.currency = "CAD";
    expect(financingInputs(cockpit, evaluation, { ...p, basis: "reviewed" }).annual).toBeNull();
  });

  it("does not model USD coverage or debt service against a foreign debt schedule", () => {
    const cockpit = harborCockpit();
    cockpit.debt.service.currency = "CAD";
    const p = { ...blank(), income_override: 100_000, override_note: "Reviewed" };
    expect(financingInputs(cockpit, harborPlanSummary().evaluation, p)).toMatchObject({
      usd: false, baseline: null, annual: null, earnings: { working: null, reviewed: null },
    });
    cockpit.debt.service.currency = "USD";
    cockpit.debt.service.identity_association_conflict = true;
    expect(financingInputs(cockpit, null, p)).toMatchObject({ usd: false, baseline: null, annual: null });
  });

  it("respects a conflict between the current USD debt schedule and earnings currency", () => {
    const cockpit = harborCockpit();
    cockpit.baseline!.source.currency = "CAD";
    expect(financingInputs(cockpit, harborPlanSummary().evaluation, blank())).toMatchObject({
      baseline: 64_800, documented: null, annual: null, earnings: { reviewed: null, working: null },
    });
    cockpit.baseline!.source.currency = "USD";
    cockpit.dscr.headline!.currency_comparable = false;
    expect(financingInputs(cockpit, null, blank()).documented).toBeNull();
  });

  it("blocks inconsistent declarations and an explicit review mismatch even when the source reports USD", () => {
    const cockpit = harborCockpit();
    cockpit.debt.service.declaration_conflict = true;
    expect(financingInputs(cockpit, null, blank())).toMatchObject({ baseline: null, annual: null });
    cockpit.debt.service.declaration_conflict = false;
    cockpit.dscr.headline!.currency_comparable = true;
    cockpit.metric_review = {
      revision: 1, source_stamp: "test", inputs: [], history: [], stale_corrections: [],
      calculations: [{ key: "dscr.tax_return", label: "DSCR", formula: "", source_refs: [], notes: [], period: null,
        annualization_factor: null, input_keys: [], missing_inputs: [], value: null, currency_comparable: false }],
    };
    expect(financingInputs(cockpit, harborPlanSummary().evaluation, blank())).toMatchObject({
      baseline: 64800, annual: null, earnings: { reviewed: null, working: null },
    });
  });

  it("keeps unknown service unavailable until a no-debt declaration", () => {
    const cockpit = emptyCockpit();
    cockpit.debt.service.currency = "USD";
    expect(financingInputs(cockpit, null, blank()).baseline).toBeNull();
    cockpit.dscr.no_debt = true;
    cockpit.debt.service.declared_none = true;
    expect(financingInputs(cockpit, null, blank()).baseline).toBe(0);
  });
});

const published: FundingProgramCommercialTerms = {
  id: "published", version: 2, status: "published", pricing_basis: "interest_rate",
  minimum_amount: 50_000, maximum_amount: 350_000, minimum_term_months: 12, maximum_term_months: 24,
  minimum_pricing: 9.5, maximum_pricing: 12, analysis_config: { minimum_dscr: 1.25 },
  qc_fee_cap_percent: null, qc_fee_default_percent: null, disclosures: [], source_reference: null,
  effective_date: null, published_at: null,
};
const catalogItem = (key: string, terms: FundingProgramCommercialTerms): PublicFundingProgram => ({
  program_key: key, public_slug: key, name: key, short_description: null, display_order: 0,
  verticals: ["main_street"], commercial_terms: terms,
  blueprint_readiness: {
    status: "ready", criteria_version: 1, terms_version: terms.version, issues: [],
    capabilities: { screening: true, payment: true, capacity: true, future_planning: true },
  },
});

describe("financing program choices and per-loan edits", () => {
  it("offers only ready programs with active published criteria and matching live terms", () => {
    const term = catalogItem("term", published);
    const live = term.blueprint_readiness!;
    const rejected: PublicFundingProgram[] = [
      catalogItem("draft", { ...published, status: "draft" }),
      catalogItem("retired", { ...published, status: "retired" }),
      catalogItem("unpriced", { ...published, pricing_basis: "file_specific" }),
      { ...term, commercial_terms: null },
      { ...term, blueprint_readiness: null },
      { ...term, blueprint_readiness: { ...live, criteria_version: null } },
      { ...term, blueprint_readiness: { ...live, terms_version: 1 } },
      { ...term, blueprint_readiness: { ...live, capabilities: { ...live.capabilities, payment: false } } },
      ...(["blocked", "partial", "not_applicable"] as const).map(status => ({ ...term, blueprint_readiness: { ...live, status } })),
    ];
    expect(publishedFinancingPrograms(rejected)).toEqual([]);
    const options = publishedFinancingPrograms([
      term, ...rejected, term,
    ]);
    expect(options.map(option => option.key)).toEqual(["term"]);
    expect(newFinancingLoan(90_000, options.find(o => o.key === "term"))).toMatchObject({
      amount: 90_000, term_months: 24, rate_pct: 9.5, program_key: "term", included: false,
    });
    const factor = { name: "Advance", key: "advance", terms: { ...published, pricing_basis: "factor_rate" as const, minimum_pricing: 1.3 } };
    expect(newFinancingLoan(90_000, factor).rate_pct).not.toBe(1.3);
    const level = { ...published, analysis_config: { amortization: "level_payment" as const } };
    expect(newFinancingLoan(90_000, { key: "level", name: "Level", terms: level }).structure).toBe("amortizing");
  });

  it("uses the published index plus margins both for the draft and the program check", () => {
    const indexed = catalogItem("indexed", { ...published, minimum_pricing: null, maximum_pricing: null,
      analysis_config: { pricing_mode: "indexed", index_rate_pct: 5.65, minimum_margin_pct: 2.1, maximum_margin_pct: 4.35 } });
    const [option] = publishedFinancingPrograms([indexed]);
    const loan = newFinancingLoan(75_000, option);
    expect(loan.rate_pct).toBe(7.75);
    const projection = projectFinancing({ ...blank(), loans: [loan] }, [], 1000, 75_000, 75_000);
    expect(checkProgram({ ...loan, rate_pct: 10.01 }, projection, option).checks.at(-1)).toEqual({
      label: "Rate · min 7.75%, max 10%", met: false,
    });
  });

  it("checks coverage at the selected loan's start, leaving outside-plan coverage unresolved", () => {
    const option = { key: "term", name: "Term", terms: published };
    const loan = { ...newFinancingLoan(400_000, option), start_month: 7, included: true };
    const p = { ...blank(), loans: [loan] };
    const projection = projectFinancing(p, [], 5_000, 90_000, 90_000);
    expect(projection.today.coverage).toBe(1.5);
    expect(checkProgram(loan, projection, option).checks.map(row => row.met)).toEqual([false, true, true, false]);
    expect(checkProgram({ ...loan, included: false }, projection, option).checks.at(-1)?.met).toBeNull();
  });

  it("links both stackable loans, preserves other alternatives and removes stale references", () => {
    const a = { ...newFinancingLoan(100_000), stackable: true };
    const b = { ...newFinancingLoan(80_000), stackable: true };
    const c = { ...newFinancingLoan(200_000), start_month: 7, takeout_id: a.id };
    const p = { ...blank(), loans: [a, b, c] };
    const joined = updateFinancingLoan(p, a.id, { linked_ids: [b.id] });
    expect(joined.loans[1].linked_ids).toEqual([a.id]);
    expect(joined.loans[2]).toEqual(c);
    expect(p.loans[1].linked_ids).toEqual([]);
    const unlinked = updateFinancingLoan(joined, b.id, { stackable: false });
    expect(unlinked.loans.every(row => !row.linked_ids.length)).toBe(true);
    const remaining = removeFinancingLoan(joined, a.id);
    expect(remaining.loans[0].linked_ids).toEqual([]);
    expect(remaining.loans[1].takeout_id).toBeNull();
    expect(loanName(remaining, b)).toBe("A · Private loan");
  });

  it("copies standalone terms and payoff IDs without replacing unrelated underwriting edits", () => {
    const loan = { ...newFinancingLoan(80_000), start_month: 2, included: true, debt_ids: ["d"],
      structure: "interest_only" as const, rate_pct: 8, term_months: 12, frequency: "weekly" as const };
    const p = { ...blank(), loans: [loan], funding_date: "2028-01-31" };
    const patch = underwritingDraft(p, loan, 85_000);
    expect(fundingDate(p, loan)).toBe("2028-02-29");
    expect(patch).toMatchObject({
      retire: ["d"], terms_ref: null, new_payment_source: "manual_terms", new_payment_monthly: null,
      new_loan_amount: 85_000, new_loan_rate_pct: 8, new_loan_term_months: 12, new_loan_interest_only: true,
      new_loan_structure: "interest_only", new_loan_payments_per_year: 51.96, new_loan_repayment_config: null,
      new_loan_expected_funding_date: "2028-02-29", new_loan_maturity_date: "2029-02-28", new_loan_maturity_mode: "automatic",
    });
    expect(patch.retire).not.toBe(loan.debt_ids);
    for (const key of ["overrides", "note", "add_backs", "exclude", "expected_updated_at"]) expect(patch).not.toHaveProperty(key);
  });
});
