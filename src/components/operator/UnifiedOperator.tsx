"use client";

import Link from "next/link";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { useAIReview } from "@/components/admin/AIReviewProvider";
import {
  Btn,
  CellChip,
  Field,
  IconBtn,
  Panel,
  PinRowButton,
  Seg,
  Select,
  Table,
  Td,
  Textarea,
  Tr,
  type ChipTone,
} from "@/components/ds";
import { Drawer, DrawerSteps } from "@/components/ds/Drawer";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import {
  useBucketIntakeLinkOptions,
  useBucketIntakeLinks,
  useLinkBucketIntake,
  useOperatorBucketFiles,
  useUnlinkBucketIntake,
  useUpdateBucketIntakeLink,
  useCurrentUser,
} from "@/hooks/useApi";
import {
  OPEN_PIPELINE_LIFECYCLE,
  ORIGIN_OPTIONS,
  VERTICAL_OPTIONS,
  documentPackFor,
  derivePipelineEconomics,
  formatUnifiedAmount,
  operatorFileHref,
  originTone,
  underwritingStatusLabel,
  verticalTone,
  type BucketIntakeLinkPayload,
  type UnderwritingLifecycleStatus,
  type UnifiedFileRow,
  type UnifiedOrigin,
  type UnifiedVertical,
} from "@/lib/unifiedOperator";
import { semanticStatusClass } from "@/lib/semanticStatus";
import { usePinnedRows } from "@/lib/tablePinning";
import { UnifiedFundingAmounts } from "@/components/file/FundingAmounts";
import { FundingOpportunityCell } from "./FundingOpportunity";
import opportunityStyles from "./FundingOpportunity.module.css";
import { FileFeeEconomics, FileClosingMilestone } from "./FileFeeEconomics";
import { formatFeeMoney } from "@/lib/dealEconomics";
import { FUNDING_OPPORTUNITY_FILTERS, fundingOpportunityStaff, type FundingOpportunityFilter, type FundingOpportunityTarget } from "@/lib/fundingOpportunity";

export type UnifiedFilterState = {
  vertical: UnifiedVertical | "all";
  origin: UnifiedOrigin | "all";
  q: string;
  opportunity?: FundingOpportunityFilter;
};

function lifecycleStatus(row: UnifiedFileRow): UnderwritingLifecycleStatus {
  return row.pipeline_status ?? row.underwriting_status ?? "collecting_docs";
}

function lifecycleProgress(row: UnifiedFileRow): number {
  const status = lifecycleStatus(row);
  if (status === "closed_won" || status === "closed_lost" || status === "denied") return 100;
  const index = OPEN_PIPELINE_LIFECYCLE.findIndex((item) => item.key === status);
  return index >= 0 ? Math.round(((index + 1) / OPEN_PIPELINE_LIFECYCLE.length) * 100) : 0;
}

function columnProjection(rows: UnifiedFileRow[]): string {
  const stages = Object.values(derivePipelineEconomics(rows));
  const known = stages.reduce((sum, stage) => sum + (stage.projected_earnings_count ?? 0), 0);
  const missing = stages.reduce((sum, stage) => sum + (stage.projected_earnings_unknown_count ?? 0) + (stage.projected_earnings_excluded_currency_count ?? 0), 0);
  return `${formatFeeMoney(known ? stages.reduce((sum, stage) => sum + (stage.projected_earnings ?? 0), 0) : null)} projected${missing ? ` · ${missing} unconfirmed` : ""}`;
}

export function UnifiedFileTags({ row, compact = false }: { row: UnifiedFileRow; compact?: boolean }) {
  const tags = compact ? row.program_tags.slice(0, 1) : row.program_tags;
  return (
    <span className="row" style={{ gap: 5, flexWrap: "wrap", minWidth: 0 }}>
      <CellChip tone={verticalTone(row.vertical)}>{row.vertical_label}</CellChip>
      {row.origin === "rep" ? <CellChip tone="gold" className="repdot">{row.rep_name || "Rep desk"}</CellChip> : null}
      {!compact ? <CellChip tone={originTone(row.origin)}>{row.origin_label}</CellChip> : null}
      {tags.map((tag) => <CellChip key={tag} tone="mut">{tag}</CellChip>)}
    </span>
  );
}

export function UnifiedStageMeter({ row }: { row: UnifiedFileRow }) {
  const status = lifecycleStatus(row);
  const progress = lifecycleProgress(row);
  return (
    <div style={{ minWidth: 110 }}>
      <div className="row split" style={{ gap: 8 }}>
        <span className="sub trunc">{underwritingStatusLabel(status)}</span>
        <b className="num">{progress}%</b>
      </div>
      <div className="track" style={{ marginTop: 5 }}><div className="fill" style={{ width: `${progress}%` }} /></div>
    </div>
  );
}

export function UnifiedDocumentPack({ row }: { row: UnifiedFileRow }) {
  const pack = documentPackFor(row);
  const progress = row.document_progress;
  const docsTone: ChipTone = progress.docs_total > 0 && progress.docs_uploaded >= progress.docs_total ? "ok" : progress.docs_uploaded ? "warn" : "bad";
  const signaturesTone: ChipTone = progress.signatures_total > 0 && progress.signatures_uploaded >= progress.signatures_total ? "ok" : progress.signatures_uploaded ? "warn" : "bad";
  return (
    <div className="row" style={{ gap: 5 }} title={pack.required.join(", ")}>
      <CellChip tone={docsTone}>{progress.docs_uploaded}/{progress.docs_total} docs</CellChip>
      <CellChip tone={signaturesTone}>{progress.signatures_uploaded}/{progress.signatures_total} signatures</CellChip>
    </div>
  );
}

export function UnifiedOperatorFilters({
  value,
  onChange,
  rows = [],
}: {
  value: UnifiedFilterState;
  onChange: (next: UnifiedFilterState) => void;
  rows?: UnifiedFileRow[];
}) {
  const { data: currentUser } = useCurrentUser();
  const verticalCount = (vertical: UnifiedVertical | "all") =>
    vertical === "all" ? rows.length : rows.filter((row) => row.vertical === vertical).length;
  const originCount = (origin: UnifiedOrigin | "all") =>
    origin === "all" ? rows.length : rows.filter((row) => row.origin === origin).length;
  return (
    <>
      <div className="vfilter">
        {VERTICAL_OPTIONS.map((option) => (
          <button
            type="button"
            key={option.value}
            className={value.vertical === option.value ? "on" : undefined}
            onClick={() => onChange({ ...value, vertical: option.value })}
          >
            {option.label}<span className="tag" style={{ marginLeft: 7 }}>{verticalCount(option.value)}</span>
          </button>
        ))}
        <span className="sp" />
        <span className="lbl">Source</span>
        <Seg
          as="filter"
          className={opportunityStyles.sourceFilter}
          ariaLabel="Pipeline source"
          value={value.origin}
          onChange={(origin) => onChange({ ...value, origin })}
          options={ORIGIN_OPTIONS.map((option) => ({
            value: option.value,
            label: <>{option.label.replace(" origins", "")}<span className="tag" style={{ marginLeft: 6 }}>{originCount(option.value)}</span></>,
          }))}
        />
      </div>
      <div className="pagebar">
        <span className="sub">Working ladders change by vertical. Every file uses the same funding ladder after the gate.</span>
        <span className="spacer" />
        {fundingOpportunityStaff(currentUser?.role) ? <Select aria-label="Funding opportunity filter" value={value.opportunity ?? "all"} onChange={event => onChange({ ...value, opportunity: event.target.value as FundingOpportunityFilter })}>{FUNDING_OPPORTUNITY_FILTERS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</Select> : null}
        <div className="field box" style={{ width: 290 }}>
          <Icon name="search" size={14} />
          <input
            value={value.q}
            onChange={(event) => onChange({ ...value, q: event.target.value })}
            placeholder="Search files, clients, reps..."
            aria-label="Search pipeline"
          />
        </div>
      </div>
    </>
  );
}

export function UnifiedFilesTable({
  rows,
  empty = "No files match these filters.",
  onLinkBucketIntake,
  onEditEconomics,
  onOpenOpportunity,
}: {
  rows: UnifiedFileRow[];
  empty?: string;
  onLinkBucketIntake?: (row: UnifiedFileRow) => void;
  onEditEconomics?: (row: UnifiedFileRow) => void;
  onOpenOpportunity?: (target: FundingOpportunityTarget) => void;
}) {
  const { data: currentUser } = useCurrentUser();
  const showOpportunity = fundingOpportunityStaff(currentUser?.role);
  const showEconomics = fundingOpportunityStaff(currentUser?.role);
  const { rows: orderedRows, isPinned, togglePin } = usePinnedRows({
    rows,
    getId: (row) => row.id,
    storageKey: currentUser?.id ? `pipeline-files:${currentUser.id}` : null,
  });
  return (
    <Table
      caption="Unified operator files"
      cols={[
        { label: "File", width: "22%" },
        { label: "Vertical", width: 120 },
        { label: "Source", width: 120 },
        { label: "Stage", width: "15%" },
        ...(showEconomics ? [{ label: "Deal economics", width: 230 }] : []),
        { label: "Program" },
        { label: "Agent", width: 140 },
        { label: "Underwriter", width: 150 },
        { label: "Coverage", width: 150 },
        { label: "Health", width: 110 },
        ...(showOpportunity ? [{ label: "Financials / opportunity", width: 240 }] : []),
        { label: "", width: 44 },
      ]}
    >
      {orderedRows.length ? orderedRows.map((row) => {
        const pinned = isPinned(row.id);
        return (
        <Tr key={row.id} className={`${semanticStatusClass(lifecycleStatus(row))}${pinned ? " table-row-pinned" : ""}`} onClick={() => { window.location.href = operatorFileHref(row); }}>
          <Td><b>{row.title || row.label}</b><div className="sub num">{row.ref || row.id}</div><UnifiedFundingAmounts row={row} /></Td>
          <Td><CellChip tone={verticalTone(row.vertical)}>{row.vertical_label}</CellChip></Td>
          <Td><CellChip tone={originTone(row.origin)}>{row.origin_label}</CellChip></Td>
          <Td><UnifiedStageMeter row={row} /></Td>
          {showEconomics ? <Td>
            <div className="file-forecast-cell">
              <FileFeeEconomics row={row} compact name={row.title || row.label} {...(row.source_kind === "bucket" && !row.profile_id ? { onEdit: onLinkBucketIntake ? () => onLinkBucketIntake(row) : undefined, actionLabel: `Link funding file for ${row.title || row.label}`, hint: "Link a funding file to set fees and a loan amount." } : { onEdit: onEditEconomics ? () => onEditEconomics(row) : undefined })} />
              <FileClosingMilestone milestone={row.closing_milestone} />
            </div>
          </Td> : null}
          <Td><span className="sub">{row.program_tags.slice(0, 2).join(" · ") || "Unassigned"}</span></Td>
          {/* The file's team (services/file_team): who owns it, who is underwriting it. */}
          <Td><span className={row.agent_names?.length || row.agent_name ? undefined : "sub"}>{row.agent_names?.length ? row.agent_names.join(", ") : row.agent_name ?? "—"}</span></Td>
          <Td><span className={row.underwriter_names?.length ? undefined : "sub"}>{row.underwriter_names?.length ? row.underwriter_names.join(", ") : "—"}</span></Td>
          <Td><UnifiedDocumentPack row={row} /></Td>
          <Td><CellChip tone={row.health_tone}>{row.health}</CellChip></Td>
          {showOpportunity ? <Td><FundingOpportunityCell summary={row.funding_opportunity} profileId={row.profile_id} name={row.title || row.label} intakeId={row.intake_id} href={operatorFileHref(row)} onOpen={onOpenOpportunity} /></Td> : null}
          <Td align="r"><span className="row" style={{ gap: 4, flexWrap: "nowrap", justifyContent: "flex-end" }}><PinRowButton pinned={pinned} onToggle={() => togglePin(row.id)} label={row.title || row.label} /><UnifiedActionMenu row={row} onLinkBucketIntake={onLinkBucketIntake} onEditEconomics={showEconomics ? onEditEconomics : undefined} /></span></Td>
        </Tr>
        );
      }) : (
        <Tr><Td colSpan={10 + Number(showOpportunity) + Number(showEconomics)}><div className="empty">{empty}</div></Td></Tr>
      )}
    </Table>
  );
}

export function UnifiedFileSummaryCard({ row, onLinkBucketIntake, onEditEconomics, onOpenOpportunity }: { row: UnifiedFileRow; onLinkBucketIntake?: (row: UnifiedFileRow) => void; onEditEconomics?: (row: UnifiedFileRow) => void; onOpenOpportunity?: (target: FundingOpportunityTarget) => void }) {
  const status = lifecycleStatus(row);
  const { data: currentUser } = useCurrentUser();
  const showEconomics = fundingOpportunityStaff(currentUser?.role);
  return (
    <div className={`kcard ${semanticStatusClass(status)}`} style={{ cursor: row.can_move_pipeline ? "grab" : "default" }}>
      <div className="row" style={{ gap: 5, marginBottom: 4 }}>
        <UnifiedFileTags row={row} compact />
        <span className="sp" />
        <UnifiedActionMenu row={row} onLinkBucketIntake={onLinkBucketIntake} onEditEconomics={showEconomics ? onEditEconomics : undefined} />
      </div>
      <Link href={operatorFileHref(row)} className="linkreset">
        <div className="trunc" style={{ fontSize: 12.8, fontWeight: 640 }}>{row.title || row.label}</div>
        <div className="sub num trunc" style={{ fontSize: 10.5, marginTop: 1 }}>{row.ref || row.id} · {underwritingStatusLabel(status)}</div>
        <div className="row split" style={{ marginTop: 8 }}>
          <UnifiedFundingAmounts row={row} />
          <CellChip tone={row.health_tone}>{row.health}</CellChip>
        </div>
      </Link>
      {showEconomics ? <div style={{ marginTop: 10 }}><FileFeeEconomics row={row} compact name={row.title || row.label} {...(row.source_kind === "bucket" && !row.profile_id ? { onEdit: onLinkBucketIntake ? () => onLinkBucketIntake(row) : undefined, actionLabel: `Link funding file for ${row.title || row.label}`, hint: "Link a funding file to set fees and a loan amount." } : { onEdit: onEditEconomics ? () => onEditEconomics(row) : undefined })} /></div> : null}
      <FileClosingMilestone milestone={row.closing_milestone} />
      <FundingOpportunityCell summary={row.funding_opportunity} profileId={row.profile_id} name={row.title || row.label} intakeId={row.intake_id} href={operatorFileHref(row)} onOpen={onOpenOpportunity} />
    </div>
  );
}

export function UnifiedKanbanBoard({
  rows,
  vertical,
  onLinkBucketIntake,
  onEditEconomics,
  onOpenOpportunity,
  onMove,
}: {
  rows: UnifiedFileRow[];
  vertical: UnifiedVertical | "all";
  onLinkBucketIntake?: (row: UnifiedFileRow) => void;
  onEditEconomics?: (row: UnifiedFileRow) => void;
  onOpenOpportunity?: (target: FundingOpportunityTarget) => void;
  onMove?: (row: UnifiedFileRow, targetStatus: UnderwritingLifecycleStatus) => void;
}) {
  const [activeRow, setActiveRow] = useState<UnifiedFileRow | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const visibleRows = rows.filter((row) => OPEN_PIPELINE_LIFECYCLE.some((status) => status.key === lifecycleStatus(row)));
  const columns = OPEN_PIPELINE_LIFECYCLE.map((status) => ({
    ...status,
    rows: visibleRows.filter((row) => lifecycleStatus(row) === status.key),
  }));
  const handleDragStart = (event: DragStartEvent) => {
    const row = rows.find((item) => item.id === event.active.id);
    setActiveRow(row ?? null);
  };
  const handleDragEnd = (event: DragEndEvent) => {
    const row = rows.find((item) => item.id === event.active.id);
    const targetStatus = event.over?.id as UnderwritingLifecycleStatus | undefined;
    setActiveRow(null);
    if (!row || !targetStatus || targetStatus === lifecycleStatus(row) || !row.can_move_pipeline) return;
    if (row.allowed_transitions?.length && !row.allowed_transitions.includes(targetStatus)) return;
    onMove?.(row, targetStatus);
  };
  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragCancel={() => setActiveRow(null)} onDragEnd={handleDragEnd}>
      <div className="board2 lifecycle-board">
      <div className="bandgrp">
        <div className="bandhd">{vertical === "all" ? "Unified underwriting lifecycle" : `${VERTICAL_OPTIONS.find((item) => item.value === vertical)?.label ?? "File"} lifecycle`}</div>
        <div className="cols">
          {columns.map((column) => (
            <BoardColumn
              key={column.key}
              id={column.key}
              label={column.label}
              sub={column.rows.length
                ? `${formatUnifiedAmount(column.rows.reduce((sum, row) => sum + Number(row.forecast_amount ?? row.amount ?? 0), 0))} value · ${columnProjection(column.rows)}`
                : column.sub}
              rows={column.rows}
              onLinkBucketIntake={onLinkBucketIntake}
              onEditEconomics={onEditEconomics}
              onOpenOpportunity={onOpenOpportunity}
            />
          ))}
        </div>
      </div>
      </div>
      <DragOverlay>
        {activeRow ? <div style={{ width: 220 }}><UnifiedFileSummaryCard row={activeRow} onLinkBucketIntake={onLinkBucketIntake} onEditEconomics={onEditEconomics} onOpenOpportunity={onOpenOpportunity} /></div> : null}
      </DragOverlay>
    </DndContext>
  );
}

function BoardColumn({ id, label, sub, rows, onLinkBucketIntake, onEditEconomics, onOpenOpportunity }: { id: UnderwritingLifecycleStatus; label: string; sub: string; rows: UnifiedFileRow[]; onLinkBucketIntake?: (row: UnifiedFileRow) => void; onEditEconomics?: (row: UnifiedFileRow) => void; onOpenOpportunity?: (target: FundingOpportunityTarget) => void }) {
  const { isOver, setNodeRef } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`kcol${isOver ? " drop-over" : ""}`}>
      <div className="row split" style={{ marginBottom: 4 }}><span className="lbl" style={{ fontSize: 9.6 }}>{label}</span><span className="tag num">{rows.length}</span></div>
      <div className="sub trunc" style={{ fontSize: 10.5, marginBottom: 9 }}>{sub}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((row) => <DraggableFileSummaryCard key={row.id} row={row} onLinkBucketIntake={onLinkBucketIntake} onEditEconomics={onEditEconomics} onOpenOpportunity={onOpenOpportunity} />)}
        {!rows.length ? <div className="sub" style={{ fontSize: 11, padding: "10px 2px", textAlign: "center", opacity: 0.7 }}>Nothing here</div> : null}
      </div>
    </div>
  );
}

function DraggableFileSummaryCard({ row, onLinkBucketIntake, onEditEconomics, onOpenOpportunity }: { row: UnifiedFileRow; onLinkBucketIntake?: (row: UnifiedFileRow) => void; onEditEconomics?: (row: UnifiedFileRow) => void; onOpenOpportunity?: (target: FundingOpportunityTarget) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: row.id,
    data: { row },
    disabled: !row.can_move_pipeline,
  });
  return (
    <div
      ref={setNodeRef}
      className={isDragging ? "dragging" : undefined}
      style={{ transform: CSS.Transform.toString(transform) }}
      title={row.can_move_pipeline ? `Drag to change status. Current status: ${underwritingStatusLabel(lifecycleStatus(row))}` : "Open file"}
      {...attributes}
      {...listeners}
    >
      <UnifiedFileSummaryCard row={row} onLinkBucketIntake={onLinkBucketIntake} onEditEconomics={onEditEconomics} onOpenOpportunity={onOpenOpportunity} />
    </div>
  );
}

export function UnifiedActionMenu({ row, onLinkBucketIntake, onEditEconomics }: { row: UnifiedFileRow; onLinkBucketIntake?: (row: UnifiedFileRow) => void; onEditEconomics?: (row: UnifiedFileRow) => void }) {
  return (
    <span onClick={(event) => event.stopPropagation()}>
      <PageActionMenu
        label={`Actions for ${row.title || row.label}`}
        items={[
          { label: "Open file", onSelect: () => { window.location.href = operatorFileHref(row); } },
          {
            label: "Set deal economics",
            hidden: !onEditEconomics || row.source_kind === "bucket" && !row.profile_id,
            onSelect: () => onEditEconomics?.(row),
          },
          {
            label: "Manage linked evidence",
            hidden: !(row.bucket_id || row.intake_id) || !onLinkBucketIntake,
            onSelect: () => onLinkBucketIntake?.(row),
          },
        ]}
      />
    </span>
  );
}

export function BucketIntakeLinkDrawer({
  open,
  onClose,
  initialBucketId,
  initialIntakeId,
  title,
}: {
  open: boolean;
  onClose: () => void;
  initialBucketId?: string | null;
  initialIntakeId?: string | null;
  title?: string;
}) {
  const { requestReview } = useAIReview();
  const [step, setStep] = useState(1);
  const [bucketId, setBucketId] = useState("");
  const [intakeId, setIntakeId] = useState("");
  const [relationship, setRelationship] = useState<BucketIntakeLinkPayload["relationship"]>("supporting");
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<{ count: number; reviewId: string | null; unlinked?: boolean } | null>(null);
  const [selectionKey, setSelectionKey] = useState("");
  const options = useBucketIntakeLinkOptions();
  const files = useOperatorBucketFiles(bucketId || null);
  const links = useBucketIntakeLinks({ bucketId: bucketId || null, intakeId: intakeId || null });
  const createLink = useLinkBucketIntake();
  const updateLink = useUpdateBucketIntakeLink();
  const unlink = useUnlinkBucketIntake();
  const existing = links.data?.find((link) => link.bucket_id === bucketId && link.intake_id === intakeId);
  const busy = createLink.isPending || updateLink.isPending || unlink.isPending;

  useEffect(() => {
    if (!open) return;
    setBucketId(initialBucketId || "");
    setIntakeId(initialIntakeId || "");
    setStep(1);
    setRelationship("supporting");
    setSelectedFileIds([]);
    setSelectionKey("");
    setNote("");
    setError(null);
    setCompleted(null);
  }, [open, initialBucketId, initialIntakeId]);

  useEffect(() => {
    const key = `${bucketId}:${intakeId}:${existing?.link_id || "new"}:${files.data?.length || 0}`;
    if (!bucketId || !intakeId || !files.data || key === selectionKey) return;
    setSelectedFileIds(existing?.linked_file_ids?.length ? existing.linked_file_ids : files.data.map((file) => file.id));
    setRelationship(existing?.relationship || "supporting");
    setNote(existing?.note || "");
    setSelectionKey(key);
  }, [bucketId, intakeId, existing, files.data, selectionKey]);

  const bucket = options.data?.buckets.find((item) => item.id === bucketId);
  const intake = options.data?.intakes.find((item) => item.id === intakeId);
  const toggleFile = (fileId: string) => setSelectedFileIds((current) => current.includes(fileId) ? current.filter((id) => id !== fileId) : [...current, fileId]);

  async function confirmLink() {
    if (!bucketId || !intakeId) return;
    setError(null);
    try {
      const result = existing
        ? await updateLink.mutateAsync({ linkId: existing.link_id, relationship, file_ids: selectedFileIds, note: note.trim() || undefined })
        : await createLink.mutateAsync({ bucket_id: bucketId, intake_id: intakeId, relationship, file_ids: selectedFileIds, note: note.trim() || undefined });
      setCompleted({ count: result.linked_file_ids?.length || 0, reviewId: result.review_id });
      setStep(4);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this link.");
    }
  }

  async function confirmUnlink() {
    if (!existing) return;
    setError(null);
    try {
      const result = await unlink.mutateAsync(existing.link_id);
      setCompleted({ count: 0, reviewId: result.review_id, unlinked: true });
      setStep(4);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to unlink these records.");
    }
  }

  const counterpartReady = Boolean(bucketId && intakeId);
  const footer = step === 4 ? (
    <>
      <span className="sp" />
      <Btn onClick={onClose}>Done</Btn>
      {!completed?.unlinked && intakeId ? (
        <Btn
          variant="pri"
          onClick={() => {
            onClose();
            requestReview({ intakeId, leadName: intake?.label || "File", reviewId: completed?.reviewId });
          }}
        >
          <Icon name="spark" size={14} />
          Open AI review
        </Btn>
      ) : null}
    </>
  ) : (
    <>
      {step > 1 ? <Btn onClick={() => setStep((current) => Math.max(1, current - 1))}>Back</Btn> : <Btn onClick={onClose}>Cancel</Btn>}
      {step === 3 && existing ? <Btn className="danger" onClick={confirmUnlink} disabled={busy}>Unlink</Btn> : null}
      <span className="sp" />
      {step < 3 ? <Btn variant="pri" onClick={() => setStep(step + 1)} disabled={(step === 1 && !counterpartReady) || (step === 2 && files.isLoading)}>Continue</Btn> : null}
      {step === 3 ? <Btn variant="pri" onClick={confirmLink} disabled={busy}>{busy ? "Saving..." : existing ? "Update link" : "Confirm link"}</Btn> : null}
    </>
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      ariaLabel="Link room and file"
      title={step === 4 ? completed?.unlinked ? "Evidence unlinked" : "Evidence linked" : existing ? "Update linked evidence" : title || "Link room and file"}
      sub={step === 4 ? "The audit trail is updated. Run the AI review now or return to it from the file." : "Selected files remain in their source room. Elara receives read access by reference."}
      width="lg"
      closeOnBackdrop={!busy}
      footer={footer}
    >
      {step < 4 ? <DrawerSteps steps={["Counterpart", "Files", "Review", "Complete"]} current={step} /> : null}
      {error ? <div className="warnline" style={{ marginBottom: 14 }}>{error}</div> : null}
      {step === 1 ? (
        <div className="cg">
          <div className="s6"><Field label="Document room"><Select aria-label="Document room" value={bucketId} onChange={(event) => { setBucketId(event.target.value); setSelectionKey(""); }} disabled={Boolean(initialBucketId)}><option value="">Choose bucket</option>{options.data?.buckets.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.file_count} files</option>)}</Select></Field></div>
          <div className="s6"><Field label="File"><Select aria-label="File" value={intakeId} onChange={(event) => { setIntakeId(event.target.value); setSelectionKey(""); }} disabled={Boolean(initialIntakeId)}><option value="">Choose intake</option>{options.data?.intakes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select></Field></div>
          <div className="s12"><Field label="Relationship"><Select aria-label="Relationship" value={relationship} onChange={(event) => setRelationship(event.target.value as BucketIntakeLinkPayload["relationship"])}><option value="supporting">Supporting evidence</option><option value="source">Source documents</option><option value="primary">Primary relationship</option></Select></Field></div>
        </div>
      ) : null}
      {step === 2 ? (
        <div>
          <div className="row" style={{ marginBottom: 10 }}><div className="grow"><b>Select files Elara may read</b><div className="sub">{bucket?.label || "Bucket"} · {selectedFileIds.length} selected</div></div><Btn size="sm" onClick={() => setSelectedFileIds([])}>Clear</Btn><Btn size="sm" onClick={() => setSelectedFileIds(files.data?.map((file) => file.id) || [])}>Select all</Btn></div>
          <div className="panel">
            {files.isLoading ? <div className="empty">Loading bucket files...</div> : files.data?.length ? files.data.map((file) => (
              <label className="filerow" key={file.id}><input type="checkbox" checked={selectedFileIds.includes(file.id)} onChange={() => toggleFile(file.id)} /><span className="grow"><b>{file.file_name}</b><span className="sub">{file.content_type} · {Math.max(1, Math.round(file.size_bytes / 1024))} KB</span></span><CellChip tone={selectedFileIds.includes(file.id) ? "ok" : "mut"}>{selectedFileIds.includes(file.id) ? "Selected" : "Excluded"}</CellChip></label>
            )) : <div className="empty">This bucket has no active files.</div>}
          </div>
        </div>
      ) : null}
      {step === 3 ? (
        <div className="grid">
          <div className="hintbox"><b>Review before running</b><div className="sub">This changes AI evidence access and queues a new intake review.</div></div>
          <Panel title="Effects">
            <div className="kv"><span>Bucket</span><b>{bucket?.label || bucketId}</b></div>
            <div className="kv"><span>AI intake</span><b>{intake?.label || intakeId}</b></div>
            <div className="kv"><span>Files shared</span><b>{selectedFileIds.length}</b></div>
            <div className="kv"><span>Actor</span><b>Current signed-in operator</b></div>
            <div className="kv"><span>Execution</span><b>Immediately after confirmation</b></div>
            <div className="kv"><span>Reversible</span><b>Yes · unlink keeps source files intact</b></div>
          </Panel>
          <Field label="Audit note"><Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional reason or context" rows={3} /></Field>
        </div>
      ) : null}
      {step === 4 && completed ? (
        <div className="completed-state">
          <span className="botmark pet"><Icon name={completed.unlinked ? "link" : "check"} size={22} /></span>
          <h3>{completed.unlinked ? "Evidence access removed" : `${completed.count} file${completed.count === 1 ? "" : "s"} handed to Elara`}</h3>
          <p className="sub">{completed.unlinked ? "The relationship is reversible and remains visible in audit history." : "The selected evidence is ready and the queued AI review can continue in the background."}</p>
          {completed.reviewId ? <CellChip tone="acc">Evidence refresh · {completed.reviewId.slice(0, 8)}</CellChip> : null}
        </div>
      ) : null}
    </Drawer>
  );
}
