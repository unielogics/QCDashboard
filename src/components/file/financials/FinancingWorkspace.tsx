"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, Callout, CellChip } from "@/components/ds";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { StaffEarningsPlan } from "@/components/earnings-plan/StaffEarningsPlan";
import { useBackgroundSaves } from "@/components/shell/BackgroundSaveProvider";
import { useFinancingPlan } from "@/hooks/useFinancingPlan";
import { money, type FinancialCockpit, type FinancialPlanWrite } from "@/lib/financialCockpit";
import { checkProgram, financingInputs, importFilePlan, loanName, newFinancingLoan, newLoanUcc, newLoanUccLabel, publishedFinancingPrograms, removeFinancingLoan, underwritingDraft, updateFinancingLoan, type ProgramOption } from "@/lib/financingModel";
import type { FinancingLoan, FinancingPlan } from "@/lib/financingPlan";
import { financingNeedsRefresh, projectFinancing, setLoanIncluded } from "@/lib/financingProjection";
import type { FinancialStatementRequestKind } from "@/lib/financialStatementRequests";
import { useFinancialsView } from "../FinancialsWorkspace";
import type { FinancialReviewTab } from "../cockpit/FinancialReviewDrawer";
import { usePlanSummary } from "./EarningsPlanCard";
import { FinancingImpact, FinancingSnapshot, PlanComparison, WorkingPayments } from "./FinancingImpact";
import { Adjustments, FinancingSummary, Phases } from "./FinancingSummary";
import { AssignmentTable, LoanTable, ServicingTable } from "./FinancingTables";
import { FinancingTerms } from "./FinancingTerms";
import { LoanApprovals } from "./LoanApprovals";
import { isActiveFinancialDebt, type FinancialDebtRow } from "@/lib/financialWorkspaceApi";
import { printDebtSchedule } from "./printDebtSchedule";
import { printFinancingPlan } from "./printFinancingPlan";
import s from "./Financing.module.css";

type Props = {
  cockpit: FinancialCockpit;
  businessName: string;
  onReview: (tab: FinancialReviewTab) => void;
  onRefresh: () => void;
  onRequest: (kind: FinancialStatementRequestKind) => void;
  onStage: (patch: Partial<FinancialPlanWrite>) => string | null;
  onPackages: () => void;
  canEdit: boolean;
};

const views = { refinance: "Refinance plan", impact: "Financial impact", details: "Loan and closing details", adjustments: "Adjustments" };
type Section = keyof typeof views;

function scrollToId(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
}

export function FinancingWorkspace({ cockpit, businessName, onReview, onRefresh, onRequest, onStage, onPackages, canEdit }: Props) {
  const { profile_id: profileId } = cockpit;
  const view = useFinancialsView()!;
  const tab = view.value;
  const [payoffIds, setPayoffIds] = useState<string[]>([]);
  const store = useFinancingPlan(cockpit, payoffIds.length > 0);
  const { plan, saved, record, stale, busy, catalog } = store;
  const [selection, select] = useState("");
  const [section, setSection] = useState<Section>("refinance");
  const [message, setMessage] = useState("");
  const [visitedEarnings, visitEarnings] = useState(tab === "earnings");
  useEffect(() => { if (tab === "earnings") visitEarnings(true); }, [tab]);
  const pending = useBackgroundSaves().isPendingProfile(profileId);
  const earningsPlan = usePlanSummary(profileId);
  const evaluation = earningsPlan.data?.evaluation ?? cockpit.operating_plan?.evaluation;
  const preview = cockpit.debt.review?.preview;
  const filedDebts = useMemo(() => cockpit.debt.obligations.filter(row => row.kind !== "payee"), [cockpit]);
  const debts = preview?.obligations ?? filedDebts;
  useEffect(() => {
    // Do not silently reselect a restored debt that was removed while staged.
    setPayoffIds(ids => ids.some(id => !debts.some(row => row.id === id))
      ? ids.filter(id => debts.some(row => row.id === id)) : ids);
  }, [debts]);
  const programs = useMemo(() => publishedFinancingPrograms(catalog.isError ? [] : catalog.data ?? []), [catalog.isError, catalog.data]);
  const inputs = financingInputs(cockpit, evaluation, plan, preview);
  const original = financingInputs(cockpit, evaluation, saved);
  const monthlyChange = preview && inputs.baseline != null && original.baseline != null
    ? Math.round((inputs.baseline - original.baseline) * 100) / 100 : 0;
  const { annual, earnings } = inputs;
  const scheduleRows = cockpit.debt.review?.workspace?.body?.debts as FinancialDebtRow[] | undefined;
  const projection = useMemo(() => {
    const excluded = new Set(scheduleRows?.filter(row => !isActiveFinancialDebt(row)).map(row => "row:" + row.id));
    return projectFinancing(plan, debts, inputs.baseline, annual, inputs.documented, record, false, excluded);
  }, [plan, debts, inputs.baseline, annual, inputs.documented, record, scheduleRows]);
  const previous = useMemo(() => projectFinancing(saved, filedDebts, original.baseline, original.annual, original.documented, record, true),
    [saved, filedDebts, original.baseline, original.annual, original.documented, record]);
  const selected = plan.loans.find(row => row.id === selection) ?? plan.loans.find(row => row.included) ?? plan.loans[0];
  const selectedId = selected?.id ?? "";
  const included = plan.loans.filter(row => row.included);
  const staged = debts.filter(debt => payoffIds.includes(debt.id) && !included.some(loan => loan.debt_ids.includes(debt.id)));
  const building = staged.length > 0;
  const dirty = store.dirty || building;
  const debtChanged = record && financingNeedsRefresh(record, filedDebts);
  const imported = !record?.plan && !!plan.loans.length;
  const changed = dirty || imported || !!debtChanged;
  const locked = !canEdit || busy || pending;
  const fit = Object.fromEntries(plan.loans.map(row => [row.id, checkProgram(row, projection, programs.find(p => p.key === row.program_key)).summary]));
  const issues = [...projection.errors];
  if (plan.loans.some(loan => !loan.name.trim())) issues.push("Give each loan a name.");
  if (plan.income_override != null && !plan.override_note.trim()) issues.push("Add the reason and source for the EBITDA override in Adjustments.");
  if (!inputs.usd) issues.push("Review conflicting debt records and confirm a USD debt schedule before modeling these loans.");

  const open = (next: Section, id?: string, anchor?: string) => {
    if (id) select(id);
    setSection(next);
    if (tab !== "coverage") view.onChange("coverage");
    scrollToId(anchor ?? (id ? "financing-terms" : "financing-header"));
  };
  const edit = (next: FinancingPlan) => {
    if (!record || locked) return;
    for (const old of plan.loans) {
      const updated = next.loans.find(row => row.id === old.id);
      const decision = record.decisions[old.id];
      if (decision?.closing === "funded") {
        if (!updated || JSON.stringify({ ...old, included: updated.included }) !== JSON.stringify(updated) ||
            updated.included && next.funding_date !== plan.funding_date) {
          setMessage("Funded loan " + old.name + " is locked. Untick it before planning a new round of financing."); return;
        }
        continue;
      }
      if (!updated?.included && decision && ["sent", "accepted"].includes(decision.client) && decision.closing !== "lost") {
        setMessage("Resolve the open client offer for " + old.name + " before removing it from the plan."); return;
      }
    }
    const removed = included.filter(old => next.loans.some(item => item.id === old.id && !item.included));
    if (payoffIds.length) setPayoffIds(staged.filter(debt => !next.loans.some(loan => loan.included && loan.debt_ids.includes(debt.id))).map(debt => debt.id));
    setMessage(removed.length ? removed.map(loan => loan.name).join(", ") + " moved to alternatives. Only linked loans can overlap, and each debt can be paid once." : "");
    store.edit(next);
  };
  function add(program: ProgramOption) {
    if (locked || catalog.isFetching || plan.loans.length >= 24 || !programs.includes(program)) return;
    const row = newFinancingLoan(building ? null : cockpit.requested_amount, program);
    if (building) {
      row.amount_mode = "built";
      row.debt_ids = staged.map(debt => debt.id);
    }
    row.included = !included.length;
    edit({ ...plan, loans: [...plan.loans, row] });
    setPayoffIds([]);
    open("refinance", row.id, row.included ? "financing-impact" : "financing-terms");
  }
  function include(id: string, value: boolean) {
    edit(setLoanIncluded(plan, id, value));
    select(id);
  }
  function editSelected(patch: Partial<FinancingLoan>) {
    const next = updateFinancingLoan(plan, selectedId, patch);
    const resolve = "linked_ids" in patch || "stackable" in patch || "takeout_id" in patch;
    edit(resolve && selected.included ? setLoanIncluded(next, selectedId, true) : next);
  }
  function printDebts() {
    const printed = printDebtSchedule(preview ? businessName + " · Working draft" : businessName, debts.map(row => [row.lender, row.category, money(row.monthly,2), money(row.balance,2), row.balance_as_of ?? "—", row.payoff_requires_review ? "Review" : money(row.payoff,2)]));
    if (!printed) setMessage("Allow pop-ups to print the debt schedule.");
  }

  const earningsEditor = visitedEarnings && <div hidden={tab !== "earnings"} className={s.retained}>
    <StaffEarningsPlan inline profileId={profileId} businessName={businessName} onOpenForms={() => view.onChange("statements")} />
  </div>;
  if (!record) return <>
    {store.query.isError ? <Callout tone="warn">Loan options could not be loaded. Existing underwriting tools are still available. <Btn size="sm" onClick={() => void store.query.refetch()}>Retry loan options</Btn></Callout> :
      <p role="status">Reading financing options…</p>}
    {earningsEditor}
  </>;
  const filingSettings = store.query.data?.new_loan_ucc_by_program;
  const programMenu = (label: "Add loan" | "Create loan") => {
    const reason = plan.loans.length >= 24 ? "This file has reached the 24-loan limit."
      : staged.length > 200 ? "Select up to 200 debts per loan."
      : catalog.isFetching ? "Checking programs…"
      : catalog.isError ? "Could not load funding programs."
      : !programs.length ? <>No programs are ready. {store.canPublish
        ? <a className={s.link} href="/settings?section=funding_programs" target="_blank" rel="noopener noreferrer">Review Settings → Funding programs</a>
        : "Ask an administrator to publish a fully configured program in Settings."}</> : null;
    return reason ? <div className={s.programStatus}>
      <Btn size="sm" disabled>{label}</Btn>
      <span>{reason} {(!programs.length || catalog.isError) && !catalog.isFetching &&
        <button type="button" className={s.link} onClick={() => void catalog.refetch()}>Refresh programs</button>}</span>
    </div> : <PageActionMenu label={label} showLabel disabled={locked}
      triggerLabel={building && label === "Add loan" ? "Add loan with " + staged.length + (staged.length === 1 ? " payoff" : " payoffs") : label}
      items={programs.map(program => ({
        label: program.name + (program.terms?.maximum_amount ? " · up to " + money(program.terms.maximum_amount) : "") +
          " · " + newLoanUccLabel(newLoanUcc(filingSettings, program.key)),
        onSelect: () => add(program),
      }))} />;
  };
  const addButton = programMenu("Add loan");
  const snapshot = <FinancingSnapshot plan={plan} projection={projection} earnings={earnings} documented={inputs.sourceEbitda}
    onDetails={() => open("impact", undefined, "financing-impact")} />;
  const shared = { plan, projection, debts, annual, onChange: edit };
  const comparison = { plan, projection, saved: previous, savedPlan: saved, hasSaved: !!record.plan, documented: inputs.sourceEbitda };
  const table = <LoanTable plan={plan} record={record} projection={projection} selectedId={selectedId} onSelect={id => open("refinance", id)}
    onInclude={include} onDecision={id => { select(id); view.onChange("decision"); }} fit={fit} overview={tab === "overview"} dirty={changed || !!preview} />;
  const canPrint = !preview && !changed && !!record.plan && included.length > 0 && !issues.length;
  const printPlan = () => {
    if (!printFinancingPlan(businessName, record, previous, debts, original.annual)) setMessage("Save a plan with an included loan and allow pop-ups to print.");
  };
  const active = selected && projection.loans[selectedId];
  const stage = selected?.included && included.length === 1 && record.decisions[selectedId]?.closing !== "funded"
    && active?.amount && !selected.extra_monthly && !selected.takeout_id && !preview && !changed && !projection.warnings.length && !issues.length ? () => {
    const reason = onStage(underwritingDraft(plan, selected, active.amount!));
    setMessage(reason ?? "Copied to the underwriting draft for review. Save there to update official terms.");
  } : undefined;
  const terms = selected && <FinancingTerms key={selected.id} loan={selected} plan={plan} projection={projection} programs={programs} debts={debts}
    newUcc={newLoanUcc(filingSettings, selected.program_key)}
    version={record.versions[selected.id]} details={section === "details"} locked={locked || record.decisions[selectedId]?.closing === "funded"}
    onReviewChanges={changed ? () => scrollToId("financing-header") : undefined}
    onEdit={editSelected} onSelect={select} onInclude={value => include(selectedId,value)}
    onRemove={() => {
      if (window.confirm("Remove " + loanName(plan,selected) + " and its links from this draft? You can discard the changes before saving.")) {
        edit(removeFinancingLoan(plan, selectedId)); select("");
      }
    }} onStage={stage} onDetails={details => open(details ? "details" : "refinance", selected.id)} />;
  return <div className={s.workspace}>
    {preview && tab !== "earnings" && <div className={s.draftBar} role="status">
      <div>
        <div className={s.row}>
          <CellChip tone="warn">Working debt schedule</CellChip>
          <strong>{debts.length} active · {preview.excluded_count} excluded</strong>
          <span>{inputs.baseline == null ? "Debt service pending" : money(inputs.baseline, 2) + " / month"}</span>
          {monthlyChange !== 0 && <span>{money(Math.abs(monthlyChange), 2)} {monthlyChange < 0 ? "less" : "more"} per month than the saved figures</span>}
          {preview.balance != null && inputs.usd && <span>{money(preview.balance, 2)} outstanding</span>}
        </div>
        <p>{preview.complete ? "Save version to use these figures for financing decisions and official documents."
          : !debts.length ? "Restore a debt or confirm no outstanding debt in the schedule."
          : "Review incomplete obligations before saving a version."}</p>
      </div>
      <Btn size="sm" onClick={() => onReview("schedule")}>Review schedule</Btn>
    </div>}
    {(tab !== "earnings" || changed) && <fieldset className={s.stack} disabled={locked}>
      {tab !== "earnings" && <FinancingSummary {...shared} earnings={earnings} filingSettings={filingSettings} decisions={record.decisions} />}
      {tab !== "coverage" && changed && <div className={s.row}><CellChip tone="warn">{dirty ? "Unsaved changes" : debtChanged ? "Payoffs changed" : "From file terms"}</CellChip>
        <Btn size="sm" onClick={() => open("refinance")}>Review coverage plan</Btn></div>}
      {tab === "overview" && <>
        {snapshot}
        <div className={s.two}>
          <section className={s.card}>
            <div className={s.heading}><h3>Coverage plan</h3><Btn size="sm" onClick={() => open("refinance")}>Open coverage plan</Btn></div>
            <Phases projection={projection} annual={annual} saved={record.plan ? previous : undefined} />
            <div className={s.row}>{(["impact","details","adjustments"] as const).map(key => <Btn key={key} size="sm" onClick={() => open(key)}>{views[key]}</Btn>)}</div>
          </section>
          <section className={s.card}>
            <div className={s.heading}><h3>Earnings plan</h3><Btn size="sm" onClick={() => view.onChange("earnings")}>Open earnings plan</Btn></div>
            <p>Annual earnings used to compare coverage. The working plan includes proposed changes.</p>
            <div className={s.facts}>
              <div>Documented<strong>{money(earnings.documented)}</strong></div>
              <div>Working earnings plan<strong>{money(earnings.working)}</strong></div>
              <div>Reviewed earnings plan<strong>{money(earnings.reviewed)}</strong></div>
            </div>
            <p>{evaluation?.actions?.length ?? 0} changes · {evaluation?.actions?.filter(item => item.included_in_approved_projection).length ?? 0} included in reviewed earnings</p>
          </section>
        </div>
        <section className={s.card} aria-label="Loans on this file">
          <div className={s.heading}><h3>Loans on this file</h3>{addButton}</div>{table}
        </section>
        <div className={s.two}>
          <section className={s.card}><h3>Statements and bank</h3><p>{cockpit.coverage.bank_months_accepted} accepted statement months · {cockpit.coverage.tax_years.length} tax years</p>
            <div className={s.row}><Btn size="sm" onClick={() => view.onChange("statements")}>Open statements and bank</Btn><Btn size="sm" onClick={() => onReview("schedule")}>Advanced financial review</Btn></div></section>
          <section className={s.card}><h3>Decision and closing</h3><p>Track desk review, lender conditions, client responses and closing for each saved terms version.</p>
            <div><Btn size="sm" onClick={() => view.onChange("decision")}>Open decision and closing</Btn></div></section>
        </div>
      </>}
    </fieldset>}
    {tab === "coverage" &&
        <section id="financing-header" className={s.card + " " + s.planHeader} aria-label="Coverage plan">
          <div className={s.heading}>
            <div className={s.row}><h2>Coverage plan</h2><CellChip tone={changed ? "warn" : "mut"}>{dirty ? "Unsaved changes" : imported ? "From file terms" : debtChanged ? "Payoffs changed" : record.plan ? "Saved · r" + record.revision : "New plan"}</CellChip></div>
            <div className={s.row}>
              <PageActionMenu label="More plan actions" disabled={locked} items={[
                { label: "Print saved financing plan / PDF", disabled: !canPrint, onSelect: printPlan },
                { label: "Underwriting plan PDFs", onSelect: onPackages },
                { label: "Print debt schedule", disabled: !debts.length, onSelect: printDebts },
                { label: "Request profit and loss", onSelect: () => onRequest("profit_and_loss") },
                { label: "Request balance sheet", onSelect: () => onRequest("balance_sheet") },
                { label: "Advanced financial review", onSelect: () => onReview("schedule") },
                { label: "Import current underwriting terms", disabled: plan.loans.length >= 24 || !store.importable, onSelect: () => {
                  const row = importFilePlan(cockpit).loans[0];
                  if (row) { edit({ ...plan, loans: [...plan.loans, { ...row, included: !included.length }] }); open("refinance",row.id); }
                } },
                { label: "Clear working selection", tone: "danger", onSelect: () => edit({ ...plan, loans: plan.loans.map(row => ({ ...row, included: false })) }) },
              ]} />
              <Btn size="sm" disabled={!dirty || locked} onClick={() => { store.discard(); setPayoffIds([]); setMessage(""); }}>Discard changes</Btn>
              <Btn size="sm" variant="pri" disabled={!!preview || !changed || building || stale || locked || !!issues.length} onClick={() => {
                setMessage(""); void store.persist().then(() => setMessage("Financing plan saved.")).catch(() => {});
              }}>{busy ? "Saving…" : "Save plan"}</Btn>
            </div>
          </div>
          <div className={s.segment} role="group" aria-label="Coverage plan views">
            {(Object.keys(views) as Section[]).map(key => <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}>{views[key]}</button>)}
          </div>
          {section === "refinance" && <PlanComparison {...comparison} activeDebts={debts} />}
          {building ? <div className={s.row + " " + s.planNote}>
            <button type="button" className={s.link} onClick={() => { setSection("refinance"); scrollToId("financing-debts"); }}>
              {staged.length} {staged.length === 1 ? "debt selected" : "debts selected"} for a new loan
            </button>
            <span>Plan totals exclude this preview. Create a loan or clear the selection to save.</span>
            <Btn size="sm" disabled={locked} onClick={() => setPayoffIds([])}>Clear selection</Btn>
          </div> : <p className={s.planNote}>{preview ? "Save the debt schedule version before saving this plan." : "Saving updates the coverage plan. Client terms and funding require separate review."}</p>}
        </section>}

    {stale && <Callout tone="warn">A newer revision was saved elsewhere. Review your draft, then discard changes to load the latest revision.</Callout>}
    {store.error && <div role="alert" className={s.notice}>{store.error}</div>}
    {message && tab === "coverage" && <div role="status" className={s.notice}>{message}</div>}
    {debtChanged && <Callout tone="warn">Assigned debts changed. Review and save the new figures before recording decisions.</Callout>}
    {tab === "coverage" && changed && Object.keys(record.decisions).length > 0 && <p>Changing terms, collateral or payoffs starts a new version for affected loans and resets their decision tracking.</p>}
    {(tab === "coverage" || tab === "overview") && [...new Set([...issues,...projection.warnings])].map(issue => <div key={issue} className={s.notice}>{issue}</div>)}

    {tab === "coverage" && <fieldset className={s.stack} disabled={locked && section !== "impact"}>
      {section === "refinance" && <>
        <AssignmentTable plan={plan} record={record} annual={annual} debts={debts} working={!!preview} profileId={profileId} onChange={edit}
          staged={staged} onStage={setPayoffIds} createLoan={programMenu("Create loan")} baseline={inputs.baseline} usd={inputs.usd}
          onSchedule={() => onReview("schedule")} onPrint={printDebts} onRefresh={onRefresh}>
          <section className={s.financingOptions} aria-label="Financing in this plan">
            <div className={s.heading}><h3>Financing in this plan</h3>{addButton}</div>
            {store.dirty && !!included.length && <WorkingPayments projection={projection} />}
            {!!plan.loans.length && <p>Tick loans to include them. Overlapping loans must be linked as stackable. Select a name to edit terms.</p>}
            {table}
            <label className={s.field}>Month 1 funding date<input type="date" value={plan.funding_date ?? ""} onChange={e => edit({ ...plan, funding_date: e.target.value || null })} /></label>
          </section>
        </AssignmentTable>
        {snapshot}
        {!!plan.loans.length && <section className={s.card}><h3>What the plan does</h3><Phases projection={projection} annual={annual} saved={record.plan ? previous : undefined} /></section>}
      </>}
      {section === "impact" && <FinancingImpact {...comparison} earnings={earnings} debts={debts} months={cockpit.bank.months} accounts={cockpit.bank.accounts.filter(row => row.counted)} />}
      {section === "adjustments" && <Adjustments {...shared} onSpend={() => onReview("movements")} />}
      {(section === "refinance" || section === "details") && (terms || (section === "details" && <div className={s.card}><h3>Add a loan to see closing details</h3>{addButton}</div>))}
      {section === "refinance" && <>
        <section className={s.card}><h3>Coverage plan packages</h3>
          <p>Print the saved financing scenario using current figures. The file’s official underwriting packages use the separately reviewed terms.</p>
          <div className={s.row}><Btn size="sm" disabled={!canPrint} onClick={printPlan}>Print saved financing plan / PDF</Btn>
          <Btn size="sm" onClick={onPackages}>Underwriting PDFs and sharing</Btn></div>
        </section>
      </>}
    </fieldset>}
    {earningsEditor}
    {tab === "statements" && <section className={s.card}><div className={s.heading}><h3>Advanced financial review</h3>
      <div className={s.row}><Btn size="sm" onClick={() => onRequest("profit_and_loss")}>Request profit and loss</Btn><Btn size="sm" onClick={() => onRequest("balance_sheet")}>Request balance sheet</Btn></div></div>
      <div className={s.row}>{([["schedule","Working debt schedule"],["statements","Statement payments"],["calculations","Calculation inputs"],["plan","Coverage plan"],["risk","Balance risk"],["movements","Account movement"],["agreements","Agreements / advances"]] as const)
        .map(([key,label]) => <Btn key={key} size="sm" onClick={() => key === "plan" ? open("refinance") : onReview(key)}>{label}</Btn>)}</div>
    </section>}
    <div className={s.retained} hidden={tab !== "decision"}>
      {plan.loans.length ? <LoanApprovals plan={plan} record={record} projection={projection} selectedId={selectedId} onSelect={select} onEdit={id => open("refinance",id)} dirty={changed || stale}
        canEdit={!locked && !preview} canApprove={!locked && !preview} onSave={store.persist} fit={fit} onOpenTerms={() => scrollToId("financials-recorded-terms")} /> :
        <section className={s.card}><div className={s.heading}><h3>Track a proposed loan</h3>{addButton}</div><p>Save a loan to track its decisions independently. Existing file terms are below.</p></section>}
    </div>
    {(tab === "overview" || tab === "decision") && <ServicingTable record={record} />}
  </div>;
}
