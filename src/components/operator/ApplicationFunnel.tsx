"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import {
  EZ_STAGES, GAP_LABELS, GAPS, LABELS, SOURCES, STAGES, funnelPath, isFunnelReport,
  type ApplicationCohort, type FunnelReport,
} from "@/lib/applicationFunnel";
import type { FilesOverviewRange } from "@/lib/filesOverview";
import styles from "./ApplicationFunnel.module.css";

const fmt = (n: number) => n.toLocaleString("en-US");
const rate = (n: number, base: number) => (n / base).toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 });
const minutes = (n: number) => n < 1 ? "<1 min" : n < 60 ? fmt(n) + " min" :
  n < 1440 ? (n / 60).toFixed(1) + " hr" : (n / 1440).toFixed(1) + " d";
const keyOf = (row: ApplicationCohort) => row.product + "/" + row.source;
const label = (row: ApplicationCohort) => (row.product === "ez_term" ? "EZ Term" : "UltraFlex") + " · " + SOURCES[row.source];
const topline = ["verified", "bank", "owner_ids", "submitted"] as const;

function SourceList({ rows, active, select }: {
  rows: ApplicationCohort[]; active: ApplicationCohort; select: (key: string) => void;
}) {
  return <div role="group" aria-label="Compare sources" className={styles.sources}>
    <label className={styles.picker}>Source
      <select value={keyOf(active)} onChange={event => select(event.target.value)}>
        {rows.map(row => <option value={keyOf(row)} key={keyOf(row)}>{label(row)}</option>)}
      </select>
    </label>
    {rows.map(row => {
      const received = row.milestones.submitted;
      const ez = row.product === "ez_term";
      return <button type="button" className={styles.source} key={keyOf(row)}
        aria-pressed={active === row} onClick={() => select(keyOf(row))}>
        <span className={styles.name}><small>{ez ? "EZ Term" : "UltraFlex"}</small>{SOURCES[row.source]}</span>
        <span><small>{ez ? "Verified saves" : "Starts"}</small>{fmt(row.starts)}</span>
        {topline.map(k => <span key={k}><small>{LABELS[k]}</small>{row.milestones[k] === undefined ? "N/A"
          : row.milestones[k] === null ? "Hidden" : fmt(row.milestones[k].reached)}</span>)}
        <span className={styles.completion}><small>Submission rate</small>
          {received ? rate(received.reached, row.starts) : "Hidden"}
          {received && <span aria-hidden className={styles.rail}><i style={{ width: (100 * received.reached / row.starts) + "%" }} /></span>}
        </span>
      </button>;
    })}
  </div>;
}

function Gaps({ row }: { row: ApplicationCohort }) {
  const submitted = row.milestones.submitted;
  const open = submitted && row.starts - submitted.reached;
  const visible = GAPS.filter(k => Boolean(row.gaps[k])).sort((a, b) => row.gaps[b]! - row.gaps[a]!);
  const hidden = GAPS.filter(k => row.gaps[k] === null);
  return <div>
    <h4>Where unfinished applications pause</h4>
    {open == null ? <p>The unfinished count is hidden to protect small groups.</p> : <>
      <div className={styles.kpi}><strong>{fmt(open)}</strong> of {fmt(row.starts)} unfinished · {rate(open, row.starts)}</div>
      {row.product === "ez_term" ? <p>EZ Term includes verified saves only. This separate application has no comparable banking or ID stages here.</p>
        : open === 0 ? <p>Every start in this group has a submission receipt.</p> : <>
          <p>First missing checkpoint per unfinished file. These files can include applications still in progress.</p>
          <ul className={styles.gaps}>{visible.map(k => {
            const size = row.gaps[k]!;
            return <li key={k}><span>{GAP_LABELS[k]}</span><strong>{fmt(size)} · {rate(size, open)}</strong>
              <span aria-hidden className={styles.rail}><i style={{ width: (100 * size / open) + "%" }} /></span>
            </li>;
          })}</ul>
          {!!hidden.length && <p>Hidden for privacy · {hidden.map(k => GAP_LABELS[k]).join(", ")}</p>}
        </>}
    </>}
  </div>;
}

function CohortDetails({ row }: { row: ApplicationCohort }) {
  const ez = row.product === "ez_term";
  return <section aria-label="Selected source" className={styles.detail}>
    <h3>{label(row)}</h3>
    <div className={styles.grid}>
      <Gaps row={row} />
      <div>
        <h4>Recorded milestones</h4>
        <table aria-label="Recorded milestones">
          <thead><tr><th>Stage</th><th>Files</th><th>Share</th><th>Median time</th></tr></thead>
          <tbody>{(ez ? EZ_STAGES : STAGES).map(k => {
            const item = row.milestones[k];
            return <tr key={k}><th scope="row">{LABELS[k]}</th>{item ? <>
              <td>{fmt(item.reached)}</td><td>{rate(item.reached, row.starts)}</td>
              <td>{item.median_minutes == null ? "—" : minutes(item.median_minutes)}</td>
            </> : <td colSpan={3}>{row.unavailable.includes(k) ? "Incomplete history" : "Hidden"}</td>}</tr>;
          })}</tbody>
        </table>
        <p>Share of {ez ? "verified saves" : "starts"} · median elapsed time from {ez ? "first save" : "file creation"} when enough timestamps exist.</p>
      </div>
    </div>
  </section>;
}

function Results({ data }: { data: FunnelReport }) {
  const [selected, select] = useState("");
  const active = data.rows.find(row => keyOf(row) === selected) ?? data.rows[0];
  return <>
    <p>{data.period.date_from} to {data.period.date_to} · New York dates. Choose a source to inspect gaps and timing.</p>
    {active ? <>
      <SourceList rows={data.rows} active={active} select={select} />
      <CohortDetails row={active} />
    </> : !data.small_groups_hidden && <p>No staged UltraFlex files or verified EZ Term saves for these dates.</p>}
    {data.small_groups_hidden && <p role="status">Some source groups have fewer than {data.minimum} files. Widen the date range to include more activity.</p>}
    <details className={styles.notes}>
      <summary>How QC counts these applications</summary>
      <p>UltraFlex counts each retained staged file once by creation date. EZ Term counts the first verified save per worksheet, excluding unsaved visits and submissions without a saved draft. Later milestones stay with that original date.</p>
      <p>Source comes from original QC tags or recorded provenance. Unknown includes untagged traffic. Tags cannot establish an ad click. The offer report measures visits, Apply Now clicks and costs by landing date.</p>
      <p>Contact verified means at least one verified channel. Initial verification follows that file’s access rules. Bank evidence includes an active Plaid item or a current statement. The paths can overlap. Three distinct PDFs do not establish three eligible months.</p>
      <p>Owner IDs means each current owner has an upload. Independent identity verification and lead qualification are unavailable here. A bank step can include files that require review.</p>
      <p>Staff review uses recorded underwriting updates, manual release or published decisions after submission. Funding requires a current positive funding confirmation. Milestones can overlap or change as records change.</p>
      <p>QC hides groups and nonzero cells below {data.minimum}, plus complementary counts where needed. A dash means timing is unavailable. The first missing checkpoint uses the displayed milestone order, grouping both bank paths. Other paths include archived, redirected and incomplete historical records.</p>
    </details>
  </>;
}

export function ApplicationFunnel({ range,product,source="all" }: {
  range: FilesOverviewRange; product?: ApplicationCohort["product"]; source?: "all"|ApplicationCohort["source"];
}) {
  const viewer = useCurrentUser(), api = useAuthedApi();
  const [open, setOpen] = useState(!product);
  const id = useId(), path = funnelPath(range);
  const { role, id: actor } = viewer.data ?? {};
  const allowed = viewer.authReady && Boolean(viewer.authScope && actor) && (role === "loan_exec" || role === "super_admin");
  const query = useQuery({
    queryKey: ["application-funnel", viewer.authScope, actor, role, path],
    enabled: allowed && open && Boolean(path), retry: false,
    staleTime: 60_000, refetchInterval: open ? 300_000 : false,
    queryFn: async ({ signal }) => {
      if (!allowed || !open || !path) throw new Error("Report unavailable");
      const data = await api<unknown>(path, { signal, retryDelaysMs: [] });
      if (signal.aborted) throw new DOMException("Reporting scope changed", "AbortError");
      if (!isFunnelReport(data, range)) throw new Error("Invalid application report");
      return data;
    },
  });
  if (!allowed) return null;
  return <section aria-label="Application drop-off" className={styles.panel}>
    <h2><button type="button" aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
      Application drop-off by source <Icon name={open ? "chevU" : "chevD"} size={16} />
    </button></h2>
    <div id={id} hidden={!open} aria-busy={query.isFetching}>
      {open && (!path ? <p>Choose a valid period.</p> :
        query.isError ? <p role="alert">Application stages are unavailable. <ActionIcon icon="refresh" label="Retry application report" onClick={() => void query.refetch()} busy={query.isFetching} /></p> :
          !query.data ? <p role="status">Loading application stages…</p> :
            <Results data={{...query.data,rows:query.data.rows.filter(row=>
              (!product||row.product===product)&&(source==="all"||row.source===source))}}
              key={[viewer.authScope, actor, role, path, product, source].join("/")} />)}
    </div>
  </section>;
}
