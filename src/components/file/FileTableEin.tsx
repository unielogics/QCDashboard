"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { formatEin, type FileEin } from "@/lib/fileEin";
import { useCopied } from "./ContactActions";
import styles from "./FileTableEin.module.css";

type Props = { profileId: string | null; fileName: string };

/** The Contact EIN, read without opening or creating a file profile. */
export function FileTableEin(props: Props) {
  const { authScope, authReady } = useCurrentUser();
  return <ScopedFileTableEin key={`${authScope ?? "signed-out"}:${props.profileId ?? "unlinked"}`}
    {...props} authScope={authScope} authReady={authReady} />;
}

function ScopedFileTableEin({ profileId, fileName, authScope, authReady }: Props & {
  authScope: string | null; authReady: boolean;
}) {
  const call = useAuthedApi();
  const available = Boolean(profileId && authScope && authReady);
  // Current-page rows only. The shared key also receives Contact-panel edits.
  const query = useQuery({
    queryKey: ["file-ein", authScope, profileId],
    queryFn: ({ signal }) => call<FileEin>(`/application-profiles/${profileId}/business-ein`, { signal }),
    enabled: available,
    retry: false,
    staleTime: 30_000,
  });
  const [copyState, copy] = useCopied();
  const [copiedValue, setCopiedValue] = useState("");
  const shown = available && !query.isError ? formatEin(query.data?.ein) : "";
  const visibleCopyState = copiedValue === shown ? copyState : "idle";
  const loading = available && query.isPending;
  const label = !available || query.isError ? "Unavailable" : loading ? "Loading…"
    : query.data?.conflict ? "Needs review" : shown || "Not provided";

  return <div role="group" aria-label={`EIN for ${fileName}`} data-private="true"
    className={styles.control} onClick={(event) => event.stopPropagation()}>
    <div className={styles.row}>
      <span className={styles.label}>EIN</span>
      <span className={shown ? styles.number : styles.empty}>{label}</span>
      {shown && !query.data?.conflict ? <ActionIcon className={styles.copy} icon={visibleCopyState === "copied" ? "check" : "copy"}
        size={12} label={`${visibleCopyState === "copied" ? "EIN copied" : "Copy EIN"} for ${fileName}`}
        tone={visibleCopyState === "copied" ? "ok" : undefined} onClick={() => { setCopiedValue(shown); void copy(shown); }} /> : null}
      {query.isError && available ? <ActionIcon className={styles.copy} icon="refresh" size={12}
        label={`Retry EIN for ${fileName}`} onClick={() => { void query.refetch(); }} busy={query.isFetching} /> : null}
    </div>
    {visibleCopyState === "copied" && shown ? <span role="status" className={styles.feedback}>EIN copied.</span> : null}
    {visibleCopyState === "failed" && shown ? <span role="alert" className={styles.error}>Could not copy. Select the EIN and copy it.</span> : null}
  </div>;
}
