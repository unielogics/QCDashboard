"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Btn, Callout, CellChip, Field, Input, Select } from "@/components/ds";
import type { FundingProgramCatalogItem, FundingProgramReadiness } from "@/lib/fundingPrograms";
import { ProgramSettingLabel } from "./ProgramSettingLabel";
import { ALL_MODEL_FIELDS, BANK_METRICS, FEE_FIELDS, INDEX_FIELDS, MODEL_FIELDS, PRICING_FIELDS, TERM_FIELDS, type FieldSpec } from "./fundingProgramCalculationFields";
import formStyles from "./FundingProgramBlueprintSettings.module.css";
import styles from "./FundingProgramEditor.module.css";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
export function blueprintReadinessMeta(status: FundingProgramReadiness["status"] | undefined) {
  if (status === "ready") return { label: "Blueprint ready", tone: "ok" as const };
  if (status === "partial") return { label: "Blueprint partial", tone: "warn" as const };
  if (status === "blocked") return { label: "Blueprint setup required", tone: "bad" as const };
  return { label: status === "not_applicable" ? "Outside blueprint scope" : "Blueprint unchecked", tone: "mut" as const };
}

type Health = { overall: "ok" | "warn" | "fail"; checked_at: string; note: string; checks: Array<{ key: string; name: string; status: "ok" | "warn" | "fail"; detail: string; target: string }> };
const PUBLIC_PLAYBOOK_CHECKS = new Set(["mobile_playbook", "mobile_bot_check", "mobile_plaid_redirect"]);
const PUBLIC_PLAYBOOK_SETTINGS = "/settings?section=connections#public-playbook";

export function BlueprintConfigurationHealth({
  call,
  revision,
  publicPlaybookOnly = false,
}: {
  call: Call;
  revision?: string;
  publicPlaybookOnly?: boolean;
}) {
  const [value, setValue] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    call<Health>("/admin/funding-programs/blueprint-health").then((next) => {
      if (active) {
        setValue(next);
        setError("");
      }
    }).catch(() => {
      if (active) setError("Configuration checks are unavailable. Retry to refresh their status.");
    });
    return () => { active = false; };
  }, [call, revision, refresh]);

  const checks = value?.checks.filter((check) => !publicPlaybookOnly || PUBLIC_PLAYBOOK_CHECKS.has(check.key)) ?? [];
  const missingChecks = publicPlaybookOnly && value !== null && checks.length !== PUBLIC_PLAYBOOK_CHECKS.size;
  const publicStatus = checks.some((check) => check.status === "fail") ? "fail"
    : checks.some((check) => check.status === "warn") ? "warn" : "ok";
  const overall = publicPlaybookOnly ? publicStatus : value?.overall;
  const states = {
    ok: { label: "Ready", tone: "ok" },
    warn: { label: "Partially configured", tone: "warn" },
    fail: { label: "Setup required", tone: "bad" },
  } as const;
  const status = error || missingChecks ? { label: "Check unavailable", tone: "warn" as const }
    : value && overall ? states[overall]
    : { label: "Checking…", tone: "warn" as const };

  return <details className={styles.details} id={publicPlaybookOnly ? "public-playbook" : undefined} open={publicPlaybookOnly || undefined}>
    <summary>{publicPlaybookOnly ? "Public Playbook activation" : "Blueprint configuration"} <CellChip tone={status.tone}>{status.label}</CellChip></summary>
    <div className={styles.stack}>
      {error ? <Callout tone="warn">{error}</Callout> : null}
      {missingChecks ? <Callout tone="warn">Public Playbook activation checks are unavailable. Refresh to check again.</Callout> : null}
      {checks.map((check) => <Callout key={check.key} tone={check.status === "fail" ? "bad" : check.status}>
        <strong>{check.name}</strong>
        <p>{check.detail}</p>
        {check.target && check.target !== PUBLIC_PLAYBOOK_SETTINGS ? <Link href={check.target}>Review configuration</Link> : null}
      </Callout>)}
      {value?.note ? <p className={styles.muted}>{value.note}</p> : null}
      {!publicPlaybookOnly ? <Link href={PUBLIC_PLAYBOOK_SETTINGS}>Public Playbook activation settings</Link> : null}
      <Btn onClick={() => setRefresh((current) => current + 1)}>Refresh checks</Btn>
    </div>
  </details>;
}

const COMMERCIAL_FIELDS = [...TERM_FIELDS, ...PRICING_FIELDS.filter(field => !["amortization", "pricing_mode"].includes(field.key))];
function latestCalculationDraft(program: FundingProgramCatalogItem) {
  return [...(program.draft_commercial_terms || [])].filter(row => row.version > (program.published_commercial_terms?.version || 0)).sort((a, b) => b.version - a.version)[0];
}
function initialForm(program: FundingProgramCatalogItem): Record<string, string> {
  const current = latestCalculationDraft(program) || program.published_commercial_terms;
  const config = current?.analysis_config;
  const lookup = config as Record<string, unknown> | null | undefined;
  const fields = Object.fromEntries([...COMMERCIAL_FIELDS.map(({ key }) => [key, String((current as unknown as Record<string, unknown> | undefined)?.[key] ?? "")]),
    ...ALL_MODEL_FIELDS.map(({ key }) => [key, String(lookup?.[key] ?? "")]),
    ["sizing_method", config?.sizing_method || ""], ["allowed_addbacks", (config?.allowed_addbacks || []).join(",")]]);
  for (const [metric] of BANK_METRICS) {
    const check = config?.bank_checks?.find(row => row.metric === metric);
    fields[`bank_${metric}_enabled`] = check ? "1" : "";
    fields[`bank_${metric}_minimum`] = String(check?.minimum ?? "");
    fields[`bank_${metric}_maximum`] = String(check?.maximum ?? "");
  }
  return fields;
}
const CAPABILITIES = [
  ["screening", "Eligibility screening", "Published criteria can be checked against confirmed facts."],
  ["capacity", "Funding range", "Approved sizing rules can calculate conditional capacity."],
  ["payment", "Payment illustration", "Supported published pricing can calculate payments."],
  ["future_planning", "Future planning", "Approved rules can analyze the applicable planning inputs."],
] as const;
export function FundingProgramBlueprintSettings({ program, call, onChange, onDirtyChange, disabled = false, onNavigate }: {
  program: FundingProgramCatalogItem; call: Call; onChange: (rows: FundingProgramCatalogItem[]) => void; onDirtyChange: (dirty: boolean) => void; disabled?: boolean; onNavigate: (target: string) => void;
}) {
  const initial = useMemo(() => initialForm(program), [program]);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const initialKey = JSON.stringify(initial);
  const hydratedInitial = useRef(initialKey);
  useEffect(() => {
    if (hydratedInitial.current === initialKey) return;
    hydratedInitial.current = initialKey;
    setForm(initial); setError("");
  }, [initial, initialKey]);
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  const readiness = program.blueprint_readiness;
  const meta = blueprintReadinessMeta(readiness?.status);
  const issues = [...new Map((readiness?.issues || []).map(issue => [issue.code, issue])).values()];
  const latestDraft = latestCalculationDraft(program);
  const current = latestDraft || program.published_commercial_terms;
  const earnings = ["dscr", "dscr_and_revenue"].includes(form.sizing_method);
  const revenue = ["revenue_percentage", "dscr_and_revenue"].includes(form.sizing_method);
  const enabledBank = BANK_METRICS.filter(([key]) => form[`bank_${key}_enabled`] === "1");
  const usesBank = revenue && form.revenue_basis === "bank_deposits" || enabledBank.length > 0;
  const publishedEarningsMinimum = program.published_version?.financial_limits?.minimum_annual_ebitda != null;
  function change(key: string, value: string) { setForm(previous => ({ ...previous, [key]: value })); }
  function setCapacity(kind: "earnings" | "revenue", checked: boolean) {
    const e = kind === "earnings" ? checked : earnings, r = kind === "revenue" ? checked : revenue;
    change("sizing_method", e && r ? "dscr_and_revenue" : e ? "dscr" : r ? "revenue_percentage" : "");
  }
  function fields(specs: FieldSpec[]) {
    return <div className={formStyles.grid}>{specs.map(spec => <div key={spec.key} data-validation-target={spec.label}>
      <Field label={<ProgramSettingLabel label={spec.label} meaning={spec.meaning} example={spec.example} />}>
        {Array.isArray(spec.type) ? <Select aria-label={spec.label} value={form[spec.key]} onChange={event => change(spec.key, event.target.value)}>
          <option value="">Not configured</option>{spec.type.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</Select>
          : <Input aria-label={spec.label} type={spec.type} min={spec.type === "number" ? 0 : undefined} step={spec.key === "bank_lookback_months" || spec.key.endsWith("term_months") ? 1 : "any"} max={spec.key === "bank_lookback_months" ? 12 : undefined} value={form[spec.key]} onChange={event => change(spec.key, event.target.value)} />}
      </Field></div>)}</div>;
  }
  function modelFields(keys: string[]) { return fields(MODEL_FIELDS.filter(spec => keys.includes(spec.key))); }
  async function save() {
    setBusy("save"); setError(""); setNotice("");
    try {
      const values = (specs: FieldSpec[]) => Object.fromEntries(specs.map(({ key, type }) => [key, form[key] === "" ? null : type === "number" ? Number(form[key]) : form[key]]));
      const config = { ...values(ALL_MODEL_FIELDS), sizing_method: form.sizing_method || null,
        allowed_addbacks: form.allowed_addbacks ? form.allowed_addbacks.split(",") : [],
        bank_checks: enabledBank.map(([metric]) => ({ metric,
          minimum: form[`bank_${metric}_minimum`] === "" ? null : Number(form[`bank_${metric}_minimum`]),
          maximum: form[`bank_${metric}_maximum`] === "" ? null : Number(form[`bank_${metric}_maximum`]) })),
        ...(form.fee_treatment === "none" ? { minimum_fee_pct: null, maximum_fee_pct: null, minimum_fixed_fee: null, maximum_fixed_fee: null, fee_basis: null } : {}) };
      const next = await call<FundingProgramCatalogItem[]>(`/admin/funding-programs/${program.program_key}/commercial-terms`, { method: "POST", body: JSON.stringify({
        ...values(COMMERCIAL_FIELDS), qc_fee_cap_percent: current?.qc_fee_cap_percent ?? null,
        qc_fee_default_percent: current?.qc_fee_default_percent ?? null, disclosures: current?.disclosures || [],
        analysis_config: config, reason: "Saved product-specific blueprint calculation configuration", confirmed: true,
      }) });
      onChange(next); setNotice("Calculation draft saved. The live version is unchanged until you publish this draft.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The calculation draft could not be saved."); }
    finally { setBusy(""); }
  }
  async function publish() {
    if (!latestDraft || dirty) return;
    setBusy("publish"); setError(""); setNotice("");
    try {
      const next = await call<FundingProgramCatalogItem[]>(`/admin/funding-programs/${program.program_key}/commercial-terms/${latestDraft.id}/publish`, { method: "POST", body: JSON.stringify({ reason: "Published reviewed product-specific blueprint calculation configuration" }) });
      onChange(next); setNotice("Calculation version published. The live capabilities below now reflect that version.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The calculation draft could not be published."); }
    finally { setBusy(""); }
  }
  const sectionHeading = (label: string, text: string) => <div className={formStyles.sectionHeading}><h4>{label}</h4><p>{text}</p></div>;
  return <section className={formStyles.root} data-validation-target="Blueprint calculation" aria-label="Blueprint calculation settings">
    <header className={formStyles.heading}><div><h3>Blueprint analysis</h3><p>Choose what this product counts, then publish the approved calculation version.</p></div><CellChip tone={meta.tone}>{meta.label}</CellChip></header>
    <div className={formStyles.live} aria-label="Live blueprint capabilities"><div className={styles.row}><strong>Live configuration</strong><CellChip tone="mut">Criteria {readiness?.criteria_version ? `v${readiness.criteria_version}` : "not published"}</CellChip><CellChip tone="mut">Calculation {readiness?.terms_version ? `v${readiness.terms_version}` : "not published"}</CellChip></div>
      <div className={formStyles.capabilities}>{CAPABILITIES.map(([key, title, description]) => <div key={key}><span><strong>{title}</strong><CellChip tone={readiness?.capabilities[key] ? "ok" : "warn"}>{readiness?.capabilities[key] ? "Configured" : "Pending"}</CellChip></span><small>{description}</small></div>)}</div>
      {issues.length ? <details className={formStyles.issues}><summary>{issues.length} live configuration {issues.length === 1 ? "item needs" : "items need"} attention</summary><ul>{issues.map(issue => <li key={issue.code}><span>{issue.message}</span><button type="button" onClick={() => onNavigate(issue.target)}>Review →</button></li>)}</ul></details> : null}
      <p className={styles.muted}>These statuses describe the published configuration. A client's missing data leaves their range pending without changing this program's status.</p>
    </div>
    {readiness?.status === "not_applicable" ? <Callout tone="warn">This program is outside the current business term-loan blueprint scope. Its existing program settings remain available in the other tabs.</Callout> : <>
      <div className={formStyles.draftHeading}><div><h4>{dirty ? "Unsaved calculation edits" : latestDraft ? `Calculation draft v${latestDraft.version}` : "Edit calculation policy"}</h4><p>Save a partial draft at any time. Unticked checks do not count. Publishing enables only the capabilities supported by that version.</p></div><CellChip tone={dirty || latestDraft ? "warn" : "mut"}>{dirty ? "Not saved" : latestDraft ? "Saved, not live" : "Editing from live version"}</CellChip></div>
      {disabled ? <Callout tone="warn">Program details or criteria have unsaved edits. Save those first, or discard the calculation edits to return to them. <Btn onClick={() => onNavigate("Program review note")}>Review program changes</Btn></Callout> : null}
      <fieldset disabled={Boolean(busy) || disabled} className={formStyles.sections}>
        <section data-validation-target="Commercial terms">{sectionHeading("Terms & pricing", "Use the approved lender limits and pricing source. Empty values keep the affected calculation pending.")}{fields(TERM_FIELDS)}{fields(PRICING_FIELDS.filter(spec => !["minimum_pricing", "maximum_pricing"].includes(spec.key)))}
          {form.pricing_basis && form.pricing_basis !== "interest_rate" ? <Callout tone="warn">{form.pricing_basis === "file_specific" ? "File-specific pricing cannot produce a payment or funding range in the current term model. Published note-interest rates are required for that model." : "APR and factor rates do not substitute for note interest in this term model. This selection leaves the affected calculations pending."}</Callout> : null}
          {form.pricing_mode === "indexed" ? fields(INDEX_FIELDS) : fields(PRICING_FIELDS.filter(spec => ["minimum_pricing", "maximum_pricing"].includes(spec.key)))}
        </section>
        <section>{sectionHeading("What counts toward capacity?", "Tick the methods this product uses. Both selected means the lower of the two limits applies.")}
          <div className={formStyles.methodChoices}>
            <div><label><input type="checkbox" aria-label="Count earnings and debt coverage" checked={earnings} onChange={event => setCapacity("earnings", event.target.checked)} /><span><strong>Earnings & debt coverage</strong><small>Uses eligible annual profit and existing debt payments.</small></span></label><ProgramSettingLabel helpOnly label="Earnings and debt coverage" meaning="Tick to size from eligible annual profit and debt service. Untick when the product does not count tax earnings. Separate published earnings criteria still apply." example="Tick only revenue/deposits for a bank-based product that does not assess tax profit." /></div>
            <div><label><input type="checkbox" aria-label="Count revenue or bank deposits" checked={revenue} onChange={event => setCapacity("revenue", event.target.checked)} /><span><strong>Revenue / bank-deposit limit</strong><small>Uses the approved percentage of the chosen revenue base.</small></span></label><ProgramSettingLabel helpOnly label="Revenue or bank deposits" meaning="Tick to apply the approved multiplier to reported annual revenue or eligible business deposits. If earnings is also ticked, the smaller capacity limit is used." example="An annualized eligible-deposit base of $360,000 with an approved 0.40 multiplier caps financing at $144,000 before selected balance treatment." /></div>
          </div>
          {!earnings && !revenue ? <p className={styles.muted}>No capacity method is selected. You can save this draft; the funding range remains pending.</p> : null}
          {modelFields(["policy_source"])}
          {earnings ? modelFields(["minimum_dscr", "earnings_basis"]) : publishedEarningsMinimum ? <><Callout tone="warn">Published eligibility criteria include an earnings minimum. Those criteria still need eligible earnings even if debt coverage is unticked. <Btn onClick={() => onNavigate("Eligibility checks")}>Review eligibility checks</Btn></Callout>{modelFields(["earnings_basis"])}</> : null}
          {(earnings || publishedEarningsMinimum) && form.earnings_basis === "profit_plus_addbacks" ? <div className={formStyles.addbacks}><strong>Count only these approved add-backs</strong>{["interest", "depreciation", "amortization"].map(key => <div key={key}><label><input type="checkbox" aria-label={`Count ${key} add-back`} checked={form.allowed_addbacks.split(",").includes(key)} onChange={event => change("allowed_addbacks", event.target.checked ? [...form.allowed_addbacks.split(",").filter(Boolean), key].join(",") : form.allowed_addbacks.split(",").filter(item => item !== key).join(","))} />{key[0].toUpperCase() + key.slice(1)}</label><ProgramSettingLabel helpOnly label={`${key} add-back`} meaning="Adds this confirmed adjustment to reported business profit only when selected and allowed by this program. Do not double-count an amount already included in eligible earnings." example={`An approved $5,000 ${key} adjustment increases $80,000 reported profit to $85,000 eligible earnings.`} /></div>)}</div> : null}
          {revenue ? modelFields(["revenue_basis", "revenue_multiplier", "debt_balance_treatment"]) : null}
          {revenue && form.revenue_basis === "bank_deposits" && !earnings && !publishedEarningsMinimum ? <Callout tone="ok">This sizing method uses bank statements. Tax profit and add-backs do not count toward its capacity. Separate published eligibility and document rules still apply.</Callout> : null}
        </section>
        <section data-validation-target="Bank statement checks">{sectionHeading("Optional bank-statement checks", "Tick only the metrics this product counts. Each selected check uses an approved minimum, maximum, or both across the chosen lookback.")}
          {usesBank ? modelFields(["bank_lookback_months"]) : null}
          <div className={formStyles.bankChecks}>{BANK_METRICS.map(([metric, label, meaning, example]) => <div key={metric} className={formStyles.bankCheck}>
            <div className={formStyles.bankCheckHeading}><label><input type="checkbox" aria-label={`Count ${label.toLowerCase()}`} checked={form[`bank_${metric}_enabled`] === "1"} onChange={event => change(`bank_${metric}_enabled`, event.target.checked ? "1" : "")} /><strong>{label}</strong></label><ProgramSettingLabel helpOnly label={label} meaning={meaning} example={example} /></div>
            {form[`bank_${metric}_enabled`] === "1" ? <div className={formStyles.grid}>{(["minimum", "maximum"] as const).map(bound => <Field key={bound} label={<ProgramSettingLabel label={`${bound === "minimum" ? "Minimum" : "Maximum"} ${label.toLowerCase()}`} meaning={`${bound === "minimum" ? "Lower" : "Upper"} approved limit for this selected metric. Leave the other bound blank if it does not apply. At least one bound is needed for this check to count.`} example={example} />}><Input aria-label={`${bound === "minimum" ? "Minimum" : "Maximum"} ${label.toLowerCase()}`} type="number" step={metric === "negative_balance_days" || metric === "nsf_or_overdraft_count" ? 1 : "any"} value={form[`bank_${metric}_${bound}`]} onChange={event => change(`bank_${metric}_${bound}`, event.target.value)} /></Field>)}</div> : null}
          </div>)}</div>
          <p className={styles.muted}>Source values remain unknown when evidence is missing. A zero event count must be confirmed explicitly. Bank withdrawals do not automatically become expenses, debt service, or tax profit.</p>
        </section>
        <section>{sectionHeading("Fees & proceeds", "Select the approved treatment of all modeled fees. No fees is an explicit choice.")}{fields(FEE_FIELDS.filter(spec => spec.key === "fee_treatment"))}
          {form.fee_treatment === "none" && (current?.qc_fee_default_percent || 0) > 0 ? <Callout tone="warn">The published QC fee is positive. A no-fee model would conflict with that fee and will leave the affected calculations pending.</Callout> : null}
          {form.fee_treatment === "deducted" || form.fee_treatment === "financed" ? fields(FEE_FIELDS.filter(spec => spec.key !== "fee_treatment")) : null}
        </section>
      </fieldset>
      {error ? <Callout tone="bad">{error}</Callout> : null}{notice ? <div role="status"><Callout tone="ok">{notice}</Callout></div> : null}
      <div className={formStyles.publishActions}><div><strong>{program.published_commercial_terms ? `Live calculation v${program.published_commercial_terms.version}` : "No live calculation version"}</strong><p>{dirty ? "Save these edits before publishing. The live capabilities above have not changed." : latestDraft ? "Publish the saved calculation to apply its approved values to new analysis." : "Edit and save a draft to prepare a new calculation version."}</p></div><div className={styles.actionRow}>
        {dirty ? <Btn disabled={Boolean(busy)} onClick={() => { setForm(initial); setError(""); setNotice("Unsaved calculation edits discarded."); }}>Discard calculation edits</Btn> : null}
        <Btn disabled={!dirty || Boolean(busy) || disabled} onClick={() => void save()}>{busy === "save" ? "Saving…" : "Save calculation draft"}</Btn>
        <Btn variant="pri" disabled={!latestDraft || dirty || Boolean(busy) || disabled} onClick={() => void publish()}>{busy === "publish" ? "Publishing…" : "Publish saved calculation"}</Btn>
      </div></div>
    </>}
  </section>;
}
