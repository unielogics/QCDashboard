"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Btn, Callout, CellChip, Input, Select } from "@/components/ds";
import { useConfirmAction } from "@/components/design-system/ConfirmationProvider";
import { useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import { ultraFlexPolicyIssues, type UltraFlexBankConfig, type UltraFlexBankPolicy } from "@/lib/ultraflexStaff";
import styles from "./FundingProgramEditor.module.css";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
const PATH = "/admin/funding-programs/ultraflex-bank-screen";

export function UltraFlexBankScreenSettings(props: { call: Call; onDirtyChange: (dirty: boolean) => void; disabled?: boolean }) {
  const identity = useCurrentUser();
  if (!identity.authReady || identity.data?.role !== Role.SUPER_ADMIN) return null;
  return <ScopedBankSettings key={identity.authScope} {...props} />;
}

function ScopedBankSettings({ call, onDirtyChange, disabled = false }: { call: Call; onDirtyChange: (dirty: boolean) => void; disabled?: boolean }) {
  const confirmAction = useConfirmAction();
  const [saved, setSaved] = useState<UltraFlexBankPolicy | null>(null);
  const [draft, setDraft] = useState<UltraFlexBankPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [validation, setValidation] = useState<string[]>([]);
  const active = useRef(true), lock = useRef(false);
  const dirty = Boolean(saved && draft && JSON.stringify(saved) !== JSON.stringify(draft));
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true); setError("");
    try {
      const value = await call<UltraFlexBankPolicy>(PATH, { signal });
      if (!active.current || signal?.aborted) return;
      setSaved(value); setDraft(value); setUnavailable(false); setUncertain(false); setValidation([]);
    } catch (cause) {
      if (!active.current || signal?.aborted) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) { setUnavailable(true); setSaved(null); setDraft(null); }
      else setError("UltraFlex bank criteria could not be loaded. Refresh to try again.");
    } finally { if (active.current && !signal?.aborted) setBusy(false); }
  }, [call]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  if (unavailable) return null;
  function update(key: keyof UltraFlexBankConfig, value: string) {
    setNotice(""); setValidation([]);
    setDraft(current => current ? { ...current, bank: { ...current.bank, [key]: ["min_qualifying_deposits", "min_true_adb"].includes(key) ? value : value === "" ? NaN : Number(value) } } : current);
  }
  async function save() {
    if (!draft || !saved || busy || disabled || uncertain || lock.current) return;
    const issues = ultraFlexPolicyIssues(draft.bank); setValidation(issues); setNotice(""); setError("");
    if (issues.length) return;
    if (!await confirmAction({ title: "Publish UltraFlex bank criteria?", body: "These bank-screen settings take effect for the next assessment. Saved case assessments keep the policy version they used. This does not publish the other program criteria.", confirmLabel: "Publish bank criteria" })) return;
    lock.current = true; setBusy(true);
    try {
      const value = await call<UltraFlexBankPolicy>(PATH, { method: "PUT", body: JSON.stringify({ expected_version: saved.version, bank: draft.bank, clear_miss_action: draft.clear_miss_action }) });
      if (!active.current) return;
      setSaved(value); setDraft(value); setNotice(`Bank criteria v${value.version} published.`);
    } catch (cause) {
      if (!active.current) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) { setUnavailable(true); setDraft(null); setSaved(null); }
      else if (cause instanceof ApiError && cause.status === 409) { setUncertain(true); setError("The bank criteria changed in another session. Reload the current policy before editing again."); }
      else if (cause instanceof ApiError && cause.status < 500) setError(cause.message);
      else { setUncertain(true); setError("The save could not be confirmed. Reload the current policy before trying again."); }
    } finally { lock.current = false; if (active.current) setBusy(false); }
  }
  const fields: Array<[keyof UltraFlexBankConfig, string, number, number | undefined, string]> = [
    ["min_qualifying_deposits", "Qualifying deposits per period ($)", 0.01, undefined, "0.01"],
    ["min_qualifying_deposit_count", "Qualifying operating deposits per period", 1, undefined, "1"],
    ["min_true_adb", "True average daily balance per period ($)", 0, undefined, "0.01"],
    ["max_active_mcas", "Maximum distinct active MCA obligations", 0, undefined, "1"],
    ["max_latest_period_age_days", "Latest completed period freshness (days)", 1, 90, "1"],
  ];
  return <section className={styles.evidence} aria-label="UltraFlex bank screen" aria-busy={busy}>
    <div className={styles.row}><h4>UltraFlex bank screen</h4>{saved && <CellChip tone="acc">Policy v{saved.version}</CellChip>}</div>
    <p className={styles.muted}>Assess three recent, complete, consecutive statement periods from one verified operating account. Each period must meet every bank minimum. Transfers and financing proceeds do not qualify as operating deposits.</p>
    {busy && !draft ? <p role="status">Loading bank criteria…</p> : null}
    {draft ? <fieldset disabled={busy || disabled || uncertain} className={styles.stack}><div className="fldgrid two">{fields.map(([key, label, min, max, step]) => <label key={key}><span className="lbl">{label}</span><Input aria-label={label} type="number" min={min} max={max} step={step} required value={Number.isNaN(draft.bank[key]) ? "" : draft.bank[key]} onChange={event => update(key, event.target.value)} /></label>)}<label><span className="lbl">Required complete periods</span><Input aria-label="Required complete periods" value={3} readOnly /><small className={styles.muted}>Three periods are required for UltraFlex.</small></label></div>
      <label><span className="lbl">When verified evidence misses a minimum</span><Select aria-label="When verified evidence misses a minimum" value={draft.clear_miss_action} onChange={event => setDraft({ ...draft, clear_miss_action: event.target.value as UltraFlexBankPolicy["clear_miss_action"] })}><option value="enhanced">Offer the enhanced application path</option><option value="manual">Send for staff review</option></Select></label>
      <p className={styles.muted}>Missing, ambiguous or adverse evidence always needs staff review. A bank-screen pass is not a lender approval.</p>
    </fieldset> : null}
    {disabled ? <Callout tone="warn">Save or discard other program edits before publishing bank criteria.</Callout> : null}
    {validation.length ? <Callout tone="bad"><div role="alert"><ul>{validation.map(issue => <li key={issue}>{issue}</li>)}</ul></div></Callout> : null}
    {error ? <Callout tone="bad"><span role="alert">{error}</span></Callout> : null}
    {notice ? <Callout tone="ok"><span role="status">{notice}</span></Callout> : null}
    <div className={styles.actionRow}><Btn variant="pri" disabled={!dirty || busy || disabled || uncertain} onClick={() => void save()}>{busy && draft ? "Publishing…" : "Publish bank criteria"}</Btn>{dirty && !uncertain ? <Btn disabled={busy} onClick={() => { setDraft(saved); setError(""); setValidation([]); setNotice(""); }}>Discard bank edits</Btn> : null}<Btn disabled={busy} onClick={async () => { if (!dirty || uncertain || await confirmAction({ title: "Reload bank criteria?", body: "Your bank-screen edits will be replaced by the current saved policy.", confirmLabel: "Reload policy" })) void load(); }}>Reload bank criteria</Btn></div>
  </section>;
}
