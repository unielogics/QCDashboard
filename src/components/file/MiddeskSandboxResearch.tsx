"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Panel, type ChipTone } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { MIDDESK_FIXTURES, MIDDESK_RUN_LABELS, isMiddeskRun, isMiddeskSandboxRead, middeskFixtureLabel,
  type MiddeskFixture, type MiddeskRun, type MiddeskSandboxRead } from "@/lib/middeskSandbox";
import styles from "./MiddeskSandboxResearch.module.css";

type Props = { profileId: string | null };

export function MiddeskSandboxResearch({ profileId }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (!viewer.authReady || !viewer.authScope || !allowed) return null;
  return <ScopedResearch key={`${viewer.authScope}:${profileId ?? "unlinked"}`} profileId={profileId} authScope={viewer.authScope} />;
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

function ScopedResearch({ profileId, authScope }: Props & { authScope: string }) {
  const call = useAuthedApi();
  const client = useQueryClient();
  const queryKey = useMemo(() => ["middesk-sandbox", authScope, profileId], [authScope, profileId]);
  const path = `/application-profiles/${profileId}/middesk`;
  const query = useQuery({
    queryKey,
    enabled: Boolean(profileId), retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const result = await call<unknown>(path, { signal });
      if (!isMiddeskSandboxRead(result)) throw new Error("Invalid sandbox response");
      return result;
    },
  });
  const [fixture, setFixture] = useState<MiddeskFixture>("corporation");
  const [includeEin, setIncludeEin] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"run" | "refresh" | null>(null);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const intent = useRef<{ fixture: MiddeskFixture; includeEin: boolean; requestId: string } | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  const selectedRun = query.data?.runs.find(run => run.id === selectedRunId) ?? query.data?.runs[0] ?? null;
  const enabled = Boolean(profileId && query.data?.visible === true && query.data.enabled && !query.isError);

  function rememberRun(run: MiddeskRun) {
    client.setQueryData<MiddeskSandboxRead>(queryKey, current => ({
      visible: current?.visible ?? false,
      enabled: current?.enabled ?? false,
      runs: [run, ...(current?.runs ?? []).filter(previous => previous.id !== run.id)],
    }));
    setSelectedRunId(run.id);
  }

  async function submit(refresh: boolean) {
    if (!enabled || busyRef.current || (refresh && !selectedRun)) return;
    busyRef.current = true;
    const controller = new AbortController(); request.current = controller;
    setBusy(refresh ? "refresh" : "run"); setError(false);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      let result: unknown;
      if (refresh && selectedRun) {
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
      if (!refresh) intent.current = null;
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) { busyRef.current = false; setBusy(null); }
    }
  }

  // Ordinary files and older backends must not display a sandbox surface.
  // Visibility is separate from setup readiness for the designated pilot.
  if (!profileId || query.isPending || query.isError || query.data?.visible !== true) return null;

  return <Panel title="Extended Research" sub="Manual Middesk sandbox research" className={styles.panel}
    actions={<CellChip tone="acc">Sandbox · Synthetic data</CellChip>}>
    <section aria-label="Middesk sandbox research" className={styles.workspace}>
      <Callout tone="acc">Runs use predefined synthetic company fixtures. This file’s business details, EIN, owners, and documents are not sent to Middesk. Sandbox findings do not change file decisions.</Callout>
      {!query.data.enabled ? <p role="status" className="sub">Middesk sandbox research is unavailable. Ask an administrator to check the sandbox configuration.</p> : null}

      <div className={styles.controls}>
        <label className={styles.field}><span className="lbl">Synthetic fixture</span>
          <select className="field" aria-label="Synthetic fixture" value={fixture} disabled={!enabled || Boolean(busy)} onChange={event => {
            setFixture(event.target.value as MiddeskFixture); intent.current = null; setError(false);
          }}>{MIDDESK_FIXTURES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </label>
        <label className={styles.checkbox}><input type="checkbox" checked={includeEin} disabled={!enabled || Boolean(busy)}
          onChange={event => { setIncludeEin(event.target.checked); intent.current = null; setError(false); }} />Include synthetic EIN check</label>
      </div>
      <div className={styles.actions}>
        <Btn variant="pri" disabled={!enabled || Boolean(busy)} onClick={() => { void submit(false); }}>
          {busy === "run" ? "Running sandbox research…" : "Run sandbox research"}
        </Btn>
        {selectedRun ? <Btn disabled={!enabled || Boolean(busy)} onClick={() => { void submit(true); }}>
          {busy === "refresh" ? "Refreshing result…" : "Refresh sandbox result"}
        </Btn> : null}
      </div>
      {error ? <p role="alert" className={styles.error}>Sandbox research could not be completed. Try again or refresh the result.</p> : null}

      {selectedRun ? <section aria-label="Synthetic research result" className={styles.result}>
        <div className={styles.resultHead}><div><b>{middeskFixtureLabel(selectedRun.fixture)}</b>
          <p className="sub">Synthetic report · Updated {runTime(selectedRun.updated_at)}</p></div>
          <CellChip tone={selectedRun.status === "failed" ? "bad" : selectedRun.status === "needs_review" ? "warn" : "mut"}>{MIDDESK_RUN_LABELS[selectedRun.status]}</CellChip>
        </div>
        {query.data && query.data.runs.length > 1 ? <label className={styles.field}><span className="lbl">Sandbox run history</span>
          <select className="field" aria-label="Sandbox run history" value={selectedRun.id} disabled={Boolean(busy)} onChange={event => setSelectedRunId(event.target.value)}>
            {query.data.runs.map(run => <option key={run.id} value={run.id}>{middeskFixtureLabel(run.fixture)} · {MIDDESK_RUN_LABELS[run.status]} · {runTime(run.created_at)}</option>)}
          </select></label> : null}
        {selectedRun.status === "pending" || selectedRun.status === "submitting" ? <p role="status" className="sub">Sandbox research is pending. Refresh to check for results.</p> : null}
        {selectedRun.status === "failed" ? <p role="alert" className={styles.error}>This synthetic research run failed. Refresh the result or start another sandbox run.</p> : null}
        {selectedRun.findings.length ? <ul className={styles.findings}>{selectedRun.findings.map(finding => <li key={finding.key}>
          <div><b>{finding.label}</b>{finding.detail ? <p className="sub">{finding.detail}</p> : null}</div>
          <CellChip tone={toneForFinding(finding.status)}>{findingLabel(finding.status)}</CellChip>
        </li>)}</ul> : null}
      </section> : enabled && !query.isPending ? <p className="sub">No sandbox research has been run for this file.</p> : null}
    </section>
  </Panel>;
}
