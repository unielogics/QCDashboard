"use client";

import { requestedProgramLabel } from "@/lib/requestedProgramLabel";
import { principalName } from "@/lib/ownerFieldValidation";

import { FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { uploadFile } from "@/lib/fileUpload";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Btn, Callout, CellChip, cx, Input, Select, WarnLine } from "@/components/ds";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { TableWorkspace } from "@/components/ds/TableWorkspace";
import { Icon } from "@/components/design-system/Icon";
import { api, ApiError } from "@/lib/api";
import { documentUploadErrorMessage, passwordProtectedPdfUploadNotice, screenPdfUploads } from "@/lib/documentUpload";
import { Role } from "@/lib/enums.generated";
import { useCurrentUser, useIntakeCommunicationUnreadBatch, useMoveOperatorPipelineFile, useUnifiedOperatorFiles } from "@/hooks/useApi";
import { WhatsNewRail } from "@/components/admin/WhatsNewRail";
import { semanticStatusClass } from "@/lib/semanticStatus";
import { FileEconomicsDrawer, type FileEconomicsRow } from "@/components/operator/FileEconomicsDrawer";
import { FileFeeEconomics, FileClosingMilestone } from "@/components/operator/FileFeeEconomics";
import { mcaRefinanceReviewState } from "@/lib/mcaRefinanceReview";
import { originTone, underwritingStatusLabel, verticalTone } from "@/lib/unifiedOperator";
import type { ApplicationProfile } from "@/lib/applicationProfile";
import { capitalReadinessBandLabel, capitalReadinessBandTone, listReadinessSummary } from "@/lib/capitalReadiness";
import { resolveIntakeWorkspaceState } from "@/lib/intakeWorkspace";
import { nonIntakeClientLeadsFromGlobalSearch } from "@/lib/intakeSearch";
import type { GroupedResults } from "@/lib/types";
import { usePinnedRows } from "@/lib/tablePinning";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { CreateLeadPayload, DEFAULT_PAGE_SIZE, LeadDetail, LeadPage, LeadRow, PAGE_SIZES, PROBABILITY_FILTERS, STATUS_FILTERS, VARIANT_FILTERS, apiErrorMessage, intakeStatusPresentation, presentContact, probabilityTone, variantLabel } from "@/components/file/leadFile";
import { ConfirmDeleteLeadModal } from "@/components/file/LeadDetailPanel";
import { FilesOverview, FilesOverviewPeriodControl } from "@/components/operator/FilesOverview";
import overviewStyles from "@/components/operator/FilesOverview.module.css";
import { fileStatusDrilldown, drilldownPeriod, filesTableParams, withStatusDrilldown, legacyVisibilityForStatus, FILE_STATUS_LABELS, type FileStatusDrilldown } from "@/lib/fileStatusDrilldown";
import { useFilesOverview } from "@/hooks/useFilesOverview";
import { filesOverviewRange, filesOverviewRangeLabel, filesOverviewToday, type FilesOverviewPeriod } from "@/lib/filesOverview";
import { CreateLeadModal } from "@/components/file/CreateLeadModal";
import { moneyDigits } from "@/lib/moneyDigits";
import { fileHref, sectionFromLegacyParams } from "@/lib/fileRoutes";
import { FileCommunicationCounts } from "@/components/communications/FileCommunicationCounts";
import { FundingOpportunityCell, FundingOpportunityDrawer } from "@/components/operator/FundingOpportunity";
import { FUNDING_OPPORTUNITY_FILTERS, type FundingOpportunityFilter, type FundingOpportunityTarget } from "@/lib/fundingOpportunity";
import opportunityStyles from "./FundingOpportunityList.module.css";
import { FileTableStatus, FileStatusUndoBar } from "@/components/operator/FileTableStatus";
import { FileTableEin } from "@/components/file/FileTableEin";
import { UltraFlexProgressSummary } from "@/components/file/UltraFlexProgressBar";
import { AcquisitionFilter, FieldAttribution, SourceBadge } from "@/components/file/FileAcquisition";
import { adIdQuery, type AcquisitionSource } from "@/lib/fileAcquisition";
import { PublicPage, ReviewBadges } from "@/components/operator/PipelineReview";
import { playbookHref, reviewHref, sourceHref } from "@/lib/pipelineReviews";
import { useDelayedFileStatus } from "@/hooks/useDelayedFileStatus";
import { fileTableStatusCandidate, fileTableStatusMove, type FileTableStatusAction, type FileTableStatusCandidate } from "@/lib/fileTableStatus";

type FileView = "active" | "funded" | "archived";
type QueuedFileStatus = FileTableStatusCandidate & FileTableStatusAction & { targetLabel: string };

export default function AdminAIUnderwriterLeadsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getToken } = useConsoleAuth();
  const { data: me, isLoading: meLoading, authScope, authReady } = useCurrentUser();
  const { data: unifiedFiles, refetch: refetchUnifiedFiles } = useUnifiedOperatorFiles({ limit: 500 });
  const leadParam = searchParams.get("lead");
  const partnerUserId = searchParams.get("partner");
  const requestedStep = searchParams.get("step");
  const isIntakeOperator = me?.role === Role.SUPER_ADMIN || me?.role === Role.LOAN_EXEC;
  const canGovern = me?.role === Role.SUPER_ADMIN;
  // Delete is the desk's — super admin and underwriting — and nobody else's.
  const canDelete = me?.role === Role.SUPER_ADMIN || me?.role === Role.LOAN_EXEC;
  const [deleteRow, setDeleteRow] = useState<LeadRow | null>(null);
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [rowsScope, setRowsScope] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [acquisition, setAcquisition] = useState<AcquisitionSource>();
  const adId = adIdQuery(submittedQuery);
  const statusFilter = STATUS_FILTERS.some(item => item.value === searchParams.get("status")) ? searchParams.get("status")! : "all";
  const overviewStatus = fileStatusDrilldown(searchParams.get("overview_status"));
  const visibility = searchParams.get("visibility");
  const archivedFilter: FileView = visibility === "archived" || visibility === "funded" ? visibility : "active";
  const [variantFilter, setVariantFilter] = useState(searchParams.get("variant") || "all");
  const [probabilityFilter, setProbabilityFilter] = useState("all");
  const [opportunityFilter, setOpportunityFilter] = useState<FundingOpportunityFilter>("all");
  const [localOverviewPeriod, setLocalOverviewPeriod] = useState<FilesOverviewPeriod>({ preset: "current_month" });
  const reportPreset = searchParams.get("overview_period"), reportFrom = searchParams.get("date_from"), reportTo = searchParams.get("date_to");
  const overviewPeriod = useMemo(() => overviewStatus ? drilldownPeriod(new URLSearchParams({ overview_period: reportPreset ?? "", date_from: reportFrom ?? "", date_to: reportTo ?? "" })) : localOverviewPeriod, [overviewStatus, reportPreset, reportFrom, reportTo, localOverviewPeriod]);
  const [overviewToday, setOverviewToday] = useState(filesOverviewToday);
  const overviewRange = filesOverviewRange(overviewPeriod, overviewToday);
  const fileScope = { q: adId ? undefined : submittedQuery, acquisition_source: acquisition, ad_id: adId ?? undefined,
    variant_filter: variantFilter, partner_user_id: partnerUserId, probability_status: probabilityFilter, opportunity_filter: opportunityFilter };
  const tableParams = filesTableParams(fileScope, { status: statusFilter, visibility: archivedFilter, drilldown: overviewStatus, range: overviewRange });
  const listScope = isIntakeOperator && authReady ? `${authScope}:${me?.id}:${me?.role}:${pageSize}:${tableParams}` : null;
  const activeListScope = useRef(listScope); activeListScope.current = listScope;
  const visibleRows = useMemo(() => rowsScope === listScope ? rows : [], [rows, rowsScope, listScope]);
  const hasPendingOpportunities = visibleRows.some(row => row.funding_opportunity?.state === "pending");
  const communicationCounts = useIntakeCommunicationUnreadBatch(visibleRows.map((row) => row.id), { enabled: isIntakeOperator });
  const communicationCountsByIntake = useMemo(() => new Map(
    (communicationCounts.data?.items ?? []).map((item) => [item.intake_id, item]),
  ), [communicationCounts.data]);
  const tableLoading = loading || Boolean(listScope && rowsScope !== listScope);
  const visibleTotal = rowsScope === listScope ? total : 0;
  const tableFileView = overviewStatus === "archived" ? "archived" : overviewStatus ? "active" : archivedFilter;
  const overview = useFilesOverview(fileScope, overviewRange);
  useEffect(() => {
    const refresh = () => setOverviewToday(filesOverviewToday());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const [notice, setNotice] = useState("");
  const [listError, setListError] = useState("");
  const [historyMatch, setHistoryMatch] = useState<{ funded: number; archived: number; query: string } | null>(null);
  const [nonIntakeLeadMatches, setNonIntakeLeadMatches] = useState<Array<{ id: string; name: string }>>([]);
  const [createOpen, setCreateOpen] = useState(searchParams.get("new") === "1");
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [economicsRow, setEconomicsRow] = useState<FileEconomicsRow | null>(null);
  const [opportunityTarget, setOpportunityTarget] = useState<FundingOpportunityTarget | null>(null);
  const listShellRef = useRef<HTMLDivElement | null>(null);
  const leadListRequestRef = useRef(0);
  const leadListLoadingRequestRef = useRef(0);
  const leadListAbort = useRef<AbortController | null>(null);
  const leadListInFlight = useRef(false);
  const queuedBackgroundRefresh = useRef(false);
  const reloadAfterBusy = useRef<(nextOffset: number) => void>(() => {});
  const refreshCurrentPage = useRef<() => void>(() => {});
  const movePipeline = useMoveOperatorPipelineFile();
  const statusScope = listScope && !createOpen && !whatsNewOpen && !economicsRow && !opportunityTarget && !deleteRow
    ? `${listScope}:${pathname}:${searchParams.toString()}:${offset}:${overviewRange.from}:${overviewRange.to}` : null;
  const activeStatusScope = useRef(statusScope); activeStatusScope.current = statusScope;
  const currentStatusCandidates = useRef(new Map<string, FileTableStatusCandidate>());
  const statusWrite = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => { statusWrite.current?.abort(); statusWrite.current = null; }, [statusScope]);
  const delayedStatus = useDelayedFileStatus<QueuedFileStatus>({
    scope: statusScope,
    onCommit: async (change) => {
      const scope = statusScope;
      const controller = new AbortController();
      statusWrite.current = controller;
      const current = () => Boolean(scope && activeStatusScope.current === scope && !controller.signal.aborted);
      if (!current()) throw new Error("The file view changed. Choose the status again.");
      try {
        const requireWorkingFile = () => {
          const latest = currentStatusCandidates.current.get(change.fileId);
          if (!current() || !latest || latest.fromStatus !== change.fromStatus) {
            throw new Error("This file is no longer in the same working status. Refresh the table and try again.");
          }
        };
        requireWorkingFile();
        let resolvedStatus: ApplicationProfile["underwriting_status"] | undefined;
        if (change.expectedStatus == null) {
          const profile = await call<ApplicationProfile>("/application-profiles/resolve", {
            method: "POST",
            body: JSON.stringify({ source_kind: "intake", source_id: change.fileId }),
            signal: controller.signal,
          });
          if (!current()) throw new Error("The file view changed. Choose the status again.");
          resolvedStatus = profile.underwriting_status;
        }
        requireWorkingFile();
        await movePipeline.mutateAsync({ ...fileTableStatusMove(change, change, resolvedStatus), signal: controller.signal });
        if (current()) await Promise.all([loadLeads(offset, { background: true }), refetchUnifiedFiles(), overview.refetch()]);
      } catch (error) {
        if (current()) {
          void loadLeads(offset, { background: true });
          void refetchUnifiedFiles();
          void overview.refetch();
        }
        const detail = error instanceof ApiError ? (error.body as { detail?: unknown } | null)?.detail : null;
        const message = detail && typeof detail === "object" && "message" in detail && typeof detail.message === "string" ? detail.message : apiErrorMessage(error, "The status could not be confirmed. Refresh the table before trying again.");
        throw new Error(message);
      } finally {
        if (statusWrite.current === controller) statusWrite.current = null;
      }
    },
  });

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    if (init.signal?.aborted) throw new DOMException("The active file scope changed.", "AbortError");
    return api<T>(path, { ...init, authToken: token ?? undefined });
  }

  // A file opens on its own page; this list is the directory.
  function openLead(id: string) {
    router.push(fileHref(id));
  }

  function navigateFilters(params: URLSearchParams) {
    setOffset(0);
    router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
  }
  function setOverviewPeriod(period: FilesOverviewPeriod) {
    if (overviewStatus) navigateFilters(withStatusDrilldown(new URLSearchParams(searchParams.toString()), overviewStatus, period, filesOverviewRange(period, overviewToday)));
    else setLocalOverviewPeriod(period);
  }
  function selectOverviewStatus(status: FileStatusDrilldown | null) {
    setLocalOverviewPeriod(overviewPeriod);
    navigateFilters(withStatusDrilldown(new URLSearchParams(searchParams.toString()), status === overviewStatus ? null : status, overviewPeriod, overviewRange));
  }
  function setStatusFilter(status: string) {
    setLocalOverviewPeriod(overviewPeriod);
    const params = withStatusDrilldown(new URLSearchParams(searchParams.toString()), null);
    if (overviewStatus) { const view = legacyVisibilityForStatus(status); if (view === "active") params.delete("visibility"); else params.set("visibility", view); }
    if (status === "all") params.delete("status"); else params.set("status", status);
    navigateFilters(params);
  }
  function setArchivedFilter(view: FileView) {
    setLocalOverviewPeriod(overviewPeriod);
    const params = withStatusDrilldown(new URLSearchParams(searchParams.toString()), null);
    if (overviewStatus) params.delete("status");
    if (view === "active") params.delete("visibility"); else params.set("visibility", view);
    navigateFilters(params);
  }

  async function loadLeads(nextOffset = offset, options: { background?: boolean } = {}) {
    const scope = listScope;
    if (!scope || scope !== activeListScope.current) return;
    if (options.background && leadListInFlight.current) { queuedBackgroundRefresh.current = true; return; }
    if (!options.background) queuedBackgroundRefresh.current = false;
    leadListAbort.current?.abort();
    const controller = new AbortController(); leadListAbort.current = controller;
    leadListInFlight.current = true;
    const requestId = ++leadListRequestRef.current;
    const current = () => requestId === leadListRequestRef.current && scope === activeListScope.current && !controller.signal.aborted;
    if (!options.background) {
      leadListLoadingRequestRef.current = requestId;
      setLoading(true);
      setListError("");
      setRows([]);
      setTotal(0);
      setNotice("");
      setHistoryMatch(null);
      setNonIntakeLeadMatches([]);
    }
    try {
      const params = new URLSearchParams(tableParams);
      params.set("limit", String(pageSize)); params.set("offset", String(nextOffset));
      let data = await call<LeadPage>(`/admin/ai-underwriter-leads?${params.toString()}`, { signal: controller.signal });
      if (!current()) return;
      if (!data.items.length && nextOffset > 0 && data.total > 0 && nextOffset >= data.total) {
        params.set("offset", String(Math.floor((data.total - 1) / pageSize) * pageSize));
        data = await call<LeadPage>(`/admin/ai-underwriter-leads?${params.toString()}`, { signal: controller.signal });
        if (!current()) return;
      }
      let matchedHistory: typeof historyMatch = null;
      let clientLeadMatches: Array<{ id: string; name: string }> = [];
      const identityDiscoveryIsUnfiltered = !acquisition && !adId && !overviewStatus && statusFilter === "all"
        && probabilityFilter === "all"
        && opportunityFilter === "all"
        && variantFilter === "all";
      if (!data.items.length && archivedFilter === "active" && submittedQuery.trim() && identityDiscoveryIsUnfiltered) {
        const [funded, archived] = await Promise.all(["funded", "archived"].map(async (view) => {
          const historyParams = new URLSearchParams(params);
          historyParams.set("limit", "1");
          historyParams.set("offset", "0");
          historyParams.set("archived_filter", view);
          const match = await call<LeadPage>(`/admin/ai-underwriter-leads?${historyParams}`, { signal: controller.signal }).catch(() => null);
          return match?.total ?? 0;
        }));
        if (!current()) return;
        if (funded || archived) {
          matchedHistory = { funded, archived, query: submittedQuery.trim() };
        }
      }
      if (!data.items.length && !matchedHistory && archivedFilter === "active" && submittedQuery.trim() && identityDiscoveryIsUnfiltered && !partnerUserId) {
        try {
          const groups = await call<GroupedResults[]>(`/search?q=${encodeURIComponent(submittedQuery.trim())}`, { signal: controller.signal });
          if (!current()) return;
          clientLeadMatches = nonIntakeClientLeadsFromGlobalSearch(groups);
        } catch {
          // This is a scoped discovery aid. Never weaken the primary Intake
          // search or expose an unscoped result when the directory is absent.
        }
      }
      if (!current()) return;
      setListError("");
      setRows(data.items);
      setRowsScope(scope);
      setTotal(data.total);
      setOffset(data.total ? data.offset : 0);
      setHistoryMatch(matchedHistory);
      setNonIntakeLeadMatches(clientLeadMatches);
    } catch (error) {
      if (current()) {
        setListError(error instanceof Error ? error.message : "AI Intake files are unavailable.");
      }
    } finally {
      if (requestId === leadListRequestRef.current && scope === activeListScope.current) {
        leadListInFlight.current = false;
        if (!options.background && requestId === leadListLoadingRequestRef.current) setLoading(false);
        if (queuedBackgroundRefresh.current) {
          queuedBackgroundRefresh.current = false;
          queueMicrotask(() => { if (scope === activeListScope.current && !leadListInFlight.current) reloadAfterBusy.current(nextOffset); });
        }
      }
    }
  }

  async function createLead(payload: CreateLeadPayload, evidenceFiles: File[]): Promise<LeadDetail | undefined> {
    setCreating(true);
    setCreateError("");
    setNotice("");
    try {
      const screened = await screenPdfUploads(evidenceFiles);
      const lockedNotice = screened.rejected.length ? passwordProtectedPdfUploadNotice(screened.rejected) : "";
      if (!screened.uploadable.length && screened.rejected.length) {
        setCreateError(lockedNotice);
        return;
      }
      const res = await call<LeadDetail>("/admin/ai-underwriter-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const warnings: string[] = [];
      try {
        const profile = await call<ApplicationProfile>("/application-profiles/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source_kind: "intake", source_id: res.intake.id }) });
        await call(`/application-profiles/${profile.id}/draft`, { method: "POST" });
      } catch (error) {
        warnings.push(apiErrorMessage(error, "The application workspace could not be prepared. Open the saved file to continue."));
      }
      let uploaded = 0;
      for (const file of screened.uploadable) {
        try {
          await uploadFile(
            { initPath: `/admin/ai-underwriter-leads/${res.intake.id}/files/upload-init`, completePath: `/admin/ai-underwriter-leads/${res.intake.id}/files/complete`, call },
            file,
            { requestedDocumentId: null, storageRejectedMessage: (rejected) => `${rejected.name} could not be uploaded. The draft was preserved.` },
          );
          uploaded += 1;
        } catch (error) {
          warnings.push(documentUploadErrorMessage(error, `${file.name} could not be uploaded. Upload it from the saved file.`));
        }
      }
      setNotice([
        uploaded ? `${uploaded} evidence file${uploaded === 1 ? "" : "s"} uploaded. Extraction continues in the background.` : "",
        lockedNotice, ...warnings,
      ].filter(Boolean).join(" "));
      await loadLeads(0);
      void overview.refetch();
      return { ...res, creation_warning: [lockedNotice, ...warnings].filter(Boolean).join(" ") || undefined };
    } catch (error) {
      // Duplicate email → backend returns 409 with the existing intake_id; open it.
      if (error instanceof ApiError && error.status === 409) {
        const detail = (error.body as { detail?: { intake_id?: string; message?: string } } | undefined)?.detail;
        if (detail?.intake_id) {
          setCreateOpen(false);
          setNotice(detail.message || "A lead already exists for this email — opening it.");
          router.push(fileHref(detail.intake_id));
          return;
        }
      }
      setCreateError(documentUploadErrorMessage(error, "Could not create the file."));
    } finally {
      setCreating(false);
    }
  }

  async function restoreLead(id: string) {
    setNotice("");
    try {
      await call<LeadRow>(`/admin/ai-underwriter-leads/${id}/restore`, { method: "POST" });
      setNotice("AI Intake file restored with its existing documents and history.");
      await loadLeads(offset);
      void overview.refetch();
    } catch (error) {
      setNotice(apiErrorMessage(error, "This AI Intake file could not be restored."));
    }
  }

  async function deleteLead(id: string, confirmName: string) {
    await call(`/admin/ai-underwriter-leads/${id}/confirm-deletion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm_name: confirmName }),
    });
    await loadLeads(offset);
    void overview.refetch();
  }

  // From the table row: the same reversible archive and confirmation dialog.
  async function deleteFromRow(row: LeadRow, confirmName: string) {
    await deleteLead(row.id, confirmName);
    setDeleteRow(null);
  }

  useEffect(() => {
    if (!meLoading && me && !isIntakeOperator) router.replace("/");
  }, [isIntakeOperator, meLoading, me, router]);

  useEffect(() => {
    if (listScope) loadLeads(0).catch(() => undefined);
    else { setRows([]); setRowsScope(null); setOpportunityTarget(null); setLoading(false); }
    return () => { leadListAbort.current?.abort(); leadListRequestRef.current += 1; leadListInFlight.current = false; queuedBackgroundRefresh.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listScope, statusFilter, archivedFilter, variantFilter, probabilityFilter, opportunityFilter, submittedQuery, partnerUserId, pageSize]);

  useEffect(() => {
    reloadAfterBusy.current = nextOffset => { void loadLeads(nextOffset, { background: true }); };
    refreshCurrentPage.current = () => {
      if (isIntakeOperator && !loading) void loadLeads(offset, { background: true });
    };
  });

  useEffect(() => {
    let refreshTimer: number;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => refreshCurrentPage.current(), 100);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) onVisible();
    };
    const interval = listScope ? window.setInterval(onVisible, hasPendingOpportunities ? 10_000 : 60_000) : null;
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      if (interval != null) window.clearInterval(interval);
      window.clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [listScope, hasPendingOpportunities]);

  useEffect(() => {
    // Legacy deep links (?lead=…&view=…&step=…) land on the file's page, at the matching section.
    if (isIntakeOperator && leadParam) {
      router.replace(fileHref(leadParam, sectionFromLegacyParams({ view: searchParams.get("view"), step: requestedStep, tab: searchParams.get("tab"), channel: searchParams.get("channel") })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIntakeOperator, leadParam]);

  const unifiedByIntake = useMemo(() => new Map(
    (unifiedFiles?.items ?? []).filter((file) => file.intake_id).map((file) => [file.intake_id as string, file]),
  ), [unifiedFiles]);
  currentStatusCandidates.current = new Map(visibleRows.flatMap(row => {
    if (tableFileView === "funded") return [];
    const candidate = fileTableStatusCandidate(row, me?.role, unifiedByIntake.get(row.id)?.pipeline_status);
    return candidate ? [[row.id, candidate] as const] : [];
  }));
  const aiIntakeTableStorageKey = me?.id ? `ai-intake:${me.id}` : null;
  const {
    rows: orderedRows,
    pinnedIds,
    isPinned,
    togglePin,
    clearPins,
  } = usePinnedRows({
    rows: visibleRows,
    getId: (row) => row.id,
    storageKey: aiIntakeTableStorageKey,
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setOffset(0);
    setSubmittedQuery(query);
  }

  if (me && !isIntakeOperator) return null;

  const leadOverlays = (
    <>
      {deleteRow && canDelete ? (
        <ConfirmDeleteLeadModal
          open={deleteRow !== null}
          onClose={() => setDeleteRow(null)}
          expectedName={deleteRow.business_name || deleteRow.full_name}
          onConfirm={(confirmName) => deleteFromRow(deleteRow, confirmName)}
        />
      ) : null}
      <FileEconomicsDrawer
        open={economicsRow !== null}
        row={economicsRow}
        onClose={() => setEconomicsRow(null)}
        onSaved={() => void refetchUnifiedFiles()}
        onFeesSaved={() => { void loadLeads(offset, { background: true }); void refetchUnifiedFiles(); void overview.refetch(); }}
      />
      <FundingOpportunityDrawer target={opportunityTarget} onClose={() => setOpportunityTarget(null)} onChanged={() => { void loadLeads(offset, { background: true }); void refetchUnifiedFiles(); void overview.refetch(); }} />

    </>
  );

  return (
    <>
    <div
      ref={listShellRef}
      tabIndex={-1}
      aria-label="File list"
      className="ai-intake-list-shell"
    >
      <div className="ckhead" style={{ flexShrink: 0 }}>
        <div className="ckrow">
          <h1>Files</h1>
          <CellChip tone="mut">{tableLoading ? "Loading files..." : `${visibleTotal} ${visibleTotal === 1 ? "file" : "files"}`}</CellChip>
          <span className="sp" />
          <div className={overviewStyles.headerActions}>
          <FilesOverviewPeriodControl value={overviewPeriod} today={overviewToday} onChange={setOverviewPeriod} />
          {canGovern ? <Btn variant="pri" size="sm" onClick={() => { setCreateError(""); setCreateOpen(true); }}><Icon name="plus" size={13} /> New file</Btn> : null}
          <PageActionMenu label="File actions" items={[
            { label: "What changed", onSelect: () => setWhatsNewOpen(true) },
            { label: "Lead notifications", href: "/profile/notifications", hidden: !canGovern },
            ...(canGovern ? [{ label: "All documents", href: "/admin/buckets" }] : []),
          ]} />
          </div>
        </div>
        <div className="cktabs" role="tablist" aria-label="File vertical">
          {VARIANT_FILTERS.map((item) => <button type="button" role="tab" aria-selected={variantFilter === item.value} className={variantFilter === item.value ? "on" : undefined} key={item.value} onClick={() => { setOffset(0); setVariantFilter(item.value); }}>{item.label}</button>)}
        </div>
      </div>

      <FilesOverview data={overview.data} range={overviewRange} busy={overview.isFetching || overview.isPending} error={overview.isError} selectedStatus={overviewStatus} onSelectStatus={selectOverviewStatus} onRetry={() => void overview.refetch()} />

      {overviewStatus ? <div className={overviewStyles.drilldownContext} role="status"><span><b>{FILE_STATUS_LABELS[overviewStatus]} files</b> &middot; {filesOverviewRangeLabel(overviewRange)}</span><ActionIcon icon="x" label="Clear status drilldown" onClick={() => selectOverviewStatus(null)} /></div> : null}

      <div className="panel" style={{ flexShrink: 0 }}>
        <form className={`panel-h file-list-filters ${opportunityStyles.filters}`} onSubmit={submitSearch}>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search leads or ad:123…" title="Name, owner, email, phone, dealership or ad: followed by the exact ad ID"
            aria-label="Search leads"
          />
          {(overviewStatus || archivedFilter !== "funded") && (
            <Select value={overviewStatus ? "overview" : statusFilter} onChange={(event) => { setOffset(0); setStatusFilter(event.target.value); }} aria-label="Status">
              {overviewStatus ? <option value="overview" disabled>Overview: {FILE_STATUS_LABELS[overviewStatus]}</option> : null}
              {STATUS_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
          )}
          {isIntakeOperator && <AcquisitionFilter value={acquisition} onChange={next => { setOffset(0); setAcquisition(next); }} />}
          <Select value={probabilityFilter} onChange={(event) => { setOffset(0); setProbabilityFilter(event.target.value); }} aria-label="Probability">
            {PROBABILITY_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
          {isIntakeOperator ? <Select value={opportunityFilter} onChange={event => { setOffset(0); setOpportunityFilter(event.target.value as FundingOpportunityFilter); }} aria-label="Funding opportunity filter">{FUNDING_OPPORTUNITY_FILTERS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</Select> : null}
          <Select
            value={overviewStatus ? "overview" : archivedFilter}
            onChange={(event) => setArchivedFilter(event.target.value as FileView)}
            aria-label="Record visibility"
          >
            {overviewStatus ? <option value="overview" disabled>Summary date range</option> : null}
            <option value="active">Active only</option>
            <option value="funded">Funded</option>
            <option value="archived">Closed & archived</option>
          </Select>
          <Btn type="submit" variant="pri">Search</Btn>
        </form>
      </div>

      {notice ? <WarnLine>{notice}</WarnLine> : null}
      {listError ? <WarnLine>{listError}</WarnLine> : null}
      {historyMatch && !overviewStatus && rowsScope === listScope ? (
        <div role="status" aria-live="polite">
          <Callout tone="warn" icon={<Icon name="vault" size={16} />}>
            <div className="row" style={{ width: "100%", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span className="grow">
                <b>No active file matches "{historyMatch.query}."</b>{" "}
                {historyMatch.funded > 0 && (historyMatch.funded === 1 ? "One matching file is funded. " : `${historyMatch.funded} matching files are funded. `)}
                {historyMatch.archived > 0 && (historyMatch.archived === 1 ? "One matching file is closed or archived." : `${historyMatch.archived} matching files are closed or archived.`)}
              </span>
              {historyMatch.funded > 0 && <Btn style={{ minHeight: 44 }} onClick={() => setArchivedFilter("funded")}>View funded</Btn>}
              {historyMatch.archived > 0 && <Btn style={{ minHeight: 44 }} onClick={() => setArchivedFilter("archived")}>View closed & archived</Btn>}
            </div>
          </Callout>
        </div>
      ) : null}
      {nonIntakeLeadMatches.length && !overviewStatus && rowsScope === listScope ? (
        <div role="status" aria-live="polite">
          <Callout tone="acc" icon={<Icon name="clients" size={16} />}>
            <div className="row" style={{ width: "100%", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span className="grow">
                <b>{nonIntakeLeadMatches.length === 1 ? "A matching client lead exists." : "Matching client leads exist."}</b>{" "}
                No matching AI Intake or document bucket was found for this search. Open the lead to review its workflow.
              </span>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {nonIntakeLeadMatches.map((client) => (
                  <Link
                    key={client.id}
                    href={`/clients/${client.id}`}
                    className="btn"
                    style={{ minHeight: 44 }}
                    aria-label={`Open client lead ${client.name}`}
                  >
                    {client.name} · Open lead
                  </Link>
                ))}
              </div>
            </div>
          </Callout>
        </div>
      ) : null}

      <TableWorkspace
        title="Files"
        storageKey={aiIntakeTableStorageKey ?? undefined}
        actions={<div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {communicationCounts.isError ? <><span className="sub" role="status">Message counts could not refresh.</span><Btn size="sm" disabled={communicationCounts.isFetching} onClick={() => void communicationCounts.refetch()}>Retry message counts</Btn></> : null}
          {pinnedIds.length ? <Btn size="sm" onClick={clearPins}>Clear pinned ({pinnedIds.length})</Btn> : null}
        </div>}
        footer={(
          <div className="row" style={{ width: "100%", flexWrap: "nowrap" }}>
            <span className="sub">{tableLoading ? "Loading files..." : visibleTotal ? `${offset + 1}-${Math.min(offset + pageSize, visibleTotal)} of ${visibleTotal}` : "0 leads"}</span>
            <span className="sp" />
            <label className="row sub" style={{ gap: 6, flexWrap: "nowrap" }}>
              Rows
              <Select
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(event) => {
                  setOffset(0);
                  setPageSize(Number(event.target.value));
                }}
              >
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </Select>
            </label>
            <Btn disabled={offset === 0 || tableLoading} onClick={() => loadLeads(Math.max(0, offset - pageSize))}>Previous</Btn>
            <Btn disabled={offset + pageSize >= visibleTotal || tableLoading} onClick={() => loadLeads(offset + pageSize)}>Next</Btn>
          </div>
        )}
      >
        <div className="tblwrap">
          <table className="tbl file-list-table">
            <colgroup>{(isIntakeOperator ? [15, 8, 8, 8, 8, 8, 8, 16, 10, 6, 5] : [16, 9, 13, 9, 10, 13, 9, 9, 7, 5]).map((width, i) => <col key={i} style={{ width: `${width}%` }} />)}</colgroup>
            <caption className="sr-only">AI intake files</caption>
            <thead><tr><th>File / Owner</th><th className="r">Requested amount</th><th>Contact</th><th>Messages</th><th>Origin / Referral</th><th>Readiness / Review</th><th>Status</th>{isIntakeOperator ? <th>Financials / opportunity</th> : null}<th>Economics</th><th>Evidence</th><th className="r">Actions</th></tr></thead>
            <tbody>
              {tableLoading ? <tr><td colSpan={isIntakeOperator ? 11 : 10}><div className="empty">Loading AI intake...</div></td></tr> : orderedRows.map((row) => {
                const unified = unifiedByIntake.get(row.id);
                const person = principalName(row.full_name);
                const source = {
                  public_page: row.public_page ?? unified?.public_page,
                  public_page_inferred: row.public_page_inferred ?? unified?.public_page_inferred,
                  working_capital_review: row.working_capital_review ?? unified?.working_capital_review,
                  playbook_lead: row.playbook_lead ?? unified?.playbook_lead,
                };
                const economics: FileEconomicsRow = { ...unified, source_kind: "intake", source_id: row.id, intake_id: row.id, label: row.business_name || row.full_name, profile_id: row.profile_id ?? unified?.profile_id, fee_economics: row.fee_economics ?? unified?.fee_economics, projected_fee_economics: row.projected_fee_economics ?? unified?.projected_fee_economics, closing_milestone: row.closing_milestone ?? unified?.closing_milestone };
                const readiness = listReadinessSummary(unified);
                const mcaReview = mcaRefinanceReviewState({ intake: row });
                const workspaceState = resolveIntakeWorkspaceState({
                  workspaceState: row.workspace_state,
                  workspaceStateReason: row.workspace_state_reason,
                  archivedAt: row.archived_at,
                  underwritingStatus: row.underwriting_status ?? unified?.pipeline_status,
                  outcomeStatus: row.outcome_status,
                  intakeStatus: row.status,
                });
                const manuallyArchived = workspaceState === "archived";
                const showArchivedStatus = manuallyArchived && tableFileView !== "funded";
                const statusPresentation = intakeStatusPresentation(
                  row.status,
                  row.underwriting_status ?? unified?.pipeline_status,
                  row.outcome_status,
                  tableFileView === "funded" ? "funded" : workspaceState,
                  row.workspace_state_reason,
                );
                const statusCandidate = !showArchivedStatus && tableFileView !== "funded"
                  && (statusPresentation.effectiveStatus === "collecting_docs" || statusPresentation.effectiveStatus === "in_underwriting")
                  ? fileTableStatusCandidate(row, me?.role, unified?.pipeline_status) : null;
                const pinned = isPinned(row.id);
                const requestedAmount = unified?.requested_amount ?? row.requested_loan_amount;
                return (
                  <tr
                    key={row.id}
                    onClick={() => { if (!manuallyArchived) void openLead(row.id); }}
                    className={cx(semanticStatusClass(statusPresentation.effectiveStatus), pinned && "table-row-pinned")}
                    data-pinned={pinned || undefined}
                  >
                    <td className="lead-file-cell">
                      <button type="button" className="linky" disabled={manuallyArchived} onClick={(event) => { event.stopPropagation(); void openLead(row.id); }}>{row.business_name || person || "Name needed"}</button>
                      {isIntakeOperator && !manuallyArchived && <UltraFlexProgressSummary source={row} />}
                      <FileTableEin profileId={row.profile_id ?? unified?.profile_id ?? null} fileName={row.business_name || row.full_name} />
                      <div className="sub num">{unified?.ref || row.id.slice(0, 8)}</div>
                      <CellChip tone={unified ? verticalTone(unified.vertical) : "acc"}>{unified?.vertical_label || variantLabel(row.variant)}</CellChip>
                      {(row.requested_program_names?.length || row.requested_program_name) ? <div className="sub">Requested: {requestedProgramLabel(row)}</div> : null}
                      {row.business_name ? <div className="sub">{person ? `Owner: ${person}` : "Owner name needed"}</div> : null}
                      {manuallyArchived ? <CellChip tone="mut">Archived{row.archived_at ? ` ${new Date(row.archived_at).toLocaleDateString()}` : ""}</CellChip> : null}
                    </td>
                    <td className="r file-list-request">{requestedAmount == null ? <span className="sub">Not provided</span> : <b className="num">{requestedAmount.toLocaleString("en-US", { style: "currency", currency: "USD", ...moneyDigits(requestedAmount) })}</b>}</td>
                    <td className="lead-contact-cell">
                      <div className="lead-contact-line">{presentContact(row.email)}</div>
                      <div className="lead-contact-line sub">{presentContact(row.phone)}</div>
                    </td>
                    <td><FileCommunicationCounts intakeId={row.id} name={row.business_name || row.full_name} counts={communicationCountsByIntake.get(row.id)} loading={communicationCounts.isPending} unavailable={communicationCounts.isError} /></td>
                    <td><CellChip tone={unified ? originTone(unified.origin) : "mut"}>{row.opened_by_name || unified?.rep_name || unified?.origin_label || "House desk"}</CellChip><div className="sub">{row.opened_by_role || (source.public_page ? "Public" : "Internal")}</div><div className="sub">{row.referral_source || unified?.dealer_name || null}</div>{unified?.case_ref ? <small>{unified.case_ref}</small> : null}{isIntakeOperator && <><SourceBadge value={row.acquisition ?? unified?.acquisition} /><FieldAttribution assist={row.field_assist ?? unified?.field_assist} /><PublicPage source={source} /></>}</td>
                    <td>{readiness ? <div className="capital-readiness-list-summary"><div><b>{readiness.score == null ? "—" : Math.round(readiness.score)}</b><CellChip tone={capitalReadinessBandTone(readiness.band)}>{capitalReadinessBandLabel(readiness.band)}</CellChip></div><small>{readiness.evidence_coverage_pct == null ? "Coverage unavailable" : `${Math.round(readiness.evidence_coverage_pct)}% evidence coverage`}</small></div> : <span className="sub">Not calculated</span>}{isIntakeOperator && !manuallyArchived && (source.working_capital_review || source.playbook_lead)
                        ? <ReviewBadges source={source} intakeId={row.id} name={row.business_name || row.full_name} showDelivery={me?.role === Role.SUPER_ADMIN} />
                        : <div className="sub">{mcaReview && mcaReview.mode !== "automated_review" ? mcaReview.title : row.probability_status || "Awaiting review"}</div>}</td>
                    <td>{statusCandidate ? <FileTableStatus fileName={statusCandidate.fileName} status={statusCandidate.fromStatus} disabled={delayedStatus.busy || movePipeline.isPending} onSelect={(action) => delayedStatus.schedule({ ...statusCandidate, ...action, targetLabel: underwritingStatusLabel(action.targetStatus) })} /> : <CellChip tone={showArchivedStatus ? "mut" : statusPresentation.tone}>{showArchivedStatus ? "Archived" : statusPresentation.label}</CellChip>}</td>
                    {isIntakeOperator ? <td><FundingOpportunityCell summary={row.funding_opportunity} name={row.business_name || row.full_name} intakeId={row.id} onOpen={setOpportunityTarget} /></td> : null}
                    <td>
                      <FileFeeEconomics row={economics} compact name={row.business_name || row.full_name} onEdit={() => setEconomicsRow(economics)} /><FileClosingMilestone milestone={economics.closing_milestone} />
                    </td>
                    <td>{manuallyArchived ? <span className="cellchip c-mut">{row.file_count} retained</span> : <button type="button" className="cellchip c-pet" title={row.bucket_name || "Evidence room"} onClick={(event) => { event.stopPropagation(); router.push(fileHref(row.id, "documents")); }}>{row.file_count} files</button>}<div className={row.missing_required_count ? "sub file-list-missing" : "sub"}>{row.missing_required_count} missing</div></td>
                    <td className="r">
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end", flexWrap: "nowrap" }}>
                        <span onClick={(event) => event.stopPropagation()}><PageActionMenu label={`Actions for ${row.business_name || row.full_name}`} items={[
                          { label: pinned ? "Unpin file" : "Pin file", onSelect: () => togglePin(row.id) },
                          ...(row.client_id ? [{ label: "Open client", href: `/clients/${row.client_id}` }] : []),
                          { label: "Review working capital", hidden: !isIntakeOperator || manuallyArchived, href: reviewHref(source.working_capital_review?.id) },
                          { label: "Review Funding Playbook", hidden: !isIntakeOperator || manuallyArchived || !source.playbook_lead, href: playbookHref(row.id) },
                          { label: "Open public page", hidden: !isIntakeOperator, href: sourceHref(source.public_page), newTab: true },
                          ...(manuallyArchived ? [{ label: "Restore file", onSelect: () => void restoreLead(row.id) }] : [{ label: "Open file", onSelect: () => void openLead(row.id) }, ...(canDelete ? [{ label: "Archive file", tone: "danger" as const, onSelect: () => setDeleteRow(row) }] : [])]),
                        ]} /></span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!tableLoading && !orderedRows.length ? <tr><td colSpan={isIntakeOperator ? 11 : 10}><div className="empty">No AI intake files match these filters.</div></td></tr> : null}
            </tbody>
          </table>
        </div>
      </TableWorkspace>

      <WhatsNewRail
        open={whatsNewOpen}
        onClose={() => setWhatsNewOpen(false)}
        onOpenLead={(intakeId) => {
          setWhatsNewOpen(false);
          openLead(intakeId);
          // Reflect the cleared NEW badge once the lead loads.
          loadLeads().catch(() => undefined);
        }}
      />

      {createOpen && canGovern ? (
        <CreateLeadModal
          onClose={() => setCreateOpen(false)}
          onCreate={createLead}
          creating={creating}
          createError={createError}
          onOpen={(id) => { setCreateOpen(false); openLead(id); }}
        />
      ) : null}
    </div>
    {leadOverlays}
    <FileStatusUndoBar state={delayedStatus.state} onUndo={delayedStatus.cancel} onDismiss={delayedStatus.dismiss} onRetry={delayedStatus.retry} />
    </>
  );
}
