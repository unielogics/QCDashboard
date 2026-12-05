"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import { Input, Select, Textarea } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { DEAL_COST_BASES, DEAL_COST_CATEGORIES, defaultCostRecipient, newDealCost, type DealBudgetCalculation, type DealCostRow } from "@/lib/dealBudget";
import { investorAmount, investorMoney } from "@/lib/investorEconomics";
import { money } from "@/lib/financialCockpit";
import styles from "./DealCostLedger.module.css";

const presets = {
  custom: { label: "", category: "closing_cost" },
  appraisal: { label: "Appraisal", category: "closing_cost" },
  title: { label: "Title search", category: "closing_cost" },
  legal: { label: "Legal review", category: "closing_cost" },
  filing: { label: "Filing and recording", category: "closing_cost" },
  escrow: { label: "Escrow deposit", category: "escrow_reserve" },
  origination: { label: "Origination fee", category: "origination" },
} as const;

type Props = {
  rows: DealCostRow[];
  calculation?: DealBudgetCalculation;
  pending: boolean;
  confirmed: boolean;
  currency: string;
  disabled: boolean;
  onAdd: (row: DealCostRow) => void;
  onRemove: (row: DealCostRow) => void;
  onChange: (id: string, patch: Partial<DealCostRow>) => void;
  onConfirm: (confirmed: boolean) => void;
  onEditWorkingFees?: () => void;
};

function Choice<T extends string>({ label, name, value, options, disabled, onChange }: {
  label: string; name: string; value: T; options: Partial<Record<T, string>>; disabled: boolean; onChange: (value: T) => void;
}) {
  return <label className={styles.field}><span>{label}</span>
    <Select aria-label={name} value={value} disabled={disabled} onChange={event => onChange(event.target.value as T)}>
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{String(text)}</option>)}
    </Select>
  </label>;
}

function amountText(value: unknown, pending: boolean, currency: string) {
  if (pending) return "Updating…";
  const amount = investorAmount(value);
  if (amount == null) return "Pending";
  return currency === "USD" ? money(amount, 2) : investorMoney(amount, currency);
}

export function DealCostLedger({ rows, calculation, pending, confirmed, currency, disabled, onAdd, onRemove, onChange, onConfirm, onEditWorkingFees }: Props) {
  const [preset, setPreset] = useState<keyof typeof presets>("custom");
  const [expanded, setExpanded] = useState<string | null>(null);
  const nextFocus = useRef<string | null>(null);
  const ledger = useRef<HTMLElement>(null);
  const id = useId();
  const results = new Map((Array.isArray(calculation?.rows) ? calculation.rows : []).map(row => [row.id, row]));
  const totals = calculation?.closing_costs_by_payer as Partial<Record<DealCostRow["payer"], unknown>> | undefined;
  const payers = { borrower: "Borrower", investor: "Investor", sponsor: "Sponsor" };
  const payerKeys = Object.keys(payers) as Array<keyof typeof payers>;
  const closingFees = payerKeys.reduce<number | null>((sum, payer) => {
    const amount = investorAmount(totals?.[payer]);
    return sum == null || amount == null ? null : sum + Math.round(amount * 100);
  }, 0);
  const includedCount = rows.filter(row => row.enabled).length;

  useLayoutEffect(() => {
    if (!nextFocus.current) return;
    const selector = nextFocus.current === "add" ? "[data-add-cost]" : `[data-cost-label="${nextFocus.current}"]`;
    const control = ledger.current?.querySelector<HTMLElement>(selector);
    if (control) { control.focus(); nextFocus.current = null; }
  }, [rows]);
  function addCost() {
    const template = presets[preset];
    const row = { ...newDealCost(), ...template, recipient_role: defaultCostRecipient(template.category) };
    nextFocus.current = row.id;
    onAdd(row);
  }
  function removeCost(row: DealCostRow, index: number) {
    nextFocus.current = rows[index + 1]?.id ?? rows[index - 1]?.id ?? "add";
    setExpanded(null);
    onRemove(row);
  }

  return <section ref={ledger} className={styles.ledger} aria-label="Closing cost worksheet">
    <header className={styles.header}>
      <div><h3>Closing costs and recurring fees</h3><p>{rows.length ? `${includedCount} of ${rows.length} lines included` : "Add the fees and reserves for this financing."}</p></div>
      <div className={styles.add}>
        {onEditWorkingFees ? <ActionIcon icon="pencil" label="Edit working QC fees" onClick={onEditWorkingFees} /> : null}
        <label className={styles.field}><span>New cost</span>
          <Select aria-label="New cost template" value={preset} disabled={disabled || rows.length >= 100} onChange={event => setPreset(event.target.value as keyof typeof presets)}>
            {Object.entries(presets).map(([key, item]) => <option key={key} value={key}>{item.label || "Custom line item"}</option>)}
          </Select>
        </label>
        <ActionIcon icon="plus" label={"Add cost"} data-add-cost disabled={disabled || rows.length >= 100} onClick={addCost} />
      </div>
    </header>

    <div className={styles.body} role="region" aria-label="Financing cost rows">
      <table className={styles.table} role="table" aria-label="Closing cost and recurring fee line items">
        <thead><tr><th scope="col">Line item</th><th scope="col">Payment terms</th><th scope="col">Amount</th><th scope="col">Collection</th><th scope="col">Full-term amount</th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const prefix = `Cost ${index + 1}`;
          const change = (patch: Partial<DealCostRow>) => onChange(row.id, patch);
          const result = results.get(row.id);
          const role = row.recipient_role ?? defaultCostRecipient(row.category) ?? "third_party";
          const atClosing = row.timing === "closing";
          const fixedTiming = row.category === "origination" || row.category === "escrow_reserve" || !!row.legacy_field;
          const fixedBasis = !!row.legacy_field || (row.category === "origination" && row.payer === "borrower" && role === "platform");
          const canDeduct = row.payer === "borrower" || (row.payer === "investor" && !atClosing);
          const isOpen = expanded === row.id;
          const detailsId = `${id}-detail-${row.id}`;
          return <Fragment key={row.id}><tr className={styles.item} role="row">
            <td role="cell"><div className={styles.stack}>
              <label className={styles.include}><input type="checkbox" aria-label={`Include cost ${index + 1}`} checked={row.enabled} disabled={disabled} onChange={event => change({ enabled: event.target.checked })} />Line {index + 1}</label>
              <Input aria-label={`${prefix} label`} data-cost-label={row.id} value={row.label} maxLength={180} placeholder="Public item name" disabled={disabled} onChange={event => change({ label: event.target.value })} />
              <Choice label="Category" name={`${prefix} type`} value={row.category} options={DEAL_COST_CATEGORIES} disabled={disabled || !!row.legacy_field} onChange={category => change({ category })} />
              {row.legacy_field && <small>Linked to the recorded {row.category} fee</small>}
            </div></td>
            <td role="cell"><div className={styles.stack}>
              <Choice label="Paid by" name={`${prefix} payer`} value={row.payer} options={payers} disabled={disabled || !!row.legacy_field} onChange={payer => change({ payer })} />
              <Choice label="Paid to" name={`${prefix} recipient role`} value={role} options={{ platform: "QC", lender: "Lender", third_party: "Third party", escrow: "Escrow custodian" }} disabled={disabled} onChange={recipient_role => change({ recipient_role })} />
              <Choice label="When charged" name={`${prefix} timing`} value={row.timing} options={{ closing: "At closing", monthly: "Monthly", annual: "Annually" }} disabled={disabled || fixedTiming} onChange={timing => change({ timing })} />
            </div></td>
            <td role="cell"><div className={styles.stack}>
              <Choice label="Calculation" name={`${prefix} method`} value={row.method} options={{ fixed: "Fixed dollars", percent: "Percentage" }} disabled={disabled || !!row.legacy_field} onChange={method => change({ method })} />
              <label className={styles.field}><span>{row.method === "fixed" ? `Amount (${currency})` : "Rate (%)"}</span>
                <Input aria-label={`${prefix} value`} type="number" min={0} max={row.method === "percent" ? 100 : 999999999999} step={row.method === "percent" ? "0.0001" : "0.01"} placeholder="Unknown" value={row.value ?? ""} disabled={disabled} onChange={event => change({ value: event.target.value === "" ? null : Number(event.target.value) })} />
              </label>
              {row.method === "percent" && <Choice label="Percentage of" name={`${prefix} basis`} value={row.basis} options={DEAL_COST_BASES} disabled={disabled || fixedBasis} onChange={basis => change({ basis })} />}
            </div></td>
            <td role="cell"><div className={styles.stack}>
              <Choice label="How collected" name={`${prefix} collection`} value={row.settlement}
                options={{ ...(canDeduct ? { withheld: row.payer === "borrower" ? "Deduct from proceeds" : "Deduct from distributions" } : {}), separate: "Paid separately", ...(atClosing && row.payer === "borrower" ? { financed: "Finance in loan" } : {}) }}
                disabled={disabled} onChange={settlement => change({ settlement })} />
            </div></td>
            <td role="cell"><div className={styles.stack}>
              <span className={styles.mobileTotal}>Full-term amount</span>
              <strong className={styles.amount} aria-label={`${prefix} calculated amount`}>{!row.enabled || result?.status === "excluded" ? "Excluded" : amountText(result?.total_amount, pending, currency)}</strong>
              <div className={styles.rowActions} role="group" aria-label={`${prefix} actions`}><ActionIcon icon="sliders" label={`${isOpen ? "Hide" : "Show"} details for cost ${index + 1}`} aria-expanded={isOpen} aria-controls={isOpen ? detailsId : undefined} onClick={() => setExpanded(isOpen ? null : row.id)} />
              <ActionIcon icon="trash" label={`Remove cost ${index + 1}`} title={`Remove ${row.label || `cost ${index + 1}`} from this draft`} disabled={disabled} onClick={() => removeCost(row, index)} />
              </div>
            </div></td>
          </tr>
          {isOpen && <tr className={styles.detailRow} role="row"><td role="cell" colSpan={5} id={detailsId}>
            <div className={styles.detailFields}>
              <label className={styles.field}><span>Private recipient</span><Input aria-label={`${prefix} recipient`} value={row.recipient ?? ""} maxLength={180} disabled={disabled} onChange={event => change({ recipient: event.target.value })} /></label>
              {row.category === "escrow_reserve" && <Choice label="Reserve release" name={`${prefix} reserve return`} value={row.reserve_release} options={{ unknown: "Unconfirmed", maturity: "At maturity" }} disabled={disabled} onChange={reserve_release => change({ reserve_release })} />}
              {!atClosing && row.category !== "escrow_reserve" && <>
                <Choice label="Earnings treatment" name={`${prefix} earnings treatment`} value={row.earnings_treatment ?? "financing_cost"} options={{ financing_cost: "Financing cost", operating_expense: "Operating expense" }} disabled={disabled} onChange={earnings_treatment => change({ earnings_treatment })} />
                <Choice label="Coverage treatment" name={`${prefix} baseline treatment`} value={row.coverage_treatment ?? "new_cost"} options={{ new_cost: "New cost", already_in_baseline: "Already in baseline" }} disabled={disabled} onChange={coverage_treatment => change({ coverage_treatment })} />
              </>}
              <label className={styles.field}><span>Private notes</span><Textarea rows={2} maxLength={2000} aria-label={`${prefix} notes`} value={row.notes ?? ""} disabled={disabled} onChange={event => change({ notes: event.target.value })} /></label>
            </div>
          </td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
      {!rows.length && <p className={styles.empty}>No line items yet. Choose a cost above to enter the amount, payer and collection method.</p>}
    </div>
    <footer className={styles.footer}>
      <div><h4>Closing fees by payer</h4><p>{confirmed ? "One-time fees across all payers. Escrow and reserves are separate." : "Confirm your review below to calculate totals for one-time fees."}</p></div>
      <div className={styles.totals}>{payerKeys.map(payer =>
        <div key={payer}><small>{payers[payer]}</small><strong aria-label={`${payers[payer]} closing fees`}>{amountText(totals?.[payer], pending, currency)}</strong></div>
      )}<div><small>All payers</small><strong aria-label="Total closing fees">{amountText(closingFees == null ? null : closingFees / 100, pending, currency)}</strong></div></div>
      <label className={styles.confirm}><input type="checkbox" aria-label="Pricing and costs confirmed" checked={confirmed} disabled={disabled} onChange={event => onConfirm(event.target.checked)} />I have reviewed the costs for this financing.</label>
    </footer>
  </section>;
}

