"use client";

import { ActionIcon } from "@/components/ds/ActionIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, CellChip, Empty, Field, Input, Loading, Panel, Select, Table, Td, Textarea, Tr } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { COMPANY_FEE_CATEGORIES, investorAmount, investorMoney, newCompanyFee, type CompanyFeeCategory } from "@/lib/investorEconomics";
import { DEAL_COST_BASES, DEAL_COST_CATEGORIES, updateDealCost, type DealBudgetCalculation, type DealCostRow } from "@/lib/dealBudget";
import { calendarDate, dollarsToCents, servicingPath, stateLabel, type ServicingDetail, type ServicingPayments } from "@/lib/loanServicing";
import type { User } from "@/lib/types";
import styles from "./LoanEconomics.module.css";

type LoanCredit = { id: string; installment_id: string; amount_cents: number; reason: string; effective_on: string; created_at: string };
type FeePolicy = { revision: number; effective_from: string | null; rows: DealCostRow[]; reason: string | null; source: "approved_terms" | "staff_override" };
type LoanEconomicsRead = {
  loan_id: string; profile_id: string; currency: string;
  source: { term_kind: string; term_sheet_id: string; term_sheet_version: number; closed_on: string; deal_budget_revision: number | null; has_approved_budget: boolean };
  approved_fees: DealCostRow[]; forecast: DealBudgetCalculation | null; prospective_forecast: DealBudgetCalculation | null;
  received: { cash_received_cents: number; client_credit_cents: number; remaining_scheduled_cents: number; scheduled_cents: number; investor_paid_cents: number | null; platform_paid_cents: number | null };
  policy: FeePolicy; credits: LoanCredit[];
  marketplace: { listing: { id: string; ref: string; status: string; name: string; href: string } | null; can_manage: boolean; new_listing_href: string | null; borrower_payment_frequency: string | null; needs_investor_payment_frequency: boolean };
  warnings: string[];
};
type CreditRequest = { installment_id: string; amount_cents: number; reason: string; idempotency_key: string };

const describeError = (reason: unknown, fallback: string) => reason instanceof Error ? reason.message : fallback;
const moneyCents = (value: number | null | undefined, currency: string) => investorMoney(value == null ? null : value / 100, currency);
function tomorrowInNewYork() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const date = new Date(today + "T12:00:00Z"); date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10);
}
const recurringRows = (rows: DealCostRow[]) => rows.filter(row => row.timing !== "closing").map(row => ({ ...row }));

function IncomeProjection({ calculation, currency }: { calculation: DealBudgetCalculation | null; currency: string }) {
  const investor = investorAmount(calculation?.investor_net_income);
  const platform = investorAmount(calculation?.platform_fee_revenue);
  const chartKnown = investor != null && investor >= 0 && platform != null && platform >= 0 && investor + platform > 0;
  return <div className={styles.projection}>
    <div className={styles.metrics}>
      <div><span>Investor net income</span><strong>{investorMoney(investor, currency)}</strong><small>After investor fees; principal is separate.</small></div>
      <div><span>Company fee revenue</span><strong>{investorMoney(platform, currency)}</strong><small>Origination, servicing, maintenance, technology and other company fees.</small></div>
      <div><span>Investor gross receipts</span><strong>{investorMoney(calculation?.investor_gross_receipts, currency)}</strong><small>Scheduled principal and interest, before deductions.</small></div>
      <div><span>Investor capital</span><strong>{investorMoney(calculation?.investor_funding_amount, currency)}</strong><small>Capital supplied to this facility.</small></div>
    </div>
    {chartKnown ? <div className={styles.chart}>
      <div className={styles.bar} role="img" aria-label={`Forecast income: investor ${investorMoney(investor, currency)}, company fees ${investorMoney(platform, currency)}`}>
        <span className={styles.investorSegment} style={{ width: `${investor / (investor + platform) * 100}%` }} />
        <span className={styles.companySegment} style={{ width: `${platform / (investor + platform) * 100}%` }} />
      </div>
      <div className={styles.legend}><span><i className={styles.investorSwatch} />Investor net income</span><span><i className={styles.companySwatch} />Company fee revenue</span></div>
    </div> : <p className={styles.note}>{investor != null && investor < 0 ? "The projected investor loss is shown above. An income split is not displayed for a loss." : "The income split will appear when investor income and company fees are established."}</p>}
    <p className={styles.note}>Scheduled projections assume the agreed payments are made. Company revenue is before company expenses. Cash collected and recorded distributions appear separately below.</p>
    {Array.isArray(calculation?.assumptions) && calculation.assumptions.length > 0 && <ul className={styles.assumptions}>{calculation.assumptions.map((assumption, index) => <li key={index}>{String(assumption)}</li>)}</ul>}
    {Array.isArray(calculation?.issues) && calculation.issues.length > 0 && <details><summary>Projection assumptions to review</summary><ul>{calculation.issues.map((issue, index) => <li key={index}>{String(issue)}</li>)}</ul></details>}
  </div>;
}

function FeeEditor({ data, endpoint, queryKey, active }: { data: LoanEconomicsRead; endpoint: string; queryKey: readonly string[]; active: boolean }) {
  const api = useAuthedApi(); const cache = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState(() => recurringRows(data.policy.rows));
  const [effectiveFrom, setEffectiveFrom] = useState(data.policy.effective_from || tomorrowInNewYork());
  const [reason, setReason] = useState(data.policy.reason || "");
  const [category, setCategory] = useState<CompanyFeeCategory>("servicing");
  const [notice, setNotice] = useState("");
  const [editingRevision, setEditingRevision] = useState(data.policy.revision);
  const [feeConflict, setFeeConflict] = useState(false);
  const tomorrow = tomorrowInNewYork();
  function startEditing(policy = data.policy) {
    setRows(recurringRows(policy.rows)); setEffectiveFrom(policy.effective_from && policy.effective_from >= tomorrow ? policy.effective_from : tomorrow);
    setReason(""); setEditingRevision(policy.revision); setFeeConflict(false); setNotice(""); setEditing(true);
  }
  const save = useMutation({
    mutationFn: () => api<LoanEconomicsRead>(endpoint, { method: "PUT", body: JSON.stringify({ expected_revision: editingRevision, effective_from: effectiveFrom, rows, reason: reason.trim() }) }),
    onSuccess: data => { cache.setQueryData(queryKey, data); setEditing(false); setNotice("Future recurring fees saved. The funded agreement remains on file."); },
    onError: reason => {
      if (reason instanceof ApiError && reason.status === 409) { setFeeConflict(true); void cache.invalidateQueries({ queryKey }); }
    },
  });
  const latest = useMutation({
    mutationFn: () => api<LoanEconomicsRead>(endpoint),
    onSuccess: next => { cache.setQueryData(queryKey, next); startEditing(next.policy); save.reset(); },
  });
  const conflicted = feeConflict || data.policy.revision !== editingRevision;
  const valid = !conflicted && effectiveFrom >= tomorrow && reason.trim().length >= 3 && reason.trim().length <= 500 && rows.every(row => row.label.trim() && (!row.enabled || row.value != null && Number.isFinite(row.value) && row.value >= 0));
  function update(id: string, patch: Partial<DealCostRow>) { setRows(current => current.map(row => row.id === id ? updateDealCost(row, patch) : row)); }
  return <Panel title="Recurring fee controls" sub={data.policy.source === "staff_override" ? `Staff policy · revision ${data.policy.revision}` : "Starts from the approved loan's fee rows"}
    actions={!editing && <ActionIcon icon="pencil" label="Edit future fees" disabled={!active} onClick={() => startEditing()} />} bodyClass={styles.stack}>
    {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
    {!active && <Callout>This loan is no longer active. Its fee history remains available.</Callout>}
    {!editing ? <>
      <p className={styles.note}>{data.policy.effective_from ? `Effective for future servicing from ${calendarDate(data.policy.effective_from)}.` : "The approved recurring fee schedule applies."}{data.policy.reason ? ` ${data.policy.reason}` : ""}</p>
      {data.policy.rows.filter(row => row.timing !== "closing").length ? <div className={styles.feeList}>{data.policy.rows.filter(row => row.timing !== "closing").map(row => <div key={row.id}><div><strong>{row.label || DEAL_COST_CATEGORIES[row.category]}</strong><small>{stateLabel(row.payer)} · {row.timing} · {row.recipient_role === "platform" ? "Company" : stateLabel(row.recipient_role || "third_party")}</small></div><span>{!row.enabled ? "Excluded" : row.method === "percent" ? `${row.value ?? "Not established"}% of ${DEAL_COST_BASES[row.basis]}` : investorMoney(row.value, data.currency)}</span></div>)}</div> : <Empty title="No recurring fees recorded">Add future servicing, maintenance, software or other recurring charges.</Empty>}
    </> : <fieldset className={styles.editor} disabled={save.isPending}>
      <p className={styles.note}>Changes apply prospectively from the date below. Closing fees and the funded loan terms are retained in the approved snapshot.</p>
      <div className={styles.fields}><Field label="Effective from"><Input type="date" aria-label="Future fees effective from" min={tomorrow} value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} /></Field>
        <Field label="Reason for change"><Input aria-label="Future fee change reason" value={reason} minLength={3} maxLength={500} onChange={event => setReason(event.target.value)} /></Field></div>
      {rows.map((row, index) => <div key={row.id} className={styles.feeEdit}>
        <div className={styles.feeEditHeader}><label><input type="checkbox" aria-label={`Include recurring fee ${index + 1}`} checked={row.enabled} onChange={event => update(row.id, { enabled: event.target.checked })} />Include fee</label><ActionIcon icon="trash" label={`Remove fee ${index + 1}`} onClick={() => setRows(current => current.filter(item => item.id !== row.id))} /></div>
        <div className={styles.fields}>
          <Field label="Fee name"><Input aria-label={`Recurring fee ${index + 1} name`} value={row.label} maxLength={160} onChange={event => update(row.id, { label: event.target.value })} /></Field>
          <Field label="Category"><Select aria-label={`Recurring fee ${index + 1} category`} value={row.category} onChange={event => update(row.id, { category: event.target.value as DealCostRow["category"] })}>{Object.entries(DEAL_COST_CATEGORIES).filter(([value]) => !["closing_cost", "origination", "escrow_reserve"].includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
          <Field label="Paid by"><Select aria-label={`Recurring fee ${index + 1} payer`} value={row.payer} onChange={event => update(row.id, { payer: event.target.value as DealCostRow["payer"] })}><option value="investor">Investor</option><option value="borrower">Client</option><option value="sponsor">Sponsor</option></Select></Field>
          <Field label="Recipient"><Select aria-label={`Recurring fee ${index + 1} recipient`} value={row.recipient_role || "platform"} onChange={event => update(row.id, { recipient_role: event.target.value as DealCostRow["recipient_role"] })}><option value="platform">Company</option><option value="lender">Investor / lender</option><option value="third_party">Third party</option></Select></Field>
          <Field label="Calculation"><Select aria-label={`Recurring fee ${index + 1} method`} value={row.method} onChange={event => update(row.id, { method: event.target.value as DealCostRow["method"] })}><option value="fixed">Fixed amount</option><option value="percent">Percentage</option></Select></Field>
          <Field label={row.method === "percent" ? "Rate (%)" : `Amount (${data.currency})`}><Input aria-label={`Recurring fee ${index + 1} value`} type="number" min="0" step="0.01" value={row.value ?? ""} onChange={event => update(row.id, { value: event.target.value === "" ? null : Number(event.target.value) })} /></Field>
          {row.method === "percent" && <Field label="Percentage basis"><Select aria-label={`Recurring fee ${index + 1} basis`} value={row.basis} onChange={event => update(row.id, { basis: event.target.value as DealCostRow["basis"] })}>{Object.entries(DEAL_COST_BASES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>}
          <Field label="Frequency"><Select aria-label={`Recurring fee ${index + 1} timing`} value={row.timing} onChange={event => update(row.id, { timing: event.target.value as DealCostRow["timing"] })}><option value="monthly">Monthly</option><option value="annual">Annual</option></Select></Field>
          <Field label="Collection"><Select aria-label={`Recurring fee ${index + 1} settlement`} value={row.settlement} onChange={event => update(row.id, { settlement: event.target.value as DealCostRow["settlement"] })}><option value="withheld">Deduct from distribution</option><option value="separate">Charge separately</option></Select></Field>
        </div>
      </div>)}
      <div className={styles.actions}><Select aria-label="New recurring fee category" value={category} onChange={event => setCategory(event.target.value as CompanyFeeCategory)}>{COMPANY_FEE_CATEGORIES.map(value => <option key={value} value={value}>{DEAL_COST_CATEGORIES[value]}</option>)}</Select><Btn disabled={rows.length >= 100} onClick={() => setRows(current => [...current, newCompanyFee(category)])}>Add recurring fee</Btn></div>
      {conflicted && <Callout tone="warn">A newer fee policy is on file. Your draft is preserved. Load the latest settings before editing that version. <Btn size="sm" disabled={latest.isPending} onClick={() => latest.mutate()}>{latest.isPending ? "Loading…" : "Load latest fee settings"}</Btn></Callout>}
      {save.isError && !conflicted && <Callout tone="bad">{describeError(save.error, "The future fee policy could not be saved. Your edits have been kept.")}</Callout>}
      {latest.isError && <Callout tone="bad">{describeError(latest.error, "The latest fee settings could not be loaded. Your draft has been kept.")}</Callout>}
      <div className={styles.actions}><Btn onClick={() => setEditing(false)}>Cancel fee edits</Btn><Btn variant="pri" disabled={!valid} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save future fees"}</Btn></div>
    </fieldset>}
  </Panel>;
}

function ClientCredits({ data, loan, user, queryKey, active }: { data: LoanEconomicsRead; loan: ServicingDetail; user: User; queryKey: readonly string[]; active: boolean }) {
  const api = useAuthedApi(); const cache = useQueryClient();
  const endpoint = `${servicingPath}/${encodeURIComponent(loan.id)}`;
  const [adding, setAdding] = useState(false); const [installmentId, setInstallmentId] = useState("");
  const [amount, setAmount] = useState(""); const [reason, setReason] = useState(""); const [attempt, setAttempt] = useState<CreditRequest | null>(null);
  const [notice, setNotice] = useState("");
  const payments = useQuery({ queryKey: ["servicing-credit-installments", user.id, loan.id], queryFn: () => api<ServicingPayments>(endpoint + "/payments"), enabled: adding, retry: false });
  const eligible = useMemo(() => (payments.data?.installments || []).filter(item => item.remaining_cents > 0), [payments.data]);
  useEffect(() => { if (!installmentId && eligible.length) setInstallmentId(eligible[0].id); }, [eligible, installmentId]);
  const credit = useMutation({
    mutationFn: (payload: CreditRequest) => api<LoanEconomicsRead>(endpoint + "/credits", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: next => {
      cache.setQueryData(queryKey, next); setAdding(false); setAmount(""); setReason(""); setAttempt(null); setNotice("Client credit recorded as a noncash adjustment.");
      void cache.invalidateQueries({ queryKey: ["servicing-payments", user.id, loan.id] });
      void cache.invalidateQueries({ queryKey: ["servicing-detail", user.id, loan.id] });
      void cache.invalidateQueries({ queryKey: ["servicing-credit-installments", user.id, loan.id] });
      void cache.invalidateQueries({ queryKey: ["servicing-portfolio"] });
      void cache.invalidateQueries({ queryKey: ["loan-collection-activity", user.id, loan.id] });
    },
    onError: reason => {
      if (reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && ![408, 429].includes(reason.status)) setAttempt(null);
    },
  });
  const cents = dollarsToCents(amount);
  const selected = eligible.find(item => item.id === installmentId);
  const valid = cents != null && selected != null && cents <= selected.remaining_cents && reason.trim().length >= 3 && reason.trim().length <= 500;
  return <Panel title="Client credits" sub="Credits reduce the amount due and remain separate from payments received."
    actions={!adding && <Btn size="sm" disabled={!active} onClick={() => { setNotice(""); setAdding(true); }}>Credit the client</Btn>} bodyClass={styles.stack}>
    {notice && <div role="status"><Callout tone="ok">{notice}</Callout></div>}
    {adding && <div className={styles.stack}>
      {payments.isLoading ? <Loading>Loading open installments.</Loading> : payments.isError ? <Callout tone="bad">Could not load eligible installments. <Btn size="sm" onClick={() => void payments.refetch()}>Retry installments</Btn></Callout> : !eligible.length ? <Callout>There are no open installments available for a credit.</Callout> : <fieldset className={styles.editor} disabled={credit.isPending || attempt != null}>
        <div className={styles.fields}><Field label="Apply credit to"><Select aria-label="Credit installment" value={installmentId} onChange={event => setInstallmentId(event.target.value)}>{eligible.map(item => <option key={item.id} value={item.id}>Installment {item.sequence} · {calendarDate(item.due_date)} · {moneyCents(item.remaining_cents, data.currency)} due</option>)}</Select></Field>
          <Field label={`Credit amount (${data.currency})`}><Input aria-label="Client credit amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /></Field></div>
        <Field label="Reason for credit"><Textarea aria-label="Client credit reason" rows={2} minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></Field>
      </fieldset>}
      {credit.isError && <Callout tone="bad">{describeError(credit.error, "The credit result could not be confirmed.")} {attempt ? "Retry this same credit to confirm its recorded result." : "Your draft has been kept. Review the details before trying again."}</Callout>}
      <div className={styles.actions}>{!attempt && <Btn disabled={credit.isPending} onClick={() => setAdding(false)}>Cancel credit</Btn>}
        <Btn variant="pri" disabled={credit.isPending || !attempt && !valid} onClick={() => {
          const payload = attempt || (valid ? { installment_id: installmentId, amount_cents: cents!, reason: reason.trim(), idempotency_key: crypto.randomUUID() } : null);
          if (payload) { setAttempt(payload); credit.mutate(payload); }
        }}>{credit.isPending ? "Recording…" : attempt ? "Retry same credit" : "Record client credit"}</Btn></div>
    </div>}
    {data.credits.length ? <Table keyboardScroll caption="Recorded client credits" cols={[{ label: "Date" }, { label: "Credit", align: "r" }, { label: "Reason" }]}>
      {data.credits.map(item => <Tr key={item.id}><Td>{calendarDate(item.effective_on)}</Td><Td align="r">{moneyCents(item.amount_cents, data.currency)}</Td><Td>{item.reason}</Td></Tr>)}
    </Table> : <Empty title="No client credits recorded">Each credit is retained with its installment and reason.</Empty>}
  </Panel>;
}

function LoanEconomicsWorkspace({ loan, user, marketplaceFocusRequest }: { loan: ServicingDetail; user: User; marketplaceFocusRequest: number }) {
  const api = useAuthedApi();
  const cache = useQueryClient();
  const endpoint = `${servicingPath}/${encodeURIComponent(loan.id)}/economics`;
  const queryKey = ["servicing-economics", user.id, loan.id, loan.profile_id];
  const economics = useQuery({ queryKey, queryFn: ({ signal }) => api<LoanEconomicsRead>(endpoint, { signal }), retry: false });
  const [projection, setProjection] = useState<"approved" | "prospective">("approved");
  const consumedMarketplaceFocus = useRef(0);
  const [investorFrequency, setInvestorFrequency] = useState<"" | "monthly" | "quarterly" | "at_maturity">("");
  const marketplaceDraft = useMutation({
    mutationFn: () => api<NonNullable<LoanEconomicsRead["marketplace"]["listing"]>>(`${servicingPath}/${encodeURIComponent(loan.id)}/marketplace/draft`, { method: "POST", body: JSON.stringify(investorFrequency ? { investor_payment_frequency: investorFrequency } : {}) }),
    onSuccess: listing => {
      cache.setQueryData<LoanEconomicsRead>(queryKey, current => current ? { ...current, marketplace: { ...current.marketplace, listing } } : current);
      void cache.invalidateQueries({ queryKey: ["servicing-detail", user.id, loan.id] });
    },
  });
  useEffect(() => {
    if (!economics.data || !marketplaceFocusRequest || consumedMarketplaceFocus.current === marketplaceFocusRequest) return;
    const panel = document.getElementById(`loan-marketplace-sale-${loan.id}`);
    if (!panel) return;
    consumedMarketplaceFocus.current = marketplaceFocusRequest;
    panel.scrollIntoView({ block: "start", behavior: "smooth" });
    panel.querySelector<HTMLElement>("button:not(:disabled),a[href],select:not(:disabled)")?.focus({ preventScroll: true });
  }, [economics.data, marketplaceFocusRequest, loan.id]);
  if (economics.isLoading) return <Loading>Loading loan earnings and fee controls.</Loading>;
  if (economics.isError || !economics.data) return <Callout tone="bad">{describeError(economics.error, "Loan earnings could not be loaded.")} <Btn onClick={() => void economics.refetch()}>Retry earnings</Btn></Callout>;
  const data = economics.data;
  if (data.loan_id !== loan.id || data.profile_id !== loan.profile_id) return <Callout tone="bad">The earnings record does not match this loan. Reload the loan before editing.</Callout>;
  const active = !loan.refinanced_by_id && !["refinanced", "paid_in_full"].includes(loan.status);
  const forecast = projection === "approved" ? data.forecast : data.prospective_forecast;
  return <section className={styles.stack} aria-label="Loan earnings and fees">
    <Panel title="Investor and company earnings" sub={`Funded terms v${data.source.term_sheet_version} · closed ${calendarDate(data.source.closed_on)}`} bodyClass={styles.stack}>
      {!data.source.has_approved_budget && <Callout tone="warn">No approved cost budget is attached to this funded version. Fee projections remain unavailable until the source amounts are established.</Callout>}
      <div className={styles.actions} role="group" aria-label="Earnings projection basis"><Btn size="sm" variant={projection === "approved" ? "pri" : undefined} onClick={() => setProjection("approved")}>Approved loan</Btn><Btn size="sm" variant={projection === "prospective" ? "pri" : undefined} disabled={!data.prospective_forecast} onClick={() => setProjection("prospective")}>Future fee policy</Btn><CellChip tone="mut">Forecast</CellChip></div>
      <p className={styles.note}>{projection === "approved" ? "Full contractual term from the funded approval." : `Future intervals from ${calendarDate(data.policy.effective_from)} only; earlier periods are excluded. This horizon differs from the full-term approved projection.`}</p>
      <IncomeProjection calculation={forecast} currency={data.currency} />
      {data.warnings.length > 0 && <Callout tone="warn">{data.warnings.join(" ")}</Callout>}
      <details><summary>Approved fees from the funded file</summary>{data.approved_fees.length ? <Table keyboardScroll caption="Approved loan fees" cols={[{ label: "Fee" }, { label: "Payer" }, { label: "Timing" }, { label: "Price" }]}>{data.approved_fees.map(row => <Tr key={row.id}><Td>{row.label || DEAL_COST_CATEGORIES[row.category]}</Td><Td>{stateLabel(row.payer)}</Td><Td>{stateLabel(row.timing)}</Td><Td>{!row.enabled ? "Excluded" : row.method === "percent" ? `${row.value ?? "Not established"}% · ${DEAL_COST_BASES[row.basis]}` : investorMoney(row.value, data.currency)}</Td></Tr>)}</Table> : <p className={styles.note}>No approved fee rows were recorded with these funded terms.</p>}</details>
    </Panel>
    <Panel title="Recorded collections and distributions" bodyClass={styles.stack}>
      <div className={styles.metrics}><div><span>Cash received</span><strong>{moneyCents(data.received.cash_received_cents, data.currency)}</strong></div>
        <div><span>Client credits · noncash</span><strong>{moneyCents(data.received.client_credit_cents, data.currency)}</strong></div>
        <div><span>Investor paid</span><strong>{moneyCents(data.received.investor_paid_cents, data.currency)}</strong></div>
        <div><span>Company paid</span><strong>{moneyCents(data.received.platform_paid_cents, data.currency)}</strong></div></div>
      <p className={styles.note}>Unrecorded investor or company distributions are shown as not established. A forecast does not establish that funds have been paid.</p>
    </Panel>
    <FeeEditor data={data} endpoint={endpoint} queryKey={queryKey} active={active} />
    <ClientCredits data={data} loan={loan} user={user} queryKey={queryKey} active={active} />
    <Panel id={`loan-marketplace-sale-${loan.id}`} title="Marketplace resale" sub="Prepare or review a separate resale offer for this funded loan." bodyClass={styles.stack}>
      {data.marketplace.listing ? <div className={styles.marketplace}><div><strong>{data.marketplace.listing.name || data.marketplace.listing.ref}</strong><CellChip tone="gold">Resale</CellChip><CellChip tone={data.marketplace.listing.status === "open" ? "ok" : "mut"}>{stateLabel(data.marketplace.listing.status)}</CellChip></div><BtnLink href={data.marketplace.listing.href}>Review marketplace listing</BtnLink></div>
        : data.marketplace.can_manage ? <><p className={styles.note}>Create a separate resale offer draft from this exact funded loan, then review its terms, documents and publication requirements. The original initial funding listing stays in Funded history.</p>
          {data.marketplace.needs_investor_payment_frequency && <Field label="Investor distribution frequency" hint={`The borrower pays ${stateLabel(data.marketplace.borrower_payment_frequency || "the contracted schedule").toLowerCase()}. Choose when investors receive distributions; the borrower's schedule stays as agreed.`}><Select aria-label="Investor distribution frequency" value={investorFrequency} disabled={marketplaceDraft.isPending} onChange={event => setInvestorFrequency(event.target.value as typeof investorFrequency)}><option value="">Choose investor distribution frequency</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="at_maturity">At maturity</option></Select></Field>}
          <div><Btn variant="pri" disabled={marketplaceDraft.isPending || !active || data.marketplace.needs_investor_payment_frequency && !investorFrequency} onClick={() => marketplaceDraft.mutate()}>{marketplaceDraft.isPending ? "Preparing…" : "Create marketplace draft"}</Btn></div></>
          : <Callout>A super admin can prepare and publish a marketplace offer for this loan.</Callout>}
      {marketplaceDraft.isError && <Callout tone="bad">{describeError(marketplaceDraft.error, "The marketplace draft could not be created. Try again to find or prepare this loan's draft.")}</Callout>}
    </Panel>
  </section>;
}

export function LoanEconomics({ loan, user, marketplaceFocusRequest = 0 }: { loan: ServicingDetail; user: User; marketplaceFocusRequest?: number }) {
  return <LoanEconomicsWorkspace key={`${user.id}:${loan.id}:${loan.profile_id}`} loan={loan} user={user} marketplaceFocusRequest={marketplaceFocusRequest} />;
}
