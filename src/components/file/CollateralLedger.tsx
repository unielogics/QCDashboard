"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Btn, Field, Input, Select, Textarea } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import {
  collateralAssetDraft, collateralPropertyDraft, collateralAssetTypes,
  type CollateralAssetDraft, type CollateralPropertyDraft, type InvestorCollateral,
} from "@/lib/investorCollateral";
import { collateralCents, collateralCurrencyTotals, collateralNetEquity, collateralPercentage, displayCollateralAmount } from "@/lib/collateralLedger";
import styles from "./CollateralLedger.module.css";

type Item = CollateralAssetDraft | CollateralPropertyDraft;
type CommonPatch = Partial<Omit<CollateralAssetDraft, "description" | "asset_type">>;

interface LedgerProps {
  saved: InvestorCollateral;
  enabled: boolean;
  properties: CollateralPropertyDraft[];
  assets: CollateralAssetDraft[];
  locked: boolean;
  loanAmount?: number | null;
  loanCurrency?: string | null;
  changeProperty: (id: string, patch: Partial<CollateralPropertyDraft>) => void;
  changeAsset: (id: string, patch: Partial<CollateralAssetDraft>) => void;
  addProperty: (row: CollateralPropertyDraft) => void;
  addAsset: (row: CollateralAssetDraft) => void;
  removeProperty: (row: CollateralPropertyDraft) => void;
  removeAsset: (row: CollateralAssetDraft) => void;
}

export function CollateralLedger({ saved, enabled, properties, assets, locked, loanAmount, loanCurrency, changeProperty, changeAsset, addProperty, addAsset, removeProperty, removeAsset }: LedgerProps) {
  const [assetType, setAssetType] = useState<CollateralAssetDraft["asset_type"]>("equipment");
  const [expanded, setExpanded] = useState<string | null>(null);
  const focusNext = useRef<string | null>(null);
  const ledgerId = useId();
  const rows: Item[] = [...properties, ...assets];
  const totals = collateralCurrencyTotals(rows);
  const currency = loanCurrency?.trim().toUpperCase();
  const singleCurrency = totals.length === 1 ? totals[0] : null;
  const loanGroup = enabled && currency && /^[A-Z]{3}$/.test(currency) && singleCurrency?.currency === currency ? singleCurrency : null;
  const gross = collateralCents(loanAmount);
  const grossLtv = collateralPercentage(gross, loanGroup?.value ?? null);
  const overAllocated = gross != null && loanGroup?.pledge != null && loanGroup.pledge > gross ? loanGroup.pledge - gross : null;
  useEffect(() => {
    if (focusNext.current) document.getElementById(ledgerId + "-name-" + focusNext.current)?.focus();
    focusNext.current = null;
  }, [properties.length, assets.length, ledgerId]);

  function insert(row: Item) {
    if ("address" in row) addProperty(row);
    else addAsset(row);
    setExpanded(row.id);
    focusNext.current = row.id;
  }
  const canAddProperty = !locked && properties.length < 100;
  const canAddAsset = !locked && assets.length < 100;

  return <section aria-label="Collateral items" className={styles.ledger}>
    <div className={styles.toolbar}>
      <div className={styles.title}><h4>Collateral items</h4><span>{rows.length} {rows.length === 1 ? "item" : "items"}</span></div>
      <div className={styles.adders}>
        <Btn size="sm" disabled={!canAddProperty} onClick={() => insert(collateralPropertyDraft())}><Icon name="plus" size={14} />Add property</Btn>
        <div className={styles.addAsset}><Select aria-label="Type of asset to add" value={assetType} disabled={!canAddAsset} onChange={event => setAssetType(event.target.value as typeof assetType)}>{Object.entries(collateralAssetTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
          <Btn size="sm" disabled={!canAddAsset} onClick={() => insert(collateralAssetDraft({ asset_type: assetType }))}><Icon name="plus" size={14} />Add asset</Btn></div>
      </div>
    </div>
    {saved.property_options?.length ? <label className={styles.schedule}>From the real estate schedule
      <Select aria-label="Use existing real estate property" value="" disabled={!canAddProperty} onChange={event => {
        const option = saved.property_options.find(item => item.id === event.target.value);
        if (!option || properties.some(item => item.real_estate_property_id === option.id)) return;
        insert(collateralPropertyDraft({ ...option, currency: option.currency ?? "", id: crypto.randomUUID(), real_estate_property_id: option.id }));
      }}><option value="">Select a saved property</option>{saved.property_options.map(item => <option key={item.id} value={item.id} disabled={properties.some(row => row.real_estate_property_id === item.id)}>{item.label}</option>)}</Select>
    </label> : null}
    {rows.length === 0 ? <div className={styles.empty}><strong>No collateral items yet</strong><p>Add a property or choose an asset type to record its value, existing liens and share of the proposed loan.</p></div> : <>
      <table className={styles.table} aria-label="Collateral values and loan allocations">
        <thead><tr><th scope="col">Collateral item</th><th scope="col">Market value</th><th scope="col">Existing liens</th><th scope="col">Loan allocation</th><th scope="col">% of value</th><th scope="col"><span className={styles.srOnly}>Item details</span></th></tr></thead>
        <tbody>{rows.map((row, i) => {
          const property = "address" in row;
          const number = property ? i + 1 : i - properties.length + 1;
          const prefix = (property ? "Property " : "Asset ") + number;
          const category = property ? "Real estate" : collateralAssetTypes[row.asset_type];
          const equity = collateralNetEquity(row);
          const pledge = collateralCents(row.proposed_pledge_amount), capacity = collateralCents(row.available_lien_amount);
          const advance = collateralPercentage(pledge, collateralCents(row.estimated_value));
          const aboveEquity = pledge != null && equity != null && pledge > equity;
          const aboveCapacity = pledge != null && capacity != null && pledge > capacity;
          const editCommon = (patch: CommonPatch) => property ? changeProperty(row.id, patch) : changeAsset(row.id, patch);
          const shown = expanded === row.id;
          return <Fragment key={row.id}><tr className={styles.item}>
            <td className={styles.identity}><small>{category} · {row.currency || "Currency needed"}</small>
              <Input id={ledgerId + "-name-" + row.id} aria-label={prefix + (property ? " street address" : " description")} placeholder={property ? "Street address" : "Describe the asset"} disabled={locked} maxLength={property ? 250 : 300} value={property ? row.address.street : row.description} onChange={event => property ? changeProperty(row.id, { address: { ...row.address, street: event.target.value } }) : changeAsset(row.id, { description: event.target.value })} />
            </td>
            {(["estimated_value", "existing_liens_total", "proposed_pledge_amount"] as const).map((key, index) => {
              const label = ["Market value", "Existing liens", "Loan allocation"][index];
              const accessible = key === "estimated_value" ? (property ? "estimated property value" : "estimated asset value") : key === "existing_liens_total" && property ? "existing liens / mortgages" : label.toLowerCase();
              return <td key={key} data-label={label}><Input aria-label={prefix + " " + accessible} inputMode="decimal" disabled={locked} value={row[key]} placeholder="Unknown" onChange={event => editCommon({ [key]: event.target.value })} />
                {key === "proposed_pledge_amount" && (aboveEquity || aboveCapacity) ? <small className={styles.review}>{aboveEquity ? "Exceeds net equity" : "Exceeds available lien amount"}</small> : null}</td>;
            })}
            <td data-label="% of value" className={styles.ratio} aria-label={prefix + " allocation as a percentage of value"}>{advance ?? "—"}</td>
            <td className={styles.actions}><Btn size="sm" aria-expanded={shown} aria-controls={shown ? ledgerId + "-detail-" + row.id : undefined} aria-label={(shown ? "Hide" : "Show") + " details for " + prefix.toLowerCase()} onClick={() => setExpanded(shown ? null : row.id)}>{shown ? "Hide details" : "Details"}</Btn>
              {saved.can_edit ? <Btn size="sm" disabled={locked} aria-label={"Remove collateral " + prefix.toLowerCase()} title="Remove item" onClick={() => property ? removeProperty(row) : removeAsset(row)}><Icon name="trash" size={15} /></Btn> : null}</td>
          </tr>
          {shown ? <tr><td colSpan={6} className={styles.detailCell}><section id={ledgerId + "-detail-" + row.id} aria-label={prefix + " details"} className={styles.details}>
            <div className={styles.detailHeading}><strong>{prefix} details</strong><span>Net equity <b>{equity == null ? "—" : (row.currency + " " + displayCollateralAmount(equity)).trim()}</b></span></div>
            <fieldset className={styles.grid} disabled={locked}>
              {property ? <>
                {([["city", "City", 100], ["state", "State / province", 80], ["postal_code", "ZIP / postal code", 20]] as const).map(([key, label, length]) => <Field label={label} key={key}><Input aria-label={prefix + " " + (key === "postal_code" ? "postal code" : key)} maxLength={length} value={row.address[key]} onChange={event => changeProperty(row.id, { address: { ...row.address, [key]: event.target.value } })} /></Field>)}
                <Field label="Property type"><Input aria-label={prefix + " type"} maxLength={80} value={row.property_type ?? ""} onChange={event => changeProperty(row.id, { property_type: event.target.value })} /></Field>
              </> : <Field label="Asset type"><Select aria-label={prefix + " type"} value={row.asset_type} onChange={event => changeAsset(row.id, { asset_type: event.target.value as typeof assetType })}>{Object.entries(collateralAssetTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>}
              <Field label="Owner / legal entity"><Input aria-label={prefix + " owner"} maxLength={180} value={row.owner_name ?? ""} onChange={event => editCommon({ owner_name: event.target.value })} /></Field>
              <Field label="Currency"><Input aria-label={prefix + " currency"} maxLength={3} placeholder="e.g. USD" value={row.currency} onChange={event => editCommon({ currency: event.target.value.toUpperCase() })} /></Field>
              <Field label="Valuation date"><Input aria-label={prefix + " valuation date"} type="date" value={row.valuation_date ?? ""} onChange={event => editCommon({ valuation_date: event.target.value })} /></Field>
              <Field label="Available lien amount"><Input aria-label={prefix + " available lien amount"} inputMode="decimal" placeholder="Unknown" value={row.available_lien_amount} onChange={event => editCommon({ available_lien_amount: event.target.value })} /></Field>
              <Field label="Proposed lien position"><Select aria-label={prefix + " lien position"} value={row.proposed_lien_position} onChange={event => editCommon({ proposed_lien_position: event.target.value })}><option value="">Unconfirmed</option>{Array.from({ length: 10 }, (_, j) => <option key={j} value={j + 1}>{j + 1}</option>)}</Select></Field>
            </fieldset>
            <Field label="Notes / conditions"><Textarea aria-label={prefix + " notes"} disabled={locked} rows={2} maxLength={2000} value={row.notes ?? ""} onChange={event => editCommon({ notes: event.target.value })} /></Field>
            {saved.source_file_options?.length ? <details className={styles.files}><summary>Supporting files · {row.source_file_ids.length} linked</summary><div>{saved.source_file_options.map(file => <label key={file.id}><input type="checkbox" disabled={locked || (row.source_file_ids.length >= 20 && !row.source_file_ids.includes(file.id))} checked={row.source_file_ids.includes(file.id)} onChange={event => editCommon({ source_file_ids: event.target.checked ? [...row.source_file_ids, file.id] : row.source_file_ids.filter(id => id !== file.id) })} />{file.label}</label>)}</div></details> : null}
            {property && row.real_estate_property_id ? <small>Linked to the file’s real estate schedule.</small> : null}
          </section></td></tr> : null}
          </Fragment>;
        })}</tbody>
        <tfoot>{totals.map(group => <tr key={group.currency}>
          <th scope="row">Total · {group.currency || "Currency needed"}<small>{group.count} {group.count === 1 ? "item" : "items"}</small></th>
          <td data-label="Market value">{displayCollateralAmount(group.value)}</td>
          <td data-label="Existing liens">{displayCollateralAmount(group.liens)}{group.equity != null ? <small>Net equity {displayCollateralAmount(group.equity)}</small> : null}</td>
          <td data-label="Loan allocation">{displayCollateralAmount(group.pledge)}</td>
          <td data-label="% of value">{group.advance ?? "—"}</td><td />
        </tr>)}</tfoot>
      </table>
      <div className={styles.notes}><p>Loan allocation is the portion of the proposed loan assigned to each item. Its percentage is allocation divided by market value. Enter 0 for a confirmed zero. A dash means a figure cannot yet be calculated.</p>
      {overAllocated != null && loanGroup ? <p className={styles.review}><strong>Review loan allocations.</strong> The allocated total exceeds the proposed loan by {loanGroup.currency} {displayCollateralAmount(overAllocated)}.</p> : null}
      {loanAmount != null && enabled ? <p><strong>Whole-loan LTV {grossLtv ?? "—"}</strong> · {grossLtv ? "Gross loan amount divided by total collateral value." : "Requires a positive total valuation in the loan currency for every item."}</p> : null}</div>
    </>}
  </section>;
}
