"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/design-system/Icon";
import { CellChip, IconBtn, Panel } from "@/components/ds";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { MiddeskReportPreview } from "./MiddeskReportPreview";
import styles from "./MiddeskResearchPanel.module.css";

type Props = {
  children: ReactNode;
  sub: string;
  badge?: string;
  profileId: string;
  reportRunId?: string;
  busy: boolean;
  refresh?: () => void;
  refreshDisabled?: boolean;
} & (
  | { production: true; middeskUrl: string | null }
  | { production?: false; download: () => void }
);

export function MiddeskResearchPanel(props: Props) {
  const { reportRunId, busy, refresh, refreshDisabled, badge } = props;
  const label = props.production ? "Refresh report status" : "Refresh sandbox result";
  const url = props.production ? props.middeskUrl : null;

  return <Panel title="Extended Research" sub={props.sub} className={styles.panel}
    actions={<>
      {badge && <CellChip tone="acc">{badge}</CellChip>}
      {(refresh || reportRunId || url) && <div className={styles.actions}>
        {refresh && <IconBtn aria-label={label} title={label} disabled={busy || refreshDisabled} onClick={refresh}>
          <Icon name="refresh" size={16} aria-hidden="true" />
        </IconBtn>}
        {(reportRunId || url) && <ReportMenu key={reportRunId} profileId={props.profileId} runId={reportRunId}
          url={url} production={props.production} download={props.production ? undefined : props.download} busy={busy} />}
      </div>}
    </>}>
    {props.children}
  </Panel>;
}

function ReportMenu({ profileId, runId, production, url, download, busy }: {
  profileId: string; runId?: string; production?: boolean; url: string | null; download?: () => void; busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <PageActionMenu label="Middesk report actions" items={[
      { label: "View Middesk PDF", onSelect: runId ? () => setOpen(true) : undefined },
      { label: "Download Middesk report", onSelect: runId ? download : undefined, disabled: busy },
      { label: "Open in Middesk", href: url ?? undefined, newTab: true },
    ]} />
    {open && runId && <MiddeskReportPreview profileId={profileId} runId={runId}
      production={production} onClose={() => setOpen(false)} />}
  </>;
}
