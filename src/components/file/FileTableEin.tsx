"use client";

import { useQuery } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { formatEin, type FileEin } from "@/lib/fileEin";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { PartnerCockpitFirm, partnerCockpitPath } from "@/lib/partnerCockpit";
import { useCopied } from "./ContactActions";
import styles from "./FileTableEin.module.css";

type Props = { profileId: string | null; draftId?: string; fileName: string; compact?: boolean };

/** Read an EIN from its exact authorized file profile or application draft. */
export function FileTableEin(props: Props) {
  const viewer = useCurrentUser();
  const firmId = useContext(PartnerCockpitFirm);
  const { authScope, authReady } = viewer;
  const partnerScope = viewer.data?.account_status === "suspended" ? "" : partnerViewerKey(viewer);
  const compactScope = firmId && partnerScope ? JSON.stringify([partnerScope, firmId]) : partnerScope;
  const scope = props.compact ? compactScope : authScope;
  return <ScopedFileTableEin key={JSON.stringify([scope, props.draftId ?? props.profileId])}
    {...props} scope={scope} authReady={authReady} firmId={firmId} />;
}

function ScopedFileTableEin({ profileId, draftId, fileName, compact = false, scope, authReady, firmId }: Props & {
  scope: string | null; authReady: boolean; firmId: string | null;
}) {
  const call = useAuthedApi();
  const available = Boolean((profileId || draftId) && scope && authReady);
  const path = draftId ? `/partner-workspace/application-drafts/${encodeURIComponent(draftId)}/business-ein`
    : `/application-profiles/${profileId}/business-ein`;
  // Partner rows recheck access when remounted. Operator rows also receive Contact edits.
  const query = useQuery({
    queryKey: compact
      ? ["partner-workspace", "file-ein", scope, draftId ? "draft" : "profile", draftId ?? profileId]
      : ["file-ein", scope, profileId],
    queryFn: ({ signal }) => call<Pick<FileEin, "ein"> & { conflict?: boolean }>(draftId && firmId ? partnerCockpitPath(path, firmId) : path, { signal }),
    enabled: available,
    retry: false,
    staleTime: compact ? 0 : 30_000,
    gcTime: compact ? 0 : 300_000,
    refetchInterval: compact ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const [copyState, copy] = useCopied();
  const [copiedValue, setCopiedValue] = useState("");
  const loading = available && (query.isPending || (compact && query.isFetching));
  const shown = available && !loading && !query.isError && !query.data?.conflict ? formatEin(query.data?.ein) : "";
  const visibleCopyState = copiedValue === shown ? copyState : "idle";
  const label = !available || query.isError ? "Unavailable" : loading ? "Loading…"
    : query.data?.conflict ? "Needs review" : shown || (compact ? "—" : "Not provided");

  if (compact && (!available || query.isError)) return <span aria-label="EIN unavailable">—</span>;

  return <div role="group" aria-label={`EIN for ${fileName}`} data-private="true"
    className={compact ? styles.compact : styles.control} onClick={(event) => event.stopPropagation()}>
    <div className={styles.row}>
      {!compact && <span className={styles.label}>EIN</span>}
      <span className={shown ? styles.number : styles.empty}>{label}</span>
      {shown && !query.data?.conflict ? <ActionIcon className={styles.copy} icon={visibleCopyState === "copied" ? "check" : "copy"}
        size={12} label={`${visibleCopyState === "copied" ? "EIN copied" : "Copy EIN"} for ${fileName}`}
        tone={visibleCopyState === "copied" ? "ok" : undefined} onClick={() => { setCopiedValue(shown); void copy(shown); }} /> : null}
      {!compact && query.isError && available ? <ActionIcon className={styles.copy} icon="refresh" size={12}
        label={`Retry EIN for ${fileName}`} onClick={() => { void query.refetch(); }} busy={query.isFetching} /> : null}
    </div>
    {visibleCopyState === "copied" && shown ? <span role="status" className={styles.feedback}>EIN copied.</span> : null}
    {visibleCopyState === "failed" && shown ? <span role="alert" className={styles.error}>Could not copy. Select the EIN and copy it.</span> : null}
  </div>;
}
