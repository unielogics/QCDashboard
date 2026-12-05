"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { FundingProgramPicker } from "@/components/application/FundingProgramPicker";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { programSelectionChanged } from "@/lib/fundingPrograms";
import type { ApplicationProgramReadiness } from "@/lib/applicationProfile";
import type { WorkingFeeWriteGate } from "./WorkingFeeEditor";
import styles from "./DealEconomics.module.css";

export function WorkingFeePrograms({ profileId, disabled, defaultPercent, cap, onSaved, onPending, writeGate, onRefreshPricing, refreshingPricing }: {
  profileId: string; disabled: boolean; defaultPercent?: number; cap?: number | null; onSaved: () => Promise<void>; onPending?: (pending: boolean) => void; writeGate: WorkingFeeWriteGate; onRefreshPricing: () => void; refreshingPricing: boolean;
}) {
  const api = useAuthedApi(), viewer = useCurrentUser(), client = useQueryClient();
  const scope = `${viewer.authScope}:${viewer.data?.role}:${profileId}`;
  const active = useRef(scope); active.current = scope;
  const lifetime = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false), [selected, setSelected] = useState<string[]>([]), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => { controller.abort(); if (lifetime.current === controller) lifetime.current = null; }; }, [scope]);
  const current = () => active.current === scope && Boolean(lifetime.current && !lifetime.current.signal.aborted);
  const queryKey = ["fee-program-readiness", scope, profileId];
  const query = useQuery({ queryKey, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await api<ApplicationProgramReadiness>(`/application-profiles/${encodeURIComponent(profileId)}/program-readiness`, { signal });
      if (signal.aborted || !current()) throw new DOMException("The active file changed.", "AbortError");
      return result;
    },
  });
  const data = !query.isError && !query.isFetching ? query.data : undefined;
  async function apply() {
    if (!data || disabled || busy || !current() || writeGate.current) return;
    writeGate.current = true; setBusy(true); onPending?.(true); setError(null);
    try {
      const result = await api<ApplicationProgramReadiness>(`/application-profiles/${encodeURIComponent(profileId)}/programs`, {
        method: "PATCH", signal: lifetime.current!.signal,
        body: JSON.stringify({ program_keys: selected, return_to_ai: false, confirmed: true, reason: reason.trim() || "Operator reviewed program selection",
          ...(data.selection_signature ? { expected_selection_signature: data.selection_signature } : {}) }),
      });
      if (!current()) return;
      await client.cancelQueries({ queryKey, exact: true });
      if (!current()) return;
      client.setQueryData(queryKey, result); setOpen(false); setReason("");
      for (const key of [["application-program-readiness", profileId], ["application-profile", profileId], ["operator-files"], ["operator-file"], ["ai-underwriter-leads"], ["payments", "summary", profileId], ["payments", "queue"], ["file-deal-budget", profileId], ["file-deal-budget-preview", profileId], ["financial-cockpit", profileId], ["dashboard-report"], ["calendar-v2-workspace"]]) void client.invalidateQueries({ queryKey: key });
      await onSaved();
    } catch (cause) { if (current()) setError(cause instanceof Error ? cause.message : "The program selection could not be updated."); }
    finally { if (current()) { writeGate.current = false; setBusy(false); onPending?.(false); } }
  }
  return <section className={styles.program} aria-label="Program and working fees">
    <div><small>Funding program</small><strong>{data?.selections.length ? data.selections.map(item => item.program_name).join(" · ") : query.isLoading ? "Loading selected program…" : "Choose a funding program"}</strong>
      {defaultPercent != null ? <span>Default origination {defaultPercent}%{cap != null ? ` · configured limit ${cap}%` : " · no configured program limit"}</span> : null}
      {query.isError ? <span role="alert">Program selection could not be loaded.</span> : null}
      {error && !open ? <span role="alert">{error}</span> : null}
    </div>
    <div className={styles.utilityActions}><ActionIcon icon="refresh" label="Refresh working pricing" disabled={disabled} busy={refreshingPricing} onClick={onRefreshPricing} />{query.isError ? <ActionIcon icon="refresh" label="Retry funding programs" onClick={() => void query.refetch()} /> : <ActionIcon icon="pencil" label="Change funding program" aria-haspopup="dialog" disabled={disabled || busy || !data} onClick={() => { if (!data) return; setSelected(data.selections.map(item => item.program_key)); setError(null); setOpen(true); }} />}</div>
    {open && data ? <FundingProgramPicker candidates={data.candidates} selections={data.selections} selectedKeys={selected} onSelectionChange={setSelected} reason={reason} onReasonChange={setReason}
      requiresOverride={data.candidates.some(item => selected.includes(item.program_key) && !item.eligible)} changed={programSelectionChanged(selected, data.selections, data.candidates)} selectionMode={data.selection_mode}
      busy={busy} error={error} onClose={() => { if (!busy) setOpen(false); }} onApply={() => void apply()} /> : null}
  </section>;
}
