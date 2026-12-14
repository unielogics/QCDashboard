"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Callout, CellChip, Panel } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { saveBlobAs } from "@/lib/bucketFileSelection";
import { Role } from "@/lib/enums.generated";
import { MIDDESK_FIXTURES, MIDDESK_RUN_LABELS, isMiddeskMonitoring, isMiddeskReviewedSearchAllowed, isMiddeskRun, isMiddeskRunInProgress, isMiddeskSandboxRead, middeskFixtureLabel,
  type MiddeskBlockReason, type MiddeskFixture, type MiddeskReviewedSearch, type MiddeskRun, type MiddeskSandboxRead, type MiddeskSearchDraft } from "@/lib/middeskSandbox";
import { MiddeskReportCockpit } from "./MiddeskReportCockpit";
import { MiddeskMonitoring } from "./MiddeskMonitoring";
import { MiddeskReportPreview } from "./MiddeskReportPreview";
import { MiddeskSearchReview } from "./MiddeskSearchReview";
import styles from "./MiddeskSandboxResearch.module.css";

type UnavailableView = (content: ReactNode) => ReactNode;
type Props = { profileId: string | null; fallback?: UnavailableView; monitoringOnly?: boolean; unavailableMessage?: string };
type MonitoringAction = "enable-monitoring" | "pause-monitoring" | "check-monitoring";
type Action = "run" | "refresh" | "download" | MonitoringAction;
type ReviewedRun = { fixture: MiddeskFixture; include_ein: boolean; reviewed_search: MiddeskReviewedSearch };

const reasons: Record<MiddeskBlockReason, string> = {
  pilot_file_required: "Extended research is not available for this file. Middesk research requires a designated synthetic test file.",
  sandbox_disabled: "Middesk sandbox research is turned off. Ask an administrator to enable it.",
  test_key_required: "The Middesk sandbox test API key is missing or invalid. Ask an administrator to check the test credential.",
  webhook_signing_required: "The sandbox webhook signing secret is missing. Ask an administrator to complete the webhook setup.",
};

const permissionReason = "You do not have permission to use Middesk research on this file. Ask an administrator to verify your file access and underwriting role.";
const missingOptionsReason = "The Middesk search options are unavailable. Check sandbox status or ask an administrator to verify the sandbox setup.";

function Unavailable({ fallback, message, retry }: { fallback?: UnavailableView; message: string; retry?: { check: () => void; pending: boolean } }) {
  const content = <>
    <p role="status" className="sub">{message}</p>
    {retry ? <Btn disabled={retry.pending} onClick={retry.check}>Check sandbox status</Btn> : null}
  </>;
  return fallback ? fallback(content) : <div className={styles.workspace}>{content}</div>;
}

export function MiddeskSandboxResearch({ profileId, fallback, monitoringOnly = false, unavailableMessage }: Props) {
  const viewer = useCurrentUser();
  const allowed = viewer.data?.role === Role.SUPER_ADMIN || viewer.data?.role === Role.LOAN_EXEC;
  if (!viewer.authReady || viewer.isPending) return null;
  if (viewer.isError) return <Unavailable fallback={fallback} message="Your Middesk research permissions could not be checked. Reload the file or ask an administrator to check your access." />;
  if (!viewer.authScope || !allowed) return <Unavailable fallback={fallback} message={permissionReason} />;
  if (!profileId) return <Unavailable fallback={fallback} message={monitoringOnly ? "This loan has no linked application profile for Middesk monitoring." : "This file does not have an application profile. Open the application workspace to link its profile before running Middesk research."} />;
  return <ScopedResearch key={`${viewer.authScope}:${profileId}`} profileId={profileId} authScope={viewer.authScope} fallback={fallback} monitoringOnly={monitoringOnly} unavailableMessage={unavailableMessage} />;
}

function runTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : date.toLocaleString();
}

function isTemporaryReadError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
}

function readFailureMessage(error: unknown): string {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return permissionReason;
  if (error instanceof ApiError && error.status === 404) return "The Middesk sandbox endpoint is unavailable. Ask an administrator to verify the sandbox setup.";
  return "The Middesk sandbox status could not be loaded. Check your connection and try again.";
}

function ScopedResearch({ profileId, authScope, fallback, monitoringOnly, unavailableMessage }: { profileId: string; authScope: string; fallback?: UnavailableView; monitoringOnly: boolean; unavailableMessage?: string }) {
  const call = useAuthedApi();
  const client = useQueryClient();
  const queryKey = useMemo(() => ["middesk-sandbox", authScope, profileId], [authScope, profileId]);
  const path = `/application-profiles/${encodeURIComponent(profileId)}/middesk`;
  const query = useQuery<MiddeskSandboxRead>({
    queryKey,
    retry: false,
    refetchOnWindowFocus: ({ state }) => state.data?.visible === true && (!state.error || isTemporaryReadError(state.error)),
    refetchInterval: ({ state }) => state.data?.visible && state.data.enabled &&
      (!state.error || isTemporaryReadError(state.error)) && (state.data.runs.some(isMiddeskRunInProgress) || state.data.monitoring?.check_in_progress) ? 5_000 : false,
    queryFn: async ({ signal }) => {
      const result = await call<unknown>(path, { signal });
      if (!isMiddeskSandboxRead(result)) throw new Error("Invalid sandbox response");
      return result;
    },
  });
  const [fixture, setFixture] = useState<MiddeskFixture>("corporation");
  const [includeEin, setIncludeEin] = useState(true);
  const [reviewDraft, setReviewDraft] = useState<MiddeskSearchDraft | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [issue, setIssue] = useState<"request" | "conflict" | "download" | "monitoring" | "monitoring-conflict" | null>(null);
  const request = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const requestIds = useRef(new Map<string, string>());
  const lastReview = useRef<ReviewedRun | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  const monitoring = query.data?.monitoring;
  const focusedRunId = selectedRunId ?? (monitoringOnly ? monitoring?.run_id : null);
  const selectedRun = query.data?.runs.find(run => run.id === focusedRunId) ?? query.data?.runs[0] ?? null;
  const selectedReportReady = selectedRun?.report_available === true
    && ["completed", "needs_review"].includes(selectedRun.status) && !isMiddeskRunInProgress(selectedRun);
  const activeRun = query.data?.runs.find(isMiddeskRunInProgress);
  const canPauseMonitoring = query.data?.visible === true && !query.isError;
  const enabled = canPauseMonitoring && query.data?.enabled === true;
  const options = query.data?.review_options;
  const canReview = !monitoringOnly && enabled && Boolean(options) && !activeRun;
  const retainCachedResults = query.isRefetchError && isTemporaryReadError(query.error);
  const retry = { check: () => { void query.refetch(); }, pending: query.isFetching || query.fetchStatus === "paused" };

  function openReview() {
    if (!canReview || !options || busyRef.current) return;
    const previous = lastReview.current;
    const defaults = options.defaults[fixture];
    const initial = previous?.fixture === fixture && previous.include_ein === includeEin
      ? previous.reviewed_search
      : { ...defaults, ein: includeEin ? defaults.ein : null };
    setReviewDraft(initial);
    setIssue(null);
  }

  function confirmReview() {
    if (!options || !reviewDraft || !isMiddeskReviewedSearchAllowed(options, reviewDraft, includeEin)) return;
    if (!canReview) {
      setReviewDraft(null);
      return;
    }
    const { address_line1, city, state, postal_code } = reviewDraft.address;
    void act("run", {
      fixture,
      include_ein: includeEin,
      reviewed_search: { business_name: reviewDraft.business_name, address: { address_line1, city, state, postal_code }, ein: reviewDraft.ein },
    });
  }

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

  async function act(action: Exclude<Action, MonitoringAction>, reviewedRun?: ReviewedRun) {
    if (busyRef.current || (action !== "download" && !enabled)) return;
    if (action === "run" && (!canReview || !reviewedRun)) {
      setReviewDraft(null);
      return;
    }
    if (action !== "run" && !selectedRun) return;
    if (action === "download" && selectedRun?.report_available !== true) return;
    busyRef.current = true;
    const controller = new AbortController(); request.current = controller;
    setBusy(action); setIssue(null);
    const payloadKey = reviewedRun ? JSON.stringify(reviewedRun) : null;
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
      } else if (reviewedRun && payloadKey) {
        // Only the explicitly confirmed payload owns this idempotency key.
        // A reopened review can retry that exact search after a lost response.
        const requestId = requestIds.current.get(payloadKey) ?? crypto.randomUUID();
        requestIds.current.set(payloadKey, requestId);
        lastReview.current = reviewedRun;
        result = await call<unknown>(`${path}/runs`, { method: "POST", signal: controller.signal,
          body: JSON.stringify({ ...reviewedRun, request_id: requestId }) });
      }
      if (!isMiddeskRun(result)) throw new Error("Invalid sandbox run");
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      rememberRun(result);
      if (payloadKey) {
        requestIds.current.delete(payloadKey);
        lastReview.current = null;
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (action === "run" && error instanceof ApiError && error.status === 409) {
        // Another tab or operator can start a run after our last read. Load
        // the existing run and let the operator reconcile it in place.
        if (payloadKey) requestIds.current.delete(payloadKey);
        setIssue("conflict");
        const latest = await query.refetch();
        const existing = latest.data?.runs.find(isMiddeskRunInProgress);
        if (!controller.signal.aborted && existing) setSelectedRunId(existing.id);
      } else {
        setIssue(action === "download" ? "download" : "request");
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        busyRef.current = false;
        setBusy(null);
        if (action === "run") setReviewDraft(null);
      }
    }
  }

  async function updateMonitoring(action: MonitoringAction, runId: string) {
    const canAct = action === "pause-monitoring" ? canPauseMonitoring : enabled;
    if (!canAct || busyRef.current || !monitoring || monitoring.check_in_progress) return;
    if (runId !== monitoring.run_id && (action !== "enable-monitoring" || !selectedReportReady || selectedRun?.id !== runId)) return;
    if (runId === monitoring.run_id && action !== "pause-monitoring" && monitoring.can_check === false) return;
    busyRef.current = true;
    const controller = new AbortController();
    request.current = controller;
    setBusy(action);
    setIssue(null);
    const checking = action === "check-monitoring";
    const body = checking ? { run_id: runId } : { enabled: action === "enable-monitoring", run_id: runId };
    try {
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      const result = await call<unknown>(path + "/monitoring" + (checking ? "/check" : ""), {
        method: checking ? "POST" : "PATCH", signal: controller.signal, retryDelaysMs: [],
        body: JSON.stringify(body),
      });
      if (!isMiddeskMonitoring(result) || result.run_id !== runId) throw new Error("Invalid monitoring response");
      await client.cancelQueries({ queryKey, exact: true });
      if (controller.signal.aborted) return;
      client.setQueryData<MiddeskSandboxRead>(queryKey, current => current && { ...current, monitoring: result });
    } catch (error) {
      if (controller.signal.aborted) return;
      setIssue(error instanceof ApiError && error.status === 409 ? "monitoring-conflict" : "monitoring");
      await query.refetch();
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        busyRef.current = false;
        setBusy(null);
      }
    }
  }

  // Ordinary files and older backends must not display a sandbox surface.
  // Visibility is separate from setup readiness for the designated pilot.
  if (query.isPending && query.fetchStatus !== "paused") return null;
  if ((query.isError && !retainCachedResults) || !query.data) {
    const denied = query.error instanceof ApiError && (query.error.status === 401 || query.error.status === 403);
    return <Unavailable fallback={fallback} message={readFailureMessage(query.error)} retry={denied ? undefined : retry} />;
  }
  if (!query.data.visible) return <Unavailable fallback={fallback} message={unavailableMessage ?? reasons.pilot_file_required} />;

  return <Panel title="Extended Research" sub={monitoringOnly ? "Middesk sandbox monitoring" : "Middesk sandbox research and monitoring"} className={styles.panel}
    actions={<CellChip tone="acc">Sandbox · Synthetic data</CellChip>}>
    <section aria-label="Middesk sandbox research" className={styles.workspace}>
      <Callout tone="acc">Runs use predefined synthetic company fixtures. This file’s business details, EIN, owners, and documents are not sent to Middesk. Sandbox findings do not change file decisions.</Callout>
      {!query.data.enabled ? <p role="status" className="sub">{query.data.block_reason
        ? reasons[query.data.block_reason]
        : "Middesk sandbox research is unavailable. Ask an administrator to check the sandbox configuration."}</p> : null}
      {!monitoringOnly && query.data.enabled && !options ? <p role="status" className="sub">{missingOptionsReason}</p> : null}

      {!monitoringOnly ? <div className={styles.controls}>
        <label className={styles.field}><span className="lbl">Synthetic fixture</span>
          <select className="field" aria-label="Synthetic fixture" value={fixture} disabled={!options || !enabled || Boolean(busy)} onChange={event => {
            setFixture(event.target.value as MiddeskFixture); setIssue(null);
          }}>{MIDDESK_FIXTURES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </label>
        <label className={styles.checkbox}><input type="checkbox" checked={includeEin} disabled={!options || !enabled || Boolean(busy)}
          onChange={event => { setIncludeEin(event.target.checked); setIssue(null); }} />Include synthetic EIN check</label>
      </div> : null}
      <div className={styles.actions}>
        {!monitoringOnly ? <Btn variant="pri" disabled={!canReview || Boolean(busy)} onClick={openReview}>
          Review search
        </Btn> : null}
        {selectedRun ? <Btn disabled={!enabled || Boolean(busy)} onClick={() => { void act("refresh"); }}>
          {busy === "refresh" ? "Refreshing result…" : "Refresh sandbox result"}
        </Btn> : null}
        {selectedRun?.report_available === true ? <Btn disabled={Boolean(busy)} onClick={() => { void act("download"); }}>
          {busy === "download" ? "Downloading report…" : "Download Middesk report"}
        </Btn> : null}
        {activeRun && activeRun.id !== selectedRun?.id ? <Btn disabled={Boolean(busy)} onClick={() => setSelectedRunId(activeRun.id)}>
          View active sandbox run
        </Btn> : null}
        {retainCachedResults || !query.data.enabled || (!monitoringOnly && !options) ? <Btn disabled={retry.pending || Boolean(busy)} onClick={retry.check}>
          Check sandbox status
        </Btn> : null}
      </div>
      {options && reviewDraft ? <MiddeskSearchReview
        open
        options={options}
        search={reviewDraft}
        includeEin={includeEin}
        busy={busy === "run"}
        onChange={setReviewDraft}
        onClose={() => { if (!busyRef.current) setReviewDraft(null); }}
        onConfirm={confirmReview}
      /> : null}
      {retainCachedResults ? <p role="status" className="sub">The latest sandbox status is unavailable. Saved results are shown below.</p> : null}
      {issue === "request" ? <p role="alert" className={styles.error}>Sandbox research could not be completed. Try again or refresh the result.</p> : null}
      {issue === "download" ? <p role="alert" className={styles.error}>The Middesk report could not be downloaded. Try again.</p> : null}
      {issue === "conflict" ? <p role="status" className="sub">{activeRun
        ? "Another sandbox run is still active. Refresh its result to check its status."
        : "The sandbox could not start that run. Check the latest result before starting another."}</p> : null}
      {activeRun && activeRun.id !== selectedRun?.id ? <p role="status" className="sub">Finish the active sandbox run before starting another.</p> : null}

      {issue === "monitoring" ? <p role="alert" className={styles.error}>Could not confirm the monitoring request. Review the current schedule before trying again.</p> : null}
      {issue === "monitoring-conflict" ? <p role="status" className="sub">Monitoring changed or a check is already running. Review the current status and try again.</p> : null}
      <MiddeskMonitoring monitoring={monitoring} lastRunAt={query.data.runs[0]?.created_at ?? null}
        available={enabled} canPause={canPauseMonitoring} checkingNow={busy === "check-monitoring"} busy={Boolean(busy)}
        selectedRunId={selectedReportReady ? selectedRun?.id ?? null : null}
        onSetEnabled={(enable, id) => { void updateMonitoring(enable ? "enable-monitoring" : "pause-monitoring", id); }}
        onCheck={id => { void updateMonitoring("check-monitoring", id); }} />


      {selectedRun ? <section aria-label="Synthetic research result" className={styles.result}>
        <div className={styles.resultHead}><div><b>Synthetic verification report</b>
          <p className="sub">Starting scenario {middeskFixtureLabel(selectedRun.fixture)} · Updated {runTime(selectedRun.updated_at)} · {selectedRun.include_ein ? "EIN requested" : "EIN not requested"}</p></div>
          <CellChip tone={selectedRun.status === "failed" ? "bad" : selectedRun.status === "needs_review" ? "warn" : "mut"}>{MIDDESK_RUN_LABELS[selectedRun.status]}</CellChip>
        </div>
        {query.data && query.data.runs.length > 1 ? <label className={styles.field}><span className="lbl">Sandbox run history</span>
          <select className="field" aria-label="Sandbox run history" value={selectedRun.id} disabled={Boolean(busy)} onChange={event => setSelectedRunId(event.target.value)}>
            {query.data.runs.map(run => <option key={run.id} value={run.id}>Starting scenario {middeskFixtureLabel(run.fixture)} · {MIDDESK_RUN_LABELS[run.status]} · {runTime(run.created_at)}</option>)}
          </select></label> : null}
        {isMiddeskRunInProgress(selectedRun) ? <p role="status" className="sub">{selectedRun.status === "pending" || selectedRun.status === "submitting"
          ? "Waiting for Middesk. This result updates automatically."
          : "Middesk has not confirmed this request. Refresh its result before starting another run."}</p> : null}
        {selectedRun.status === "failed" ? <p role="alert" className={styles.error}>This synthetic research run failed. Refresh the result or start another sandbox run.</p> : null}
        {selectedRun.findings.length || selectedRun.report_available ?
          <MiddeskReportCockpit key={selectedRun.id} synthetic findings={selectedRun.findings}
            preview={selectedRun.report_available ? <MiddeskReportPreview profileId={profileId} runId={selectedRun.id} /> : null}
          /> : null}
      </section> : enabled && !query.isPending ? <p className="sub">No sandbox research has been run for this file.</p> : null}
    </section>
  </Panel>;
}
