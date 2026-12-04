"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useFileWorkspaceDirty } from "@/components/file/FileWorkspaceContext";

import { useEffect, useRef, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { Btn, Callout } from "@/components/ds";
import { FinancialEditorSurface } from "./FinancialEditorSurface";
import { collateralDraftKey, type CollateralWorkingDraft } from "@/lib/collateralWorkingDraft";
import { CollateralLedger } from "./CollateralLedger";
import { PreparationProgress } from "@/components/design-system/PreparationProgress";
import { ApiError } from "@/lib/api";
import { collateralAssetDraft, collateralAssetPayload, collateralDraftErrors, collateralPropertyDraft, collateralPropertyPayload, type CollateralAssetDraft, type CollateralPropertyDraft, type InvestorCollateral, type InvestorCollateralSave } from "@/lib/investorCollateral";
import styles from "./InvestorPackageDetails.module.css";

export function InvestorCollateralEditor({ open, initialEnabled, data, load, save, onSaved, onClose, inline = false, disabled = false, onPending, draftCache, loanAmount, loanCurrency }: {
  open: boolean; initialEnabled?: boolean; data: InvestorCollateral;
  load: () => Promise<InvestorCollateral>; save: (input: InvestorCollateralSave) => Promise<InvestorCollateral>;
  onSaved: (next: InvestorCollateral) => Promise<unknown> | void; onClose: () => void;
  inline?: boolean; disabled?: boolean; onPending?: (pending: boolean) => void;
  draftCache?: QueryClient; loanAmount?: number | null; loanCurrency?: string | null;
}) {
  const [base, setBase] = useState(data);
  const [enabled, setEnabled] = useState(data.enabled);
  const [properties, setProperties] = useState(() => data.properties.map(collateralPropertyDraft));
  const [removed, setRemoved] = useState<CollateralPropertyDraft[]>([]);
  const [assets, setAssets] = useState(() => (data.assets ?? []).map(collateralAssetDraft));
  const [removedAssets, setRemovedAssets] = useState<CollateralAssetDraft[]>([]);
  const [dirty, setDirty] = useState(false), [working, setWorking] = useState<"loading" | "saving" | "refreshing" | null>(null), [conflict, setConflict] = useState(false), [closing, setClosing] = useState(false);
  const busy = working !== null;
  useFileWorkspaceDirty(dirty, working === "saving" || working === "refreshing");
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const message = useRef<HTMLDivElement>(null);
  const activeProfile = useRef(data.profile_id); activeProfile.current = data.profile_id;
  const skipDraftWrite = useRef(false);
  useEffect(() => {
    if (!open) return;
    skipDraftWrite.current = true;
    draftCache?.setQueryDefaults(collateralDraftKey(data.profile_id), { gcTime: Infinity });
    const kept = draftCache?.getQueryData<CollateralWorkingDraft>(collateralDraftKey(data.profile_id));
    if (kept?.dirty) {
      setBase(kept.base); setEnabled(kept.enabled); setProperties(kept.properties); setRemoved(kept.removed); setAssets(kept.assets); setRemovedAssets(kept.removedAssets);
      setDirty(true); setConflict(kept.base.revision !== data.revision); setError(kept.base.revision !== data.revision ? "Collateral changed while this draft was kept. Your entries are preserved; reload the saved collateral before saving." : ""); setNotice(""); setClosing(false); return;
    }
    setBase(data); setEnabled(initialEnabled ?? data.enabled); setProperties(data.properties.map(collateralPropertyDraft)); setRemoved([]);
    setAssets((data.assets ?? []).map(collateralAssetDraft)); setRemovedAssets([]);
    setDirty(initialEnabled != null && initialEnabled !== data.enabled); setError(""); setNotice(""); setConflict(false); setClosing(false);
    // A background refresh must not replace entries in an open editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data.profile_id]);
  useEffect(() => {
    if (skipDraftWrite.current) { skipDraftWrite.current = false; return; }
    if (open && dirty && base.profile_id === data.profile_id) draftCache?.setQueryData(collateralDraftKey(data.profile_id), { profileId: data.profile_id, base, enabled, properties, removed, assets, removedAssets, dirty } satisfies CollateralWorkingDraft);
  }, [open, dirty, draftCache, data.profile_id, base, enabled, properties, removed, assets, removedAssets]);
  useEffect(() => { onPending?.(busy); }, [busy, onPending]);
  useEffect(() => () => onPending?.(false), [onPending]);
  useEffect(() => { setWorking(null); }, [data.profile_id]);
  useEffect(() => { if (error || notice) message.current?.scrollIntoView({ block: "nearest" }); }, [error, notice]);
  const errors = collateralDraftErrors(enabled, properties, assets);
  const changed = () => { setDirty(true); setNotice(""); setClosing(false); };
  const update = (id: string, patch: Partial<CollateralPropertyDraft>) => { setProperties(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row)); changed(); };
  const updateAsset = (id: string, patch: Partial<CollateralAssetDraft>) => { setAssets(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row)); changed(); };
  const locked = busy || disabled || !base.can_edit || conflict;
  const close = () => { if (!busy) dirty ? setClosing(true) : onClose(); };
  const restore = (id: string) => { const row = removed.find(item => item.id === id); if (row) setProperties(rows => [...rows, row]); setRemoved(rows => rows.filter(item => item.id !== id)); changed(); };
  async function reload() {
    const requestedProfile = data.profile_id;
    setWorking("loading"); setError("");
    try { const next = await load(); if (activeProfile.current !== requestedProfile) return; setBase(next); setEnabled(next.enabled); setProperties(next.properties.map(collateralPropertyDraft)); setRemoved([]); setAssets((next.assets ?? []).map(collateralAssetDraft)); setRemovedAssets([]); setDirty(false); setConflict(false); setClosing(false); draftCache?.removeQueries({ queryKey: collateralDraftKey(data.profile_id) }); }
    catch (reason) { if (activeProfile.current === requestedProfile) setError(reason instanceof Error ? reason.message : "The saved collateral could not be loaded."); }
    finally { if (activeProfile.current === requestedProfile) setWorking(null); }
  }
  async function submit() {
    if (base.profile_id !== data.profile_id || busy || disabled || !dirty || conflict || !base.can_edit || errors.length) return;
    const requestedProfile = data.profile_id;
    setWorking("saving"); setError(""); setNotice("");
    try {
      const retainedIds = new Set([...properties, ...assets].map(row => row.id));
      const removedIds = [...base.properties, ...(base.assets ?? [])].filter(row => !retainedIds.has(row.id)).map(row => row.id);
      const next = await save({ expected_revision: base.revision, removed_row_ids: removedIds, enabled, properties: properties.map(collateralPropertyPayload), assets: assets.map(collateralAssetPayload) });
      if (activeProfile.current !== requestedProfile) { draftCache?.removeQueries({ queryKey: collateralDraftKey(requestedProfile) }); return; }
      setBase(next); setEnabled(next.enabled); setProperties(next.properties.map(collateralPropertyDraft)); setRemoved([]); setDirty(false);
      setAssets((next.assets ?? []).map(collateralAssetDraft)); setRemovedAssets([]);
      draftCache?.removeQueries({ queryKey: collateralDraftKey(data.profile_id) });
      setNotice("Collateral saved. Save a new terms version to record these values with the loan.");
      setWorking("refreshing");
      try { await onSaved(next); } catch { setNotice("Collateral saved. Reload the file to refresh its package status."); }
    } catch (reason) {
      if (activeProfile.current !== requestedProfile) return;
      const stale = reason instanceof ApiError && reason.status === 409;
      setConflict(stale); setError(stale ? "Collateral changed in another session. Your entries are retained. Reload the saved details before editing again." : reason instanceof Error ? reason.message : "Collateral could not be saved. Your entries are retained; retry Save collateral.");
    } finally { if (activeProfile.current === requestedProfile) setWorking(null); }
  }
  return <FinancialEditorSurface inline={inline} open={open} onClose={close} title="Loan collateral" sub="Record the assets securing this loan and how much of the loan each asset supports." ariaLabel={inline ? "Loan collateral editor" : undefined} width="xl" closeOnBackdrop={false} footer={<>{inline ? dirty ? <Btn onClick={() => void reload()} disabled={busy}>Discard collateral changes</Btn> : null : <Btn onClick={close} disabled={busy}>{dirty ? "Cancel" : "Close"}</Btn>}<span className="sp" />{inline && base.can_edit ? <small className={styles.hint}>Save collateral to update the file. Saving the next terms version also files the collateral PDF.</small> : null}{base.can_edit ? <Btn variant="pri" disabled={busy || disabled || !dirty || conflict || errors.length > 0} onClick={() => void submit()}>{busy ? "Saving…" : "Save collateral"}</Btn> : null}</>}>
    <div className={styles.editor} hidden={base.profile_id !== data.profile_id}>
      {closing ? <Callout tone="warn">Discard unsaved collateral changes?<Btn onClick={() => { draftCache?.removeQueries({ queryKey: collateralDraftKey(data.profile_id) }); onClose(); }}>Discard changes and close</Btn><Btn onClick={() => setClosing(false)}>Keep editing</Btn></Callout> : null}
      <div ref={message}>{error ? <Callout tone="bad"><span role="alert">{error}</span>{conflict ? <Btn onClick={() => void reload()} disabled={busy}>Discard edits and reload saved collateral</Btn> : null}</Callout> : null}{notice ? <Callout tone="ok"><span role="status">{notice}</span></Callout> : null}</div>
      {busy ? <PreparationProgress compact title={working === "loading" ? "Opening saved collateral" : working === "refreshing" ? "Collateral saved · refreshing the file" : "Saving collateral details"} description={working === "loading" ? "Loading the saved collateral items." : working === "refreshing" ? "Refreshing package status to reflect the saved proposal." : "Saving this file’s property proposal and source references."} /> : null}
      {!base.can_edit ? <Callout tone="warn">A Super Admin or Underwriter can edit the proposed collateral.</Callout> : null}
      <label className={styles.toggle}><input type="checkbox" disabled={locked} checked={enabled} onChange={event => { setEnabled(event.target.checked); changed(); }} />Include collateral in the financing proposal</label>
      {!enabled && (properties.length > 0 || assets.length > 0) ? <Callout tone="acc">These items are saved on the file. Select the checkbox above to include them in the next terms version.</Callout> : null}
      <CollateralLedger key={data.profile_id} saved={base} enabled={enabled} locked={locked} properties={properties} assets={assets} loanAmount={loanAmount} loanCurrency={loanCurrency}
        changeProperty={update} changeAsset={updateAsset}
        addProperty={row => { setProperties(items => [...items, row]); changed(); }}
        addAsset={row => { setAssets(items => [...items, row]); changed(); }}
        removeProperty={row => { setRemoved(items => [...items, row]); setProperties(items => items.filter(item => item.id !== row.id)); changed(); }}
        removeAsset={row => { setRemovedAssets(items => [...items, row]); setAssets(items => items.filter(item => item.id !== row.id)); changed(); }} />
      {removed.length ? <details className={styles.removed}><summary>Removed in this edit · {removed.length}</summary>{removed.map(row => <div key={row.id}><span>{row.address.street || "Untitled property"}</span><ActionIcon icon="refresh" label={"Restore property"} disabled={locked || properties.length >= 100} onClick={() => restore(row.id)} /></div>)}</details> : null}
      {removedAssets.length ? <details className={styles.removed}><summary>Assets removed in this edit · {removedAssets.length}</summary>{removedAssets.map(row => <div key={row.id}><span>{row.description || "Untitled asset"}</span><ActionIcon icon="refresh" label={"Restore asset"} disabled={locked || assets.length >= 100} onClick={() => { setAssets(items => [...items, row]); setRemovedAssets(items => items.filter(item => item.id !== row.id)); changed(); }} /></div>)}</details> : null}
      {dirty && errors.length ? <ul className={styles.errors} aria-label="Collateral validation">{errors.map(item => <li key={item}>{item}</li>)}</ul> : null}
      {base.updated_at ? <small className={styles.hint}>Saved revision {base.revision} · {new Date(base.updated_at).toLocaleString()}</small> : null}
    </div>
  </FinancialEditorSurface>;
}
