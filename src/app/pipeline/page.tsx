"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { Btn, CellChip, Field, Panel, Seg, Textarea } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { PipelineApprovalFields } from "@/components/operator/PipelineApprovalFields";
import { FileEconomicsDrawer } from "@/components/operator/FileEconomicsDrawer";
import { PipelineEconomicsStrip } from "@/components/operator/PipelineEconomicsStrip";
import {
  BucketIntakeLinkDrawer,
  UnifiedFilesTable,
  UnifiedKanbanBoard,
  UnifiedOperatorFilters,
  type UnifiedFilterState,
} from "@/components/operator/UnifiedOperator";
import { useCurrentUser, useMoveOperatorPipelineFile, useUnifiedOperatorFiles } from "@/hooks/useApi";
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

const INITIAL_FILTERS: UnifiedFilterState = { vertical: "all", origin: "all", q: "", opportunity: "all" };

export default function PipelinePage() {
  const { data: user, isLoading } = useCurrentUser();

  if (!user) return <div className="empty">{isLoading ? "Loading pipeline..." : "Loading account..."}</div>;
  if (user.role === "client") return <ClientFilePipeline />;
  return <OperatorPipeline />;
}

function OperatorPipeline() {
  const { data: user, authScope, authReady } = useCurrentUser();
  const opportunityStaff = fundingOpportunityStaff(user?.role);
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<UnifiedFilterState>(INITIAL_FILTERS);
  const [view, setView] = useState<"board" | "table">("board");
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [linkRow, setLinkRow] = useState<UnifiedFileRow | null>(null);
  const [economicsRow, setEconomicsRow] = useState<UnifiedFileRow | null>(null);
  const [opportunityTarget, setOpportunityTarget] = useState<FundingOpportunityTarget | null>(null);
  const [pendingMove, setPendingMove] = useState<{ row: UnifiedFileRow; targetStatus: UnderwritingLifecycleStatus } | null>(null);
  const [moveDetails, setMoveDetails] = useState<PipelineApprovalDraft>(() => pipelineApprovalDraft());
  const [moveError, setMoveError] = useState<string | null>(null);
  const files = useUnifiedOperatorFiles({ limit: 500 }, { enabled: authReady, cacheScope: `${authScope ?? ""}:${user?.role ?? ""}` });
  const movePipeline = useMoveOperatorPipelineFile();
  const allRows = useMemo(() => files.data?.items ?? [], [files.data?.items]);
  useFundingOpportunityPolling(() => { if (!files.isFetching) void files.refetch(); }, opportunityStaff && authReady, allRows.some(row => row.funding_opportunity?.state === "pending"), authScope);
  useEffect(() => { if (!opportunityStaff) { setOpportunityTarget(null); setFilters(current => ({ ...current, opportunity: "all" })); } }, [opportunityStaff]);

  useEffect(() => {
    if (searchParams?.get("new") === "1") setIntakeOpen(true);
    const vertical = searchParams?.get("vertical");
    const origin = searchParams?.get("origin");
    setFilters((current) => ({
      ...current,
      vertical: vertical === "real_estate" || vertical === "main_street" || vertical === "dealer" || vertical === "mca" ? vertical : current.vertical,
      origin: origin === "console" || origin === "agent" || origin === "rep" || origin === "dealer" || origin === "ai_intake" ? origin : current.origin,
    }));
  }, [searchParams]);

  const rows = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    return allRows.filter((row) => {
      if (filters.vertical !== "all" && row.vertical !== filters.vertical) return false;
      if (filters.origin !== "all" && row.origin !== filters.origin) return false;
      if (opportunityStaff && !fundingOpportunityMatches(row.funding_opportunity, filters.opportunity)) return false;
      if (!query) return true;
      return [row.title, row.label, row.ref, row.client_name, row.business_name, row.principal, row.phone, row.rep_name, row.dealer_name, row.agent_names?.join(", "), row.agent_name, row.underwriter_names?.join(", "), row.pipeline_status, row.underwriting_status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [allRows, filters, opportunityStaff]);

  const rollup = files.data?.rollup;
  const visibleAmount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const isFiltered = filters.vertical !== "all" || filters.origin !== "all" || Boolean(filters.q.trim()) || opportunityStaff && filters.opportunity !== "all";

  return (
    <div className={`grid ${opportunityStyles.pipeline}`}>
      <div className="ckhead">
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
            { label: "Open client book", href: "/clients" },
            { label: "Open files", href: "/admin/ai-underwriter-leads" },
            { label: "Open documents", href: "/admin/buckets" },
          ]} label="Pipeline actions" />
        </div>
        <UnifiedOperatorFilters value={filters} onChange={setFilters} rows={allRows} />
      </div>

      <PipelineEconomicsStrip
        economics={isFiltered ? null : rollup?.pipeline_economics}
        rows={rows}
        loading={files.isLoading}
        title={isFiltered ? "Visible pipeline value and projected earnings" : undefined}
      />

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
            onMove={(row, targetStatus) => {
              setMoveError(null);
              setMoveDetails(pipelineApprovalDraft({
                approvedAmount: row.approved_amount,
                approvedDscr: row.approved_dscr,
              }));
              setPendingMove({ row, targetStatus });
            }}
          />
        )
      ) : (
        <Panel noPad>
          <UnifiedFilesTable
            rows={rows}
            empty={files.isLoading ? "Loading logical files..." : "No files match these filters."}
            onLinkBucketIntake={setLinkRow}
            onEditEconomics={setEconomicsRow}
            onOpenOpportunity={setOpportunityTarget}
          />
        </Panel>
      )}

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
