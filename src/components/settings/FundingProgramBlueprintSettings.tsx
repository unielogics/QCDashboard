"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, Callout, CellChip, Input, Select } from "@/components/ds";
import type { FundingProgramCatalogItem, FundingProgramReadiness } from "@/lib/fundingPrograms";
import styles from "./FundingProgramEditor.module.css";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
export function blueprintReadinessMeta(status: FundingProgramReadiness["status"] | undefined) {
  if (status === "ready") return { label: "Blueprint ready", tone: "ok" as const };
  if (status === "partial") return { label: "Blueprint partial", tone: "warn" as const };
  if (status === "blocked") return { label: "Blueprint setup required", tone: "bad" as const };
  return { label: status === "not_applicable" ? "Outside blueprint scope" : "Blueprint unchecked", tone: "mut" as const };
}

type Health = { overall: "ok" | "warn" | "fail"; checked_at: string; note: string; checks: Array<{ key: string; name: string; status: "ok" | "warn" | "fail"; detail: string; target: string }> };
export function BlueprintConfigurationHealth({ call, revision }: { call: Call; revision: string }) {
  const [value, setValue] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { let active = true; call<Health>("/admin/funding-programs/blueprint-health").then((next) => { if (active) { setValue(next); setError(""); } }).catch(() => { if (active) setError("Configuration checks are unavailable. Retry to refresh their status."); }); return () => { active = false; }; }, [call, revision, refresh]);
  const tone = value?.overall === "ok" ? "ok" : value?.overall === "fail" ? "bad" : "warn";
  return <details className={styles.details}>
    <summary>Blueprint configuration <CellChip tone={tone}>{error ? "Check unavailable" : value ? value.overall === "ok" ? "Ready" : value.overall === "fail" ? "Setup required" : "Partially configured" : "Checking…"}</CellChip></summary>
    <div className={styles.stack}>{error ? <Callout tone="warn">{error}</Callout> : null}{value?.checks.map((check) => <Callout key={check.key} tone={check.status === "fail" ? "bad" : check.status}><strong>{check.name}</strong><p>{check.detail}</p><a href={check.target}>Review configuration</a></Callout>)}<p className={styles.muted}>{value?.note}</p><Btn onClick={() => setRefresh((current) => current + 1)}>Refresh checks</Btn></div>
  </details>;
}

type FieldSpec = [string, string, "number" | "date" | "text" | Array<[string, string]>];
const TERM_FIELDS: FieldSpec[] = [
  ["minimum_amount", "Minimum gross financing ($)", "number"], ["maximum_amount", "Maximum gross financing ($)", "number"],
  ["minimum_term_months", "Shortest repayment (months)", "number"], ["maximum_term_months", "Longest repayment (months)", "number"],
  ["pricing_basis", "Published pricing basis", [["interest_rate", "Note interest rate"], ["apr", "APR (payment model unavailable)"], ["factor_rate", "Factor (outside term blueprint)"], ["file_specific", "File-specific pricing"]]],
  ["minimum_pricing", "Minimum fixed note interest (%)", "number"], ["maximum_pricing", "Maximum fixed note interest (%)", "number"],
  ["source_reference", "Commercial terms source", "text"], ["effective_date", "Terms effective date", "date"],
];
const MODEL_FIELDS: FieldSpec[] = [
  ["amortization", "Repayment calculation", [["level_payment", "Level monthly payments"]]],
  ["pricing_mode", "Pricing model", [["fixed", "Fixed note interest"], ["indexed", "Index plus margin"]]],
  ["policy_source", "Sizing policy source", "text"],
  ["sizing_method", "Capacity method", [["dscr", "Earnings and debt coverage"], ["revenue_percentage", "Percentage of annual revenue"], ["dscr_and_revenue", "Both coverage and revenue limits"]]],
  ["minimum_dscr", "Required debt coverage ratio", "number"],
  ["earnings_basis", "Eligible earnings", [["reported_profit", "Reported business profit"], ["profit_plus_addbacks", "Profit plus selected add-backs"]]],
  ["revenue_multiplier", "Revenue multiplier (0.40 means 40%)", "number"],
  ["debt_balance_treatment", "Existing balance treatment for revenue cap", [["none", "No balance subtraction under this policy"], ["subtract", "Subtract business debt balances"]]],
];
const INDEX_FIELDS: FieldSpec[] = [
  ["index_name", "Approved index name", "text"], ["index_rate_pct", "Index rate (%)", "number"],
  ["index_as_of", "Index observed on", "date"], ["index_valid_through", "Approved index valid through", "date"],
  ["minimum_margin_pct", "Minimum margin (%)", "number"], ["maximum_margin_pct", "Maximum margin (%)", "number"],
];
const FEE_FIELDS: FieldSpec[] = [
  ["fee_treatment", "Fee treatment", [["none", "Explicitly no modeled fees"], ["deducted", "Deduct fees from gross principal"], ["financed", "Include fees in the gross note"]]],
  ["fee_basis", "Percentage calculated on", [["gross_principal", "Gross note principal"], ["net_proceeds", "Net proceeds"]]],
  ["minimum_fee_pct", "Minimum total fee (%)", "number"], ["maximum_fee_pct", "Maximum total fee (%)", "number"],
  ["minimum_fixed_fee", "Minimum fixed fees ($)", "number"], ["maximum_fixed_fee", "Maximum fixed fees ($)", "number"],
];
const ALL_MODEL_FIELDS = [...MODEL_FIELDS, ...INDEX_FIELDS, ...FEE_FIELDS];

function initialForm(program: FundingProgramCatalogItem): Record<string, string> {
  const current = [...(program.draft_commercial_terms || [])].sort((a, b) => b.version - a.version)[0] || program.published_commercial_terms;
  const config = current?.analysis_config as Record<string, unknown> | null | undefined;
  return Object.fromEntries([...TERM_FIELDS.map(([key]) => [key, String((current as unknown as Record<string, unknown> | undefined)?.[key] ?? "")]),
    ...ALL_MODEL_FIELDS.map(([key]) => [key, String(config?.[key] ?? "")]),
    ["allowed_addbacks", (config?.allowed_addbacks as string[] || []).join(",")]]);
}

export function FundingProgramBlueprintSettings({ program, call, onChange, onDirtyChange, disabled = false }: {
  program: FundingProgramCatalogItem; call: Call; onChange: (rows: FundingProgramCatalogItem[]) => void; onDirtyChange: (dirty: boolean) => void; disabled?: boolean;
}) {
  const initial = useMemo(() => initialForm(program), [program]);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useEffect(() => { setForm(initial); setError(""); }, [initial]);
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  const readiness = program.blueprint_readiness;
  const meta = blueprintReadinessMeta(readiness?.status);
  const issues = [...new Map((readiness?.issues || []).map((issue) => [issue.code, issue])).values()];
  const latestDraft = [...(program.draft_commercial_terms || [])].sort((a, b) => b.version - a.version)[0];
  const current = latestDraft || program.published_commercial_terms;

  function fields(specs: FieldSpec[]) { return <div className="fldgrid two">{specs.map(([key, label, type]) => <label className="fld" key={key}><span>{label}</span>{Array.isArray(type) ? <Select aria-label={label} value={form[key]} onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))}><option value="">Not configured</option>{type.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</Select> : <Input aria-label={label} type={type} min={type === "number" ? 0 : undefined} step={type === "number" ? "any" : undefined} value={form[key]} onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))} />}</label>)}</div>; }
  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const values = (specs: FieldSpec[]) => Object.fromEntries(specs.map(([key, , type]) => [key, form[key] === "" ? null : type === "number" ? Number(form[key]) : form[key]]));
      const next = await call<FundingProgramCatalogItem[]>(`/admin/funding-programs/${program.program_key}/commercial-terms`, { method: "POST", body: JSON.stringify({
        ...values(TERM_FIELDS), qc_fee_cap_percent: current?.qc_fee_cap_percent ?? null,
        qc_fee_default_percent: current?.qc_fee_default_percent ?? null, disclosures: current?.disclosures || [],
        analysis_config: { ...values(ALL_MODEL_FIELDS), allowed_addbacks: form.allowed_addbacks ? form.allowed_addbacks.split(",") : [] },
        reason: "Saved blueprint calculation configuration", confirmed: true,
      }) });
      onChange(next); setNotice("Calculation draft saved. Published settings remain in effect until you publish this draft.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The calculation draft could not be saved."); }
    finally { setBusy(false); }
  }
  async function publish() {
    if (!latestDraft || dirty) return;
    setBusy(true); setError("");
    try {
      const next = await call<FundingProgramCatalogItem[]>(`/admin/funding-programs/${program.program_key}/commercial-terms/${latestDraft.id}/publish`, { method: "POST", body: JSON.stringify({ reason: "Published reviewed blueprint calculation configuration" }) });
      onChange(next); setNotice("The reviewed terms version is published. Readiness now reflects the live configuration.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The calculation draft could not be published."); }
    finally { setBusy(false); }
  }
  return <section data-validation-target="Blueprint calculation" aria-label="Blueprint calculation settings">
    <div className={styles.row}><h3>Blueprint analysis</h3><CellChip tone={meta.tone}>{meta.label}</CellChip></div>
    <p className={styles.muted}>Configuration status describes what this program can calculate. A client’s missing documents or financial results do not change it.</p>
    {readiness ? <div className={styles.chips}>{Object.entries(readiness.capabilities).map(([key, available]) => <CellChip key={key} tone={available ? "ok" : "warn"}>{key.replaceAll("_", " ")}: {available ? "configured" : "pending"}</CellChip>)}</div> : null}
    {issues.length ? <ul>{issues.map((issue) => <li key={issue.code}>{issue.message} <span className={styles.muted}>({issue.target})</span></li>)}</ul> : null}
    {disabled ? <Callout tone="warn">Save or discard the program criteria and availability edits before changing calculation settings.</Callout> : null}
    {readiness?.status === "not_applicable" ? <p className={styles.muted}>This program is outside the business term-loan blueprint scope.</p> : <details className={styles.details}><summary>Configure calculation policy {dirty ? "· unsaved changes" : latestDraft ? `· draft v${latestDraft.version}` : ""}</summary><fieldset disabled={busy || disabled} className={styles.stack}>
      <p className={styles.muted}>Enter the approved lender terms and their sources. Blank values keep the affected calculation pending. The published criteria version is maintained separately above.</p>
      {fields(TERM_FIELDS)}{fields(MODEL_FIELDS)}
      {form.earnings_basis === "profit_plus_addbacks" ? <div className={styles.checks}>{["interest", "depreciation", "amortization"].map((key) => <label key={key}><input type="checkbox" checked={form.allowed_addbacks.split(",").includes(key)} onChange={(event) => setForm((previous) => ({ ...previous, allowed_addbacks: event.target.checked ? [...previous.allowed_addbacks.split(",").filter(Boolean), key].join(",") : previous.allowed_addbacks.split(",").filter((item) => item !== key).join(",") }))} />{key}</label>)}</div> : null}
      {form.pricing_mode === "indexed" ? fields(INDEX_FIELDS) : null}{fields(FEE_FIELDS)}
      {error ? <Callout tone="bad">{error}</Callout> : null}{notice ? <Callout tone="ok">{notice}</Callout> : null}
      <div className={styles.actionRow}><Btn disabled={!dirty || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save calculation draft"}</Btn><Btn variant="pri" disabled={!latestDraft || dirty || busy} onClick={() => void publish()}>Publish saved calculation</Btn></div>
      <p className={styles.muted}>Published terms {program.published_commercial_terms ? `v${program.published_commercial_terms.version}` : "not configured"}. Publishing incomplete settings does not enable unsupported numeric ranges.</p>
    </fieldset></details>}
  </section>;
}
