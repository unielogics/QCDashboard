"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Panel, type ChipTone } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { saveBlobAs } from "@/lib/bucketFileSelection";
import { Role } from "@/lib/enums.generated";
import { MIDDESK_FIXTURES, MIDDESK_RUN_LABELS, isMiddeskRun, isMiddeskRunInProgress, isMiddeskSandboxRead, middeskFixtureLabel,
  type MiddeskFixture, type MiddeskRun, type MiddeskSandboxRead } from "@/lib/middeskSandbox";
import styles from "./MiddeskSandboxResearch.module.css";

type Props = { profileId: string | null; fallback?: ReactNode };
type Action = "run" | "refresh" | "download";

export function MiddeskSandboxResearch({ profileId, fallback }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (!viewer.authReady || viewer.isPending) return null;
  if (!viewer.authScope || !allowed || !profileId) return fallback ?? null;
  return <ScopedResearch key={`${viewer.authScope}:${profileId}`} profileId={profileId} authScope={viewer.authScope} fallback={fallback} />;
}

function toneForFinding(status: string): ChipTone {
  const normalized = status.toLowerCase();
  if (["success", "pass", "passed", "clear", "verified"].includes(normalized)) return "ok";
  if (["failure", "fail", "failed", "mismatch"].includes(normalized)) return "bad";
  if (["warning", "review", "needs_review"].includes(normalized)) return "warn";
  return "mut";
}

function findingLabel(status: string): string {
  const tone = toneForFinding(status);
  return tone === "ok" ? "Passed" : tone === "bad" ? "Flagged" : tone === "warn" ? "Needs review" : "Not assessed";
}

function runTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : date.toLocaleString();
}

function isTemporaryReadError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
}

function ScopedResearch({ profileId, authScope, fallback }: { profileId: string; authScope: string; fallback?: ReactNode }) {
  const call = useAuthedApi();
  const client = useQueryClient();
  const queryKey = useMemo(() => ["middesk-sandbox", authScope, profileId], [authScope, profileId]);
  const path = `/application-profiles/${encodeURIComponent(profileId)}/middesk`;
  const query = useQuery<MiddeskSandboxRead>({
    queryKey,
    retry: false,
    refetchOnWindowFocus: ({ state }) => state.data?.visible === true && (!state.error || isTemporaryReadError(state.error)),
    refetchInterval: ({ state }) => state.data?.visible && state.data.enabled &&
      (!state.error || isTemporaryReadError(state.error)) && state.data.runs.some(isMiddeskRunInProgress) ? 5_000 : false,
    queryFn: async ({ signal }) => {
      const result = await call<unknown>(path, { signal });
      if (!isMiddeskSandboxRead(result)) throw new Error("Invalid sandbox response");
      return result;
    },
  });
  const [fixture, setFixture] = useState<MiddeskFixture>("corporation");
  const [includeEin, setIncludeEin] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [issue, setIssue] = useState<"request" | "conflict" | "download" | null>(null);
  const request = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const intent = useRef<{ fixture: MiddeskFixture; includeEin: boolean; requestId: string } | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  const selectedRun = query.data?.runs.find(run => run.id === selectedRunId) ?? query.data?.runs[0] ?? null;
  const activeRun = query.data?.runs.find(isMiddeskRunInProgress);
  const enabled = query.data?.visible === true && query.data.enabled && !query.isError;
  const retainCachedResults = query.isRefetchError && isTemporaryReadError(query.error);

  function rememberRun(run: MiddeskRun) {
    client.setQueryData<MiddeskSandboxRead>(queryKey, current => {
      const runs = current?.runs ?? [];
      return {
        ...current,
        visible: current?.visible ?? false,
        enabled: current?.enabled ?? false,
        runs: runs.some(previous => previous.id === run.id)
          ? runs.map(previous => previous.id === run.id ? run : previous)
          : [run, ...runs],
      };
    });
    setSelectedRunId(run.id);
  }

  async function act(action: Action) {
    if (!enabled || busyRef.current) return;
    if (action === "run" && activeRun) return;
    if (action !== "run" && !selectedRun) return;
    if (action === "download" && selectedRun?.report_available !== true) return;
    busyRef.current = true;
    const controller = new AbortController(); request.current = controller;
    setBusy(action); setIssue(null);
    try {
      if (action === "download" && selectedRun) {
        const pdf = await call<Blob>(`${path}/runs/${encodeURIComponent(selectedRun.id)}/report.pdf`, {
          responseType: "blob", headers: { Accept: "application/pdf" }, signal: controller.signal,
        });
        if ((await pdf.slice(0, 5).text()) !== "%PDF-") throw new Error("Invalid sandbox PDF");
        if (!controller.signal.aborted) saveBlobAs(pdf, `middesk-sandbox-report-${selectedRun.id.replace(/[^a-zA-Z0-9-]/g, "_")}.pdf`);
        return;
      }
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      let result: unknown;
      if (action === "refresh" && selectedRun) {
        result = await call<unknown>(`${path}/runs/${encodeURIComponent(selectedRun.id)}/refresh`, { method: "POST", signal: controller.signal });
      } else {
        // Retain the request ID after an uncertain failure: retrying the same
        // fixture must not create another provider operation.
        if (!intent.current || intent.current.fixture !== fixture || intent.current.includeEin !== includeEin) {
          intent.current = { fixture, includeEin, requestId: crypto.randomUUID() };
        }
        result = await call<unknown>(`${path}/runs`, { method: "POST", signal: controller.signal,
          body: JSON.stringify({ fixture, include_ein: includeEin, request_id: intent.current.requestId }) });
      }
      if (!isMiddeskRun(result)) throw new Error("Invalid sandbox run");
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      rememberRun(result);
      if (action === "run") intent.current = null;
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === "run" && error instanceof ApiError && error.status === 409) {
        // Another tab or operator can start a run after our last read. Load
        // the existing run and let the operator reconcile it in place.
        intent.current = null;
        setIssue("conflict");
        const latest = await query.refetch();
        const existing = latest.data?.runs.find(isMiddeskRunInProgress);
        if (!controller.signal.aborted && existing) setSelectedRunId(existing.id);
      } else {
        setIssue(action === "download" ? "download" : "request");
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) { busyRef.current = false; setBusy(null); }
    }
  }

  // Ordinary files and older backends must not display a sandbox surface.
  // Visibility is separate from setup readiness for the designated pilot.
  if (query.isPending) return null;
  if ((query.isError && !retainCachedResults) || query.data?.visible !== true) return fallback ?? null;

  return <Panel title="Extended Research" sub="Manual Middesk sandbox research" className={styles.panel}
    actions={<CellChip tone="acc">Sandbox · Synthetic data</CellChip>}>
    <section aria-label="Middesk sandbox research" className={styles.workspace}>
      <Callout tone="acc">Runs use predefined synthetic company fixtures. This file’s business details, EIN, owners, and documents are not sent to Middesk. Sandbox findings do not change file decisions.</Callout>
      {!query.data.enabled ? <p role="status" className="sub">Middesk sandbox research is unavailable. Ask an administrator to check the sandbox configuration.</p> : null}

      <div className={styles.controls}>
        <label className={styles.field}><span className="lbl">Synthetic fixture</span>
          <select className="field" aria-label="Synthetic fixture" value={fixture} disabled={!enabled || Boolean(busy)} onChange={event => {
            setFixture(event.target.value as MiddeskFixture); intent.current = null; setIssue(null);
          }}>{MIDDESK_FIXTURES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </label>
        <label className={styles.checkbox}><input type="checkbox" checked={includeEin} disabled={!enabled || Boolean(busy)}
          onChange={event => { setIncludeEin(event.target.checked); intent.current = null; setIssue(null); }} />Include synthetic EIN check</label>
      </div>
      <div className={styles.actions}>
        <Btn variant="pri" disabled={!enabled || Boolean(busy) || Boolean(activeRun)} onClick={() => { void act("run"); }}>
          {busy === "run" ? "Running sandbox research…" : "Run sandbox research"}
        </Btn>
        {selectedRun ? <Btn disabled={!enabled || Boolean(busy)} onClick={() => { void act("refresh"); }}>
          {busy === "refresh" ? "Refreshing result…" : "Refresh sandbox result"}
        </Btn> : null}
        {selectedRun?.report_available === true ? <Btn disabled={!enabled || Boolean(busy)} onClick={() => { void act("download"); }}>
          {busy === "download" ? "Downloading report…" : "Download Middesk report"}
        </Btn> : null}
        {activeRun && activeRun.id !== selectedRun?.id ? <Btn disabled={Boolean(busy)} onClick={() => setSelectedRunId(activeRun.id)}>
          View active sandbox run
        </Btn> : null}
        {retainCachedResults ? <Btn disabled={query.isFetching || Boolean(busy)} onClick={() => { void query.refetch(); }}>
          Check sandbox status
        </Btn> : null}
      </div>
      {retainCachedResults ? <p role="status" className="sub">The latest sandbox status is unavailable. Saved results are shown below.</p> : null}
      {issue === "request" ? <p role="alert" className={styles.error}>Sandbox research could not be completed. Try again or refresh the result.</p> : null}
      {issue === "download" ? <p role="alert" className={styles.error}>The Middesk report could not be downloaded. Try again.</p> : null}
      {issue === "conflict" ? <p role="status" className="sub">{activeRun
        ? "Another sandbox run is still active. Refresh its result to check its status."
        : "The sandbox could not start that run. Check the latest result before starting another."}</p> : null}
      {activeRun && activeRun.id !== selectedRun?.id ? <p role="status" className="sub">Finish the active sandbox run before starting another.</p> : null}

      {selectedRun ? <section aria-label="Synthetic research result" className={styles.result}>
        <div className={styles.resultHead}><div><b>{middeskFixtureLabel(selectedRun.fixture)}</b>
          <p className="sub">Synthetic report · Updated {runTime(selectedRun.updated_at)}</p></div>
          <CellChip tone={selectedRun.status === "failed" ? "bad" : selectedRun.status === "needs_review" ? "warn" : "mut"}>{MIDDESK_RUN_LABELS[selectedRun.status]}</CellChip>
        </div>
        {query.data && query.data.runs.length > 1 ? <label className={styles.field}><span className="lbl">Sandbox run history</span>
          <select className="field" aria-label="Sandbox run history" value={selectedRun.id} disabled={Boolean(busy)} onChange={event => setSelectedRunId(event.target.value)}>
            {query.data.runs.map(run => <option key={run.id} value={run.id}>{middeskFixtureLabel(run.fixture)} · {MIDDESK_RUN_LABELS[run.status]} · {runTime(run.created_at)}</option>)}
          </select></label> : null}
        {isMiddeskRunInProgress(selectedRun) ? <p role="status" className="sub">{selectedRun.status === "pending" || selectedRun.status === "submitting"
          ? "Waiting for Middesk. This result updates automatically."
          : "Middesk has not confirmed this request. Refresh its result before starting another run."}</p> : null}
        {selectedRun.status === "failed" ? <p role="alert" className={styles.error}>This synthetic research run failed. Refresh the result or start another sandbox run.</p> : null}
        {selectedRun.findings.length ? <ul className={styles.findings}>{selectedRun.findings.map(finding => <li key={finding.key}>
          <div><b>{finding.label}</b>{finding.detail ? <p className="sub">{finding.detail}</p> : null}</div>
          <CellChip tone={toneForFinding(finding.status)}>{findingLabel(finding.status)}</CellChip>
        </li>)}</ul> : null}
      </section> : enabled && !query.isPending ? <p className="sub">No sandbox research has been run for this file.</p> : null}
    </section>
  </Panel>;
}
