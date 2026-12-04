import { describe, expect, it } from "vitest";
import { buildFinancialIntelligence } from "@/lib/financialIntelligence";
import type { FinancialCockpit } from "@/lib/financialCockpit";
import type { IntelligenceModel } from "@/lib/intake";
import type { MetricResult } from "@/lib/financialMetrics";
import { harborCockpit, harborPlanSummary } from "./fixtures/financialsOverviewFixture";

const fixture = () => { const cockpit = structuredClone(harborCockpit()); cockpit.debt.service.currency = "USD"; return cockpit; };
const legacy = (extra: Partial<IntelligenceModel> = {}) => ({ dscr: { raw: 8 }, strengths: [], risks: [], missing: [], ...extra } as IntelligenceModel);
const presence = (cockpit: FinancialCockpit, state: string) => {
  cockpit.operating_plan = { available: false, form_presence: { state, has_saved_draft: state === "working_draft", has_published_version: state === "published" } } as FinancialCockpit["operating_plan"];
};

describe("canonical live financial intelligence", () => {
  it("retains only counted account provenance for complete statement balance trends", () => {
    const cockpit = fixture();
    const included = { ...cockpit.bank.accounts[0], key: "counted", counted: true };
    const excluded = { ...included, key: "excluded", counted: false };
    cockpit.bank.accounts = [included, excluded];
    expect(buildFinancialIntelligence(cockpit).bank.accounts).toEqual([included]);
    expect(buildFinancialIntelligence(null).bank).toEqual({ months: [] });
  });

  it("uses current saved numbers instead of the earlier AI snapshot", () => {
    const result = buildFinancialIntelligence(fixture(), { legacy: legacy() });
    expect(result.source).toBe("current");
    expect(result.metrics.dscr.value).toBe(-0.03);
    expect(result.metrics.annualEbitda.value).toBe(-22_377);
    expect(result.metrics.annualNoi.value).toBe(-30_777);
    expect(result.metrics.annualEbitda.sourceRefs[0].file_id).toBe("return-2025");
    expect(result.metrics.plannedDscr.value).toBe(-0.13);
  });
  it("never turns freed cash, deposits or saved plan targets into actual EBITDA", () => {
    const cockpit = fixture();
    cockpit.plan.evaluation.cash_kept = 9_000_000;
    const result = buildFinancialIntelligence(cockpit, { planSummary: harborPlanSummary() });
    expect(result.metrics.annualEbitda.value).toBe(-22_377);
    expect(result.metrics.monthlyNet.value).toBe(-16_500);
    expect(result.metrics.plannedDscr.value).toBe(-0.13);
    expect(result.risks.some(row => row.id === "negative-earnings")).toBe(true);
  });
  it("reads only reviewed plan comparisons for the separate plan DSCR", () => {
    const summary = harborPlanSummary();
    summary.evaluation!.all_actions_reviewed = true;
    summary.evaluation!.comparison!.approved.dscr = 1.1;
    const result = buildFinancialIntelligence(fixture(), { planSummary: summary });
    expect(result.metrics.plannedDscr).toMatchObject({ value: 1.1, label: "Reviewed earnings plan DSCR" });
    expect(result.metrics.dscr.value).toBe(-0.03);
  });
  it("labels tax estimates honestly and keeps annualization visible", () => {
    const cockpit = fixture();
    cockpit.ebitda!.headline = { kind: "tax_estimate", value: 10_000, annualized_value: 20_000, provisional: true, complete: true, source_refs: [] } as unknown as MetricResult;
    expect(buildFinancialIntelligence(cockpit).metrics.annualEbitda).toMatchObject({ label: "Tax-derived annual earnings", status: "provisional" });
    cockpit.ebitda!.headline = null;
    cockpit.baseline!.source.annualized = true;
    expect(buildFinancialIntelligence(cockpit).metrics.annualEbitda.label).toBe("Annualized source EBITDA");
  });
  it("retains negative coverage and blocks a contradictory positive loss ratio", () => {
    const cockpit = fixture();
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBe(-0.03);
    cockpit.dscr.headline!.value = 2;
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBeNull();
  });
  it("does not fabricate ratios on missing, zero or mismatched denominators", () => {
    const cockpit = fixture();
    cockpit.dscr.headline = null;
    cockpit.baseline!.metrics.current.dscr = null;
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBeNull();
    cockpit.dscr.no_debt = true;
    cockpit.baseline!.metrics.current.dscr = 10;
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBeNull();
    cockpit.dscr.no_debt = false;
    cockpit.baseline!.source.currency = "CAD";
    const mismatch = buildFinancialIntelligence(cockpit);
    expect(mismatch.metrics.dscr.value).toBeNull();
    expect(mismatch.metrics.plannedDscr.value).toBeNull();
    expect(mismatch.metrics.annualEbitda.currency).toBe("CAD");
  });
  it("rejects an otherwise positive server ratio when debt service is zero or currency unconfirmed", () => {
    const cockpit = fixture();
    cockpit.dscr.headline!.numerator = 10_000;
    cockpit.dscr.headline!.value = 5;
    cockpit.dscr.headline!.annual_debt_service = 0;
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBeNull();
    cockpit.dscr.headline!.annual_debt_service = 2_000;
    cockpit.debt.service.currency = null;
    expect(buildFinancialIntelligence(cockpit).metrics.dscr.value).toBeNull();
  });
  it("keeps unavailable or stale source values conservative", () => {
    const cockpit = fixture();
    cockpit.baseline!.unavailable = true;
    const missing = buildFinancialIntelligence(cockpit);
    expect(missing.metrics.annualEbitda.value).toBeNull();
    expect(missing.metrics.dscr.value).toBeNull();
    cockpit.baseline!.unavailable = false;
    cockpit.baseline!.source.accepted = false;
    expect(buildFinancialIntelligence(cockpit).metrics.annualEbitda.status).toBe("provisional");
  });
  it("shows complete all-obligation totals independent of the DSCR subset", () => {
    const cockpit = fixture();
    cockpit.debt.rows[0].count_in_dscr = false;
    cockpit.debt.service.monthly = 45_400;
    const result = buildFinancialIntelligence(cockpit);
    expect(result.metrics.monthlyDebt.value).toBe(64_800);
    expect(result.metrics.debtBalance.value).toBe(1_080_200);
    expect(result.debt.rows[0].inDscr).toBe(false);
  });
  it("keeps missing balances separate from complete known payments", () => {
    const cockpit = fixture();
    cockpit.debt.rows[0].balance = null;
    cockpit.debt.rows[0].payoff_amount = 999_999;
    cockpit.debt.rows[0].today = { balance: 1 } as FinancialCockpit["debt"]["rows"][number]["today"];
    const result = buildFinancialIntelligence(cockpit);
    expect(result.metrics.monthlyDebt.value).toBe(64_800);
    expect(result.metrics.debtBalance.value).toBeNull();
    expect(result.debt.complete).toBe(false);
  });
  it("treats real zero as known and empty unknown as missing", () => {
    const cockpit = fixture();
    cockpit.debt.rows = cockpit.debt.rows.map(row => ({ ...row, balance: 0, monthly_payment: 0 }));
    expect(buildFinancialIntelligence(cockpit).metrics.debtBalance.value).toBe(0);
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBe(0);
    cockpit.debt.rows = [];
    expect(buildFinancialIntelligence(cockpit).metrics.debtBalance.value).toBeNull();
    cockpit.debt.service.declared_none = true;
    cockpit.debt.service.currency = null;
    expect(buildFinancialIntelligence(cockpit).metrics.debtBalance.value).toBe(0);
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBe(0);
  });
  it("excludes duplicate aliases and retired rows, but detects conflicting identities", () => {
    const cockpit = fixture();
    const first = cockpit.debt.rows[0];
    cockpit.debt.rows.push({ ...first, id: "duplicate-alias", duplicate_of_id: first.id } as typeof first);
    cockpit.debt.rows.push({ ...first, id: "inactive", status: "paid_off" } as typeof first);
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBe(64_800);
    cockpit.debt.rows.push({ ...first, monthly_payment: 1 });
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBeNull();
  });
  it("withholds totals for explicit unknown or conflicting debt currency", () => {
    const cockpit = fixture();
    cockpit.debt.service.currency = null;
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBeNull();
    cockpit.debt.service.currency = "USD";
    cockpit.debt.rows[0] = { ...cockpit.debt.rows[0], currency: "EUR" } as typeof cockpit.debt.rows[number];
    const result = buildFinancialIntelligence(cockpit);
    expect(result.metrics.debtBalance.value).toBeNull();
    expect(result.debt.rows[0].currency).toBe("EUR");
  });
  it("does not treat observed bank debts as a complete confirmed schedule", () => {
    const cockpit = fixture();
    cockpit.debt.service.source = "bank_observed";
    cockpit.debt.service.schedule_authoritative = false;
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDebt.value).toBeNull();
  });
  it("uses backend bank net and preserves accepted-month source links without assuming USD", () => {
    const cockpit = fixture();
    cockpit.bank.summary.avg_net = 123;
    const result = buildFinancialIntelligence(cockpit);
    expect(result.metrics.monthlyNet.value).toBe(123);
    expect(result.metrics.monthlyDeposits.currency).toBeNull();
    expect(result.metrics.monthlyDeposits.sourceRefs[0]).toMatchObject({ file_id: "statement-2026-05", accepted: true });
    expect(result.bank.months).toEqual(cockpit.bank.months);
    cockpit.bank.summary.accepted_months = 2;
    expect(buildFinancialIntelligence(cockpit).metrics.monthlyDeposits.status).toBe("provisional");
  });
  it.each(["working_draft", "published", "client_submitted"])("recognizes an existing %s earnings plan and suppresses stale missing-plan asks", state => {
    const cockpit = fixture();
    presence(cockpit, state);
    const result = buildFinancialIntelligence(cockpit, { legacy: legacy({ missing: [{ title: "Earnings plan", detail: "Upload another PDF", priority: "high" }] }) });
    expect(result.plan).toMatchObject({ exists: true, state });
    expect(result.forms.find(form => form.id === "operating_plan")?.canRequest).toBe(false);
    expect(result.clarifications.some(row => /Upload another/.test(row.detail))).toBe(false);
  });
  it("offers the existing form for a genuinely unstarted plan", () => {
    const cockpit = fixture();
    presence(cockpit, "not_started");
    const form = buildFinancialIntelligence(cockpit).forms.find(row => row.id === "operating_plan")!;
    expect(form).toMatchObject({ state: "not_started", canRequest: true, action: { tool: "operating-plan" } });
    expect(form.detail).toContain("PDF is not required");
  });
  it("never infers absence of an unpublished P&L or debt form from a missing headline", () => {
    const result = buildFinancialIntelligence(null);
    for (const kind of ["p_and_l", "debt_schedule", "balance_sheet"]) {
      expect(result.forms.find(form => form.id === kind)).toMatchObject({ state: "needs_review", canRequest: false, action: { tool: "forms", kind, view: "form" } });
    }
  });
  it("keeps existing bridge add-backs included and deduplicated, never added again", () => {
    const cockpit = fixture();
    cockpit.baseline!.figures!.depreciation_amortization = 5_000;
    cockpit.baseline!.figures!.interest = 10_000;
    const summary = harborPlanSummary();
    summary.evaluation!.actions.push({ ...summary.evaluation!.actions[0], id: "depr", kind: "depreciation", source_file_ids: ["return-2025"], net_annual_impact: 5000 });
    const result = buildFinancialIntelligence(cockpit, { planSummary: summary });
    expect(result.addbacks.map(row => row.id)).toEqual(["depreciation", "interest"]);
    expect(result.addbacks.every(row => row.status === "already_included")).toBe(true);
    expect(result.metrics.annualEbitda.value).toBe(-22_377);
  });
  it("requires exact source refs for one-time proposals and never auto-applies them", () => {
    const cockpit = fixture();
    const summary = harborPlanSummary();
    const action = { ...summary.evaluation!.actions[0], id: "legal", label: "One-time legal cost", kind: "one_time_expense", net_annual_impact: 15_000 };
    summary.evaluation!.actions = [action];
    expect(buildFinancialIntelligence(cockpit, { planSummary: summary }).addbacks).toEqual([]);
    action.source_file_ids = ["invoice-1"];
    const candidate = buildFinancialIntelligence(cockpit, { planSummary: summary }).addbacks[0];
    expect(candidate).toMatchObject({ amount: 15_000, status: "review_only", sourceRefs: [{ file_id: "invoice-1" }] });
    expect(candidate.disclaimer).toContain("no adjustment has been applied");
    action.included_in_approved_projection = true;
    const included = buildFinancialIntelligence(cockpit, { planSummary: summary }).addbacks[0];
    expect(included).toMatchObject({ status: "already_included", includedIn: "saved_plan" });
    expect(included.disclaimer).toContain("separate from historical source earnings");
  });
  it("does not reinterpret historical debt burden or gross cash flow as current metrics", () => {
    const result = buildFinancialIntelligence(null, { legacy: legacy() });
    expect(result.source).toBe("snapshot");
    expect(result.metrics.dscr).toMatchObject({ value: 8, status: "provisional", label: "Historical DSCR estimate" });
    expect(result.metrics.annualEbitda.value).toBeNull();
    expect(result.metrics.monthlyDebt.value).toBeNull();
  });
  it("masks old financial values while dependent changes are pending", () => {
    const result = buildFinancialIntelligence(fixture(), { pending: true });
    for (const key of ["dscr", "plannedDscr", "annualEbitda", "annualNoi", "monthlyDebt", "debtBalance"] as const) {
      expect(result.metrics[key]).toMatchObject({ value: null, status: "pending" });
    }
    expect(result.status).toBe("pending");
    expect(result.metrics.monthlyDeposits.value).toBe(101_400);
  });
  it("does not mutate server snapshots or reorder their source arrays", () => {
    const cockpit = fixture();
    const before = JSON.stringify(cockpit);
    buildFinancialIntelligence(cockpit, { planSummary: harborPlanSummary() });
    expect(JSON.stringify(cockpit)).toBe(before);
  });
  it("keeps yearly EBITDA distinct from taxable income and labels acceptance/currency", () => {
    const cockpit = fixture();
    cockpit.tax.years[0].ebitda = null;
    cockpit.tax.years[0].net_income = 999_999;
    const result = buildFinancialIntelligence(cockpit);
    expect(result.earnings.years[0]).toMatchObject({ label: `${cockpit.tax.years[0].year} · tax-derived EBITDA`, value: null });
    expect(result.earnings.years[1].currency).toBe("USD");
    expect(result.earnings.years[1].sourceRefs).toMatchObject([{ file_id: "return-2025", file_name: "2025 1120-S.pdf", accepted: true }]);
    expect(result.earnings.detail).toContain("separate");
  });
  it("uses existing saved-form metadata without claiming draft completion", () => {
    const cockpit = fixture();
    cockpit.profit_and_loss = null;
    const enriched = cockpit;
    enriched.financial_forms = { p_and_l: [{ kind: "p_and_l", state: "working_draft", family_id: "pl-family", draft_revision: 1, draft_updated_at: "2026-12-04T12:00:00Z", published_version_id: null, published_saved_at: null, has_saved_draft: true, has_published_version: false }], balance_sheet: [], operating_plan: [] };
    const result = buildFinancialIntelligence(cockpit);
    expect(result.forms.find(form => form.id === "p_and_l")).toMatchObject({ state: "working_draft", exists: true, canRequest: false });
    expect(result.plan).toMatchObject({ exists: false, state: "not_started" });
    expect(result.forms.find(form => form.id === "operating_plan")?.canRequest).toBe(true);
    enriched.financial_forms.pfs = [{ kind: "pfs", state: "client_submitted", family_id: "pfs-family", draft_revision: null, draft_updated_at: null, published_version_id: "pfs-version", published_saved_at: "2026-12-04T12:00:00Z", has_saved_draft: false, has_published_version: true }];
    enriched.financial_forms.real_estate_schedule = [];
    const allForms = buildFinancialIntelligence(cockpit);
    expect(allForms.forms.find(form => form.id === "pfs")).toMatchObject({ state: "client_submitted", canRequest: false, exists: true });
    expect(allForms.forms.find(form => form.id === "real_estate_schedule")).toMatchObject({ state: "not_started", action: { tool: "forms", kind: "real_estate_schedule" } });
    enriched.financial_forms.pfs = [];
    const absentPfs = buildFinancialIntelligence(cockpit).forms.find(form => form.id === "pfs")!;
    expect(absentPfs.canRequest).toBe(false);
    expect(absentPfs.detail).toContain("owner-specific");
  });
  it("does not suppress a missing-form clarification when presence is unknown", () => {
    const result = buildFinancialIntelligence(null, { legacy: legacy({ missing: [{ title: "Earnings plan", detail: "Clarify operating costs", priority: "high" }] }) });
    expect(result.plan.state).toBe("needs_review");
    expect(result.forms.find(form => form.id === "operating_plan")?.canRequest).toBe(false);
    expect(result.clarifications.some(row => row.title === "Earnings plan")).toBe(true);
  });
  it("provides factual bank/coverage observations using server amounts and thresholds", () => {
    const cockpit = fixture();
    cockpit.dscr.headline!.numerator = 100_000;
    cockpit.dscr.headline!.value = 1.31;
    cockpit.dscr.thresholds.healthy = 1.3;
    const result = buildFinancialIntelligence(cockpit);
    expect(result.strengths.find(row => row.id === "coverage-supported")?.detail).toContain("1.31x");
    expect(result.strengths.find(row => row.id === "coverage-supported")?.detail).toContain("1.30x");
    expect(result.strengths.find(row => row.id === "bank-coverage")?.detail).toContain("6 accepted");
    expect(result.risks.find(row => row.id === "bank-outflow")?.detail).toContain("16,500");
    expect(result.strengths.find(row => row.id === "bank-deposit-trend")?.detail).toContain("not a revenue growth");
  });
  it("uses only existing unusual-expense evidence as clarification, without creating an add-back", () => {
    const cockpit = fixture() as FinancialCockpit & { operating_evidence: unknown };
    cockpit.operating_evidence = { files: [{ file_id: "invoice", file_name: "legal.pdf", content_hash: "hash", eligible_for_guidance: true }],
      expense_candidates: [
        { key: "legal", category: "one_time_expense", label: "Legal settlement", source_file_ids: ["invoice"], source_note: "Observed legal payment" },
        { key: "duplicate", category: "one_time_expense", label: "Legal settlement", source_file_ids: ["invoice"] },
        { key: "rent", category: "rent", label: "Monthly rent", source_file_ids: ["invoice"] },
        { key: "foreign", category: "one_time_expense", label: "Other legal", source_file_ids: ["not-authorized"] },
      ] };
    const result = buildFinancialIntelligence(cockpit);
    const unusual = result.clarifications.filter(row => row.id.startsWith("expense:"));
    expect(unusual).toHaveLength(1);
    expect(unusual[0]).toMatchObject({ sourceRefs: [{ file_id: "invoice", content_hash: "hash" }], action: { tool: "operating-plan" } });
    expect(unusual[0].detail).toContain("No add-back has been applied");
    expect(result.addbacks).toHaveLength(0);
    expect(result.metrics.annualEbitda.value).toBe(-22_377);
  });
});
