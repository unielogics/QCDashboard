"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { Btn, Callout } from "@/components/ds";
import { FileWorkspaceBackLink, FileWorkspaceProvider, useFileWorkspace } from "@/components/file/FileWorkspaceContext";
import { artifactVersion } from "@/components/file/leadFile";
import { useLeadFile } from "@/components/file/useLeadFile";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { FILE_WORKSPACE_LABELS, fileWorkspaceHref, parseFileWorkspaceRequest, type FileWorkspaceRequest } from "@/lib/fileWorkspace";
import type { ApplicationProgramReadiness, ApplicationTermSheetState } from "@/lib/applicationProfile";
import { createProfileTermsClient } from "@/production-package/client";
import styles from "./workspace.module.css";
import type { WorkingFinancing } from "@/lib/workingFinancing";
import type { CpSourceLookup } from "@/hooks/useCapitalPartners";
import { marketplaceReviewHref } from "@/lib/marketplacePublication";
import { WorkspaceTabs } from "@/components/ds/WorkspaceTabs";
import { FileInternalNotesPanel } from "@/components/file/FileInternalNotesPanel";

const loading = () => <p role="status">Opening editor…</p>;
const FinancialWorkspace = dynamic(() => import("@/components/application/FinancialWorkspace").then(module => module.FinancialWorkspace), { ssr: false, loading });
const FinancialCockpit = dynamic(() => import("@/components/file/cockpit/FinancialCockpit").then(module => module.FinancialCockpit), { ssr: false, loading });
const TermSheetDrawer = dynamic(() => import("@/production-package/TermSheetDrawer").then(module => module.TermSheetDrawer), { ssr: false, loading });

export default function FileWorkspacePage() {
  const { id } = useParams<{ id: string }>(), search = useSearchParams(), staff = useCurrentUser();
  const permitted = staff.authReady !== false && (staff.data?.role === Role.SUPER_ADMIN || staff.data?.role === Role.LOAN_EXEC);
  if (!permitted || !id) return <div className="empty">{staff.isLoading || staff.authReady === false ? "Checking file access…" : "This workspace requires file access."}</div>;
  return <Workspace key={`${staff.authScope ?? staff.data?.id}:${id}`} intakeId={id} request={parseFileWorkspaceRequest(search) ?? (search.get("tool") ? null : { tool: "coverage" })} canPublish={staff.data?.role === Role.SUPER_ADMIN} authScope={staff.authScope ?? staff.data?.id ?? ""} />;
}

function Workspace({ intakeId, request: incomingRequest, canPublish, authScope }: { authScope: string; intakeId: string; request: ReturnType<typeof parseFileWorkspaceRequest>; canPublish: boolean }) {
  const [request, setRequest] = useState(incomingRequest);
  const [workingFinancing, setWorkingFinancing] = useState<WorkingFinancing | null>(null);
  const [formsRequestVersion, setFormsRequestVersion] = useState(0);
  const [visited, setVisited] = useState(() => new Set([incomingRequest?.tool ?? "coverage"]));
  const [formsRequest, setFormsRequest] = useState<FileWorkspaceRequest>(incomingRequest?.tool === "forms" ? incomingRequest : { tool: "forms", kind: "debt_schedule" });
  const [financialTool, setFinancialTool] = useState<FileWorkspaceRequest["tool"]>(incomingRequest && !["forms", "operating-plan"].includes(incomingRequest.tool) ? incomingRequest.tool : "coverage");
  const incomingKey = JSON.stringify(incomingRequest);
  const previousIncoming = useRef(incomingKey);
  const selectWorkspace = useCallback((next: FileWorkspaceRequest) => {
    setRequest(next); setVisited(current => new Set([...current, next.tool]));
    if (next.tool === "forms") { if (next.kind || next.view || next.debtId) { setFormsRequest(next); setFormsRequestVersion(version => version + 1); } }
    else if (next.tool !== "operating-plan") setFinancialTool(next.tool);
    previousIncoming.current = JSON.stringify(next);
    window.history.replaceState(window.history.state, "", fileWorkspaceHref(intakeId, next));
  }, [intakeId]);
  useEffect(() => {
    if (previousIncoming.current === incomingKey) return;
    previousIncoming.current = incomingKey;
    if (incomingRequest) selectWorkspace(incomingRequest); else setRequest(null);
  }, [incomingKey, incomingRequest, selectWorkspace]);
  const [notice, setNotice] = useState(""), [resolved, setResolved] = useState<string | null>(null), [error, setError] = useState("");
  const [creationProfile, setCreationProfile] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const redirected = useRef<string | null>(null);
  const file = useLeadFile({ leadId: intakeId, notify: setNotice, includeDerived: request?.tool === "marketplace" }), api = useAuthedApi(), cache = useQueryClient();
  const knownProfile = file.detail?.application_profile_id, profileId = knownProfile ?? resolved;
  const creationMode = Boolean(profileId && creationProfile === profileId);
  const workingFinancingChanged = useCallback((value: WorkingFinancing) => { if (value.profileId === profileId) setWorkingFinancing(value); }, [profileId]);
  const offerLookup = useQuery({ queryKey: ["file-workspace-offer", profileId, authScope], queryFn: ({ signal }) => api<CpSourceLookup>(`/capital/admin/sources/lookup?profile_id=${encodeURIComponent(profileId!)}`, { signal }), enabled: Boolean(profileId && canPublish && request?.tool === "marketplace"), retry: false, staleTime: 0 });
  useEffect(() => {
    if (request?.tool !== "marketplace" || !canPublish || !profileId || !offerLookup.isSuccess || creationMode) return;
    const listingId = offerLookup.data.listing?.id;
    if (!listingId) { setCreationProfile(profileId); return; }
    const target = marketplaceReviewHref(listingId);
    if (redirected.current === target) return;
    redirected.current = target;
    window.location.replace(target);
  }, [request?.tool, canPublish, profileId, offerLookup.isSuccess, offerLookup.data, creationMode]);
  const dealer = file.detail?.intake.variant === "dealer_gatekeeper_v1";
  const hasFile = Boolean(file.detail), validRequest = Boolean(request);
  const tool = request?.tool, fileName = file.detail?.intake.business_name || file.detail?.intake.full_name;
  useEffect(() => {
    if (!tool || !fileName) return;
    const previous = document.title, title = `${FILE_WORKSPACE_LABELS[tool]} · ${fileName}`;
    document.title = title;
    return () => { if (document.title === title) document.title = previous; };
  }, [tool, fileName]);
  useEffect(() => {
    if (!hasFile || knownProfile || !validRequest) return;
    const controller = new AbortController();
    void api<{ id: string }>("/application-profiles/resolve", { method: "POST", body: JSON.stringify({ source_kind: "intake", source_id: intakeId }), signal: controller.signal }).then(value => { if (!controller.signal.aborted) setResolved(value.id); }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "The linked application could not be resolved."); });
    return () => controller.abort();
  }, [api, hasFile, knownProfile, intakeId, validRequest]);
  const readinessKey = ["file-workspace-programs", profileId, authScope];
  const readiness = useQuery({ queryKey: readinessKey, queryFn: ({ signal }) => api<ApplicationProgramReadiness>(`/application-profiles/${profileId}/program-readiness`, { signal }), enabled: Boolean(profileId && request && !["forms", "operating-plan", "terms"].includes(request.tool)), retry: false });
  const dealerTerms = useQuery({ queryKey: ["file-workspace-dealer-terms", profileId, authScope], queryFn: ({ signal }) => api<ApplicationTermSheetState>(`/production-packages/term-sheets/${profileId}`, { signal }), enabled: Boolean(profileId && dealer && request?.tool === "marketplace"), retry: false });
  const termsClient = useMemo(() => createProfileTermsClient(<T,>(path: string, init = {}) => { const { body, ...rest } = init as import("@/production-package/types").ApiInit; return api<T>(path, { ...rest, body: typeof body === "string" ? body : body == null ? undefined : JSON.stringify(body) }); }), [api]);
  if (!request) return <Callout tone="warn">Choose a supported file workspace. <a href={`/files/${encodeURIComponent(intakeId)}`}>Back to file</a></Callout>;
  if (file.loading || !file.detail) return <div className="empty">{notice || "Opening file workspace…"}{!file.loading ? <Btn onClick={() => void file.reload({ background: false })}>Retry file</Btn> : null}</div>;
  const title = file.detail.intake.business_name || file.detail.intake.full_name || "File";
  const latest = (type: string) => (file.detail!.artifacts ?? []).filter(item => item.artifact_type === type).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  const executive = latest("executive_summary"), packet = latest("lender_packet"), presentation = latest("investor_presentation");
  const packageCurrent = Boolean(executive?.generation_id && executive.generation_id === packet?.generation_id && presentation?.generation_id === packet?.generation_id && [executive, packet, presentation].every(item => item?.status === "current" && item.is_fresh === true));
  const packageState = { generated: Boolean(executive && packet), inSync: packageCurrent, summaryVersion: executive ? artifactVersion(executive) : null, packetVersion: packet ? artifactVersion(packet) : null };

  const stageTools = ["use-of-funds", "coverage", "terms"];
  const supportView = request.tool === "forms" || request.tool === "operating-plan";
  const activeTab = stageTools.includes(request.tool) ? request.tool : stageTools.includes(financialTool) ? financialTool : "coverage";
  const supportingTitle = request.tool === "forms" ? "Financial forms" : "Earnings plan";
  const financialVisited = [...visited].some(tool => !["forms", "operating-plan"].includes(tool));
  const financialVisible = !["forms", "operating-plan"].includes(request.tool) && !(request.tool === "terms" && dealer);
  const cockpitTool = financialTool === "terms" && dealer ? "coverage" : financialTool;
  return <FileWorkspaceProvider value={{ intakeId, profileId, pageMode: true, tool: request.tool }} onNavigate={selectWorkspace}><main className={styles.root}>
    <aside className={styles.notesDock} aria-label="File internal notes access">
      <FileInternalNotesPanel intakeId={intakeId} open={notesOpen} onOpenChange={setNotesOpen} className={styles.notesPanel} />
      <button className={styles.notesToggle} type="button" aria-expanded={notesOpen} onClick={() => setNotesOpen(open => !open)}>{notesOpen ? "Close internal notes" : "Internal notes"}</button>
    </aside>
    <header className={styles.workspaceHeader}>
      <div className={styles.identity}><FileWorkspaceBackLink /><div><p className={styles.eyebrow}>Financing workspace</p>{request.tool === "operating-plan" ? <strong className={styles.company} title={title}>{title}</strong> : <h1 className={styles.company} title={title}>{title}</h1>}</div></div>
      <div className={styles.headerActions}><WorkspaceSupportTools active={request.tool} /></div>
    </header>
    <div className={styles.workflowNavigation}><WorkspaceToolTabs active={activeTab} /></div>
    {readiness.isError ? <Callout tone="warn">Program readiness could not be loaded. <Btn onClick={() => void readiness.refetch()}>Retry program readiness</Btn></Callout> : null}
    {error ? <Callout tone="bad">{error}</Callout> : null}
    {notice ? <Callout tone="warn">{notice}</Callout> : null}
    {profileId && request.tool === "marketplace" && canPublish && !creationMode ? offerLookup.isError ? <Callout tone="bad">The saved offer could not be checked. No draft was created.<Btn onClick={() => void offerLookup.refetch()}>Retry offer lookup</Btn></Callout> : <p role="status">{offerLookup.data?.listing?.id ? "Opening saved offer..." : "Finding the saved offer..."}</p> : null}
    {profileId ? <section className={styles.stagePanel} id={`financial-tools-panel-${activeTab}`} role="tabpanel" aria-labelledby={`financial-tools-tab-${activeTab}`}>
      {supportView ? <div className={styles.supportHeading}><div><p className={styles.eyebrow}>Supporting workspace</p><h2>{supportingTitle}</h2><p>Source records for {FILE_WORKSPACE_LABELS[activeTab as FileWorkspaceRequest["tool"]].toLowerCase()}.</p></div><WorkspaceReturn stage={activeTab as FileWorkspaceRequest["tool"]} /></div> : null}
      {visited.has("forms") ? <section className={styles.workspacePanel} role="region" aria-label="Financial forms workspace" hidden={request.tool !== "forms"}>
        <FinancialWorkspace key={profileId + "-forms-" + formsRequestVersion} inline open profileId={profileId} businessName={title} initialKind={formsRequest.kind ?? "debt_schedule"} initialView={formsRequest.view} initialDebtId={formsRequest.debtId} onClose={() => selectWorkspace({ tool: "coverage" })} />
      </section> : null}
      {visited.has("operating-plan") ? <section className={styles.workspacePanel} role="region" aria-label="Earnings plan workspace" hidden={request.tool !== "operating-plan"}>
        <FinancialWorkspace key={profileId + "-operating"} inline open profileId={profileId} businessName={title} initialKind="operating_plan" onClose={() => selectWorkspace({ tool: "coverage" })} />
      </section> : null}
      {dealer && visited.has("terms") ? <section className={styles.workspacePanel} role="region" aria-label="Dealer loan terms workspace" hidden={request.tool !== "terms"}>
        <TermSheetDrawer inline open client={termsClient} profileId={profileId} financialPlanDraft={workingFinancing?.profileId === profileId ? workingFinancing.plan : undefined} onClose={() => selectWorkspace({ tool: "coverage" })} />
      </section> : null}
      {financialVisited && (request.tool !== "marketplace" || creationMode) ? <section className={styles.workspacePanel}  hidden={!financialVisible}>
        {request.tool === "marketplace" && creationMode ? <div className="row"><a className="btn btn-sm" href={`/files/${encodeURIComponent(intakeId)}?workspace=package#package-readiness`}>Prepare investor package</a><span className="sub">{packageCurrent ? "Current package on file" : "Package readiness is checked before publication."}</span></div> : null}
        <FinancialCockpit key={profileId} onWorkingFinancingChange={workingFinancingChanged} workspaceTool={cockpitTool} profileId={profileId} businessName={title} canPublish={canPublish} canRecordTerms={dealer} canUnderwrite programReadiness={readiness.data ?? null} onProgramReadinessChange={value => cache.setQueryData(readinessKey, value)} onRefreshProgramReadiness={() => readiness.refetch()} canCreatePrograms={canPublish} intakeVariant={file.detail.intake.variant} termSheet={dealerTerms.data ?? null} packageState={packageState} focus={null} onFocusHandled={() => undefined} onRecordTerms={() => selectWorkspace({ tool: "terms" })} onOpenEvidence={() => window.location.assign(`/files/${encodeURIComponent(intakeId)}?section=evidence`)} onOpenPackage={() => window.location.assign(`/files/${encodeURIComponent(intakeId)}`)} termsKind={dealer ? "production" : "client"} />
      </section> : null}
    </section> : !error ? <p role="status">Resolving the linked application...</p> : null}
  </main></FileWorkspaceProvider>;
}

const WORKSPACE_TABS = [
  { value: "use-of-funds", label: "Programs & use of funds", description: "Criteria and allocation" },
  { value: "coverage", label: "Coverage plan", description: "Refinancing and payment relief" },
  { value: "terms", label: "Loan terms", description: "Structure and closing" },
];
function WorkspaceToolTabs({ active }: { active: string }) {
  const workspace = useFileWorkspace();
  return <WorkspaceTabs id="financial-tools" label="File workspace views" variant="workflow" tabs={WORKSPACE_TABS} value={active} disabled={workspace?.navigating}
    onChange={tool => { void workspace?.navigate?.({ tool: tool as FileWorkspaceRequest["tool"] }); }} />;
}
function WorkspaceSupportTools({ active }: { active: FileWorkspaceRequest["tool"] }) {
  const workspace = useFileWorkspace();
  return <div className={styles.supportTools}>
    {active === "forms" || active === "operating-plan" ? <span className={styles.supportBadge}>{active === "forms" ? "Financial forms" : "Earnings plan"}</span> : null}
    <PageActionMenu label="Workspace tools" showLabel items={[
      { label: "Financial forms", onSelect: () => { void workspace?.navigate?.({ tool: "forms" }); } },
      { label: "Earnings plan", onSelect: () => { void workspace?.navigate?.({ tool: "operating-plan" }); } },
    ]} />
  </div>;
}
function WorkspaceReturn({ stage }: { stage: FileWorkspaceRequest["tool"] }) {
  const workspace = useFileWorkspace();
  const label = stage === "use-of-funds" ? "Programs & use of funds" : FILE_WORKSPACE_LABELS[stage];
  return <Btn disabled={workspace?.navigating} onClick={() => { void workspace?.navigate?.({ tool: stage }); }}>Return to {label.toLowerCase()}</Btn>;
}
