"use client";

import { acquisitionForDisplay, adIdQuery } from "@/lib/fileAcquisition";
import { useRouter, useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { Btn, CellChip, Field, Panel, Seg, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { PipelineApprovalFields } from "@/components/operator/PipelineApprovalFields";
import { FileEconomicsDrawer } from "@/components/operator/FileEconomicsDrawer";
import { PipelineEconomicsStrip } from "@/components/operator/PipelineEconomicsStrip";
import {
  archiveConfirmationName,
  BucketIntakeLinkDrawer,
  UnifiedFilesTable,
  UnifiedKanbanBoard,
  UnifiedOperatorFilters,
  type UnifiedFilterState,
} from "@/components/operator/UnifiedOperator";
import { useAuthedApi, useCurrentUser, useMoveOperatorPipelineFile, useUnifiedOperatorFiles } from "@/hooks/useApi";
import {
  pipelineApprovalDraft,
  validatePipelineApprovalDraft,
  type PipelineApprovalDraft,
} from "@/lib/pipelineApproval";
import { underwritingStatusLabel, type UnderwritingLifecycleStatus, type UnifiedFileRow } from "@/lib/unifiedOperator";
import { ClientFilePipeline } from "./components/ClientFilePipeline";
import { SmartIntakeModal } from "./components/SmartIntakeModal";
import { FundingOpportunityDrawer } from "@/components/operator/FundingOpportunity";
import { fundingOpportunityMatches, fundingOpportunityStaff, type FundingOpportunityTarget } from "@/lib/fundingOpportunity";
import { useFundingOpportunityPolling } from "@/hooks/useFundingOpportunity";
import opportunityStyles from "@/components/operator/FundingOpportunity.module.css";

import { matchesDelivery, reviewId, reviewMatches, sourcePath } from "@/lib/pipelineReviews";
import { ultraFlexGuide, ultraFlexStage } from "@/lib/ultraFlexProgress";
import { Role } from "@/lib/enums.generated";
import { WorkingCapitalReviewDrawer } from "@/app/admin/working-capital/WorkingCapitalReviewDrawer";
import { WorkingCapitalProgramGuide } from "@/components/settings/WorkingCapitalProgramGuide";
import { PlaybookReviewDrawer } from "@/components/operator/PlaybookReviewDrawer";
import styles from "@/components/operator/PipelineReview.module.css";

const ConfirmDeleteLeadModal = lazy(() => import("@/components/file/LeadDetailPanel").then(mod => ({ default: mod.ConfirmDeleteLeadModal })));
const INITIAL_FILTERS: UnifiedFilterState = {
  vertical: "all", origin: "all", q: "", opportunity: "all",
  stage: "all", review: "all", publicPage: "", delivery: "all",
};

export default function PipelinePage() {
  const { data: user, isLoading, authScope } = useCurrentUser();

  if (!user) return <div className="empty">{isLoading ? "Loading pipeline..." : "Loading account..."}</div>;
  if (user.role === "client") return <ClientFilePipeline />;
  return <OperatorPipeline key={`${authScope}:${user.role}`} />;
}

function OperatorPipeline() {
  const { data: user, authScope, authReady } = useCurrentUser();
  const opportunityStaff = fundingOpportunityStaff(user?.role);
  const searchParams = useSearchParams();
  const router = useRouter();
  const call = useAuthedApi();
  const staff = opportunityStaff && !!authScope && authReady && user?.account_status === "active";
  const showEmail = staff && user?.role === Role.SUPER_ADMIN;
  const review = staff ? reviewId(searchParams?.get("review")) : null;
  const playbookId = staff && !review ? reviewId(searchParams?.get("playbook")) : null;
  const closeReview = () => router.replace("/pipeline", { scroll: false });
  const [archiveRow, setArchiveRow] = useState<UnifiedFileRow | null>(null);
  const archiveName = archiveConfirmationName(archiveRow);
  const [showGuide, setShowGuide] = useState(false);
  const [filters, setFilters] = useState<UnifiedFilterState>(INITIAL_FILTERS);
  const [view, setView] = useState<"board" | "table">("board");
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [linkRow, setLinkRow] = useState<UnifiedFileRow | null>(null);
  const [economicsRow, setEconomicsRow] = useState<UnifiedFileRow | null>(null);
  const [opportunityTarget, setOpportunityTarget] = useState<FundingOpportunityTarget | null>(null);
  const [pendingMove, setPendingMove] = useState<{ row: UnifiedFileRow; targetStatus: UnderwritingLifecycleStatus } | null>(null);
  const [moveDetails, setMoveDetails] = useState<PipelineApprovalDraft>(() => pipelineApprovalDraft());
  const [moveError, setMoveError] = useState<string | null>(null);
  const files = useUnifiedOperatorFiles({ limit: 500 }, {
    enabled: authReady, cacheScope: `${authScope ?? ""}:${user?.role ?? ""}`,
    allPages: opportunityStaff, refetchInterval: staff ? 60_000 : undefined,
  });
  const movePipeline = useMoveOperatorPipelineFile();
  const allRows = useMemo(() => files.data?.items ?? [], [files.data?.items]);
  useFundingOpportunityPolling(() => { if (!files.isFetching) void files.refetch(); }, opportunityStaff && authReady, allRows.some(row => row.funding_opportunity?.state === "pending"), authScope);
  useEffect(() => { if (!opportunityStaff) { setOpportunityTarget(null); setFilters(current => ({ ...current, opportunity: "all" })); } }, [opportunityStaff]);

  useEffect(() => {
    if (searchParams?.get("new") === "1") setIntakeOpen(true);
    const capital = searchParams?.get("working_capital");
    const attention = searchParams?.get("attention");
    if (staff && (attention === "pending" || capital === "pending" || capital === "reviews")) {
      setView("table");
      setFilters({ ...INITIAL_FILTERS, review: attention === "pending" ? "attention" : capital === "pending" ? "pending" : "reviews" });
      return;
    }
    const vertical = searchParams?.get("vertical");
    const origin = searchParams?.get("origin");
    setFilters((current) => ({
      ...current,
      vertical: vertical === "real_estate" || vertical === "main_street" || vertical === "dealer" || vertical === "mca" ? vertical : current.vertical,
      origin: origin === "console" || origin === "agent" || origin === "rep" || origin === "dealer" || origin === "ai_intake" ? origin : current.origin,
    }));
  }, [searchParams, staff]);

  const rows = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    const adId = staff ? adIdQuery(query) : null;
    return allRows.filter((row) => {
      if (filters.vertical !== "all" && row.vertical !== filters.vertical) return false;
      if (filters.origin !== "all" && row.origin !== filters.origin) return false;
      if (opportunityStaff && !fundingOpportunityMatches(row.funding_opportunity, filters.opportunity)) return false;
      if (filters.stage && filters.stage !== "all" && (row.pipeline_status ?? row.underwriting_status ?? "collecting_docs") !== filters.stage) return false;
      if (staff && !reviewMatches(row, filters.review ?? "all")) return false;
      if (staff && filters.publicPage && (sourcePath(row.public_page) ?? "missing") !== filters.publicPage) return false;
      if (showEmail && !matchesDelivery(row, filters.delivery ?? "all")) return false;
      if (staff && (filters.acquisition || adId)) {
        const acquisition = acquisitionForDisplay(row.acquisition);
        if (filters.acquisition && (acquisition?.source ?? "unknown") !== filters.acquisition) return false;
        if (adId) return acquisition?.ad_id === adId;
      }
      if (!query) return true;
      return [row.title, row.label, row.ref, row.client_name, row.business_name, row.principal, row.phone, row.rep_name, row.dealer_name, row.agent_names?.join(", "), row.agent_name, row.underwriter_names?.join(", "), row.pipeline_status, row.underwriting_status,
        row.program_tags?.join(" "), staff && sourcePath(row.public_page), staff && row.working_capital_review && "working capital quidity",
        staff && ultraFlexGuide(row.ultraflex_guide_source), staff && ultraFlexStage(row.ultraflex_progress_stage),
        staff && row.playbook_lead && "funding playbook " + row.playbook_lead.stage]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [allRows, filters, opportunityStaff, staff, showEmail]);
  const pendingCapital = staff ? allRows.filter(row => reviewMatches(row, "pending")).length : 0;
  const pendingPlaybooks = staff ? allRows.filter(row => reviewMatches(row, "playbook_pending")).length : 0;
  const incompleteUltraFlex = staff ? allRows.filter(row => reviewMatches(row, "ultraflex_incomplete")).length : 0;
  const emailProblems = showEmail ? allRows.filter(row => matchesDelivery(row, "attention")).length : 0;

  function applyFilters(next: UnifiedFilterState) {
    if (searchParams?.has("working_capital") || searchParams?.has("attention")) closeReview();
    if (next.stage !== filters.stage || next.review !== filters.review || next.delivery !== filters.delivery || next.acquisition !== filters.acquisition || next.publicPage !== filters.publicPage) setView("table");
    setFilters(next);
  }
  function startMove(row: UnifiedFileRow, targetStatus: UnderwritingLifecycleStatus) {
    setMoveError(null);
    setMoveDetails(pipelineApprovalDraft({
      approvedAmount: row.approved_amount,
      approvedDscr: row.approved_dscr,
    }));
    setPendingMove({ row, targetStatus });
  }
  async function archiveFile(confirmName: string) {
    if (!staff || !archiveRow?.intake_id) return;
    await call(`/admin/ai-underwriter-leads/${archiveRow.intake_id}/confirm-deletion`, {
      method: "POST", body: JSON.stringify({ confirm_name: confirmName }),
    });
    setArchiveRow(null);
    await files.refetch();
  }

  const rollup = files.data?.rollup;
  const visibleAmount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const isFiltered = filters.vertical !== "all" || filters.origin !== "all" || Boolean(filters.q.trim()) || opportunityStaff && filters.opportunity !== "all"
    || filters.stage !== "all" || staff && (filters.review !== "all" || !!filters.acquisition || !!filters.publicPage || filters.delivery !== "all");

  const economics = <PipelineEconomicsStrip
    economics={isFiltered ? null : rollup?.pipeline_economics}
    rows={rows}
    loading={files.isLoading}
    title={isFiltered ? "Visible pipeline value and projected earnings" : undefined}
  />;
  const reviewing = staff && (filters.review !== "all" || filters.delivery !== "all");
  return (
    <div className={`grid ${opportunityStyles.pipeline}`}>
      <div className={`ckhead ${styles.header}`}>
        <div className="ckrow">
          <h1>Pipeline</h1>
          <CellChip tone="mut" className="num">
            {files.isLoading ? "Loading" : `${rows.length} files`} · {formatCompactCurrency(visibleAmount)}
          </CellChip>
          {rollup?.needs_attention ? <CellChip tone="warn">{rollup.needs_attention} need attention</CellChip> : null}
          <span className="sp" />
          <Seg
            ariaLabel="Pipeline view"
            value={view}
            onChange={setView}
            options={[
              { value: "board", label: "Board" },
              { value: "table", label: "Table" },
            ]}
          />
          <Btn variant="pri" onClick={() => setIntakeOpen(true)}>
            <Icon name="plus" size={14} /> New file
          </Btn>
          <PageActionMenu items={[
            { label: "Working capital guidelines", hidden: !staff, onSelect: () => setShowGuide(true) },
            { label: "Open client book", href: "/clients" },
            { label: "Open files", href: "/admin/ai-underwriter-leads" },
            { label: "Open documents", href: "/admin/buckets" },
          ]} label="Pipeline actions" />
        </div>
        {staff && !files.isLoading && !files.isError && <div className={styles.inbox} role="group" aria-label="Application follow-up">
          <Btn size="sm" onClick={() => { applyFilters({ ...INITIAL_FILTERS, review: "attention" }); setView("table"); }}>
            <CellChip tone={pendingCapital + pendingPlaybooks ? "warn" : "ok"}>{pendingCapital + pendingPlaybooks}</CellChip> Awaiting review
          </Btn>
          <span className="sub">{pendingCapital} working capital · {pendingPlaybooks} Funding Playbook</span>
          {incompleteUltraFlex > 0 && <Btn size="sm" onClick={() => { applyFilters({ ...INITIAL_FILTERS, review: "ultraflex_incomplete" }); setView("table"); }}>
            <CellChip tone="mut">{incompleteUltraFlex}</CellChip> Incomplete UltraFlex
          </Btn>}
          {!!emailProblems && <Btn size="sm" onClick={() => { applyFilters({ ...INITIAL_FILTERS, delivery: "attention" }); setView("table"); }}>
            <span className={styles.problem}>{emailProblems} email {emailProblems === 1 ? "alert needs" : "alerts need"} attention</span>
          </Btn>}
          <span className="sp" />
          {!!files.dataUpdatedAt && <span className="sub">Updated {new Date(files.dataUpdatedAt).toLocaleTimeString()}</span>}
          <Btn size="sm" onClick={() => void files.refetch()} disabled={files.isFetching}>Refresh</Btn>
        </div>}
        <UnifiedOperatorFilters value={filters} onChange={applyFilters} rows={allRows}
          onClear={isFiltered ? () => applyFilters(INITIAL_FILTERS) : undefined} />
      </div>

      {reviewing ? <details className={styles.summary}>
        <summary>Show deal economics for these files</summary>
        {economics}
      </details> : economics}

      {files.isError ? (
        <Panel>
          <div className="empty">
            <b>Pipeline could not be loaded.</b>
            <span className="sub">The page structure remains available while the latest logical-file projection is retried.</span>
            <Btn onClick={() => files.refetch()} disabled={files.isFetching}>Retry</Btn>
          </div>
        </Panel>
      ) : view === "board" ? (
        files.isLoading ? <PipelineSkeleton /> : (
          <UnifiedKanbanBoard
            rows={rows}
            vertical={filters.vertical}
            onLinkBucketIntake={setLinkRow}
            onEditEconomics={setEconomicsRow}
            onOpenOpportunity={setOpportunityTarget}
            onMove={startMove}
          />
        )
      ) : (
        <Panel noPad>
          <UnifiedFilesTable
            key={JSON.stringify(filters)}
            rows={rows}
            onMove={startMove}
            onArchive={staff ? setArchiveRow : undefined}
            empty={files.isLoading ? "Loading logical files..." : "No files match these filters."}
            onLinkBucketIntake={setLinkRow}
            onEditEconomics={setEconomicsRow}
            onOpenOpportunity={setOpportunityTarget}
          />
        </Panel>
      )}

      {review && <WorkingCapitalReviewDrawer key={review} id={review} onClose={closeReview} />}
      {playbookId && <PlaybookReviewDrawer key={playbookId} id={playbookId} onClose={closeReview}
        row={files.isError ? undefined : allRows.find(row => row.intake_id === playbookId)} loading={files.isLoading} />}
      {staff && showGuide && <Drawer title="Working capital guidelines" width="lg" open onClose={() => setShowGuide(false)}>
        <WorkingCapitalProgramGuide inDesk />
      </Drawer>}
      {staff && archiveName && <Suspense fallback={null}>
        <ConfirmDeleteLeadModal open onClose={() => setArchiveRow(null)} expectedName={archiveName} onConfirm={archiveFile} />
      </Suspense>}
      <SmartIntakeModal open={intakeOpen} onClose={() => setIntakeOpen(false)} />
      <FundingOpportunityDrawer target={opportunityTarget} onClose={() => setOpportunityTarget(null)} />
      <BucketIntakeLinkDrawer
        open={linkRow != null}
        onClose={() => setLinkRow(null)}
        initialBucketId={linkRow?.bucket_id}
        initialIntakeId={linkRow?.intake_id}
      />
      <FileEconomicsDrawer
        open={economicsRow != null}
        row={economicsRow}
        onClose={() => setEconomicsRow(null)}
      />
      <Drawer
        open={pendingMove != null}
        onClose={() => {
          if (movePipeline.isPending) return;
          setPendingMove(null);
          setMoveError(null);
        }}
        title={pendingMove?.targetStatus === "approved" ? "Record approval" : "Review pipeline move"}
        sub={pendingMove ? `${pendingMove.row.title || pendingMove.row.label} will move from ${underwritingStatusLabel(pendingMove.row.pipeline_status)} to ${underwritingStatusLabel(pendingMove.targetStatus)}.` : undefined}
        width="md"
        closeOnBackdrop={!movePipeline.isPending}
        footer={(
          <>
            <Btn
              style={{ minHeight: 44 }}
              onClick={() => {
                setPendingMove(null);
                setMoveError(null);
              }}
              disabled={movePipeline.isPending}
            >
              Cancel
            </Btn>
            <span className="sp" />
            <Btn
              variant="pri"
              style={{ minHeight: 44 }}
              disabled={!pendingMove || movePipeline.isPending}
              onClick={async () => {
                if (!pendingMove) return;
                setMoveError(null);
                const approval = pendingMove.targetStatus === "approved"
                  ? validatePipelineApprovalDraft(moveDetails)
                  : null;
                if (approval?.error) {
                  setMoveError(approval.error);
                  return;
                }
                try {
                  await movePipeline.mutateAsync({
                    sourceKind: pendingMove.row.source_kind,
                    sourceId: pendingMove.row.source_id,
                    body: {
                      target_status: pendingMove.targetStatus,
                      ...(approval?.value ?? { note: moveDetails.note.trim() || undefined }),
                    },
                  });
                  setPendingMove(null);
                  setMoveDetails(pipelineApprovalDraft());
                } catch (cause) {
                  setMoveError(cause instanceof Error ? cause.message : "Unable to move this file.");
                }
              }}
            >
              {movePipeline.isPending ? "Moving..." : pendingMove?.targetStatus === "approved" ? "Confirm approval" : "Confirm move"}
            </Btn>
          </>
        )}
      >
        {moveError ? <div className="warnline" style={{ marginBottom: 14 }}>{moveError}</div> : null}
        <div className="review-list">
          <div><b>Effects</b></div>
          <div className="sub">Updates the file underwriting lifecycle and writes an audit line.</div>
          <div className="sub">If this AI intake has no funding file and moves into underwriting or later, the backend creates or reuses the linked loan.</div>
          <div className="sub">Linked promoted loans keep their existing funding ladder and receive the compatible stage sync.</div>
        </div>
        {pendingMove?.targetStatus === "approved" ? (
          <div className="mt">
            <PipelineApprovalFields
              value={moveDetails}
              onChange={(value) => {
                setMoveDetails(value);
                setMoveError(null);
              }}
              error={moveError}
              autoFocus
            />
          </div>
        ) : (
          <Field label="Reviewer note" className="mt">
            <Textarea
              value={moveDetails.note}
              onChange={(event) => setMoveDetails({ ...moveDetails, note: event.target.value })}
              placeholder="Optional reason for this lifecycle move"
              style={{ minHeight: 96 }}
            />
          </Field>
        )}
      </Drawer>
    </div>
  );
}

function PipelineSkeleton() {
  return (
    <div className="board2" aria-label="Loading pipeline board">
      <div className="bandgrp">
        <div className="bandhd">Unified underwriting lifecycle</div>
        <div className="cols">
          {[0, 1, 2, 3, 4, 5].map((column) => <div className="kcol" key={column}><span className="skeleton" style={{ height: 76 }} /></div>)}
        </div>
      </div>
    </div>
  );
}

function formatCompactCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}
