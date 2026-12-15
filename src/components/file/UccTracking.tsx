"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, CellChip } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { Role } from "@/lib/enums.generated";
import type { MiddeskProductionUcc } from "@/lib/middeskProduction";
import {
  isUccTracking, releaseLabels, releaseSummary,
  type TrackedFiling, type UccDebt, type UccReview, type UccTracking,
} from "@/lib/uccTracking";
import s from "./UccTracking.module.css";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const money = (n: number | null) => n == null ? "Not reported" : dollars.format(n);
const title = (f: TrackedFiling) => [f.state, f.filing_number].filter(Boolean).join(" ") || "Unknown filing";
type Selection = { scope: string; debt?: UccDebt; filing?: TrackedFiling };

export function useUccTracking(profileId: string, version: string, enabled: boolean, runId?: string) {
  const viewer = useCurrentUser();
  const api = useAuthedApi();
  const client = useQueryClient();
  const [selection, select] = useState<Selection | null>(null);
  const allowed = enabled && !!profileId && viewer.authReady && !!viewer.authScope && !viewer.isError
    && (viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC);
  const path = "/application-profiles/" + encodeURIComponent(profileId) + "/middesk/production/ucc-tracking";
  const prefix = ["ucc-tracking", viewer.authScope, profileId];
  const key = [...prefix, version];
  const query = useQuery({
    queryKey: key, enabled: allowed, retry: false, refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      const result = await api<unknown>(path, { signal });
      if (!isUccTracking(result)) throw new Error("Invalid UCC tracking response");
      return result;
    },
  });
  const data = allowed && !query.isError && query.data?.run_id && (!runId || runId === query.data.run_id)
    ? query.data : null;
  const scope = JSON.stringify([...prefix, data?.run_id]);
  const selected = selection?.scope === scope ? selection : null;

  async function save(filing: TrackedFiling, review: UccReview) {
    if (!data || !filing.filing_key || !filing.current) return;
    const result = await api<unknown>(path + "/" + encodeURIComponent(filing.filing_key), {
      method: "PUT", retryDelaysMs: [],
      body: JSON.stringify({ run_id: data.run_id, ...review }),
    });
    if (!isUccTracking(result) || result.run_id !== data.run_id) throw new Error("Invalid save response");
    await client.cancelQueries({ queryKey: prefix });
    client.setQueryData(key, result);
    void client.invalidateQueries({ queryKey: ["application-profile-audit", profileId] });
    void client.invalidateQueries({ queryKey: prefix, predicate: q => q.queryKey[3] !== version });
    select(null);
  }

  function renderFiling(row: MiddeskProductionUcc["filings"][number]) {
    if (!data) return null;
    const f = data.filings.find(item => item.current && item.filing_number === row.filing_number
      && item.state === row.state);
    if (!f?.filing_key) return <span className={s.note}>A unique filing number and state are required to link debt.</span>;
    return <FilingReview filing={f} data={data} onEdit={() => select({ scope, filing: f })} />;
  }

  function debtButton(debtId: string) {
    const debt = data?.debts.find(item => item.id === debtId);
    if (!data || !debt || !data.filings.some(f => f.current && f.filing_key)) return null;
    const linked = data.filings.filter(f => f.current && f.debt_ids.includes(debtId));
    const label = linked.length === 0 ? "Link UCC" : linked.length === 1
      ? "1 UCC · " + releaseLabels[linked[0].release_status] : linked.length + " UCCs";
    return <button type="button" className={s.link} onClick={() => select({ scope, debt })}
      aria-label={label + " for " + debt.lender}>{label}</button>;
  }

  const editor = data && selected ? selected.filing
    ? <ReviewEditor data={data} filing={selected.filing} debt={selected.debt}
        onClose={() => select(null)} onSave={save} onReload={() => { select(null); void query.refetch(); }} />
    : selected.debt && <FilingPicker debt={selected.debt} data={data}
        onPick={filing => select({ ...selected, filing })} onClose={() => select(null)} />
    : null;
  const overview = data ? <ReleasePlan data={data} /> : allowed && query.isError ?
    <div className={s.bar} role="alert">Couldn’t load debt links.
      <Btn size="sm" onClick={() => void query.refetch()}>Retry links</Btn></div> : null;
  return { renderFiling, debtButton, editor, overview };
}

function ReleasePlan({ data }: { data: UccTracking }) {
  const totals = releaseSummary(data);
  const history = data.filings.filter(f => !f.current);
  return <section aria-label="UCC release plan" className={s.summary}>
    <div className={s.bar}>
      <h4>UCC release plan</h4>
      <span className={s.note}>Based on saved financing. No filings or releases are sent.</span>
    </div>
    <div className={s.stats}>
      <div><strong>{totals.linked}</strong>Linked to debt</div>
      <div className={totals.payoffReview ? s.attention : undefined}><strong>{totals.payoffReview}</strong>Payoffs to review</div>
      <div><strong>{totals.planned}</strong>Release planned</div>
      <div><strong>{totals.requested}</strong>Requested</div>
      <div><strong>{totals.confirmed}</strong>Confirmed</div>
      <div><strong>{totals.newFilings}</strong>New UCCs planned
        {totals.unspecified > 0 && <span className={s.note}>{totals.unspecified} unset</span>}</div>
    </div>
    {data.planned_loans.length > 0 && <div className={s.bar}>
      {data.planned_loans.map(loan => <span key={loan.id}><b>{loan.name}</b> · {loan.new_loan_ucc == null
        ? "UCC policy unset" : loan.new_loan_ucc ? "New UCC planned" : "No new UCC"}</span>)}
    </div>}
    {history.length > 0 && <div className={s.note}>
      <b>Missing from the current report</b> · Excluded from totals. Verify release evidence separately.
      {history.map(f => <div key={f.filing_key}>{title(f)} · {releaseLabels[f.release_status]}
        {f.release_evidence && " · " + f.release_evidence}
        {f.debt_ids.map(id => " · " + (data.debts.find(d => d.id === id)?.lender ?? "Former debt"))}</div>)}
    </div>}
  </section>;
}

const signals = { confirmed: "Confirmed MCA", possible: "Possible MCA", excluded: "MCA ruled out", unknown: "" };
function FilingReview({ filing: f, data, onEdit }: { filing: TrackedFiling; data: UccTracking; onEdit: () => void }) {
  const linked = f.debt_ids.map(id => data.debts.find(d => d.id === id));
  const needsReview = f.release_status === "review" && linked.some(d => d?.planned_payoff);
  const verifyStatus = f.release_status === "confirmed" && /^(open|active)$/i.test(f.status ?? "");
  return <div className={s.review}>
    <div className={s.bar}>
      {f.mca_signal !== "unknown" && <CellChip tone={f.mca_signal === "possible" ? "warn" : "mut"}>{signals[f.mca_signal]}</CellChip>}
      {f.mca_reason && <span className={s.note}>{f.mca_reason}</span>}
      {linked.length || f.release_status !== "review" ?
        <CellChip tone={f.release_status === "confirmed" ? "ok" : f.release_status === "review" ? "warn" : "acc"}>
          {needsReview ? "Review release at payoff" : releaseLabels[f.release_status]}
        </CellChip> : <span className={s.note}>No linked debt</span>}
      <Btn size="sm" className={s.action} onClick={onEdit} aria-label={"Manage UCC " + title(f)}>
        {linked.length || f.revision ? "Manage links" : "Link debt or review"}
      </Btn>
    </div>
    {linked.map((d, i) => d ? <div key={d.id} className={s.bar}>
      <b>{d.lender}</b><span>Schedule balance {money(d.balance)}</span>
      <span>Payoff {money(d.payoff)}</span>
      {d.planned_payoff && <CellChip tone="acc">Payoff planned</CellChip>}
    </div> : <div key={f.debt_ids[i]} className={s.attention}>Linked debt removed from schedule · Review link</div>)}
    {f.release_evidence && <span className={s.note}>Release evidence · {f.release_evidence}</span>}
    {verifyStatus && <span className={s.attention}>Middesk still shows this filing as {f.status}. Check the release evidence.</span>}
  </div>;
}

function FilingPicker({ debt, data, onPick, onClose }: {
  debt: UccDebt; data: UccTracking; onPick: (f: TrackedFiling) => void; onClose: () => void;
}) {
  const linked = (f: TrackedFiling) => f.debt_ids.includes(debt.id);
  const rows = data.filings.filter(f => f.current && f.filing_key).sort((a, b) => Number(linked(b)) - Number(linked(a)));
  return <Drawer open width="md" title="Choose a UCC filing" sub={debt.lender} onClose={onClose}>
    <div className={s.stack}>
      {rows.map(f => <button type="button" className={s.choice} key={f.filing_key} onClick={() => onPick(f)}>
        <span><strong>{title(f)}</strong> · {f.status ?? "Status unknown"} · {f.filing_date ?? "Date unknown"}
          <span className={s.note}>{f.secured_parties.join(", ") || "Secured party not reported"}</span></span>
        {linked(f) && <CellChip tone="acc">Linked</CellChip>}
      </button>)}
    </div>
  </Drawer>;
}

function ReviewEditor({ data, filing, debt, onClose, onSave, onReload }: {
  data: UccTracking; filing: TrackedFiling; debt?: UccDebt;
  onClose: () => void; onSave: (f: TrackedFiling, review: UccReview) => Promise<void>; onReload: () => void;
}) {
  const [ids, setIds] = useState(() => debt && !filing.debt_ids.includes(debt.id)
    ? [...filing.debt_ids, debt.id] : filing.debt_ids);
  const [mca, setMca] = useState(filing.mca_override);
  const [release, setRelease] = useState(filing.release_status);
  const [reference, setReference] = useState(filing.release_evidence ?? "");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState(false);
  const submitting = useRef(false);
  const stale = conflict || !data.filings.some(f => f.current && f.filing_key === filing.filing_key
    && f.revision === filing.revision);
  const missing = filing.debt_ids.filter(id => !data.debts.some(d => d.id === id));
  const checked = (id: string) => ({
    checked: ids.includes(id),
    onChange: () => setIds(old => old.includes(id) ? old.filter(i => i !== id) : [...old, id]),
  });
  const evidence = release === "confirmed" ? reference.trim() || null : null;
  async function save() {
    if (stale || submitting.current || (release === "confirmed" && !evidence)) return;
    submitting.current = true;
    setError(false);
    setBusy(true);
    try {
      await onSave(filing, {
        revision: filing.revision, debt_ids: ids, release_status: release,
        release_evidence: evidence, mca_override: mca,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setConflict(true);
      else setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return <Drawer open title="Review UCC filing" sub={title(filing)} width="md" closeOnBackdrop={false}
    onClose={() => { if (!busy) onClose(); }} footer={<>
      <Btn disabled={busy} onClick={onClose}>Cancel</Btn>
      {stale ? <Btn variant="pri" onClick={onReload}>Reload links</Btn>
        : <Btn variant="pri" disabled={busy || (release === "confirmed" && !evidence)} onClick={() => void save()}>
          {busy ? "Saving…" : "Save UCC review"}</Btn>}
    </>}>
    <div className={s.stack}>
      <div><strong>{filing.secured_parties.join(", ") || "Secured party not reported"}</strong>
        <div className={s.note}>Middesk status · {filing.status ?? "Unknown"} · Filed {filing.filing_date ?? "date unknown"}</div>
      </div>
      <fieldset disabled={busy || stale} className={s.stack}>
        <legend>Linked debt schedule lines</legend>
        {!data.debts.length && <span className={s.note}>Add a debt to the schedule in Financials to link it here.</span>}
        {data.debts.map(d => <label className={s.choice} key={d.id}>
          <input type="checkbox" {...checked(d.id)} />
          <span><strong>{d.lender}</strong>{d.is_mca && " · MCA"}{d.planned_payoff && " · Payoff planned"}
            <span className={s.note}>Balance {money(d.balance)} · Payoff {money(d.payoff)} · Monthly {money(d.monthly)}</span>
          </span>
        </label>)}
        {missing.map(id => <label className={s.choice} key={id}>
          <input type="checkbox" {...checked(id)} />Former debt …{id.slice(-8)} · Uncheck to remove link
        </label>)}
      </fieldset>
      <label className={s.field}>Merchant cash advance
        <select disabled={busy || stale} value={mca} onChange={e => setMca(e.target.value as UccReview["mca_override"])}>
          <option value="auto">Use evidence from filing and debts</option>
          <option value="yes">Confirmed MCA</option>
          <option value="no">MCA ruled out</option>
        </select>
      </label>
      <label className={s.field}>Release tracking
        <select disabled={busy || stale} value={release} onChange={e => setRelease(e.target.value as UccReview["release_status"])}>
          {Object.entries(releaseLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {release === "confirmed" && <label className={s.field}>Release evidence or termination reference
        <textarea disabled={busy || stale} required rows={2} maxLength={500} value={reference} onChange={e => setReference(e.target.value)} />
      </label>}
      <div className={s.note}>Saving updates internal tracking only. Paying off a debt does not confirm a release.</div>
      {stale && <div role="alert">The filing or schedule changed. Reload the latest links and review your edits again.</div>}
      {error && <div role="alert">Couldn’t verify the save. Check the saved links before trying again.</div>}
    </div>
  </Drawer>;
}
