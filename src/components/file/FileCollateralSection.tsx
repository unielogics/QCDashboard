"use client";
import { ActionIcon } from "@/components/ds/ActionIcon";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Callout } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import type { InvestorCollateral } from "@/lib/investorCollateral";
import { InvestorCollateralEditor } from "./InvestorCollateralEditor";
import styles from "./InvestorPackageDetails.module.css";

/** Every financing surface reads this file record. Open edits retain their own revision. */
export function FileCollateralSection({ profileId, disabled, onSaved, compact = false, title = "Loan collateral", actions, inline = false, onPending, loanAmount, loanCurrency }: {
  profileId: string; disabled?: boolean; onSaved?: () => Promise<unknown> | void; compact?: boolean; title?: string; actions?: ReactNode;
  loanAmount?: number | null; loanCurrency?: string | null;
  inline?: boolean; onPending?: (pending: boolean) => void;
}) {
  const api = useAuthedApi(), queryClient = useQueryClient();
  const [open, setOpen] = useState(false), [initialEnabled, setInitialEnabled] = useState<boolean | undefined>();
  useEffect(() => { setOpen(false); setInitialEnabled(undefined); }, [profileId]);
  const load = useCallback(() => api<InvestorCollateral>(`/application-profiles/${profileId}/collateral`), [api, profileId]);
  const query = useQuery({ queryKey: ["file-collateral", profileId], queryFn: load, enabled: !!profileId, staleTime: 15_000 });
  const collateral = query.data;
  const edit = (enabled?: boolean) => { setInitialEnabled(enabled); setOpen(true); };
  const propertyCount = collateral?.properties.length ?? 0, assetCount = collateral?.assets?.length ?? 0;
  const label = collateral?.enabled
    ? `${propertyCount} propert${propertyCount === 1 ? "y" : "ies"} · ${assetCount} other asset${assetCount === 1 ? "" : "s"} · revision ${collateral.revision}`
    : "Optional security · retained entries are excluded from the current proposal";
  return <>
    {!inline ? <section className={styles.summary} aria-label={title} data-compact={compact || undefined}>
      <div><strong>{title}</strong><small>{query.isPending ? "Loading saved details…" : collateral ? label : "Collateral details are unavailable"}</small>{!compact && collateral ? <small>Shared with Coverage plan and Underwriting. Saved terms PDFs retain their recorded collateral.</small> : null}</div>
      <div className={styles.summaryActions}>{collateral ? <><label className={styles.toggle}><input type="checkbox" aria-label="Collateral available" checked={collateral.enabled} disabled={disabled || query.isPending || !collateral.can_edit} onChange={event => edit(event.target.checked)} />Available</label><ActionIcon icon={collateral.can_edit ? "pencil" : "eye"} label={collateral.can_edit ? "Manage collateral" : "View collateral"} disabled={disabled || query.isPending} onClick={() => edit()} /></> : <ActionIcon icon="refresh" label={query.isFetching ? "Loading…" : "Retry collateral"} busy={query.isFetching} disabled={disabled} onClick={() => void query.refetch()} />}{actions}</div>
    </section> : query.isPending ? <p className="sub">Loading the saved collateral…</p> : !collateral ? <Callout tone="warn">Collateral could not be loaded.<ActionIcon icon="refresh" label={"Retry collateral"} onClick={() => void query.refetch()} /></Callout> : null}
    {query.error ? <Callout tone="warn">{query.error instanceof Error ? query.error.message : "Collateral details are unavailable."}</Callout> : null}
    {collateral ? <InvestorCollateralEditor loanAmount={loanAmount} loanCurrency={loanCurrency} key={profileId} open={inline || open} inline={inline} disabled={disabled} onPending={onPending} draftCache={queryClient} data={collateral} initialEnabled={initialEnabled} load={load} save={input => api<InvestorCollateral>(`/application-profiles/${profileId}/collateral`, { method: "PATCH", body: JSON.stringify(input) })} onSaved={async next => {
      queryClient.setQueryData(["file-collateral", profileId], next);
      await Promise.all(["financial-cockpit", "application-profile", "application-program-readiness", "application-client-terms", "application-underwriting"].map(key => queryClient.invalidateQueries({ queryKey: [key, profileId] })));
      await onSaved?.();
    }} onClose={() => setOpen(false)} /> : null}
  </>;
}
