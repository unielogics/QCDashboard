"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FileSection, useSectionState } from "./FileSection";
import { FileSubmissionNavigation } from "./FileSubmissionNavigation";
import { FinancialsWorkspace } from "./FinancialsWorkspace";
import type { FinancialDecisionStep, FinancialsTab } from "@/lib/financialsNavigation";
import panelStyles from "./LeadDetailPanel.module.css";
import { paidCampaignHint } from "@/lib/paidCampaign";
import { isPlaceholderName, principalName } from "@/lib/ownerFieldValidation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Card, useToast, Toast } from "@/components/design-system/primitives";
import { Btn, Callout, CellChip, cx, Field, IconBtn, Input, Lbl, Linky, Panel, Row, Seg, Select, StatusLine, Textarea, WarnLine } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { QuidityStatusBadge } from "./QuidityStatusBadge";
import { quiditySubmissionAction } from "@/lib/quiditySubmission";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { Icon } from "@/components/design-system/Icon";
import { PreparationProgress } from "@/components/design-system/PreparationProgress";
import { FileTeamStrip } from "@/components/file/FileTeamStrip";
import { FileTimeline } from "@/components/file/FileTimeline";
import { OperatorPartnerComments } from "@/components/file/OperatorPartnerComments";
import { MerchantApplicationSummary } from "./MerchantApplicationSummary";
import { merchantApplicationDetails } from "@/lib/merchantApplication";
import { MerchantOfferStrip } from "@/components/admin/MerchantOfferStrip";
import { DealerTermSheetDocumentActions } from "@/components/admin/DealerTermSheetDocumentActions";
import { ApiError, api } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { isStaleRequestedDocumentError } from "@/lib/clientRoomDocuments";
import { assertPdfUploadUnlocked, documentUploadErrorMessage, isPasswordProtectedPdfUploadError, passwordProtectedPdfUploadNotice } from "@/lib/documentUpload";
import { Role } from "@/lib/enums.generated";
import { MarketplacePublishStrip } from "@/components/marketplace/MarketplacePublishStrip";
import { marketplacePublicationLabel, marketplacePublicationState } from "@/lib/marketplacePublication";
import { useCpProfilePublication } from "@/hooks/useCapitalPartners";
import { useCurrentUser, useBookingLink, useDriveFiles, type DriveFile, useClientTermsSummary, useIntakeCommunicationUnread, useMoveOperatorPipelineFile } from "@/hooks/useApi";
import { LeadCockpit, type LeadCockpitAdapter, type ClientThreadMessage, type ClientThreadResponse } from "@/components/admin/LeadCockpit";
import { LeadCreditPanel } from "@/components/admin/LeadCreditPanel";
import { LeadContractsPanel } from "@/components/admin/LeadContractsPanel";
import { LeadProgramFitPanel } from "@/components/admin/LeadProgramFitPanel";
import { LeadDscrPanel } from "@/components/admin/LeadDscrPanel";
import { FundingRequestControl } from "@/components/application/FundingRequestControl";
import type { TermsOnFile } from "@/components/file/UnderwritingFlow";
import { FinancingProposalSummary } from "@/components/file/FinancingProposalSummary";
import type { WorkingFinancing } from "@/lib/workingFinancing";
import type { CoverageNoticeValue } from "@/components/file/financials/CoverageNotice";
import type { MarketplaceFinancialAction } from "@/lib/marketplaceIssues";
import { CommunicationUnreadBadge, CommunicationUnreadBar } from "@/components/communications/CommunicationUnreadBadge";
import { EmailContact, PhoneContact } from "@/components/file/ContactActions";
import { PropertyAddressLine } from "@/components/file/PropertyAddressLine";
import { BusinessContactDetails, BusinessContactFields, businessContactChanges, businessContactDraft } from "@/components/file/BusinessContactDetails";
import { FileEinControl } from "@/components/file/FileEinControl";
import { PROPERTY_ADDRESS_MAX, cleanPropertyAddress } from "@/lib/subjectProperty";
import { ReviewStandingNote } from "@/components/admin/ReviewStandingNote";
import type { ReviewStanding } from "@/lib/reviewStanding";
import { PersonalUseReviewBanner, type PersonalUseDecision } from "@/components/file/PersonalUseReviewBanner";
import { ReApplicationPanel } from "@/components/file/ReApplicationPanel";
import { FileSsnPanel } from "@/components/file/FileSsnPanel";
import { applicationLinkWords, useApplicationLink } from "@/components/application/useApplicationLink";
import type { OfferDeliveryReceipt, OfferSelection } from "@/components/communications/OfferDeliveryComposer";
import { PipelineApprovalFields } from "@/components/operator/PipelineApprovalFields";
import { FundingPackageWorkspace, type FundingPackageTab, type PackagePreparation } from "./FundingPackageWorkspace";
import { InvestorPackageDetails, InvestorReportReferenceButton } from "./InvestorPackageDetails";
import type { FinancialCockpit as FinancialCockpitData } from "@/lib/financialCockpit";
import type { IntakeResponse } from "@/lib/intake";
import { leadCockpitNonDocumentMissingRows, leadCockpitOutstandingDocuments, preferredIntakeReviewResult } from "@/lib/leadCockpitDocuments";
import { mcaRefinanceReviewState } from "@/lib/mcaRefinanceReview";
import { PIPELINE_LIFECYCLE, underwritingStatusLabel, type PipelineMoveRequest, type UnderwritingLifecycleStatus } from "@/lib/unifiedOperator";
import type { ApplicationProfile, ApplicationProgramReadiness, ApplicationTermSheetState, ApplicationUnderwritingPatch, ApplicationUnderwritingState, FileOwnerRequirementState } from "@/lib/applicationProfile";
import { pipelineApprovalDraft, validatePipelineApprovalDraft, type PipelineApprovalDraft } from "@/lib/pipelineApproval";
import { compactMissingItems, intelligenceActionDestination, reviewDestination, type ReviewDestination } from "@/lib/reviewNavigation";
import { creditStepProgress } from "@/lib/creditStepSync";
import { expectedDealEarnings, projectedFeeEconomics, formatFeeMoney } from "@/lib/dealEconomics";
import { FileFeeEconomics, FileClosingMilestone } from "@/components/operator/FileFeeEconomics";
import { FileEconomicsDrawer, type FileEconomicsRow } from "@/components/operator/FileEconomicsDrawer";
import { useFileWorkspace, FileWorkspaceLink } from "@/components/file/FileWorkspaceContext";
import { useConsoleAuth } from "@/lib/consoleAuth";
import { useRoomInvitationStatus } from "@/hooks/useRoomInvitationStatus";
import { usePackageArtifacts } from "@/hooks/usePackageArtifacts";
import { mergeSavedPackageArtifacts, packageVerificationMatches, selectPackageArtifacts, sortedPackageArtifacts } from "@/lib/packageArtifacts";
import { PackageDocumentActions } from "./PackageDocumentActions";
import { Artifact, BucketAccessMode, DriveIngestResult, LeadContactUpdate, LeadDetail, LeadDetailView, PRODUCTION_CADENCE_LABELS, PRODUCTION_REPAYMENT_LABELS, PackageReadinessGeneration, PackageGenerationOptions, RoomRequestResult, UnderwritingDraft, VendorEmailPreview, VendorEmailSendPayload, VendorEmailSendResult, apiErrorMessage, arrayOfRecords, arrayOfStrings, artifactBucketFileId, artifactList, artifactSha, artifactVersion, asRecord, emptyUnderwritingDraft, formatDateTime, formatMoney, formatSize, intakeStatusPresentation, isSourceEvidenceFile, numberOrNull, probabilityTone, productionTermLabel, programVerticalForVariant, underwritingDraftFromState, variantLabel } from "./leadFile";

// Load section editors only when their existing conditional mount opens them.
// The file header/contact shell no longer downloads every financial/PDF editor.
const sectionLoading = () => <div className="empty" role="status">Opening workspace…</div>;
const QuiditySubmissionDrawer = dynamic(() => import("./QuiditySubmissionDrawer").then(m => m.QuiditySubmissionDrawer));
const BankerSubmissionModal = dynamic(() => import("@/components/admin/BankerSubmissionModal").then(m => m.BankerSubmissionModal));
const IntakeNotificationRoutingDrawer = dynamic(() => import("@/components/admin/IntakeNotificationRoutingDrawer").then(m => m.IntakeNotificationRoutingDrawer));
const ApplicationVerificationWorkspace = dynamic(() => import("@/components/application/ApplicationVerificationWorkspace").then(m => m.ApplicationVerificationWorkspace), { loading: sectionLoading });
const ApplicationEvidenceWorkspace = dynamic(() => import("@/components/application/ApplicationEvidenceWorkspace").then(m => m.ApplicationEvidenceWorkspace), { loading: sectionLoading });
const ApplicationClassificationPanel = dynamic(() => import("@/components/application/ApplicationClassificationPanel").then(m => m.ApplicationClassificationPanel), { loading: sectionLoading });
const ApplicationIntelligencePanel = dynamic(() => import("@/components/application/ApplicationIntelligencePanel").then(m => m.ApplicationIntelligencePanel), { loading: sectionLoading });
const CapitalReadinessPanel = dynamic(() => import("@/components/application/CapitalReadinessPanel").then(m => m.CapitalReadinessPanel), { loading: sectionLoading });
const ExtractedFactsReview = dynamic(() => import("@/components/application/ExtractedFactsReview").then(m => m.ExtractedFactsReview), { loading: sectionLoading });
const ApplicationAuditTimeline = dynamic(() => import("@/components/application/ApplicationAuditTimeline").then(m => m.ApplicationAuditTimeline), { loading: sectionLoading });
const ProductionPackageTab = dynamic(() => import("@/components/admin/ProductionPackageTab").then(m => m.ProductionPackageTab), { loading: sectionLoading });
const ApplicationMissingItemCommunications = dynamic(() => import("@/components/application/ApplicationMissingItemCommunications").then(m => m.ApplicationMissingItemCommunications), { loading: sectionLoading });
const ApplicationClientTermsPanel = dynamic(() => import("@/components/application/ApplicationClientTermsPanel").then(m => m.ApplicationClientTermsPanel), { loading: sectionLoading });
const UnderwritingFlow = dynamic(() => import("@/components/file/UnderwritingFlow").then(m => m.UnderwritingFlow), { loading: sectionLoading });
const MiddeskResearch = dynamic(() => import("@/components/file/MiddeskProductionResearch").then(m => m.MiddeskResearch), {
  loading: () => <Panel title="Extended Research"><p className="sub" role="status">Opening Middesk research…</p></Panel>,
});
const UnifiedThreadConversation = dynamic(() => import("@/components/communications/UnifiedThreadConversation").then(m => m.UnifiedThreadConversation), { loading: sectionLoading });
const AIIntakeClientConversation = dynamic(() => import("@/components/communications/AIIntakeClientCommunications").then(m => m.AIIntakeClientConversation), { loading: sectionLoading });
const AIIntakeEmailWorkspace = dynamic(() => import("@/components/communications/AIIntakeClientCommunications").then(m => m.AIIntakeEmailWorkspace), { loading: sectionLoading });
const OfferDeliveryComposer = dynamic(() => import("@/components/communications/OfferDeliveryComposer").then(m => m.OfferDeliveryComposer));
const OfferDeliveryHistory = dynamic(() => import("@/components/communications/OfferDeliveryHistory").then(m => m.OfferDeliveryHistory), { loading: sectionLoading });
const LeadNotesPanel = dynamic(() => import("@/components/broker/LeadNotesPanel").then(m => m.LeadNotesPanel), { loading: sectionLoading });
const FileInternalNotesDock = dynamic(() => import("@/components/file/FileInternalNotesPanel").then(m => m.FileInternalNotesDock), { loading: () => null });
const BucketWorkspaceOverlay = dynamic(() => import("@/components/buckets/BucketWorkspaceOverlay").then(m => m.BucketWorkspaceOverlay));
const PaymentsWorkspace = dynamic(() => import("@/components/payments/PaymentsWorkspace").then(m => m.PaymentsWorkspace), { loading: sectionLoading });
const FinancialCockpit = dynamic(() => import("@/components/file/cockpit/FinancialCockpit").then(m => m.FinancialCockpit), { loading: sectionLoading });

function OpenedWorkspace({ open, children }: { open: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(open);
  useEffect(() => { if (open) setVisited(true); }, [open]);
  // Once visited, keep editor state while closed; before that, defer its module.
  return open || visited ? children : null;
}

export function Stat({
  title,
  value,
  sub,
  tone = "neutral",
}: {
  title: string;
  value: string;
  sub: string;
  tone?: "neutral" | "accent" | "good" | "warn";
}) {
  const toneColor = tone === "accent" ? "var(--accent)" : tone === "good" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : "var(--line)";
  return (
    <div
      className="kpi ai-intake-stat"
      data-tone={tone}
      style={{ minHeight: 104, padding: "16px 18px", borderLeft: `4px solid ${toneColor}` }}
    >
      <div className="lbl">{title}</div>
      <div className="knum num" style={tone === "neutral" ? undefined : { color: toneColor }}>{value}</div>
      <div className="sub" style={{ marginTop: 4 }}>{sub}</div>
    </div>
  );
}

// `t` and `style` are still accepted (and ignored) so existing call sites keep
// compiling; the button is now the shared `.btn.sm.iconbtn`.

// `t` and `style` are still accepted (and ignored) so existing call sites keep
// compiling; the button is now the shared `.btn.sm.iconbtn`.
export function CopyIconButton({ onCopy, disabled, style }: { t?: unknown; onCopy: () => void; disabled?: boolean; style?: CSSProperties }) {
  return (
    <IconBtn
      onClick={onCopy}
      disabled={disabled}
      title="Copy"
      aria-label="Copy"
      style={style}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    </IconBtn>
  );
}

export function Spinner() {
  return (
    <span
      style={{
        width: 13,
        height: 13,
        borderRadius: 999,
        border: "2px solid currentColor",
        borderTopColor: "transparent",
        display: "inline-block",
        verticalAlign: "-2px",
        marginRight: 6,
        animation: "qc-spin 0.7s linear infinite",
      }}
    >
      <style>{"@keyframes qc-spin{to{transform:rotate(360deg)}}"}</style>
    </span>
  );
}

export function InfoBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return <Panel title={title}>{children}</Panel>;
}

/** The website box as the desk edits it: the address, or N/A when the client said they have none. */
function businessWebsiteDraft(intake: { business_website?: string | null; business_website_none?: boolean } | null | undefined): string {
  if (!intake) return "";
  return intake.business_website || (intake.business_website_none ? "N/A" : "");
}

export function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="kv">
      <span className="sub">{label}</span>
      <b style={{ overflowWrap: "anywhere" }}>{value}</b>
    </div>
  );
}

export function CompactList({ rows, empty }: { rows: Array<{ title: string; body: string }>; empty: string }) {
  if (!rows.length) return <div className="sub">{empty}</div>;
  return (
    <div className="grid g8">
      {rows.slice(0, 10).map((row, index) => (
        <div key={`${row.title}-${index}`} className="grid g4">
          <strong>{row.title}</strong>
          <span className="sub">{row.body}</span>
        </div>
      ))}
    </div>
  );
}

// The lead list is a grid of <button> rows rather than a <table>: each row has
// to stay focusable and Enter-activatable, which a <tr onClick> is not. The
// column track is bespoke, so it stays an inline value.
// minmax(0,…) on the text columns so they shrink + ellipsize instead of forcing
// horizontal overflow when the sidebar is expanded / on smaller screens (a
// fixed floor here clipped the name column).

export function PackageArtifactCard({ artifact, label, description, version, current, bucketSynced, previewRequest }: { artifact: Artifact; label: string; description: string; version: number; current: boolean; bucketSynced: boolean; previewRequest?: { key: number; artifactId: string } | null }) {
  const sha = artifactSha(artifact);
  return <article className="package-document-card">
    <div className="package-document-icon"><Icon name="docCheck" size={20} /></div>
    <div className="package-document-copy"><div><span className="lbl">{label}</span><CellChip tone={current ? "ok" : "mut"}>{current ? "Current" : "Latest saved"}</CellChip></div><strong>{artifact.title}</strong><p>{description}</p><small>v{version} · {formatDateTime(artifact.created_at)} · {bucketSynced ? "Synced to room" : "Legacy artifact"}{sha ? ` · ${sha.slice(0, 10)}…` : ""}</small></div>
    <div className="package-document-actions"><PackageDocumentActions artifact={artifact} label={label} previewRequest={previewRequest} /></div>
  </article>;
}

export function PackageVersionList({ label, artifacts, currentId, renderReferences }: { label: string; artifacts: Artifact[]; currentId?: string; renderReferences?: (artifact: Artifact) => ReactNode }) {
  return <section className="package-version-list"><header><span className="lbl">{label}</span><strong>{artifacts.length ? `${artifacts.length} version${artifacts.length === 1 ? "" : "s"}` : "Not generated"}</strong></header>{artifacts.length ? artifacts.map((artifact, index) => {
    const version = artifactVersion(artifact, artifacts.length - index);
    const current = artifact.id === currentId;
    return <div className="package-version-row" key={artifact.id}><div><CellChip tone={current && artifact.is_fresh === true ? "ok" : "mut"}>{current ? artifact.is_fresh === true ? "Current" : "Latest saved" : "History"}</CellChip><span><strong>Version {version}</strong><small>{formatDateTime(artifact.created_at)}{artifactBucketFileId(artifact) ? " · Room PDF" : " · Legacy artifact"}</small></span></div><div>{renderReferences?.(artifact)}<PackageDocumentActions artifact={artifact} label={label} /></div></div>;
  }) : <div className="empty">No PDF versions yet.</div>}</section>;
}

export function UnderwriterDigest({ artifact }: { artifact: Artifact }) {
  const body = asRecord(artifact.body_json) || {};
  const rawMetrics = body.key_metrics;
  const metrics = Array.isArray(rawMetrics)
    ? rawMetrics.map((item) => {
      const row = asRecord(item);
      return row ? { label: String(row.label || "Metric"), value: String(row.value || "—"), note: String(row.note || "") } : null;
    }).filter((item): item is { label: string; value: string; note: string } => Boolean(item))
    : Object.entries(asRecord(rawMetrics) || {}).map(([label, value]) => ({ label: label.replaceAll("_", " "), value: String(value || "—"), note: "" }));
  const risks = artifactList(artifact, "risks").slice(0, 4);
  const mitigants = artifactList(artifact, "mitigants").slice(0, 4);
  const nextAction = typeof body.next_best_action === "string" ? body.next_best_action : null;
  if (!metrics.length && !risks.length && !mitigants.length && !nextAction) return null;
  return <section className="underwriter-digest"><header><div><span className="lbl">Decision view</span><h3>Underwriter highlights</h3></div><span className="sub">The full narrative and schedules remain in the PDFs.</span></header>{metrics.length ? <div className="underwriter-metrics">{metrics.slice(0, 6).map((metric, index) => <div key={`${metric.label}:${index}`}><span>{metric.label}</span><strong>{metric.value}</strong>{metric.note ? <small>{metric.note}</small> : null}</div>)}</div> : null}<div className="underwriter-watch-grid">{mitigants.length ? <div><span className="lbl">Strengths / mitigants</span><ul>{mitigants.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}{risks.length ? <div><span className="lbl">Risks / watchpoints</span><ul>{risks.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}</div>{nextAction ? <div className="underwriter-next-action"><Icon name="arrowR" size={15} /><span><small>Next best action</small><strong>{nextAction}</strong></span></div> : null}</section>;
}

export function DriveFilePicker({
  open,
  onClose,
  selectedIds,
  onPick,
  onUnpick,
  mode = "attach",
  busy = false,
  maxSelect,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  selectedIds: string[];
  onPick: (file: DriveFile) => void;
  onUnpick: (id: string) => void;
  mode?: "attach" | "ingest";
  busy?: boolean;
  maxSelect?: number;
  onConfirm?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  // Only fetch once the picker is open; hitting /google/drive/files when the
  // operator hasn't connected Drive returns [] (best-effort), so no error state.
  const { data, isLoading, isError, refetch, isFetching } = useDriveFiles(submitted || undefined, open);
  const files = data?.files ?? [];
  const ingest = mode === "ingest";

  function fmtSize(size?: string | null): string {
    const n = size ? Number(size) : NaN;
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="md"
      title={ingest ? "Add from Google Drive" : "Attach from Google Drive"}
      bodyClass="grid g10"
      footer={
        ingest ? (
          <>
            <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
            <span className="sp" />
            <Btn variant="pri" onClick={() => onConfirm?.()} disabled={busy || selectedIds.length === 0}>
              {busy ? <><Spinner /> Importing…</> : `Import & analyze${selectedIds.length ? ` (${selectedIds.length})` : ""}`}
            </Btn>
          </>
        ) : (
          <>
            <span className="sp" />
            <Btn variant="pri" onClick={onClose}>Done{selectedIds.length ? ` (${selectedIds.length})` : ""}</Btn>
          </>
        )
      }
    >
      <Row>
        <Input
          grow
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") setSubmitted(query.trim()); }}
          placeholder="Search your Drive files by name…"
          aria-label="Search your Drive files by name"
        />
        <Btn onClick={() => setSubmitted(query.trim())}>Search</Btn>
      </Row>
      <span className="sub">
        {ingest
          ? "Only files you open or create with Qualified Commercial are visible here (Drive “file” scope). Selected files are imported into this file’s document set and analyzed by the AI. Files over 25 MB are skipped."
          : "Only files you open or create with Qualified Commercial are visible here (Drive “file” scope). Files over 8 MB, or a combined attachment set over ~18 MB, are shared via the secure bucket instead of attached."}
      </span>
      {isLoading || isFetching ? (
        <div className="row sub">
          <Spinner /> Loading Drive files…
        </div>
      ) : isError ? (
        <div className="grid g8">
          <span className="sub">Couldn’t reach Google Drive. Make sure your Google account is connected in Settings → Connections.</span>
          <div><ActionIcon icon="refresh" label={"Retry"} onClick={() => refetch()} /></div>
        </div>
      ) : files.length === 0 ? (
        <span className="sub">
          {submitted ? "No matching Drive files." : "No Drive files found. Connect Google Drive in Settings → Connections, or search by name."}
        </span>
      ) : (
        <div className="picklist">
          {files.map((f) => {
            const picked = selectedIds.includes(f.id);
            const atCap = maxSelect !== undefined && !picked && selectedIds.length >= maxSelect;
            return (
              <button
                key={f.id}
                type="button"
                className={cx("pick", picked && "on")}
                disabled={atCap}
                title={atCap ? `Up to ${maxSelect} files per import` : undefined}
                onClick={() => (picked ? onUnpick(f.id) : onPick(f))}
                style={{ textAlign: "left", opacity: atCap ? 0.5 : 1, cursor: atCap ? "not-allowed" : undefined }}
              >
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                <span className="sub">{fmtSize(f.size)}</span>
                <CellChip tone={picked ? "acc" : "mut"}>{picked ? "Added" : "Add"}</CellChip>
              </button>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}

export function ClientConversation({ adapter, clientName }: { adapter: LeadCockpitAdapter; clientName?: string | null }) {
  const [messages, setMessages] = useState<ClientThreadMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pausedUntil, setPausedUntil] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);

  const adopt = useCallback((r: ClientThreadResponse) => {
    setMessages(r.messages || []);
    setPausedUntil(r.ai_paused_until ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    adapter
      .loadClientThread()
      .then((r) => { if (alive) adopt(r); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Could not load the client conversation."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [adapter, adopt]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      adopt(await adapter.replyClientThread(text));
      setDraft("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reply failed.");
    } finally {
      setSending(false);
    }
  }

  async function resumeAI() {
    if (!adapter.resumeClientThreadAI || resuming) return;
    setResuming(true);
    setError("");
    try {
      adopt(await adapter.resumeClientThreadAI());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not hand the conversation back.");
    } finally {
      setResuming(false);
    }
  }

  // Minutes left in the takeover window, for the banner.
  const pauseMinutes = pausedUntil
    ? Math.max(0, Math.ceil((new Date(pausedUntil).getTime() - Date.now()) / 60000))
    : 0;

  return (
    <div className="grid g10" style={{ alignContent: "start" }}>
      <WarnLine>
        This is the <strong>client-facing</strong> conversation{clientName ? ` with ${clientName}` : ""}. Anything you send here is visible to the client and is attributed to you as their underwriter. Private operator and partner messages stay in the Rep channel tab.
      </WarnLine>

      {pausedUntil ? (
        <StatusLine tone="warn">
          You have the conversation. The AI is not replying to {clientName || "the client"} here, and picks
          it back up in about {pauseMinutes} {pauseMinutes === 1 ? "minute" : "minutes"} unless you send again.
          {adapter.resumeClientThreadAI ? (
            <>
              {" "}
              <Btn size="sm" onClick={resumeAI} disabled={resuming}>
                {resuming ? "Handing back…" : "Hand back to the AI now"}
              </Btn>
            </>
          ) : null}
        </StatusLine>
      ) : null}

      <div className="card">
        <div className="thr">
          {loading ? (
            <span className="thr-empty">Loading client conversation…</span>
          ) : messages.length === 0 ? (
            <span className="thr-empty">No messages in the client conversation yet.</span>
          ) : (
            messages.map((m) => {
              const isAI = m.role === "assistant";
              // sender_kind is the marker; the name check only covers rows written
              // before it existed, and a borrower named "Underwriter" would fool it.
              const isClient = !isAI && (m.sender_kind
                ? m.sender_kind === "client"
                : !(m.author_name || "").toLowerCase().startsWith("underwriter"));
              const label = isAI ? "AI" : m.author_name || (isClient ? clientName || "Client" : "You");
              return (
                <div key={m.id} className={cx("msg", isAI ? "ai" : isClient ? "client-ch" : "mine")}>
                  <div className="msg-h"><span className="msg-who">{label}</span></div>
                  <div className="msg-b">{m.content}</div>
                </div>
              );
            })
          )}

        </div>

        {error ? <StatusLine tone="bad" className="mt">{error}</StatusLine> : null}

        <div className="composer">
          <Lbl>Reply on behalf (as underwriter)</Lbl>
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter inserts a newline.
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Answer the client here. Enter to send, Shift+Enter for a new line."
            aria-label="Reply on behalf (as underwriter)"
          />
          <div className="composer-row">
            <Btn variant="pri" onClick={send} disabled={sending || !draft.trim()}>
              {sending ? <><Spinner /> Sending…</> : "Send to client"}
            </Btn>
            <span className="hint">Visible to the client · attributed to you · the AI does not reply to this</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDeleteLeadModal({
  open,
  onClose,
  expectedName,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  expectedName: string;
  onConfirm: (confirmName: string) => Promise<void>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmationName, setConfirmationName] = useState("");
  const normalizedExpectedName = expectedName.trim().split(/\s+/).join(" ").toLocaleLowerCase();
  const confirmationMatches = confirmationName.trim().split(/\s+/).join(" ").toLocaleLowerCase() === normalizedExpectedName;

  useEffect(() => {
    if (open) setConfirmationName("");
  }, [open, expectedName]);

  async function handleConfirm() {
    if (busy || !confirmationMatches) return;
    setBusy(true);
    try {
      await onConfirm(confirmationName);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not archive this AI Intake file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="md"
      title="Archive file"
      sub="Remove it from active work without deleting documents or history"
      footer={
        <>
          <Btn onClick={onClose} disabled={busy}>Cancel</Btn>
          <span className="sp" />
          <Btn variant="pri" disabled={busy || !confirmationMatches} onClick={handleConfirm}>
            {busy ? <><Spinner /> Archiving…</> : "Archive file"}
          </Btn>
        </>
      }
    >
      <div className="grid">
        <div className="warnline"><strong>{expectedName}</strong> will leave the active workspace. Uploaded documents, generated artifacts, conversations, and history remain retained and can be restored.</div>
        <Callout tone="acc" icon={<Icon name="vault" size={15} />}>
          Protected payment agreements and ACH authorization records keep their protected-until date or legal hold after this file is archived.
        </Callout>
        <Field label={`Type “${expectedName}” to confirm`} req>
          <Input
            autoFocus
            value={confirmationName}
            onChange={(event) => setConfirmationName(event.target.value)}
            autoComplete="off"
            aria-describedby="delete-confirmation-help"
            style={{ minHeight: 44 }}
          />
        </Field>
        <span id="delete-confirmation-help" className="sub">The name is verified again by the server to prevent archiving the wrong file.</span>
        <div className="kv"><span>Actor</span><b>Current signed-in operator</b></div>
        <div className="kv"><span>Execution</span><b>Immediately after confirmation</b></div>
        <div className="kv"><span>Reversible</span><b>Yes — use the Archived filter and Restore</b></div>
      </div>
    </Drawer>
  );
}

export function LeadDetailPanel({
  detail,
  loading,
  refreshing = false,
  onRequireAnalysis,
  initialNotesOpen = false,
  initialView = "workspace",
  initialActiveTab = "conversation",
  initialWorkspaceSection = "overview",
  initialFinancialAction,
  initialFinancialTab = "overview",
  initialDecisionStep = "terms",
  initialNavigationKey,
  initialPackageRequested = false,
  onFinancialNavigate,
  initialCommunicationChannel = "underwriter",
  initialEmailThreadId,
  onCommunicationNavigate,
  onEmailThreadNavigate,
  initialSubmissionStep,
  initialEvidenceTab = "requirements",
  canGovern,
  canDelete,
  onClose,
  onMinimize,
  onExport,
  onRefresh,
  onGenerateSummary,
  onGeneratePacket,
  onGeneratePackage,
  onGeneratePrequalification,
  onPreviewEmail,
  onSendEmail,
  onIngestFromDrive,
  onRerun,
  rerunning,
  reviewStanding = null,
  cockpitResponse,
  cockpitAdapter,
  onCockpitResponse,
  onDownloadZip,
  onLinkBucketIntake,
  onPostNote,
  onUpdateOutcomeStatus,
  onUpdateLanguage,
  onUpdateContact,
  onDecidePersonalUse,
  onFundingRequestSaved,
  onCancelDeletionRequest,
  onConfirmDeletion,
}: {
  detail: LeadDetail | null;
  loading: boolean;
  refreshing?: boolean;
  onRequireAnalysis?: () => void;
  initialNotesOpen?: boolean;
  initialView?: LeadDetailView;
  /** Which top-level tab opens first; the File page opens the workspace, the list the conversation. */
  initialActiveTab?: "conversation" | "workspace";
  /** Which workspace section opens first, so a rail item lands on its part of the file. */
  initialWorkspaceSection?: "overview" | "documents" | "client" | "credit" | "contracts" | "package";
  initialFinancialAction?: MarketplaceFinancialAction | null;
  initialFinancialTab?: FinancialsTab;
  initialDecisionStep?: FinancialDecisionStep;
  /** Changes only when route navigation requests a different section, not during data refresh. */
  initialNavigationKey?: string;
  initialPackageRequested?: boolean;
  onFinancialNavigate?: (tab: FinancialsTab, step?: FinancialDecisionStep) => void;
  initialCommunicationChannel?: "updates" | "underwriter" | "client" | "email" | "partner" | "internal";
  initialEmailThreadId?: string | null;
  onCommunicationNavigate?: (channel: "updates" | "underwriter" | "client" | "email" | "partner" | "internal") => void;
  onEmailThreadNavigate?: (threadId: string) => void;
  initialSubmissionStep?: number;
  initialEvidenceTab?: "requirements" | "banking";
  canGovern: boolean;
  // Delete is the desk's — super admin and underwriting — and nobody else's.
  canDelete: boolean;
  onClose: () => void;
  /** Absent when the panel is the page: there is nothing to minimise into. */
  onMinimize?: () => void;
  onExport: () => Promise<void> | void;
  onRefresh: () => Promise<void>;
  onGenerateSummary: () => Promise<void> | void;
  onGeneratePacket: () => Promise<void> | void;
  onGeneratePackage: (options?: PackageGenerationOptions) => Promise<PackageReadinessGeneration>;
  onGeneratePrequalification: () => Promise<void> | void;
  onPreviewEmail: (payload: { to_emails: string[]; cc_emails: string[]; subject?: string; body?: string; include_lender_packet?: boolean }) => Promise<VendorEmailPreview>;
  onSendEmail: (payload: VendorEmailSendPayload) => Promise<VendorEmailSendResult>;
  onIngestFromDrive: (driveFileIds: string[]) => Promise<DriveIngestResult>;
  onRerun: () => void;
  rerunning: boolean;
  /** Where the review stands when nobody pressed Re-run: it also runs by itself when the file changes. */
  reviewStanding?: ReviewStanding | null;
  cockpitResponse: IntakeResponse | null;
  cockpitAdapter: LeadCockpitAdapter | null;
  onCockpitResponse: (r: IntakeResponse) => void;
  onDownloadZip: () => Promise<void>;
  onLinkBucketIntake: () => void;
  onPostNote: (content: string, imageIds: string[]) => Promise<void>;
  onUpdateOutcomeStatus: (status: string) => Promise<void>;
  onUpdateLanguage: (language: string) => Promise<void>;
  onUpdateContact: (payload: LeadContactUpdate) => Promise<void>;
  onDecidePersonalUse?: (decision: PersonalUseDecision, note?: string) => Promise<void>;
  onFundingRequestSaved?: () => Promise<unknown> | void;
  onCancelDeletionRequest: () => Promise<void>;
  onConfirmDeletion: (confirmName: string) => Promise<void>;
}) {
  const toast = useToast();
  const fileWorkspace = useFileWorkspace();
  const { getToken } = useConsoleAuth();
  const movePipeline = useMoveOperatorPipelineFile();
  const bookingLink = useBookingLink();
  const currentUserState = useCurrentUser();
  const queryClient = useQueryClient();
  const currentUser = currentUserState.data;
  const canUnderwrite = currentUser?.role === Role.SUPER_ADMIN || currentUser?.role === Role.LOAN_EXEC;
  const communicationUnread = useIntakeCommunicationUnread(detail?.intake.id, { enabled: canUnderwrite });
  const smsUnread = communicationUnread.data?.sms ?? 0;
  const emailUnread = communicationUnread.data?.email ?? 0;
  const canViewPayments = Boolean(
    currentUser &&
      (currentUser.role === Role.SUPER_ADMIN ||
        currentUser.role === Role.LOAN_EXEC ||
        currentUser.role === Role.FIELD_REP ||
        currentUser.role === Role.BROKER),
  );
  const [activeTab, setActiveTab] = useState<"conversation" | "workspace">(initialActiveTab);
  const [workspaceSub, setWorkspaceSub] = useState<"overview" | "documents" | "client" | "credit" | "contracts" | "package">(initialWorkspaceSection);
  const [openBucketId, setOpenBucketId] = useState<string | null>(null);
  useEffect(() => setOpenBucketId(null), [detail?.intake.id, detail?.intake.bucket_id]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState("");
  const [zipBusy, setZipBusy] = useState(false);
  const [bankerModalOpen, setBankerModalOpen] = useState(false);
  const [notesPosting, setNotesPosting] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(initialNotesOpen);
  const [outcomeBusy, setOutcomeBusy] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  // Real send (via the operator's connected Gmail) — recipients, Drive picker,
  // and selected Drive files to attach.
  const [toEmails, setToEmails] = useState("");
  const [ccEmails, setCcEmails] = useState("");
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  // Attachment toggles + how the recipient reaches the secure bucket.
  const [attachPacket, setAttachPacket] = useState(true);
  const [attachSummary, setAttachSummary] = useState(false);
  const [attachZip, setAttachZip] = useState(false);
  const [bucketAccess, setBucketAccess] = useState<BucketAccessMode>("login");
  // Separate picker for ingesting Drive files INTO the bucket for AI analysis
  // (distinct from the email-attach picker above).
  const [ingestPickerOpen, setIngestPickerOpen] = useState(false);
  const [ingestFiles, setIngestFiles] = useState<DriveFile[]>([]);
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [prototypeView, setPrototypeView] = useState<LeadDetailView>(initialView);
  const [financialWorkspaceActivated, setFinancialWorkspaceActivated] = useState(false);
  const [reviewDetailsActivated, setReviewDetailsActivated] = useState(false);
  // Which Underwriting sections this viewer keeps open; the defaults open the step that needs attention.
  const uwSections = useSectionState("qc:file:underwriting-sections");
  const [productionShareOpen, setProductionShareOpen] = useState(false);
  // "Record loan terms": the term-sheet drawer lives in the Production tab; the
  // Underwriting tab and the page-action menu ask for it through this flag.
  const [productionTermSheetOpen, setProductionTermSheetOpen] = useState(false);
  // The current term sheet on the profile (dealer files only) for the
  // Underwriting strip. Recorded through the drawer, read here.
  const [dealerTermsRead, setDealerTermsRead] = useState<{ profileId: string; intakeId: string; value: ApplicationTermSheetState | null; error: boolean } | null>(null);
  const dealerTermsRequest = useRef(0);
  const [communicationChannel, setCommunicationChannel] = useState<"updates" | "underwriter" | "client" | "email" | "partner" | "internal">(initialCommunicationChannel);
  function navigateCommunication(channel: typeof communicationChannel) {
    setPrototypeView("communications");
    setCommunicationChannel(channel);
    onCommunicationNavigate?.(channel);
  }
  useEffect(() => {
    if (initialView === "communications") { setPrototypeView("communications"); setCommunicationChannel(initialCommunicationChannel); }
  }, [initialCommunicationChannel, initialView]);
  const [submissionStep, setSubmissionStep] = useState(initialSubmissionStep === 3 ? 1 : initialSubmissionStep ?? 1);
  const [evidenceTab, setEvidenceTab] = useState<"requirements" | "banking" | "files">(initialEvidenceTab);
  const [evidenceFocus, setEvidenceFocus] = useState<{ query: string; requestId: number } | null>(null);
  // "Publish to marketplace" in the action menu lands on the Financials tab's
  // capital-partners panel, which reads readiness before cutting a listing.
  const [cockpitFocus, setCockpitFocus] = useState<"marketplace" | null>(null);
  const [contextRailOpen, setContextRailOpen] = useState(false);
  const internalNotesScope = `${currentUserState.authScope ?? currentUser?.id ?? "unresolved"}:${detail?.intake.id ?? ""}`;
  const [internalNotesState, setInternalNotesState] = useState({ scope: internalNotesScope, open: false });
  const internalNotesOpen = canUnderwrite && internalNotesState.scope === internalNotesScope && internalNotesState.open;
  const setInternalNotesOpen = (open: boolean) => setInternalNotesState({ scope: internalNotesScope, open });
  useEffect(() => { setInternalNotesState({ scope: internalNotesScope, open: false }); }, [internalNotesScope, canUnderwrite]);

  const [packageTab, setPackageTab] = useState<FundingPackageTab>("summary");
  // The package workspace folds away under the Financials grid; this asks the cockpit to unfold it and bring it into view.
  const [packageRequest, setPackageRequest] = useState(0);
  const openPackageWorkspace = () => { setPackageTab("summary"); openFinancialOverview(); setPackageRequest((value) => value + 1); };
  // Coverage after the terms as the Financials tab works it out, shown beside the terms on Underwriting.
  const [coverageNotice, setCoverageNotice] = useState<(CoverageNoticeValue & { profileId: string }) | null>(null);
  const [packageError, setPackageError] = useState<string | null>(null);
  const [packagePreviewRequest, setPackagePreviewRequest] = useState<{ key: number; artifactId: string } | null>(null);
  const [generatedPackageProof, setGeneratedPackageProof] = useState<Artifact[]>([]);
  const [packagePreparation, setPackagePreparation] = useState<PackagePreparation | null>(null);
  const [artifactPreparation, setArtifactPreparation] = useState<PackagePreparation | null>(null);
  const [artifactOperation, setArtifactOperation] = useState<string | null>(null);
  const packageRequestRef = useRef(0);
  const artifactRequestRef = useRef(0);
  useEffect(() => {
    packageRequestRef.current += 1;
    artifactRequestRef.current += 1;
    setPackagePreparation(null); setArtifactPreparation(null); setArtifactOperation(null); setPackageError(null); setPackagePreviewRequest(null); setGeneratedPackageProof([]);
    setZipBusy(false); setBusy("");
  }, [detail?.intake.id]);
  const headerUploadRef = useRef<HTMLInputElement>(null);
  const initializedLeadIdRef = useRef<string | null>(null);
  const [headerUploading, setHeaderUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [profileVerification, setProfileVerification] = useState<FileOwnerRequirementState | null>(null);
  const [underwriting, setUnderwriting] = useState<ApplicationUnderwritingState | null>(null);
  // The file behind this lead. The team strip and the Updates channel hang
  // off it, so it is hoisted from the first successful resolve rather than
  // read from `underwriting`, which only fills once the Underwriting tab has
  // been visited and its state has loaded.
  const [profileId, setProfileId] = useState<string | null>(null);
  const [economicsEditorScope, setEconomicsEditorScope] = useState<string | null>(null);
  const economicsScope = `${currentUserState.authScope}:${currentUser?.role}:${detail?.intake.id}`;
  const dealerTermsForFile = dealerTermsRead && dealerTermsRead.profileId === profileId && dealerTermsRead.intakeId === detail?.intake.id ? dealerTermsRead : null;
  const termSheet = dealerTermsForFile?.value ?? null;
  const [applicationOpen, setApplicationOpen] = useState(false);
  const quidityProfileId = detail?.application_profile_id
    ?? (detail && initializedLeadIdRef.current === detail.intake.id ? profileId : null);
  const activeFundingLoanId = detail && initializedLeadIdRef.current === detail.intake.id && underwriting?.profile_id === profileId
    ? underwriting?.loan_id ?? null : null;
  const quidityScope = `${currentUserState.authScope}:${currentUser?.role}:${detail?.intake.id}:${quidityProfileId}`;
  const [quidityOpenScope, setQuidityOpenScope] = useState<string | null>(null);
  const quidityFileDetails = useRef<HTMLElement | null>(null);
  const [applicationNotice, setApplicationNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [applicationLinkBusy, setApplicationLinkBusy] = useState(false);
  const requestApplicationLink = useApplicationLink();
  const [workingFinancing, setWorkingFinancing] = useState<WorkingFinancing | null>(null);
  const [financingRefreshRevision, setFinancingRefreshRevision] = useState(0);
  const financialScope = `${currentUserState.authScope}:${currentUser?.role}:${detail?.intake.id}:${profileId}`;
  const [financialView, setFinancialView] = useState({ scope: financialScope, tab: initialFinancialTab });
  const financialTab = financialView.scope === financialScope ? financialView.tab : initialFinancialTab;
  const [requestedFinancialStep, setRequestedFinancialStep] = useState<{ scope: string; profileId: string; step: FinancialDecisionStep; sequence: number } | null>(null);
  const financialWorkspaceRef = useRef<HTMLDivElement>(null);
  const [financialFocusRequest, setFinancialFocusRequest] = useState<{ scope: string; sequence: number } | null>(null);
  const openFinancialView = (tab: FinancialsTab) => {
    setFinancialView({ scope: financialScope, tab });
    setPrototypeView("financials");
    onFinancialNavigate?.(tab);
  };
  const openFinancialOverview = () => openFinancialView("overview");
  const openFinancialDecision = (step: FinancialDecisionStep = "terms") => {
    setFinancialFocusRequest(previous => ({ scope: financialScope, sequence: (previous?.sequence ?? 0) + 1 }));
    setFinancialView({ scope: financialScope, tab: "decision" });
    if (profileId) setRequestedFinancialStep(previous => ({ scope: financialScope, profileId, step, sequence: (previous?.sequence ?? 0) + 1 }));
    setPrototypeView("financials");
    onFinancialNavigate?.("decision", step);
  };
  useEffect(() => {
    setFinancialView({ scope: financialScope, tab: initialFinancialTab });
    if (profileId && initialFinancialTab === "decision") setRequestedFinancialStep(previous => ({ scope: financialScope, profileId, step: initialDecisionStep, sequence: (previous?.sequence ?? 0) + 1 }));
  }, [financialScope, profileId, initialFinancialTab, initialDecisionStep, initialNavigationKey]);
  useEffect(() => {
    if (prototypeView !== "financials" || financialFocusRequest?.scope !== financialScope || financialTab !== "decision") return;
    const frame = requestAnimationFrame(() => financialWorkspaceRef.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [prototypeView, financialScope, financialTab, financialFocusRequest]);
  // Financials keeps the passive publication badge separate from publish controls.
  const publicationProfileId = underwriting?.profile_id === profileId ? profileId : null;
  const publication = useCpProfilePublication(publicationProfileId, canUnderwrite && prototypeView === "financials");
  const marketplacePublication = marketplacePublicationState(publication.data?.profile_id === publicationProfileId ? publication.data?.listing : null, { profileId: publicationProfileId, loading: publication.isLoading, error: publication.isError });
  const [financingTermsRequest, setFinancingTermsRequest] = useState<{ profileId: string; sequence: number } | null>(null);
  const [financingCoverageRequest, setFinancingCoverageRequest] = useState<{ profileId: string; sequence: number } | null>(null);
  const [noiReviewRequest, setNoiReviewRequest] = useState<{ profileId: string; sequence: number } | null>(null);
  const currentFinancing = workingFinancing?.profileId === profileId ? workingFinancing : null;
  const underwritingRequest = useRef(0);
  const activeIntake = useRef(detail?.intake.id);
  activeIntake.current = detail?.intake.id;
  useEffect(() => { setFinancingTermsRequest(null); setFinancingCoverageRequest(null); setNoiReviewRequest(null); }, [profileId]);
  const requestSharedTerms = () => {
    openFinancialOverview();
    if (isDealerFile) { openTermSheet(); return; }
    if (profileId) setFinancingTermsRequest((previous) => ({ profileId, sequence: previous?.profileId === profileId ? previous.sequence + 1 : 1 }));
  };
  const requestSharedCoverage = () => { openFinancialOverview(); if (profileId) setFinancingCoverageRequest((previous) => ({ profileId, sequence: previous?.profileId === profileId ? previous.sequence + 1 : 1 })); };
  const communicationProfileId = underwriting?.profile_id ?? profileId;
  const [programReadiness, setProgramReadiness] = useState<ApplicationProgramReadiness | null>(null);
  const [underwritingDraft, setUnderwritingDraft] = useState<UnderwritingDraft>(() => emptyUnderwritingDraft());
  const [underwritingLoading, setUnderwritingLoading] = useState(false);
  const [underwritingSaving, setUnderwritingSaving] = useState(false);
  const underwritingSavingRef = useRef(false);
  const [fileRevision, setFileRevision] = useState(0);
  const [underwritingError, setUnderwritingError] = useState<string | null>(null);
  const [pendingApprovalPatch, setPendingApprovalPatch] = useState<ApplicationUnderwritingPatch | null>(null);
  const [approvalDraft, setApprovalDraft] = useState<PipelineApprovalDraft>(() => pipelineApprovalDraft());
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [merchantOfferStatus, setMerchantOfferStatus] = useState<string | null>(null);
  const [merchantOfferSelection, setMerchantOfferSelection] = useState<OfferSelection | null>(null);
  const [applicationTermSelection, setApplicationTermSelection] = useState<OfferSelection | null>(null);
  const [selectedOfferKeys, setSelectedOfferKeys] = useState<string[]>([]);
  const [offerComposerOpen, setOfferComposerOpen] = useState(false);
  const [offerDeliveryReceipt, setOfferDeliveryReceipt] = useState<OfferDeliveryReceipt | null>(null);
  const [sendReviewOpen, setSendReviewOpen] = useState(false);
  const [notificationRoutingOpen, setNotificationRoutingOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestSaving, setRequestSaving] = useState(false);
  const [requestResult, setRequestResult] = useState<RoomRequestResult | null>(null);
  const invitationProfileId = detail?.application_profile_id
    ?? (detail && initializedLeadIdRef.current === detail.intake.id ? profileId : null);
  const invitationRead = useRoomInvitationStatus({
    profileId: invitationProfileId, enabled: canUnderwrite,
    authScope: currentUserState.authScope ?? null, authReady: currentUserState.authReady === true,
  });
  const invitationStatus = invitationRead.data;
  const invitationScope = canUnderwrite && currentUserState.authReady && currentUserState.authScope && invitationProfileId && detail
    ? `${currentUserState.authScope}:${invitationProfileId}:${detail.intake.id}` : null;
  const invitationActiveScope = useRef(invitationScope); invitationActiveScope.current = invitationScope;
  const invitationCurrentStatus = useRef(invitationStatus); invitationCurrentStatus.current = invitationStatus;
  const [invitationDialogScope, setInvitationDialogScope] = useState<string | null>(null);
  const resendInvitationOpen = invitationScope !== null && invitationDialogScope === invitationScope;
  const [invitationSavingScope, setInvitationSavingScope] = useState<string | null>(null);
  const invitationSend = useRef<{ scope: string; sequence: number } | null>(null);
  const invitationSequence = useRef(0);
  const resendInvitationSaving = invitationScope !== null && invitationSavingScope === invitationScope;
  const [invitationReceipt, setInvitationReceipt] = useState<{ scope: string; result: RoomRequestResult } | null>(null);
  const resendInvitationResult = invitationReceipt?.scope === invitationScope ? invitationReceipt.result : null;
  const [invitationError, setInvitationError] = useState<{ scope: string; message: string } | null>(null);
  const resendInvitationError = invitationError?.scope === invitationScope ? invitationError.message : null;
  const setResendInvitationOpen = (open: boolean) => setInvitationDialogScope(open ? invitationScope : null);
  const openResendInvitation = () => {
    setInvitationReceipt(null); setInvitationError(null);
    setResendInvitationOpen(true);
  };
  useEffect(() => {
    invitationActiveScope.current = invitationScope;
    invitationSend.current = null; setInvitationSavingScope(null);
    setInvitationDialogScope(null); setInvitationReceipt(null); setInvitationError(null);
    return () => {
      if (invitationActiveScope.current === invitationScope) invitationActiveScope.current = null;
      if (invitationSend.current?.scope === invitationScope) invitationSend.current = null;
    };
  }, [invitationScope]);
  const [rotatePinOpen, setRotatePinOpen] = useState(false);
  const [rotatePinSaving, setRotatePinSaving] = useState(false);
  const [rotatePinDone, setRotatePinDone] = useState(false);
  const [rotatePin, setRotatePin] = useState("");
  const [rotatePinConfirm, setRotatePinConfirm] = useState("");
  const [requestDraft, setRequestDraft] = useState({
    name: "",
    category: "Business documents",
    description: "",
    allow_multiple_files: false,
    recipient_email: "",
    recipient_phone: "",
    email_room_link: true,
    sms_reminder: false,
  });
  const [contactEditOpen, setContactEditOpen] = useState(false);
  // Text or email the client without leaving the page: the Contact card opens the
  // same conversation and email workspace the Communications tab shows, in a popup.
  const [contactPopup, setContactPopup] = useState<"text" | "email" | null>(null);
  const [contactSaving, setContactSaving] = useState(false);
  const contactOriginal = useRef<LeadDetail["intake"] | null>(null);
  const [contactDraft, setContactDraft] = useState({
    ...businessContactDraft({}),
    full_name: "",
    business_name: "",
    email: "",
    phone: "",
    loan_purpose: "",
    estimated_credit_score: "",
    referral_source: "",
    years_in_business: "",
    business_website: "",
    business_description: "",
    target_property_address: "",
  });
  const needsUnderwriting = prototypeView === "underwriting" || prototypeView === "financials" || prototypeView === "reviewer" || prototypeView === "production" || productionTermSheetOpen || offerComposerOpen;
  const needsProgramReadiness = prototypeView === "financials" || prototypeView === "reviewer" || prototypeView === "production" || prototypeView === "communications";
  const needsSavedTerms = needsUnderwriting || contactPopup !== null;
  useEffect(() => { if (needsUnderwriting) setFinancialWorkspaceActivated(true); }, [needsUnderwriting]);
  const merchantApplication = merchantApplicationDetails(detail?.intake.intake_state);
  const mcaReview = mcaRefinanceReviewState(detail);
  const mcaAutoReviewBlocked = Boolean(mcaReview && mcaReview.mode !== "automated_review");
  const result = detail ? preferredIntakeReviewResult(detail) : null;
  const forecastEarnings = underwriting ? expectedDealEarnings(underwriting) : null;
  const economicsSource = underwriting?.profile_id === profileId && (underwriting?.projected_fee_economics || underwriting?.fee_economics) ? underwriting : detail?.intake;
  const economicsRow: FileEconomicsRow | null = detail ? { source_kind: "intake", source_id: detail.intake.id, intake_id: detail.intake.id, profile_id: profileId ?? detail.application_profile_id ?? detail.intake.profile_id, label: detail.intake.business_name || detail.intake.full_name, fee_economics: economicsSource?.fee_economics, projected_fee_economics: economicsSource?.projected_fee_economics, closing_milestone: economicsSource?.closing_milestone, loan_id: underwriting?.profile_id === profileId ? underwriting?.loan_id : null } : null;
  const projectedEconomics = projectedFeeEconomics(economicsRow ?? {});
  const dealEconomicsVertical = programVerticalForVariant(detail?.intake.variant);
  const evidence = asRecord(result?.document_evidence_map);
  const missing = arrayOfRecords(result?.missing_or_incomplete_items);
  const canonicalMissingDocuments = useMemo(
    () => leadCockpitOutstandingDocuments(
      detail?.requested_documents ?? [],
      detail?.files ?? [],
      programReadiness,
    ),
    [detail?.files, detail?.requested_documents, programReadiness],
  );
  const reviewMissingItems = useMemo(() => {
    const snapshotRows = compactMissingItems(missing);
    if (!programReadiness) return snapshotRows;
    const canonicalRows = canonicalMissingDocuments.map((document) => ({
      title: document.name,
      detail: document.description || "Required evidence is still outstanding.",
      priority: "high",
      query: [document.category, document.name].filter(Boolean).join(" "),
    }));
    return compactMissingItems([
      ...canonicalRows,
      ...leadCockpitNonDocumentMissingRows(snapshotRows, programReadiness),
    ]);
  }, [canonicalMissingDocuments, missing, programReadiness]);
  const strengths = arrayOfStrings(result?.strengths);
  const risks = arrayOfStrings(result?.risks);

  const packageSourceRevision = JSON.stringify(detail?.artifacts?.map(row => [row.id, row.updated_at, row.status]));
  const savedPackage = usePackageArtifacts(detail?.intake.id, canUnderwrite && (needsUnderwriting || workspaceSub === "package"), packageSourceRevision);
  const artifacts = useMemo(() => sortedPackageArtifacts(savedPackage.denied ? [] : savedPackage.snapshot ? mergeSavedPackageArtifacts(detail?.artifacts ?? [], savedPackage.snapshot.artifacts) : detail?.artifacts ?? []), [savedPackage.denied, savedPackage.snapshot, detail?.artifacts]);
  const selectedPackage = selectPackageArtifacts(artifacts, savedPackage.snapshot?.latest_package);
  const summaryHistory = artifacts.filter((artifact) => artifact.artifact_type === "executive_summary");
  const packetHistory = artifacts.filter((artifact) => artifact.artifact_type === "lender_packet");
  const summary = selectedPackage.summary;
  const presentationHistory = artifacts.filter((artifact) => artifact.artifact_type === "investor_presentation");
  const presentation = selectedPackage.presentation;
  const investorReportFormat = asRecord(presentation?.body_json?.investor_report_format);
  const condensedInvestorReport = investorReportFormat?.max_pages === 5 && Number(investorReportFormat.page_count) > 0 && Number(investorReportFormat.page_count) <= 5;
  const packet = selectedPackage.packet;
  const selectedPackageRows = [summary, presentation, packet].filter((row): row is Artifact => Boolean(row));
  const packageInSync = !savedPackage.error && packageVerificationMatches(selectedPackageRows, [...(detail?.artifacts ?? []), ...generatedPackageProof], savedPackage.snapshot?.refresh);
  const packageNeedsRefresh = Boolean(summary && packet && artifacts.some(row => row.generation_id === summary.generation_id && row.is_fresh === false));
  const evidenceFiles = detail?.files.filter(isSourceEvidenceFile) ?? [];
  const evidenceFileCount = evidenceFiles.length;
  const prequalification = artifacts.find((artifact) => artifact.artifact_type === "prequalification");
  const isRealEstate = detail?.intake.variant === "real_estate_dscr_v1";
  // The application is a requirement like any other: a real-estate file has it, and so does any file whose checklist asks for it.
  const hasApplication = isRealEstate || Boolean(programReadiness?.requirements?.some((item) => item.requirement_key === "signed_re_application"));

  // One click from the file: the application's own link on the clipboard, ready to paste into a text or an email.
  async function copyApplicationLink() {
    if (!profileId || applicationLinkBusy) return;
    setApplicationLinkBusy(true);
    try {
      const result = await requestApplicationLink(profileId);
      setApplicationNotice({ tone: result.copied ? "ok" : "bad", text: applicationLinkWords(result) });
    } catch (reason) {
      setApplicationNotice({ tone: "bad", text: reason instanceof Error ? reason.message : "The application link could not be made." });
    } finally {
      setApplicationLinkBusy(false);
    }
  }
  // "dealer_gatekeeper_v1" is the dealer marker, and the only one the backend
  // gates on. A second legacy value here would have let a package be sent to a
  // client the signing gate then refused to show, so there is exactly one.
  const isDealerFile = detail?.intake.variant === "dealer_gatekeeper_v1";

  async function refreshFullPackage(openPreview = true, options?: PackageGenerationOptions) {
    const requestId = ++packageRequestRef.current;
    setBusy("package-all");
    setPackageError(null);
    setPackagePreparation({ state: "loading", title: "Preparing investor package", description: "Creating the presentation, executive summary and lender package. The current versions remain available while this runs.", steps: [{ label: "Create and save PDFs", status: "active" }, { label: "Open preview", status: "pending" }] });
    try {
      const generated = await onGeneratePackage(options);
      if (requestId !== packageRequestRef.current) return;
      setGeneratedPackageProof([generated.executive_summary, generated.lender_packet, ...(generated.investor_presentation ? [generated.investor_presentation] : [])]);
      setPackageTab("summary");
      await savedPackage.check();
      if (requestId !== packageRequestRef.current) return;
      const previewArtifact = generated.investor_presentation ?? generated.lender_packet;
      if (openPreview) setPackagePreviewRequest({ key: requestId, artifactId: previewArtifact.id });
      setPackagePreparation({ state: "complete", title: "Investor package ready", description: "The versioned PDFs are saved. Review the in-app preview or open a supporting document below.", steps: [{ label: "Create and save PDFs", status: "complete" }] });
      toast.show(generated.superseded_bucket_file_ids.length
        ? "Package refreshed. The previous room PDFs were superseded."
        : "Investor presentation, executive summary and lender package are ready in the room.");
    } catch (reason) {
      if (requestId !== packageRequestRef.current) return;
      const message = apiErrorMessage(reason, "The investor package could not be generated.");
      setPackageError(message);
      setPackagePreparation({ state: "error", title: "Package preparation needs attention", description: `${message} Your prior package remains available. Retry generation after correcting the issue.`, steps: [{ label: "Create and save PDFs", status: "pending" }, { label: "Open preview", status: "pending" }] });
      toast.show(message);
    } finally {
      if (requestId === packageRequestRef.current) setBusy("");
    }
  }

  async function prepareArtifact(key: string, title: string, description: string, done: string, action: () => Promise<void> | void) {
    const requestId = ++artifactRequestRef.current;
    setBusy(key);
    setArtifactOperation(key);
    setArtifactPreparation({ state: "loading", title, description });
    try {
      await action();
      if (requestId !== artifactRequestRef.current) return;
      setArtifactPreparation({ state: "complete", title: done, description: key === "export" ? "The prepared PDF was sent to your browser’s downloads." : "The prepared document is available in this file." });
      toast.show(done);
    } catch (reason) {
      if (requestId !== artifactRequestRef.current) return;
      const message = apiErrorMessage(reason, "The document could not be prepared. Retry the action to try again.");
      setArtifactPreparation({ state: "error", title: "Document preparation needs attention", description: message });
      toast.show(message);
    } finally {
      if (requestId === artifactRequestRef.current) setBusy("");
    }
  }

  const clientTermsQuery = useClientTermsSummary(profileId, !isDealerFile && canUnderwrite && needsSavedTerms);
  const clientTermsOnFile = clientTermsQuery.data ?? null;
  const clientTermsSelection = useMemo<OfferSelection | null>(() => {
    const t = clientTermsOnFile;
    if (!t?.term_sheet_id || !t.version) return null;
    return {
      key: `application_term_sheet:${t.term_sheet_id}:${t.version}`,
      ref: { kind: "application_term_sheet", term_sheet_id: t.term_sheet_id, expected_version: t.version },
      label: "Financing terms",
      description: `${formatMoney(t.amount ?? 0)} at ${t.apr_pct == null ? "—" : `${t.apr_pct}% APR`} for ${t.term_months || "—"} months · version ${t.version}`,
      fileName: `financing-terms-v${t.version}.pdf`,
    };
  }, [clientTermsOnFile]);
  const termsOnFile = useMemo<TermsOnFile | null>(() => {
    if (isDealerFile) {
      const current = termSheet?.current;
      if (!current || current.status !== "current") return null;
      return {
        kind: "production_term_sheet", id: current.id, version: current.version, status: "recorded", label: `Term sheet v${current.version} · ${current.funding_party_name || current.funding_party_kind}`,
        amount: current.approved_amount ?? null, ratePct: current.rate_pct ?? null, termMonths: current.term_months ?? null,
        structureLabel: productionTermLabel(current.repayment_structure ?? current.extra?.repayment_structure, PRODUCTION_REPAYMENT_LABELS, "Repayment not recorded"),
        interestOnlyMonths: Number(current.extra?.interest_only_months ?? 0) || 0,
        paymentMonthly: current.monthly_equivalent_payment ?? current.extra?.monthly_equivalent_payment ?? current.monthly_debt_service ?? null,
        coverageAfter: null, recordedAt: current.entered_at ?? null, sentToClient: false,
      };
    }
    const t = clientTermsOnFile;
    if (!t?.term_sheet_id || !t.version) return null;
    return {
      kind: "application_term_sheet", id: t.term_sheet_id, version: t.version, status: t.status, label: `Client terms v${t.version}${t.loan_type_label ? ` · ${t.loan_type_label}` : ""}`,
      amount: t.amount, ratePct: t.apr_pct, termMonths: t.term_months, structureLabel: t.calculation?.structure_label ?? null, interestOnlyMonths: t.interest_only_months ?? 0,
      paymentMonthly: t.calculation?.periodic_payment != null && t.repayment_frequency === "monthly" ? t.calculation.periodic_payment : null,
      paymentAmount: t.calculation?.periodic_payment ?? null,
      paymentLabel: t.repayment_frequency === "custom" ? `Payment · ${t.custom_repayment_label || "custom cadence"}` : `Payment · ${t.repayment_frequency}`,
      coverageAfter: t.calculation?.dscr_after ?? null, recordedAt: t.updated_at ?? null, sentToClient: t.status === "issued",
    };
  }, [isDealerFile, termSheet, clientTermsOnFile]);
  const closingFromTerms = Boolean(termsOnFile || underwriting?.accepted_terms_ref);
  const productionTermSelection = useMemo<OfferSelection | null>(() => {
    const current = termSheet?.current;
    if (!current || current.status !== "current") return null;
    const repayment = current.repayment_structure ?? current.extra?.repayment_structure;
    const cadence = current.payment_frequency ?? current.extra?.payment_frequency;
    const repaymentLabel = productionTermLabel(repayment, PRODUCTION_REPAYMENT_LABELS, "Repayment not recorded");
    const cadenceLabel = productionTermLabel(cadence, PRODUCTION_CADENCE_LABELS, "Monthly");
    return {
      key: `production_term_sheet:${current.id}:${current.version}`,
      ref: { kind: "production_term_sheet", term_sheet_id: current.id, expected_version: current.version },
      label: "Loan terms",
      description: `${current.facility_type} · ${formatMoney(current.approved_amount)} · ${repaymentLabel} · ${cadenceLabel} · version ${current.version}`,
      fileName: `loan-terms-v${current.version}.pdf`,
    };
  }, [termSheet]);

  const availableOfferSelections = useMemo(
    () => [productionTermSelection, applicationTermSelection ?? clientTermsSelection, merchantOfferSelection].filter((item): item is OfferSelection => Boolean(item)),
    [applicationTermSelection, clientTermsSelection, merchantOfferSelection, productionTermSelection],
  );
  const selectedOfferSelections = useMemo(
    () => availableOfferSelections.filter((item) => selectedOfferKeys.includes(item.key)),
    [availableOfferSelections, selectedOfferKeys],
  );

  const handleMerchantOfferReady = useCallback((next: OfferSelection | null) => {
    setMerchantOfferSelection((current) => {
      if (!current && !next) return current;
      if (current && next && current.key === next.key && current.description === next.description) return current;
      return next;
    });
  }, []);

  const handleApplicationTermReady = useCallback((next: OfferSelection | null) => {
    setApplicationTermSelection((current) => {
      if (!current && !next) return current;
      if (current && next && current.key === next.key && current.description === next.description) return current;
      return next;
    });
  }, []);

  useEffect(() => {
    if (isDealerFile) setApplicationTermSelection(null);
  }, [isDealerFile, profileId]);

  useEffect(() => {
    const available = new Set(availableOfferSelections.map((item) => item.key));
    setSelectedOfferKeys((current) => {
      const next = current.filter((key) => available.has(key));
      return next.length === current.length && next.every((key, index) => key === current[index]) ? current : next;
    });
  }, [availableOfferSelections]);

  const setOfferSelected = useCallback((selection: OfferSelection | null, selected: boolean) => {
    if (!selection) return;
    setSelectedOfferKeys((current) => selected
      ? current.includes(selection.key) ? current : [...current, selection.key]
      : current.filter((key) => key !== selection.key));
    setOfferDeliveryReceipt(null);
  }, []);

  const openOfferComposer = useCallback((selection?: OfferSelection | null) => {
    if (selection) {
      setSelectedOfferKeys((current) => current.includes(selection.key) ? current : [...current, selection.key]);
    }
    setOfferDeliveryReceipt(null);
    setOfferComposerOpen(true);
  }, []);

  const openCurrentOffersComposer = useCallback(() => {
    setSelectedOfferKeys(availableOfferSelections.map((item) => item.key));
    setOfferDeliveryReceipt(null);
    setOfferComposerOpen(true);
  }, [availableOfferSelections]);

  // The term sheet is keyed on the profile and exists only on dealer files; a
  // 404 (not a dealer file / no package visibility) simply means "none".
  const loadTermSheet = useCallback(async (profileId: string | null | undefined, authToken?: string | null) => {
    const intakeId = detail?.intake.id;
    const request = ++dealerTermsRequest.current;
    if (!profileId || !intakeId || !isDealerFile || !canUnderwrite) {
      setDealerTermsRead(null);
      return;
    }
    try {
      const token = authToken ?? (await getToken());
      const next = await api<ApplicationTermSheetState>(`/production-packages/term-sheets/${profileId}`, { authToken: token ?? undefined });
      if (activeIntake.current === intakeId && request === dealerTermsRequest.current) setDealerTermsRead({ profileId, intakeId, value: next, error: false });
    } catch (error) {
      if (activeIntake.current === intakeId && request === dealerTermsRequest.current) setDealerTermsRead({ profileId, intakeId, value: null, error: !(error instanceof ApiError && error.status === 404) });
    }
  }, [canUnderwrite, detail?.intake.id, getToken, isDealerFile]);

  const loadUnderwritingState = useCallback(async () => {
    const intakeId = detail?.intake.id;
    const requestId = ++underwritingRequest.current;
    const current = () => requestId === underwritingRequest.current && activeIntake.current === intakeId;
    const knownProfileId = detail?.application_profile_id;
    setProfileId(knownProfileId ?? null);
    if (!intakeId || !canUnderwrite) {
      setUnderwriting(null);
      setUnderwritingDraft(emptyUnderwritingDraft());
      return;
    }
    setUnderwritingLoading(true);
    setUnderwritingError(null);
    try {
      const authToken = await getToken();
      const profile = knownProfileId ? { id: knownProfileId } : await api<ApplicationProfile>("/application-profiles/resolve", {
        method: "POST",
        authToken: authToken ?? undefined,
        body: JSON.stringify({ source_kind: "intake", source_id: intakeId }),
      });
      // This runs on file open for every operator (the resolve endpoint is
      // theirs), so the strip shows on the workspace view without a trip
      // through Underwriting — and it is set before the underwriting read, so
      // a failure there does not hide the team.
      if (!current()) return;
      setProfileId(profile.id);
      // The factual detail DTO has no lifecycle status. Load the lightweight
      // canonical state for its header even while financial workspaces stay lazy.
      // EvidenceWorkspace owns its own readiness read. Other views load theirs
      // independently; a slow checklist must not withhold lifecycle controls.
      if (needsProgramReadiness) void api<ApplicationProgramReadiness>(`/application-profiles/${profile.id}/program-readiness`, { authToken: authToken ?? undefined })
        .then((readiness) => { if (current()) setProgramReadiness(readiness); })
        .catch((reason) => { if (current()) setUnderwritingError(apiErrorMessage(reason, "Evidence readiness could not be loaded.")); });
      if (needsUnderwriting && isDealerFile) void loadTermSheet(profile.id, authToken);
      const state = await api<ApplicationUnderwritingState>(`/application-profiles/${profile.id}/underwriting?include_financing=false`, { authToken: authToken ?? undefined });
      if (!current()) return;
      setUnderwriting(state);
      setUnderwritingDraft(underwritingDraftFromState(state));
    } catch (reason) {
      if (current()) setUnderwritingError(apiErrorMessage(reason, "Underwriting state could not be loaded."));
    } finally {
      if (current()) setUnderwritingLoading(false);
    }
  }, [canUnderwrite, detail?.application_profile_id, detail?.intake.id, getToken, isDealerFile, loadTermSheet, needsProgramReadiness, needsUnderwriting]);

  const refreshProgramReadiness = useCallback(async () => {
    if (!canUnderwrite) return;
    if (!profileId) {
      await loadUnderwritingState();
      return;
    }
    try {
      const authToken = await getToken();
      setProgramReadiness(await api<ApplicationProgramReadiness>(`/application-profiles/${profileId}/program-readiness`, {
        authToken: authToken ?? undefined,
      }));
    } catch (reason) {
      setUnderwritingError(apiErrorMessage(reason, "Evidence readiness could not be refreshed."));
    }
  }, [canUnderwrite, getToken, loadUnderwritingState, profileId]);

  const refreshUnderwritingInPlace = useCallback(async (syncClientResponse = false, resolvedProfileId?: string | null) => {
    const activeProfileId = resolvedProfileId ?? underwriting?.profile_id ?? profileId;
    if (!activeProfileId || !canUnderwrite) return;
    try {
      const authToken = await getToken();
      const state = await api<ApplicationUnderwritingState>(`/application-profiles/${activeProfileId}/underwriting?include_financing=false`, {
        authToken: authToken ?? undefined,
      });
      setUnderwriting(state);
      // Financing changes refresh figures without unmounting open editors or
      // overwriting pending reviewer fields. Only an actual client response
      // replaces the accepted-amount draft.
      setUnderwritingDraft((current) => ({
        ...current,
        underwriting_status: state.underwriting_status,
        ...(syncClientResponse ? { accepted_amount: state.accepted_amount == null ? "" : String(state.accepted_amount) } : {}),
      }));
    } catch (reason) {
      setUnderwritingError(apiErrorMessage(reason, "Underwriting state could not be refreshed."));
    }
  }, [canUnderwrite, getToken, profileId, underwriting?.profile_id]);

  const handleCockpitResponse = useCallback((response: IntakeResponse) => {
    onCockpitResponse(response);
    // Uploads and accepted/overridden evidence can change readiness without
    // changing the selected intake id, so its initial-load effect will not run.
    void refreshProgramReadiness();
  }, [onCockpitResponse, refreshProgramReadiness]);

  function openTermSheet() {
    setProductionTermSheetOpen(true);
  }

  function closeTermSheet() {
    setProductionTermSheetOpen(false);
    void loadTermSheet(underwriting?.profile_id);
  }

  async function saveUnderwritingPatch(patch: ApplicationUnderwritingPatch): Promise<boolean> {
    if (!detail || !canUnderwrite || underwritingSavingRef.current) return false;
    underwritingSavingRef.current = true;
    setUnderwritingSaving(true);
    setUnderwritingError(null);
    let currentState = underwriting;
    let lifecycleSaved = false;
    let activeProfileId = underwriting?.profile_id ?? profileId;
    try {
      const authToken = await getToken();
      if (!activeProfileId) {
        const profile = await api<ApplicationProfile>("/application-profiles/resolve", {
          method: "POST",
          authToken: authToken ?? undefined,
          body: JSON.stringify({ source_kind: "intake", source_id: detail.intake.id }),
        });
        activeProfileId = profile.id;
        setProfileId(profile.id);
      }
      // Terms and other operators can advance the file while this panel is
      // open. Compare this command against a fresh read, not its initial load.
      if (patch.underwriting_status) {
        currentState = await api<ApplicationUnderwritingState>(`/application-profiles/${activeProfileId}/underwriting?include_financing=false`, {
          authToken: authToken ?? undefined,
        });
        setUnderwriting(currentState);
      }
      const statusChanged = Boolean(patch.underwriting_status && patch.underwriting_status !== currentState?.underwriting_status);
      const isApprovalMove = statusChanged && patch.underwriting_status === "approved";
      const remainingPatch = { ...patch };
      // Lifecycle writes always use pipeline-move, including its race check.
      delete remainingPatch.underwriting_status;
      if (isApprovalMove) {
        // Approval details belong to the lifecycle transaction below. Keep
        // unrelated reviewer fields (for example, policy target DSCR) out of
        // that contract, but save them before moving so a later write cannot
        // make a successful approval look failed in the UI.
        delete remainingPatch.approved_amount;
        delete remainingPatch.approved_dscr;
        delete remainingPatch.reviewer_notes;
        if (Object.keys(remainingPatch).length) {
          await api<ApplicationUnderwritingState>(`/application-profiles/${activeProfileId}/underwriting`, {
            method: "PATCH",
            authToken: authToken ?? undefined,
            body: JSON.stringify(remainingPatch),
          });
        }
      }
      if (statusChanged) {
        const moveBody: PipelineMoveRequest = {
          target_status: patch.underwriting_status!,
          expected_status: currentState!.underwriting_status,
          note: patch.reviewer_notes || undefined,
        };
        if (patch.underwriting_status === "approved") {
          moveBody.approved_amount = patch.approved_amount ?? null;
          moveBody.approved_dscr = patch.approved_dscr ?? null;
          moveBody.note = patch.reviewer_notes ?? null;
        }
        const moved = await movePipeline.mutateAsync({
          sourceKind: "intake",
          sourceId: detail.intake.id,
          body: moveBody,
        });
        lifecycleSaved = true;
        setUnderwriting((current) => current ? { ...current, underwriting_status: moved.underwriting_status, loan_id: moved.loan_id } : current);
        setUnderwritingDraft((current) => ({ ...current, underwriting_status: moved.underwriting_status }));
      }
      const updated = !isApprovalMove && Object.keys(remainingPatch).length
        ? await api<ApplicationUnderwritingState>(`/application-profiles/${activeProfileId}/underwriting`, {
            method: "PATCH",
            authToken: authToken ?? undefined,
            body: JSON.stringify(remainingPatch),
          })
        : await api<ApplicationUnderwritingState>(`/application-profiles/${activeProfileId}/underwriting?include_financing=false`, {
            authToken: authToken ?? undefined,
          });
      setUnderwriting(updated);
      setUnderwritingDraft(underwritingDraftFromState(updated));
      setFileRevision((current) => current + 1);
      await Promise.all([
        onRefresh(),
        ...(needsProgramReadiness || programReadiness !== null ? [refreshProgramReadiness()] : []),
      ]);
      toast.show(statusChanged ? "Pipeline status updated." : "Underwriting fields saved.");
      return true;
    } catch (reason) {
      if ((reason instanceof ApiError && reason.status === 409) || lifecycleSaved) {
        // Refresh the local control as well as the query cache. Keep unrelated
        // draft fields so a concurrent change does not erase the operator's work.
        await Promise.all([refreshUnderwritingInPlace(false, activeProfileId), onRefresh()]);
        setFileRevision((current) => current + 1);
      } else if (currentState) {
        const restoredStatus = currentState.underwriting_status;
        setUnderwritingDraft((current) => ({ ...current, underwriting_status: restoredStatus }));
      }
      const message = lifecycleSaved
        ? `Pipeline status updated, but the remaining file changes could not be refreshed. ${apiErrorMessage(reason, "Try refreshing the file.")}`
        : apiErrorMessage(reason, "Underwriting could not be saved.");
      setUnderwritingError(message);
      toast.show(message);
      return false;
    } finally {
      underwritingSavingRef.current = false;
      setUnderwritingSaving(false);
    }
  }

  function saveUnderwritingDraft() {
    const patch: ApplicationUnderwritingPatch = {
      underwriting_status: underwritingDraft.underwriting_status,
      target_dscr: numberOrNull(underwritingDraft.target_dscr),
      reviewer_notes: underwritingDraft.reviewer_notes.trim() || null,
    };
    const fundedAmount = numberOrNull(underwritingDraft.funded_amount);
    if (!closingFromTerms && fundedAmount !== (underwriting?.funded_amount ?? null)) patch.funded_amount = fundedAmount;
    if (patch.underwriting_status === "approved" && underwriting?.underwriting_status !== "approved") {
      openApproval(patch);
      return;
    }
    void saveUnderwritingPatch(patch);
  }

  function changeUnderwritingStatus(statusValue: UnderwritingLifecycleStatus) {
    if (underwritingSavingRef.current) return;
    // A status command must not save unrelated draft fields. The header is
    // available before lazy underwriting reads and economics have their own save.
    if (statusValue === "approved" && underwriting?.underwriting_status !== "approved") {
      openApproval({ underwriting_status: statusValue });
      return;
    }
    setUnderwritingDraft((current) => ({ ...current, underwriting_status: statusValue }));
    void saveUnderwritingPatch({ underwriting_status: statusValue });
  }

  function openApproval(patch: ApplicationUnderwritingPatch) {
    setUnderwritingError(null);
    setApprovalError(null);
    setApprovalDraft(pipelineApprovalDraft({
      approvedAmount: underwriting?.approved_amount ?? termSheet?.current?.approved_amount ?? underwriting?.term_sheet_amount,
      approvedDscr: underwriting?.approved_dscr,
      note: patch.reviewer_notes ?? "",
    }));
    setPendingApprovalPatch(patch);
  }

  function cancelApproval() {
    if (underwritingSaving) return;
    setPendingApprovalPatch(null);
    setApprovalError(null);
    setUnderwritingError(null);
    setUnderwritingDraft((current) => ({
      ...current,
      underwriting_status: underwriting?.underwriting_status ?? "collecting_docs",
    }));
  }

  async function confirmApproval() {
    if (!pendingApprovalPatch) return;
    const approval = validatePipelineApprovalDraft(approvalDraft);
    if (!approval.value) {
      setApprovalError(approval.error);
      return;
    }
    setApprovalError(null);
    const saved = await saveUnderwritingPatch({
      ...pendingApprovalPatch,
      underwriting_status: "approved",
      approved_amount: approval.value.approved_amount,
      approved_dscr: approval.value.approved_dscr,
      reviewer_notes: approval.value.note,
    });
    if (!saved) return;
    setPendingApprovalPatch(null);
    setApprovalDraft(pipelineApprovalDraft());
  }

  useEffect(() => {
    void loadUnderwritingState();
    return () => { underwritingRequest.current += 1; };
  }, [loadUnderwritingState]);

  useEffect(() => {
    if (prototypeView === "reviewer" || prototypeView === "production") onRequireAnalysis?.();
  }, [onRequireAnalysis, prototypeView]);

  useEffect(() => {
    const refreshAfterReview = (event: Event) => {
      const completedIntakeId = (event as CustomEvent<{ intakeId?: string }>).detail?.intakeId;
      if (completedIntakeId !== detail?.intake.id) return;
      void refreshProgramReadiness();
    };
    window.addEventListener("qc-ai-review-completed", refreshAfterReview);
    return () => window.removeEventListener("qc-ai-review-completed", refreshAfterReview);
  }, [detail?.intake.id, refreshProgramReadiness]);

  useEffect(() => {
    if (!detail) {
      initializedLeadIdRef.current = null;
      return;
    }
    if (initializedLeadIdRef.current === detail.intake.id) return;
    initializedLeadIdRef.current = detail.intake.id;
    const rows = detail.artifacts ?? [];
    if (merchantApplicationDetails(detail.intake.intake_state)) setSubmissionStep(initialSubmissionStep === 2 ? 2 : 1);
    else if (initialSubmissionStep) setSubmissionStep(initialSubmissionStep === 3 ? 1 : initialSubmissionStep);
    else if (rows.some((item) => item.artifact_type === "lender_packet")) setSubmissionStep(4);
    else if (detail.latest_review?.status === "completed" || detail.intake.status === "reviewed") setSubmissionStep(4);
    else if (detail.files.some(isSourceEvidenceFile)) setSubmissionStep(2);
    else setSubmissionStep(1);
    setEvidenceTab(initialEvidenceTab);
    setEvidenceFocus(null);
    setPrototypeView(
      initialView === "payments" && canViewPayments
        ? "payments"
        // Financials is a way in too: ?section=financials, and the package link (?workspace=package).
        : (initialView === "underwriting" || initialView === "financials" || initialView === "reviewer" || initialView === "production") && canUnderwrite
        ? initialView
        : initialView === "communications"
          ? "communications"
          : initialView === "audit"
            ? "audit"
            : "workspace",
    );
    setProductionTermSheetOpen(false);
    setCommunicationChannel(initialCommunicationChannel);
    setContextRailOpen(false);
    contactOriginal.current = null;
    setContactEditOpen(false);
  }, [detail, initialCommunicationChannel, initialEvidenceTab, initialSubmissionStep, initialView, canUnderwrite, canViewPayments]);

  const appliedNavigation = useRef<string | null>(null);
  useEffect(() => {
    if (!detail || !initialNavigationKey) return;
    const request = `${detail.intake.id}:${initialNavigationKey}`;
    if (appliedNavigation.current === request) return;
    appliedNavigation.current = request;
    const view = initialView === "payments" ? (canViewPayments ? "payments" : "workspace")
      : ["underwriting", "financials", "reviewer", "production"].includes(initialView) ? (canUnderwrite ? initialView : "workspace") : initialView;
    setPrototypeView(view);
    setActiveTab(initialActiveTab);
    setWorkspaceSub(initialWorkspaceSection);
    if (initialSubmissionStep === 2) setSubmissionStep(2);
    setEvidenceTab(initialEvidenceTab);
    setCommunicationChannel(initialCommunicationChannel);
    setContextRailOpen(false);
    if (initialPackageRequested && canUnderwrite) {
      setPackageTab("summary");
      setPackageRequest(value => value + 1);
    }
  }, [detail, initialPackageRequested, initialNavigationKey, initialView, initialActiveTab, initialWorkspaceSection, initialSubmissionStep, initialEvidenceTab, initialCommunicationChannel, canUnderwrite, canViewPayments]);

  const handledFinancialAction = useRef<string | null>(null);
  useEffect(() => {
    if (!initialFinancialAction) { handledFinancialAction.current = null; return; }
    if (!profileId || !detail || !canUnderwrite) return;
    const request = `${detail.intake.id}:${profileId}:${initialFinancialAction}:${initialNavigationKey ?? ""}`;
    if (handledFinancialAction.current === request) return;
    handledFinancialAction.current = request;
    if (initialFinancialAction === "terms" && isDealerFile) {
      setPrototypeView("production");
      setProductionTermSheetOpen(true);
    } else {
      setPrototypeView("financials");
    }
  }, [initialFinancialAction, initialNavigationKey, profileId, detail, canUnderwrite, isDealerFile]);

  function openContactEditor() {
    if (!detail) return;
    const intake = detail.intake;
    contactOriginal.current = intake;
    setContactDraft({
      ...businessContactDraft(intake),
      full_name: principalName(intake.full_name),
      business_name: intake.business_name || "",
      email: intake.email || "",
      phone: intake.phone || "",
      loan_purpose: intake.loan_purpose || "",
      estimated_credit_score: intake.estimated_credit_score == null ? "" : String(intake.estimated_credit_score),
      referral_source: intake.referral_source || "",
      years_in_business: intake.years_in_business == null ? "" : String(intake.years_in_business),
      business_website: businessWebsiteDraft(intake),
      business_description: intake.business_description || "",
      target_property_address: intake.target_property_address || "",
    });
    setContactEditOpen(true);
  }

  async function saveContact() {
    const original = contactOriginal.current;
    if (!original || original.id !== detail?.intake.id) return;
    if (!contactDraft.full_name.trim() || !contactDraft.email.trim()) {
      toast.show("Principal name and email are required.");
      return;
    }
    if (isPlaceholderName(contactDraft.full_name)) {
      toast.show("Enter the principal’s personal name as shown on their ID.");
      return;
    }
    const businessChanges = businessContactChanges(contactDraft, original);
    if (businessChanges.problem) {
      toast.show(businessChanges.problem);
      return;
    }
    // Only a real-estate file has a property address, and it is sent only when it changed.
    const property = cleanPropertyAddress(contactDraft.target_property_address);
    const propertyChange = isRealEstate && property !== cleanPropertyAddress(original.target_property_address) ? { target_property_address: property || null } : {};
    setContactSaving(true);
    try {
      await onUpdateContact({
        ...propertyChange,
        full_name: contactDraft.full_name.trim(),
        email: contactDraft.email.trim(),
        phone: contactDraft.phone.trim() || null,
        loan_purpose: contactDraft.loan_purpose.trim() || null,
        estimated_credit_score: contactDraft.estimated_credit_score ? Number(contactDraft.estimated_credit_score) : null,
        referral_source: contactDraft.referral_source.trim() || null,
        years_in_business: contactDraft.years_in_business.trim() ? Number(contactDraft.years_in_business.replace(",", ".")) : null,
        ...businessChanges.changes,
      });
      setContactEditOpen(false);
      if (profileId && currentUserState.authScope) {
        void queryClient.invalidateQueries({ queryKey: ["middesk-production", currentUserState.authScope, profileId], exact: true });
      }
      toast.show("Contact details updated.");
    } catch (error) {
      toast.show(apiErrorMessage(error, "Could not update contact details."));
    } finally {
      setContactSaving(false);
    }
  }

  async function previewEmail() {
    setBusy("preview");
    try {
      // No recipients needed — this drafts a subject + body the operator copies
      // into their own mail client. The primary package PDF is selected from
      // the current evidence generation by the delivery service.
      const preview = await onPreviewEmail({
        to_emails: [],
        cc_emails: [],
        subject: subject || undefined,
        body: body || undefined,
        include_lender_packet: true,
      });
      setSubject(preview.subject);
      setBody(preview.body);
    } finally {
      setBusy("");
    }
  }

  // Parse a raw recipients string into { valid, invalid }. Unwraps display-name
  // forms ("Jane <jane@x.com>") and requires a real dot-bearing TLD so the
  // backend's strict EmailStr validation can't 422 the whole send on a token
  // that merely contained "@".
  function parseEmails(raw: string): { valid: string[]; invalid: string[] } {
    const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const token of raw.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)) {
      const m = token.match(EMAIL_RE);
      if (m) valid.push(m[0]);
      else invalid.push(token);
    }
    return { valid, invalid };
  }

  async function sendEmail() {
    const to = parseEmails(toEmails);
    const cc = parseEmails(ccEmails);
    if (to.invalid.length || cc.invalid.length) {
      toast.show(`Fix these email addresses: ${[...to.invalid, ...cc.invalid].join(", ")}`);
      return;
    }
    if (!to.valid.length) {
      toast.show("Add at least one recipient email");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      toast.show("Draft a subject and body first");
      return;
    }
    if (subject.trim().length > 512) {
      toast.show("Subject is too long (max 512 characters)");
      return;
    }
    if (body.trim().length > 12000) {
      toast.show("Body is too long (max 12,000 characters)");
      return;
    }
    setBusy("send");
    try {
      const res = await onSendEmail({
        to_emails: to.valid,
        cc_emails: cc.valid,
        subject: subject.trim(),
        body: body.trim(),
        include_lender_packet: attachPacket,
        attach_lender_packet: attachPacket,
        attach_executive_summary: attachSummary,
        attach_package_zip: attachZip,
        bucket_access: bucketAccess,
        drive_file_ids: driveFiles.map((f) => f.id),
      });
      const ok = (res.email_sends || []).filter((s) => !s.ses_error).length;
      const failed = (res.email_sends || []).length - ok;
      toast.show(failed ? `Sent ${ok}, ${failed} failed — check status` : `Sent to ${ok} recipient${ok === 1 ? "" : "s"}`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "Send failed"));
    } finally {
      setBusy("");
    }
  }

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.show(`${label} copied`);
    } catch {
      toast.show("Copy failed");
    }
  }

  async function runIngest() {
    if (!ingestFiles.length) {
      toast.show("Pick at least one Drive file");
      return;
    }
    setBusy("ingest");
    try {
      const res = await onIngestFromDrive(ingestFiles.map((f) => f.id));
      const parts = [`${res.ingested} imported`];
      if (res.skipped) parts.push(`${res.skipped} skipped`);
      const suffix = res.ingested ? " — Re-run AI review to fold them in" : "";
      toast.show(`${parts.join(", ")}${suffix}`);
      setIngestFiles([]);
      setIngestPickerOpen(false);
    } catch (error) {
      toast.show(apiErrorMessage(error, "Drive import failed"));
    } finally {
      setBusy("");
    }
  }

  async function downloadZip() {
    if (!detail) return;
    const requestId = ++artifactRequestRef.current;
    setZipBusy(true);
    setArtifactOperation("zip");
    setArtifactPreparation({ state: "loading", title: "Preparing package download", description: "Collecting the current documents and building one ZIP archive." });
    try {
      await onDownloadZip();
      if (requestId !== artifactRequestRef.current) return;
      setArtifactPreparation({ state: "complete", title: "Package download started", description: "The prepared ZIP archive was sent to your browser’s downloads." });
      toast.show("Package download started");
    } catch (err) {
      if (requestId !== artifactRequestRef.current) return;
      const message = apiErrorMessage(err, "Package download failed");
      setArtifactPreparation({ state: "error", title: "Package download needs attention", description: message });
      toast.show(message);
    } finally {
      if (requestId === artifactRequestRef.current) setZipBusy(false);
    }
  }

  async function postNote(content: string, imageIds: string[] = []) {
    setNotesPosting(true);
    setNotesError(null);
    try {
      await onPostNote(content, imageIds);
    } catch (error) {
      setNotesError(error instanceof Error ? error.message : "Could not post the note.");
    } finally {
      setNotesPosting(false);
    }
  }

  async function changeOutcomeStatus(nextStatus: string) {
    setOutcomeBusy(true);
    try {
      await onUpdateOutcomeStatus(nextStatus);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not update outcome status.");
    } finally {
      setOutcomeBusy(false);
    }
  }

  async function changeLanguage(nextLanguage: string) {
    setLanguageBusy(true);
    try {
      await onUpdateLanguage(nextLanguage);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not update client language.");
    } finally {
      setLanguageBusy(false);
    }
  }

  async function handleCancelDeletionRequest() {
    setDeletionBusy(true);
    try {
      await onCancelDeletionRequest();
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not cancel the deletion request.");
    } finally {
      setDeletionBusy(false);
    }
  }

  async function uploadFromHeader(files: File[], requestedDocumentId?: string) {
    if (!cockpitAdapter || !files.length) return;
    setHeaderUploading(true);
    setUploadStatus(`Preparing ${files.length} file${files.length === 1 ? "" : "s"}...`);
    const failed: string[] = [];
    const lockedFiles: File[] = [];
    let uploaded = 0;
    let stale = 0;
    try {
      for (const [index, file] of files.entries()) {
        setUploadStatus(`Uploading ${index + 1} of ${files.length}: ${file.name}`);
        try {
          await assertPdfUploadUnlocked(file);
          const init = await cockpitAdapter.uploadInit({ requested_document_id: requestedDocumentId ?? null, file_name: file.name, content_type: file.type || "application/octet-stream", size_bytes: file.size });
          const response = await fetch(init.upload_url, { method: "PUT", body: file, headers: init.required_headers });
          if (!response.ok) throw new Error(`${file.name} could not be uploaded.`);
          await cockpitAdapter.uploadComplete(init.file_id);
          uploaded += 1;
        } catch (error) {
          if (isPasswordProtectedPdfUploadError(error)) lockedFiles.push(file);
          else if (isStaleRequestedDocumentError(error)) stale += 1;
          else failed.push(file.name);
        }
      }
      if (!uploaded && !stale && !lockedFiles.length) throw new Error(`None of the ${files.length} selected files could be uploaded.`);
      setUploadStatus("Refreshing evidence...");
      const response = await cockpitAdapter.reload();
      handleCockpitResponse(response);
      setSubmissionStep(2);
      setPrototypeView("workspace");
      toast.show([
        stale ? `${uploaded ? `${uploaded} file${uploaded === 1 ? "" : "s"} uploaded. ` : ""}The document checklist changed, so ${stale === 1 ? "one file was" : `${stale} files were`} not attached. Use the current requirement and add ${stale === 1 ? "it" : "them"} again.` : "",
        lockedFiles.length ? passwordProtectedPdfUploadNotice(lockedFiles) : "",
        failed.length ? `${uploaded} uploaded; ${failed.length} failed: ${failed.join(", ")}` : "",
        !stale && !lockedFiles.length && !failed.length ? `${uploaded} file${uploaded === 1 ? "" : "s"} uploaded and queued for AI review` : "",
      ].filter(Boolean).join(" "));
    } catch (error) {
      toast.show(documentUploadErrorMessage(error));
    } finally {
      setHeaderUploading(false);
      setUploadStatus("");
      if (headerUploadRef.current) headerUploadRef.current.value = "";
    }
  }

  function openReviewDestination(destination: ReviewDestination) {
    if (destination.kind === "noi") {
      if (!canUnderwrite || !profileId) return;
      openFinancialOverview();
      setNoiReviewRequest((previous) => ({ profileId, sequence: previous?.profileId === profileId ? previous.sequence + 1 : 1 }));
      return;
    }
    if (destination.kind === "profile") {
      openContactEditor();
      return;
    }
    setPrototypeView("workspace");
    setEvidenceFocus(null);
    if (destination.kind === "owners") {
      setSubmissionStep(1);
      return;
    }
    if (destination.kind === "credit") {
      setSubmissionStep(1);
      return;
    }
    setSubmissionStep(2);
    if (destination.kind === "banking") {
      setEvidenceTab("banking");
      return;
    }
    setEvidenceTab("requirements");
    setEvidenceFocus((current) => ({
      query: destination.query,
      requestId: (current?.requestId ?? 0) + 1,
    }));
  }

  function openEvidenceFiles() {
    setEvidenceFocus(null);
    setEvidenceTab("files");
    setSubmissionStep(2);
    setPrototypeView("workspace");
  }

  function openDocumentRequest() {
    const nextMissing = missing.find((row) => String(row.title || "").trim());
    setRequestDraft({
      name: String(nextMissing?.title || ""),
      category: "Business documents",
      description: String(nextMissing?.detail || ""),
      allow_multiple_files: false,
      recipient_email: detail?.intake.email || "",
      recipient_phone: detail?.intake.phone || "",
      email_room_link: true,
      sms_reminder: false,
    });
    setRequestResult(null);
    setRequestOpen(true);
  }

  async function createDocumentRequest() {
    if (!detail || requestDraft.name.trim().length < 2) return;
    setRequestSaving(true);
    try {
      const authToken = await getToken();
      const profile = await api<ApplicationProfile>("/application-profiles/resolve", {
        method: "POST",
        authToken: authToken ?? undefined,
        body: JSON.stringify({ source_kind: "intake", source_id: detail.intake.id }),
      });
      const result = await api<RoomRequestResult>(`/application-profiles/${profile.id}/room/requests`, {
        method: "POST",
        authToken: authToken ?? undefined,
        body: JSON.stringify({
          name: requestDraft.name.trim(),
          category: requestDraft.category.trim() || null,
          instructions: requestDraft.description.trim() || null,
          allow_multiple_files: requestDraft.allow_multiple_files,
          recipient_email: requestDraft.recipient_email.trim() || null,
          recipient_phone: requestDraft.recipient_phone.trim() || null,
          email_room_link: requestDraft.email_room_link,
          sms_reminder: requestDraft.sms_reminder,
        }),
      });
      if (cockpitAdapter) handleCockpitResponse(await cockpitAdapter.reload());
      setRequestResult(result);
      setSubmissionStep(2);
      setPrototypeView("workspace");
      toast.show(result.overall_status === "success" ? `Request created and delivered` : result.overall_status === "partial" ? "Request created; one delivery channel failed" : result.overall_status === "failed" ? "Request created; delivery failed" : "Request created without sending");
    } catch (reason) {
      toast.show(apiErrorMessage(reason, "The document request could not be created."));
    } finally {
      setRequestSaving(false);
    }
  }

  async function retryRequestDelivery() {
    if (!detail || !requestResult) return;
    const retryEmail = requestResult.deliveries.some((receipt) => receipt.channel === "email" && !receipt.provider_accepted);
    const retrySms = requestResult.deliveries.some((receipt) => receipt.channel === "sms" && !receipt.provider_accepted);
    if (!retryEmail && !retrySms) return;
    setRequestSaving(true);
    try {
      const authToken = await getToken();
      const profile = await api<ApplicationProfile>("/application-profiles/resolve", {
        method: "POST",
        authToken: authToken ?? undefined,
        body: JSON.stringify({ source_kind: "intake", source_id: detail.intake.id }),
      });
      const retry = await api<RoomRequestResult>(`/application-profiles/${profile.id}/room/reminders`, {
        method: "POST",
        authToken: authToken ?? undefined,
        body: JSON.stringify({
          purpose: "documents",
          recipient_email: requestDraft.recipient_email.trim() || null,
          recipient_phone: requestDraft.recipient_phone.trim() || null,
          email_room_link: retryEmail,
          sms_reminder: retrySms,
        }),
      });
      setRequestResult({ ...retry, requested_document_id: requestResult.requested_document_id });
      toast.show(retry.overall_status === "success" ? "Failed delivery retried successfully" : retry.overall_status === "partial" ? "One retry channel is still failing" : "Delivery retry was not accepted");
    } catch (reason) {
      toast.show(apiErrorMessage(reason, "The failed delivery could not be retried."));
    } finally {
      setRequestSaving(false);
    }
  }

  async function resendClientInvitation() {
    const scope = invitationScope;
    const eligibility = invitationStatus;
    if (!scope || !resendInvitationOpen || !eligibility?.can_resend || eligibility.profileId !== invitationProfileId
      || invitationSend.current?.scope === scope) return;
    const operation = { scope, sequence: ++invitationSequence.current };
    invitationSend.current = operation;
    setInvitationSavingScope(scope); setInvitationError(null);
    const current = () => invitationActiveScope.current === scope && invitationSend.current === operation;
    try {
      const authToken = await getToken();
      if (!current()) return;
      const latest = invitationCurrentStatus.current;
      if (!latest?.can_resend || latest.profileId !== eligibility.profileId || latest.recipient_email !== eligibility.recipient_email) {
        throw new Error("Invitation access changed. Review the current client before sending.");
      }
      const result = await api<RoomRequestResult>(`/application-profiles/${eligibility.profileId}/room/reminders`, {
        method: "POST", authToken: authToken ?? undefined,
        body: JSON.stringify({ purpose: "invitation", recipient_email: eligibility.recipient_email, email_room_link: true, sms_reminder: false }),
      });
      if (!current()) return;
      setInvitationReceipt({ scope, result });
      toast.show(result.overall_status === "success" ? "Invitation accepted for email delivery" : "The invitation email was not accepted. Review the delivery result.");
    } catch (reason) {
      if (!current()) return;
      const message = apiErrorMessage(reason, "The invitation could not be resent.");
      setInvitationError({ scope, message });
      if (reason instanceof ApiError && [403, 409, 422].includes(reason.status)) void invitationRead.refetch();
    } finally {
      if (invitationSend.current === operation) {
        invitationSend.current = null;
        if (invitationActiveScope.current === scope) setInvitationSavingScope(value => value === scope ? null : value);
      }
    }
  }

  function openRotatePin() {
    setRotatePin("");
    setRotatePinConfirm("");
    setRotatePinDone(false);
    setRotatePinOpen(true);
  }

  async function rotateApplicationRoomPin() {
    if (!detail || !/^\d{6}$/.test(rotatePin) || rotatePin !== rotatePinConfirm) return;
    setRotatePinSaving(true);
    try {
      const authToken = await getToken();
      const profile = await api<ApplicationProfile>("/application-profiles/resolve", { method: "POST", authToken: authToken ?? undefined, body: JSON.stringify({ source_kind: "intake", source_id: detail.intake.id }) });
      await api(`/application-profiles/${profile.id}/room/pin/rotate`, { method: "POST", authToken: authToken ?? undefined, body: JSON.stringify({ secure_room_pin: rotatePin }) });
      setRotatePinDone(true);
      toast.show("Application-room PIN rotated. The previous PIN no longer works.");
    } catch (reason) {
      toast.show(apiErrorMessage(reason, "The room PIN could not be rotated."));
    } finally {
      setRotatePinSaving(false);
    }
  }

  const requiredDocs = detail?.requested_documents.filter((document) => document.required) ?? [];
  const requiredUploaded = requiredDocs.filter((document) => document.status === "uploaded").length;
  const hasEvidence = evidenceFileCount > 0;
  const evidenceComplete = hasEvidence && (requiredDocs.length === 0 || requiredUploaded === requiredDocs.length);
  const evidenceAndBankingComplete = Boolean(profileVerification?.business_banking_complete && (profileVerification.evidence_complete || evidenceComplete));
  const hasBankingActivity = Boolean(profileVerification?.bank_connection_count || profileVerification?.bank_statement_months);
  const reviewComplete = !mcaAutoReviewBlocked && (detail?.latest_review?.status === "completed" || detail?.intake.status === "reviewed");
  const reviewActive = !mcaAutoReviewBlocked && Boolean(detail && (rerunning || ["queued", "running"].includes(detail.latest_review?.status || "")));
  const sentCount = detail?.email_sends?.filter((send) => !send.ses_error).length ?? 0;
  const ownerCreditProgress = creditStepProgress(profileVerification, programReadiness);
  const workflowSteps: Array<{ id: number; label: string; sub: string; status: "not-started" | "partial" | "complete" }> = merchantApplication ? [
    { id: 1, label: "Merchant application", sub: "Contact, business and point of sale", status: merchantApplication.status === "submitted" ? "complete" : "partial" },
    { id: 2, label: "Merchant reports", sub: merchantApplication.business_status === "new" ? "Reports not required for this new business" : "Annual or two monthly processing reports", status: merchantApplication.business_status === "new" || evidenceComplete ? "complete" : hasEvidence ? "partial" : "not-started" },
  ] : [
    { id: 1, label: "Ownership & credit", sub: ownerCreditProgress.sub, status: ownerCreditProgress.status },
    { id: 2, label: "Evidence & banking", sub: "Files, forms, AI decisions and bank coverage", status: evidenceAndBankingComplete ? "complete" : hasEvidence || hasBankingActivity ? "partial" : "not-started" },
    { id: 4, label: mcaAutoReviewBlocked ? mcaReview?.mode === "manual_review" ? "Manual desk review" : "Confirm MCA details" : "AI review", sub: mcaAutoReviewBlocked ? "Accepted application; automatic underwriting disabled" : "Extracted facts, probability and DSCR", status: reviewComplete ? "complete" : reviewActive || hasEvidence ? "partial" : "not-started" },
  ];

  const renderFundingPackage = (marketplace: ReactNode, cockpit: FinancialCockpitData) => profileId ? <FundingPackageWorkspace key={profileId} profileId={profileId} cockpit={cockpit} activeTab={packageTab} onTab={(tab) => { setPackageTab(tab); if (tab === "marketplace") setCockpitFocus("marketplace"); }} busy={busy !== "" || zipBusy} generating={busy === "package-all"} preparation={packagePreparation} generated={Boolean(summary && packet)} current={packageInSync} error={packageError} onGenerate={(options) => void refreshFullPackage(true, options)}
    onCheckSaved={() => void savedPackage.check()} checkingSaved={savedPackage.checking}
    savedPackageStatus={<div role="status" aria-label="Saved package updates" className="sub" style={{ marginBottom: 12 }}>
      {savedPackage.error ? <span className="c-bad">Saved package check failed. {apiErrorMessage(savedPackage.error, "Try Check saved package again.")}</span> : savedPackage.snapshot?.refresh?.status === "queued" || savedPackage.snapshot?.refresh?.status === "running" ? "Updating saved package… The latest complete PDFs remain available." : savedPackage.snapshot?.refresh?.status === "failed" || savedPackage.snapshot?.refresh?.status === "blocked" ? <span className="c-bad">Package update needs attention. {savedPackage.snapshot.refresh.message || "Use Refresh package + preview to retry after reviewing its inputs."}</span> : packageInSync ? "Saved package matches its last validated source snapshot. Delivery checks current sources again." : "Latest saved PDFs · source freshness has not been checked."}
      {savedPackage.checkedAt ? ` Last checked ${formatDateTime(new Date(savedPackage.checkedAt).toISOString())}.` : ""}
    </div>}
    packageDetails={<InvestorPackageDetails profileId={profileId} intakeId={detail!.intake.id} report={presentation ?? null} disabled={busy !== "" || zipBusy} onSaved={onFundingRequestSaved} onOpenEvidence={openEvidenceFiles} />}
    packageContent={summary && packet ? <div className="package-readiness-overview">
                    {packageNeedsRefresh ? <Callout tone="warn">The evidence, review, or selected program changed after this package was generated. Refresh once to rebuild the presentation and supporting PDFs from the current Package Readiness snapshot.</Callout> : null}
                    <div className="package-readiness-status">
                      <div><span className="lbl">Latest saved package</span><strong>Version {Math.max(artifactVersion(summary, summaryHistory.length), artifactVersion(packet, packetHistory.length))}</strong><small>Generated {formatDateTime(packet.created_at)}</small></div>
                      <div><span className="lbl">Programs in scope</span><strong>{programReadiness?.selections.length || 0}</strong><small>{programReadiness?.selections.map((item) => item.program_name).join(" · ") || "Select a program before delivery"}</small></div>
                      <div><span className="lbl">Evidence</span><strong>{evidenceFileCount} files</strong><small>{programReadiness?.can_advance ? "Program requirements complete" : `${canonicalMissingDocuments.length} open requirement${canonicalMissingDocuments.length === 1 ? "" : "s"}`}</small></div>
                    </div>
                    <div className="package-document-grid">
                      <PackageArtifactCard artifact={summary} label="Executive summary" description="Concise credit brief with decision metrics, strengths, risks, and next action." version={artifactVersion(summary, summaryHistory.length)} current={packageInSync} bucketSynced={Boolean(artifactBucketFileId(summary))} previewRequest={packagePreviewRequest} />
                      {presentation ? <PackageArtifactCard artifact={presentation} label={condensedInvestorReport ? "Investor report · up to 5 pages" : "Investor report · legacy layout"} description={condensedInvestorReport ? "Confidential branded report: financing, monthly statements, earnings impact, credit overview, collateral and source references." : "Refresh the package to create the condensed five-page report with charts and a full source register."} version={artifactVersion(presentation, presentationHistory.length)} current={packageInSync} bucketSynced={Boolean(artifactBucketFileId(presentation))} previewRequest={packagePreviewRequest} /> : null}
                      <PackageArtifactCard artifact={packet} label="Detailed underwriting packet" description="Supporting underwriting schedules and evidence detail. The condensed investor report is available separately." version={artifactVersion(packet, packetHistory.length)} current={packageInSync} bucketSynced={Boolean(artifactBucketFileId(packet))} previewRequest={packagePreviewRequest} />
                    </div>
                    <UnderwriterDigest artifact={summary} />
                  </div> : <div className="package-readiness-empty"><Icon name="reports" size={28} /><strong>{selectedPackage.hasArtifacts ? "A complete saved package is not available yet" : "No package has been generated"}</strong><p>{selectedPackage.hasArtifacts ? "Check saved package for the completed update. Prior immutable PDFs remain in Version history." : "Generate the investor presentation, executive summary and lender package from one evidence snapshot. Each PDF is versioned and saved in this file’s room."}</p></div>}
    marketplaceContent={<><MarketplacePublishStrip profileId={profileId} packageInSync={packageInSync} canPublish={currentUser?.role === Role.SUPER_ADMIN} onStartListing={() => { setPackageTab("marketplace"); setCockpitFocus("marketplace"); }} />{!fileWorkspace ? marketplace : null}</>}
    historyContent={<div className="package-version-workspace">
                    <Callout tone="acc">The latest complete generation is shown in Package &amp; presentation. Earlier PDFs remain unchanged in this history.</Callout>
                    <div className="package-version-columns">
                      <PackageVersionList label="Investor report" artifacts={presentationHistory} currentId={presentation?.id} renderReferences={artifact => <InvestorReportReferenceButton intakeId={detail!.intake.id} artifact={artifact} compact onOpenEvidence={openEvidenceFiles} />} />
                      <PackageVersionList label="Executive summary" artifacts={summaryHistory} currentId={summary?.id} />
                      <PackageVersionList label="Lender package" artifacts={packetHistory} currentId={packet?.id} />
                    </div>
                  </div>}
    deliveryContent={<div className="package-delivery"><Callout tone={packageInSync ? "acc" : "warn"}>{packageInSync && packet ? `Synchronized package version ${artifactVersion(packet, packetHistory.length)} is ready to send.` : "Refresh required: rebuild the presentation and supporting PDFs from the latest evidence and program conditions before delivery."}</Callout><p className="sub">{condensedInvestorReport ? "The condensed investor report is the primary delivery PDF. The detailed underwriting packet and full ZIP remain available as supporting files." : "The current lender packet is the primary delivery PDF. Refresh the package to create the condensed investor report."}</p><div className="fldgrid two"><Field label="To"><Input value={toEmails} onChange={(event) => setToEmails(event.target.value)} placeholder="lender@bank.com" /></Field><Field label="Cc"><Input value={ccEmails} onChange={(event) => setCcEmails(event.target.value)} placeholder="optional" /></Field></div><Field label="Subject"><Input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Prepare a lender submission" /></Field><Field label="Message"><Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={7} placeholder="Draft the reviewed submission message" /></Field><Row><Btn onClick={previewEmail} disabled={!packageInSync || busy !== ""}><Icon name="spark" size={14} />{busy === "preview" ? "Drafting..." : "Draft with Elara"}</Btn><Btn variant="pri" disabled={!toEmails.trim() || !subject.trim() || !body.trim() || !packageInSync || busy !== ""} onClick={() => setSendReviewOpen(true)}><Icon name="send" size={14} />Review and send</Btn><ActionIcon icon="download" label={(zipBusy ? "Building..." : "Download package")} onClick={downloadZip} disabled={zipBusy || !packageInSync || busy !== ""} /></Row>{artifactOperation === "zip" && artifactPreparation ? <PreparationProgress {...artifactPreparation} compact /> : null}</div>}
  /> : null;

  const financialDecisionWorkspace = detail && canUnderwrite ? (
    <>
        {(isDealerFile ? Boolean(dealerTermsForFile?.error) : clientTermsQuery.isError) ? <Callout tone="warn">
          The saved client terms could not be loaded. <Btn size="sm" onClick={() => { if (isDealerFile && profileId) void loadTermSheet(profileId); else void clientTermsQuery.refetch(); }}>Retry saved terms</Btn>
        </Callout> : null}
        {!underwriting?.profile_id || underwriting.profile_id !== profileId ? <div className="empty">Loading client decisions and closing…</div> : (
          <UnderwritingFlow
            embeddedInFinancials
            stepRequest={requestedFinancialStep?.scope === financialScope && requestedFinancialStep.profileId === underwriting.profile_id ? requestedFinancialStep.sequence : 0}
            key={underwriting.profile_id}
            profileId={underwriting.profile_id}
            initialStep={requestedFinancialStep?.scope === financialScope && requestedFinancialStep.profileId === underwriting.profile_id ? requestedFinancialStep.step : undefined}
            onStepChange={(step: FinancialDecisionStep) => {
              setFinancialView({ scope: financialScope, tab: "decision" });
              setRequestedFinancialStep(previous => ({ scope: financialScope, profileId: underwriting.profile_id, step, sequence: previous?.sequence ?? 0 }));
              onFinancialNavigate?.("decision", step);
            }}
            terms={termsOnFile}
            termsLoading={isDealerFile ? !dealerTermsForFile : clientTermsQuery.isLoading}
            financing={currentFinancing}
            requestedAmount={detail.intake.requested_loan_amount}
            onCoveragePlan={requestSharedCoverage}
            onOpenFinancials={openFinancialOverview}
            coverageNotice={coverageNotice?.profileId === underwriting.profile_id ? coverageNotice : null}
            onOpenEarningsPlan={() => openFinancialView("earnings")}
            termsActions={isDealerFile && termSheet?.current ? (
              <DealerTermSheetDocumentActions
                profileId={underwriting.profile_id}
                terms={termSheet.current}
                contactSuppressed={Boolean(detail.intake.client_contact_suppressed)}
                onEdit={openTermSheet}
                selected={Boolean(productionTermSelection && selectedOfferKeys.includes(productionTermSelection.key))}
                onSelectedChange={(selected) => setOfferSelected(productionTermSelection, selected)}
                onCompose={() => openOfferComposer(productionTermSelection)}
              />
            ) : null}
            onEditTerms={requestSharedTerms}
            publication={marketplacePublication?.profileId === underwriting.profile_id ? {
              published: marketplacePublication.isPublished,
              label: marketplacePublication.loading ? "Reading publication…" : marketplacePublication.error ? "Publication status unavailable" : marketplacePublicationLabel(marketplacePublication.status),
            } : undefined}
            marketplace={<div className="grid g12">
              <Row><Btn onClick={openPackageWorkspace}><Icon name="file" size={14} />{packageInSync ? "Review investor package" : "Prepare investor package"}</Btn></Row>
            </div>}
            underwriting={underwriting}
            statusLabel={underwritingStatusLabel(underwriting?.underwriting_status ?? underwritingDraft.underwriting_status)}
            saving={underwritingSaving}
            error={underwritingError}
            onStatusChange={changeUnderwritingStatus}
            onResponseRecorded={() => refreshUnderwritingInPlace(true)}
            onEditFees={openFinancialOverview}
            forecastEarnings={forecastEarnings}
            feeInfo={{ vertical: dealEconomicsVertical, capPercent: underwriting?.qc_fee_cap_percent, reviewRequired: underwriting?.qc_fee_review_required, reviewReason: underwriting?.qc_fee_review_reason, label: underwriting?.fee_label }}
            offer={{
              termsSelection: productionTermSelection ?? applicationTermSelection ?? clientTermsSelection,
              merchantSelection: merchantOfferSelection,
              merchantStatus: merchantOfferStatus,
              merchantStrip: (
                <MerchantOfferStrip
                  profileId={underwriting.profile_id}
                  onStatus={setMerchantOfferStatus}
                  selected={Boolean(merchantOfferSelection && selectedOfferKeys.includes(merchantOfferSelection.key))}
                  onSelectedChange={(selected) => setOfferSelected(merchantOfferSelection, selected)}
                  onOfferReady={handleMerchantOfferReady}
                  onCompose={() => openOfferComposer(merchantOfferSelection)}
                  onTargetDscr={(value) => {
                    setUnderwritingDraft((current) => ({ ...current, target_dscr: value.toFixed(2) }));
                    setPrototypeView("reviewer");
                  }}
                />
              ),
              selectedKeys: selectedOfferKeys,
              onSelectedKeys: setSelectedOfferKeys,
              onCompose: () => openOfferComposer(),
              receipt: offerDeliveryReceipt,
              contactSuppressed: Boolean(detail.intake.client_contact_suppressed),
            }}
            loanId={underwriting?.loan_id ?? null}
            canUnderwrite={canUnderwrite}
          />
        )}
    </>
  ) : null;

  const acquisition = canUnderwrite ? detail?.application_source?.acquisition : null;
  const campaignHint = canUnderwrite && !acquisition ? paidCampaignHint(detail?.application_source?.paid_campaign) : null;
  const prototypeDetailEnabled = Boolean(workflowSteps.length);
  const headerStatus = detail
    ? intakeStatusPresentation(detail.intake.status, underwriting?.underwriting_status)
    : null;
  if (prototypeDetailEnabled) return (
    <div className="intake-file">
      <FileEconomicsDrawer open={canUnderwrite && economicsEditorScope === economicsScope} row={economicsRow} onClose={() => setEconomicsEditorScope(null)} onFeesSaved={() => { void refreshUnderwritingInPlace(); void onRefresh(); }} />
      <div className="intake-file-head">
        <div className="grid g6">
          <Row>
            <h3>{detail?.intake.business_name || principalName(detail?.intake.full_name) || "File"}</h3>
            {detail ? <CellChip tone={probabilityTone(String(result?.probability_status || ""))}>{String(result?.probability_status || "Awaiting review")}</CellChip> : null}
            {headerStatus ? <CellChip tone={headerStatus.tone}>{headerStatus.label}</CellChip> : null}
            {canUnderwrite && economicsRow ? <FileFeeEconomics row={economicsRow} compact name={economicsRow.label} onEdit={() => setEconomicsEditorScope(economicsScope)} /> : null}
            {canUnderwrite ? <FileClosingMilestone milestone={economicsRow?.closing_milestone} /> : null}
          </Row>
          <div className="sub">
            {detail ? `${variantLabel(detail.intake.variant)} · ${detail.intake.referral_source || "Direct"} · ${detail.intake.email}` : "Loading file..."}
          </div>
        </div>
        <span className="sp" />
        {detail && submissionStep !== 2 ? (
          <Btn variant="pri" onClick={merchantApplication ? () => { setPrototypeView("workspace"); setSubmissionStep(2); } : submissionStep === 4 ? onRerun : submissionStep === 5 ? () => void refreshFullPackage(true) : () => setPrototypeView("workspace")} disabled={busy !== "" || rerunning || (submissionStep === 4 && mcaAutoReviewBlocked)}>
            {merchantApplication ? "Open merchant reports" : submissionStep === 4 ? (mcaAutoReviewBlocked ? "Desk review required" : rerunning ? "Reviewing..." : "Run AI review") : submissionStep === 5 ? (busy === "package-all" ? "Refreshing package..." : summary && packet ? "Refresh package" : "Generate package") : submissionStep === 3 ? "Open owner credit" : "Open ownership"}
          </Btn>
        ) : null}
        <input ref={headerUploadRef} type="file" hidden multiple accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.zip,.png,.jpg,.jpeg,.webp,.heic" onChange={(event) => void uploadFromHeader(Array.from(event.target.files ?? []))} />
        {detail ? <ActionIcon icon="upload" tone={submissionStep === 2 ? "pri" : "default"} busy={headerUploading} label={headerUploading ? "Uploading..." : "Add evidence: upload files from this computer"} disabled={headerUploading || !cockpitAdapter} onClick={() => headerUploadRef.current?.click()} /> : null}
        {detail ? <ActionIcon icon="send" label="Request a document from the client" onClick={openDocumentRequest} /> : null}
        {detail && canUnderwrite && hasApplication && profileId ? <ActionIcon icon="doc" label="Real estate loan application" onClick={() => setApplicationOpen(true)} /> : null}
        {detail && canUnderwrite && hasApplication && profileId ? <ActionIcon icon="link" busy={applicationLinkBusy} label={applicationLinkBusy ? "Copying the application link..." : "Copy the link to the real estate loan application"} disabled={applicationLinkBusy} onClick={() => void copyApplicationLink()} /> : null}
        {detail && canUnderwrite ? <ActionIcon icon="bell" label="Choose who is notified about this file" onClick={() => setNotificationRoutingOpen(true)} /> : null}
        {detail && canUnderwrite ? (
          <Select
            value={underwriting ? underwritingDraft.underwriting_status : ""}
            disabled={underwritingLoading || underwritingSaving || !underwriting || detail.intake.outcome_status === "screening"}
            onChange={(event) => changeUnderwritingStatus(event.target.value as UnderwritingLifecycleStatus)}
            aria-label="Underwriting lifecycle status"
          >
            {!underwriting ? <option value="" disabled>{underwritingError ? "Status unavailable" : "Loading status..."}</option> : null}
            {PIPELINE_LIFECYCLE.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </Select>
        ) : detail ? (
          <Select value={detail.intake.outcome_status} disabled={outcomeBusy || detail.intake.outcome_status === "screening"} title={detail.intake.outcome_status === "screening" ? "Use the file type control to convert this Screening blueprint." : undefined} onChange={(event) => changeOutcomeStatus(event.target.value)} aria-label="Outcome status"><option value="screening">Screening</option><option value="submitted">Submitted</option><option value="closed">Closed</option><option value="denied">Denied</option></Select>
        ) : null}
        {detail && canUnderwrite && merchantOfferStatus && ["sent", "accepted", "declined"].includes(merchantOfferStatus) ? (
          <CellChip tone={merchantOfferStatus === "accepted" ? "ok" : merchantOfferStatus === "declined" ? "bad" : "warn"}>
            Processing offer: {merchantOfferStatus}
          </CellChip>
        ) : null}
        {detail && mcaReview?.activeAdvances ? (
          <CellChip tone={mcaReview.activeAdvances.tone} title="Active merchant cash advances: declared by the client, and what the documents or chat showed">
            Active MCAs: {mcaReview.activeAdvances.text}
          </CellChip>
        ) : null}
        {detail && detail.intake.preferred_language === "es" ? <CellChip tone="acc" title="This client is written to in Spanish">Spanish client</CellChip> : null}
        {detail && canUnderwrite && quidityProfileId ? <QuidityStatusBadge key={quidityScope} profileId={quidityProfileId} onOpen={() => setQuidityOpenScope(quidityScope)} /> : null}
        <PageActionMenu label="More actions for this file" items={[
          { group: "Room access", label: "Resend invitation", onSelect: openResendInvitation, hidden: !detail || !invitationStatus?.can_resend || invitationStatus.profileId !== invitationProfileId },
          { group: "Room access", label: "Check invitation status", onSelect: openResendInvitation, hidden: !detail || !canUnderwrite || !invitationRead.isError },
          { group: "Communications", label: detail?.intake.preferred_language === "es" ? "Write to this client in English" : "Write to this client in Español", onSelect: () => changeLanguage(detail?.intake.preferred_language === "es" ? "en" : "es"), hidden: !detail || languageBusy },
          { group: "Communications", label: "Open underwriting chat", onSelect: () => navigateCommunication("underwriter"), hidden: !detail },
          { group: "Communications", label: "View client conversation", onSelect: () => navigateCommunication("client"), hidden: !detail },
          { group: "Application", label: "Copy the loan application link", onSelect: () => void copyApplicationLink(), hidden: !detail || !canUnderwrite || !hasApplication || !profileId },
          { group: "Application", label: "Open the loan application", onSelect: () => setApplicationOpen(true), hidden: !detail || !canUnderwrite || !hasApplication || !profileId },
          { ...quiditySubmissionAction(canUnderwrite, quidityProfileId, () => setQuidityOpenScope(quidityScope)), group: "Application" },
          { group: "Room access", label: "Attach another room", onSelect: onLinkBucketIntake, hidden: !detail },
          { group: "Room access", label: "Rotate room PIN", onSelect: openRotatePin, hidden: !detail },
          { group: "Communications", label: "Referral partner messages", onSelect: () => navigateCommunication("partner"), hidden: !detail },
          { group: "Financing", label: "Share production package with a rep", onSelect: () => { setPrototypeView("production"); setProductionShareOpen(true); }, hidden: !detail || !isDealerFile || !canUnderwrite },
          { group: "Financing", label: "Record loan terms", href: fileWorkspace?.href({ tool: "terms" }), newTab: Boolean(fileWorkspace), onSelect: openTermSheet, hidden: !detail || !isDealerFile || !canUnderwrite },
          { group: "Financing", label: "Open client decision", onSelect: () => openFinancialDecision("terms"), hidden: !detail || !canUnderwrite },
          { group: "Financing", label: "Open closing", onSelect: () => openFinancialDecision("close"), hidden: !detail || !canUnderwrite },
          { group: "Financing", label: "Open funding file", href: activeFundingLoanId ? `/loans/${activeFundingLoanId}` : undefined, hidden: !detail || !canUnderwrite || !activeFundingLoanId },
          { group: "Administration", label: "Archive lead", onSelect: () => setConfirmDeleteOpen(true), hidden: !detail || !canGovern },
        ]} />
        {onMinimize ? <IconBtn aria-label="Minimize file workspace" title="Minimize" onClick={onMinimize}>
          <span aria-hidden="true" className="workspace-minimize-glyph">-</span>
        </IconBtn> : null}
        <IconBtn aria-label="Close" title="Close" onClick={onClose}>
          <Icon name="x" size={16} />
        </IconBtn>
      </div>

      {detail ? <CommunicationUnreadBar sms={smsUnread} email={emailUnread} error={communicationUnread.isError} fetching={communicationUnread.isFetching} onOpen={navigateCommunication} onRetry={() => void communicationUnread.refetch()} /> : null}
      {detail && artifactPreparation && prototypeView !== "financials" ? <PreparationProgress {...artifactPreparation} compact /> : null}
      {detail && packagePreparation && prototypeView !== "financials" ? <PreparationProgress {...packagePreparation} compact /> : null}

      {detail?.application_source && (detail.application_source.marketing_url || detail.application_source.entry_url || campaignHint) ? <div className="intake-source-links" aria-label="Application source">
        <b>{detail.application_source.recorded ? "Application source" : "MCA application page"}</b>
        {detail.application_source.marketing_url ? <a href={detail.application_source.marketing_url} target="_blank" rel="noopener noreferrer">{detail.application_source.marketing_url}<Icon name="arrowR" size={12} /></a> : null}
        {detail.application_source.entry_url ? <ActionIcon icon="eye" label={"Open original application entry"} href={detail.application_source.entry_url} target="_blank" rel="noopener noreferrer" /> : null}
        {campaignHint ? <span className="sub">{campaignHint}</span> : null}
        {!detail.application_source.recorded ? <span className="sub">The original source was not captured for this older file.</span> : null}
      </div> : null}
      {mcaAutoReviewBlocked && mcaReview ? <Callout tone="warn"><strong>{mcaReview.title}</strong><p className="m-0">{mcaReview.description}</p></Callout> : null}
      {canUnderwrite ? <PersonalUseReviewBanner review={detail?.intake.personal_use_review} onDecide={onDecidePersonalUse} /> : null}
      {applicationNotice ? (
        <div style={{ padding: "8px 16px" }}>
          <Callout tone={applicationNotice.tone === "ok" ? "ok" : "bad"}>
            <span role="status" style={{ overflowWrap: "anywhere" }}>{applicationNotice.text}</span>{" "}
            <button type="button" className="linky" onClick={() => setApplicationNotice(null)}>Dismiss</button>
          </Callout>
        </div>
      ) : null}
      {canUnderwrite && profileId && applicationOpen ? <ReApplicationPanel profileId={profileId} open={applicationOpen} onClose={() => setApplicationOpen(false)} /> : null}
      {canUnderwrite && quidityProfileId && quidityOpenScope === quidityScope ? <QuiditySubmissionDrawer key={quidityScope} profileId={quidityProfileId} onClose={() => setQuidityOpenScope(null)} onSubmitted={() => void onRefresh()} intakeId={detail?.intake.id} canEditInternalContact={canGovern} onEditInternal={target => {
        if (!canUnderwrite || !detail || quidityOpenScope !== quidityScope || target === "contact" && !canGovern) return;
        setQuidityOpenScope(null); setPrototypeView("workspace");
        if (target === "contact") openContactEditor();
        else if (target === "owners") setSubmissionStep(1);
        else { setContextRailOpen(true); window.requestAnimationFrame(() => { quidityFileDetails.current?.scrollIntoView({ block: "nearest" }); quidityFileDetails.current?.focus({ preventScroll: true }); }); }
      }} /> : null}
      {detail && (refreshing || detail.derived_pending) ? <div className="sub" role="status" style={{ padding: "8px 16px" }}>{refreshing ? "Refreshing file details… " : "File details are ready. "}Current financial calculations and package checks load in their workspace.</div> : null}
      {loading || !detail ? loading ? <PreparationProgress title="Opening file" description="Loading the application, linked evidence and financial workspace." /> : null : (
        <>
          <div className="intake-tabs" role="tablist" aria-label="File detail">
            {[
              ["workspace", "File workspace"],
              ...(canUnderwrite && !merchantApplication ? [["underwriting", "Underwriting"] as const] : []),
              ...(canUnderwrite && !merchantApplication ? [["financials", "Financials"] as const] : []),
              ...(canViewPayments && !merchantApplication ? [["payments", "Payments"] as const] : []),
              ...(canUnderwrite && !merchantApplication ? [["reviewer", "Reviewer controls"] as const] : []),
              ...(canUnderwrite && isDealerFile ? [["production", "Production Package"] as const] : []),
              ["communications", "Communications"],
              ["audit", "Audit trail"],
            ].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={prototypeView === id} className={prototypeView === id ? "on" : undefined} onClick={() => setPrototypeView(id as typeof prototypeView)}>{label}{id === "communications" ? <CommunicationUnreadBadge count={smsUnread + emailUnread} channel="client" /> : null}</button>
            ))}
          </div>

          <div className={cx(
            "intake-file-body",
            // The submission sequence belongs to the file workspace. Every other tab drops
            // it and takes the freed 260px, so its own components get the room.
            prototypeView === "workspace" && "with-sequence",
            prototypeView === "financials" && financialTab === "earnings" && "with-earnings-plan",
            !contextRailOpen && "context-collapsed",
          )}>
            {prototypeView === "workspace" ? (
              <FileSubmissionNavigation steps={workflowSteps} value={submissionStep} onChange={id => { setSubmissionStep(id); setPrototypeView("workspace"); }} />
            ) : null}

            <main className="grid intake-file-primary">
              {prototypeView === "workspace" && submissionStep === 1 && merchantApplication ? <MerchantApplicationSummary application={merchantApplication} contact={detail.intake} onOpenReports={() => setSubmissionStep(2)} /> : null}
              {prototypeView === "workspace" && submissionStep === 1 && !merchantApplication ? <ApplicationVerificationWorkspace sourceKind="intake" sourceId={detail.intake.id} resolvedProfileId={detail.application_profile_id} mode="owners-credit" onReadyForStep2={() => setSubmissionStep(2)} onStateChange={setProfileVerification} programReadiness={programReadiness} programReadinessLoading={underwritingLoading} onProgramReadinessChange={setProgramReadiness} onRefreshProgramReadiness={refreshProgramReadiness} onOpenPrograms={requestSharedCoverage} /> : null}
              {prototypeView === "workspace" && submissionStep === 2 ? (
                profileId ? <ApplicationEvidenceWorkspace
                  profileId={profileId}
                  intakeId={detail.intake.id}
                  initialTab={merchantApplication ? "files" : evidenceTab}
                  documentsOnly={Boolean(merchantApplication)}
                  onUploadFiles={uploadFromHeader}
                  uploadBusy={headerUploading}
                  uploadStatus={uploadStatus}
                  onNotice={toast.show}
                  onRunAiReview={mcaAutoReviewBlocked ? undefined : onRerun}
                  aiReviewRunning={rerunning}
                  onAddFromDrive={() => setIngestPickerOpen(true)}
                  onAttachBucket={onLinkBucketIntake}
                  onRequestDocument={openDocumentRequest}
                  onVerificationChange={setProfileVerification}
                  onProgramReadinessChange={setProgramReadiness}
                  canAddRequirements={canUnderwrite}
                  canViewTermsDocuments={canUnderwrite}
                  onOpenFinancials={requestSharedCoverage}
                  focusRequirement={evidenceFocus}
                  canCreatePrograms={currentUser?.role === Role.SUPER_ADMIN}
                  programVertical={programVerticalForVariant(detail.intake.variant)}
                  intakeVariant={detail.intake.variant}
                /> : <div className="empty">{underwritingLoading ? "Loading the unified evidence workspace..." : "The application profile could not be resolved."}</div>
              ) : null}
              {prototypeView === "workspace" && submissionStep === 4 ? (
                <Panel title={mcaAutoReviewBlocked ? mcaReview?.title ?? "MCA refinance review" : "AI review"} actions={<Btn variant="pri" onClick={onRerun} disabled={rerunning || mcaAutoReviewBlocked}>{mcaAutoReviewBlocked ? "Automatic review disabled" : rerunning ? "Reviewing..." : reviewComplete ? "Re-run review" : "Run AI review"}</Btn>}>
                  <ReviewStandingNote standing={reviewStanding} inset />
                  <section className="ai-review-overview" aria-label="AI review overview">
                    <div className="ai-review-summary-strip">
                      <div className="ai-review-summary-primary">
                        <span>Probability</span>
                        <strong>{detail.derived_pending ? "Analysis not refreshed" : String(result?.probability_status || "Awaiting evidence")}</strong>
                      </div>
                      <button type="button" onClick={openEvidenceFiles} aria-label={`Open ${evidenceFileCount} evidence file${evidenceFileCount === 1 ? "" : "s"}`}>
                        <span>Evidence</span>
                        <strong className="num">{evidenceFileCount}</strong>
                        <small>files</small>
                        <Icon name="arrowR" size={13} />
                      </button>
                      {reviewMissingItems.length ? <button type="button" className="needs" onClick={() => openReviewDestination(reviewDestination(reviewMissingItems[0].query))} aria-label={`Open ${reviewMissingItems.length} missing item${reviewMissingItems.length === 1 ? "" : "s"}`}>
                        <span>Missing</span>
                        <strong className="num">{reviewMissingItems.length}</strong>
                        <small>{reviewMissingItems.length === 1 ? "item" : "items"}</small>
                        <Icon name="arrowR" size={13} />
                      </button> : <div className="ai-review-summary-complete"><span>Missing</span><strong className="num">0</strong><small>items</small><Icon name="check" size={13} /></div>}
                    </div>
                    {reviewMissingItems.length ? <nav className="ai-review-missing-items" aria-label="Open missing requirements">
                      <span className="lbl">Open items</span>
                      <div>{reviewMissingItems.map((item) => <button key={item.title} type="button" title={item.detail || item.title} aria-label={`Open missing item: ${item.title}${item.detail ? `. ${item.detail}` : ""}`} onClick={() => openReviewDestination(reviewDestination(item.query))}><span>{item.title}</span><Icon name="arrowR" size={12} /></button>)}</div>
                    </nav> : null}
                    <div className="ai-review-next-action"><span className="lbl">Next best action</span><p>{mcaAutoReviewBlocked ? mcaReview?.description : programReadiness?.can_advance
                      ? "Canonical evidence requirements are complete. Advance the file to underwriting."
                      : canonicalMissingDocuments.length
                        ? `Collect ${canonicalMissingDocuments.map((document) => document.name).join(", ")}.`
                        : String(result?.one_next_step || result?.executive_summary || "Run the review after the evidence room is complete.")}</p></div>
                    {/* The review reads as one verdict, what is still open, and where a
                        person overrides. Everything the engines computed stays one click
                        away instead of stacked under the verdict. */}
                    <div className="ai-review-overrides"><span className="lbl">Overrides</span><p>The AI accepts what it validated. A person corrects or overrides any decision from the requirements list.</p><Btn onClick={() => setSubmissionStep(2)}>Review requirements and override</Btn></div>
                    <details className="ai-review-breakdown" onToggle={(event) => { if (event.currentTarget.open) { setReviewDetailsActivated(true); onRequireAnalysis?.(); } }}>
                      <summary>Full breakdown: capital readiness, intelligence and extracted facts</summary>
                      {reviewDetailsActivated ? <>
                      {profileId ? <CapitalReadinessPanel profileId={profileId} refreshKey={financingRefreshRevision} locale={currentUser?.ui_locale === "es" ? "es" : "en"} canReview={canUnderwrite} /> : null}
                      <ApplicationIntelligencePanel sourceKind="intake" sourceId={detail.intake.id} canReviewNoi={canUnderwrite} onAction={(action) => openReviewDestination(intelligenceActionDestination(action))} />
                      <ExtractedFactsReview sourceKind="intake" sourceId={detail.intake.id} />
                      </> : null}
                    </details>
                  </section>
                </Panel>
              ) : null}
              {canUnderwrite && (needsUnderwriting || financialWorkspaceActivated) ? (
                <div hidden={prototypeView !== "financials"} ref={financialWorkspaceRef} style={{ scrollMarginTop: 110 }}>
                {profileId ? <FinancialsWorkspace
                  key={financialScope}
                  value={financialTab}
                  onChange={tab => tab === "decision" ? openFinancialDecision(requestedFinancialStep?.scope === financialScope ? requestedFinancialStep.step : initialDecisionStep) : openFinancialView(tab)}
                  overview={<>
                  <FinancialCockpit
                    key={profileId}
                    profileId={profileId}
                    initialFinancialAction={isDealerFile && initialFinancialAction === "terms" ? null : initialFinancialAction}
                    termsRequest={financingTermsRequest?.profileId === profileId ? financingTermsRequest.sequence : 0}
                    coverageRequest={financingCoverageRequest?.profileId === profileId ? financingCoverageRequest.sequence : 0}
                    noiReviewRequest={noiReviewRequest?.profileId === profileId ? noiReviewRequest.sequence : 0}
                    onWorkingFinancingChange={setWorkingFinancing}
                    businessName={detail.intake.business_name || detail.intake.full_name}
                    canPublish={currentUser?.role === Role.SUPER_ADMIN}
                    canRecordTerms={isDealerFile && canUnderwrite}
                    canUnderwrite={canUnderwrite}
                    programReadiness={programReadiness}
                    onProgramReadinessChange={setProgramReadiness}
                    onRefreshProgramReadiness={refreshProgramReadiness}
                    canCreatePrograms={currentUser?.role === Role.SUPER_ADMIN}
                    programVertical={programVerticalForVariant(detail.intake.variant)}
                    intakeVariant={detail.intake.variant}
                    termSheet={termSheet}
                    renderFundingPackage={renderFundingPackage}
                    packageState={{
                      generated: Boolean(summary && packet),
                      inSync: packageInSync,
                      summaryVersion: summary ? artifactVersion(summary, summaryHistory.length) : null,
                      packetVersion: packet ? artifactVersion(packet, packetHistory.length) : null,
                    }}
                    focus={cockpitFocus}
                    onFocusHandled={() => setCockpitFocus(null)}
                    onRecordTerms={openTermSheet}
                    onEconomicsSaved={() => { void refreshUnderwritingInPlace(); void refreshProgramReadiness(); setFinancingRefreshRevision(value => value + 1); }}
                    termsKind={isDealerFile ? "production" : "client"}
                    onOpenEvidence={() => { setPrototypeView("workspace"); setSubmissionStep(2); }}
                    onOpenPackage={openPackageWorkspace}
                    packageRequest={packageRequest}
                    onCoverageNotice={setCoverageNotice}
                    onOpenClientDecision={() => openFinancialDecision()}
                  />
                <div className="grid g12" style={financialTab === "overview" ? undefined : { display: "none" }}>
                  <FileSection
                    id="readiness"
                    title="Capital readiness"
                    summary={"Financial intelligence, score and policy for this file"}
                    status={null}
                    open={uwSections.isOpen("readiness", false)}
                    onToggle={() => uwSections.toggle("readiness", false)}
                  >
                    <CapitalReadinessPanel profileId={profileId} refreshKey={financingRefreshRevision} locale={currentUser?.ui_locale === "es" ? "es" : "en"} canReview={canUnderwrite} />
                  </FileSection>
                </div>
                  </>}
                  decision={financialDecisionWorkspace}
                /> : <div className="empty">{underwritingLoading ? "Resolving the application profile..." : "The application profile could not be resolved."}</div>}
                </div>
              ) : null}
              {prototypeView === "underwriting" && canUnderwrite ? (
                <div className="grid g12">
                  <MiddeskResearch profileId={profileId} intakeId={detail.intake.id}
                    onSaveBusiness={canGovern ? onUpdateContact : undefined}
                    onEditContact={canGovern ? openContactEditor : undefined}
                    onBusinessDetailsSaved={() => void onRefresh()} fallback={notice => <Panel title="Extended Research" sub="Business research for underwriting.">
                    {notice}
                    <Btn onClick={() => setPrototypeView("financials")}>Open Financials</Btn>
                  </Panel>} />
                </div>
              ) : null}

              {prototypeView === "payments" && canViewPayments ? (
                <PaymentsWorkspace
                  compact
                  profileId={profileId}
                  sourceLabel={detail.intake.business_name || detail.intake.full_name}
                />
              ) : null}

              {prototypeView === "reviewer" && canUnderwrite ? (
                <Panel
                  title="Reviewer controls"
                  sub="Set the policy target, record internal notes, and make the desk's lifecycle decision. Deal economics are managed in Financials."
                  actions={<Btn variant="pri" onClick={saveUnderwritingDraft} disabled={underwritingLoading || underwritingSaving}>{underwritingSaving ? "Saving..." : "Save review"}</Btn>}
                >
                  {underwritingError ? <WarnLine>{underwritingError}</WarnLine> : null}
                  {underwritingLoading ? <div className="empty">Loading reviewer controls...</div> : (
                    <div className="grid g12">
                      <div className="terms-review-controls">
                        <FinancingProposalSummary value={currentFinancing} saved={underwriting?.financing} requestedAmount={detail.intake.requested_loan_amount} onEdit={requestSharedTerms} onCoverage={requestSharedCoverage} />
                        <div className="fldgrid two">
                          <Field label="Lifecycle status">
                            <Select aria-label="Lifecycle status" value={underwritingDraft.underwriting_status} onChange={(event) => setUnderwritingDraft({ ...underwritingDraft, underwriting_status: event.target.value as UnderwritingLifecycleStatus })}>
                              {PIPELINE_LIFECYCLE.map((item) => <option key={item.key} value={item.key} disabled={item.key === "closed_won" && closingFromTerms}>{item.label}</option>)}
                            </Select>
                          </Field>
                          <Field label="Policy target DSCR">
                            <Input aria-label="Policy target DSCR" inputMode="decimal" value={underwritingDraft.target_dscr} onChange={(event) => setUnderwritingDraft({ ...underwritingDraft, target_dscr: event.target.value })} placeholder="1.25" />
                          </Field>
                          <Field label="Funded amount" hint={closingFromTerms ? "Recorded from the funded term sheet at closing." : "Record the actual gross amount once the file is funded."}>
                            <Input aria-label="Funded amount" readOnly={closingFromTerms} type="number" inputMode="decimal" min="0" step="0.01" value={underwritingDraft.funded_amount} onChange={(event) => setUnderwritingDraft({ ...underwritingDraft, funded_amount: event.target.value })} placeholder="0.00" />
                          </Field>
                        </div>
                        <Field label="Reviewer notes" hint="Internal only — these notes never appear on the client PDF.">
                          <Textarea aria-label="Reviewer notes" rows={6} value={underwritingDraft.reviewer_notes} onChange={(event) => setUnderwritingDraft({ ...underwritingDraft, reviewer_notes: event.target.value })} placeholder="Record underwriting conditions, exceptions, committee notes, or close reason." />
                        </Field>
                      </div>
                      <div className="underwriting-close-actions">
                        <Btn onClick={() => changeUnderwritingStatus("term_sheet_provided")} disabled={underwritingSaving}>Term sheet provided</Btn>
                        <Btn onClick={() => changeUnderwritingStatus("approved")} disabled={underwritingSaving}>Approved</Btn>
                        {closingFromTerms
                          ? fileWorkspace && !fileWorkspace.pageMode ? <FileWorkspaceLink tool="terms">Review term sheet and closing</FileWorkspaceLink> : <Btn onClick={requestSharedTerms} disabled={underwritingSaving}>Review term sheet and closing</Btn>
                          : <Btn onClick={() => changeUnderwritingStatus("closed_won")} disabled={underwritingSaving}>Closed / funded</Btn>}
                        <Btn onClick={() => changeUnderwritingStatus("closed_lost")} disabled={underwritingSaving}>Closed lost</Btn>
                        <Btn className="danger" onClick={() => changeUnderwritingStatus("denied")} disabled={underwritingSaving}>Denied</Btn>
                      </div>
                    </div>
                  )}
                </Panel>
              ) : null}

              {prototypeView === "communications" ? (
                <div className="intake-communications">
                  {underwriting?.profile_id ? <ApplicationMissingItemCommunications profileId={underwriting.profile_id} /> : null}
                  <div className="intake-channel-tabs" role="tablist" aria-label="Intake communication channel">
                    {([['updates', 'Updates'], ['underwriter', 'Underwriter AI'], ['client', 'Client conversation'], ['email', 'Email'], ['partner', 'Partner channel'], ['internal', 'Internal notes']] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={communicationChannel === id} className={communicationChannel === id ? "on" : undefined} onClick={() => navigateCommunication(id)}>{label}{id === "client" ? <CommunicationUnreadBadge count={smsUnread} channel="SMS" /> : id === "email" ? <CommunicationUnreadBadge count={emailUnread} channel="email" /> : null}</button>)}
                  </div>
                  {communicationChannel === "updates" ? <FileTimeline profileId={profileId} tier="desk" refreshKey={fileRevision} /> : null}
                  {communicationChannel === "underwriter" ? (cockpitResponse && cockpitAdapter ? <div className="intake-underwriter-stage"><LeadCockpit financialProfileId={canUnderwrite ? profileId : null} canEditFinancials={canUnderwrite} onOpenFinancialAction={() => { setPrototypeView("financials"); requestSharedCoverage(); }} onOpenEvidence={openEvidenceFiles} hideFinancialForms reviewStanding={reviewStanding} response={cockpitResponse} adapter={cockpitAdapter} variant={detail.intake.variant} initialMessages={detail.messages} onResponse={handleCockpitResponse} onRequestRerun={onRerun} programReadiness={programReadiness} /></div> : <div className="empty">Loading the private underwriting conversation...</div>) : null}
                  {communicationChannel === "client" && cockpitAdapter ? <AIIntakeClientConversation adapter={cockpitAdapter} intakeId={detail.intake.id} profileId={underwriting?.profile_id ?? profileId} clientName={detail.intake.full_name} /> : null}
                  {communicationChannel === "email" ? communicationProfileId ? <AIIntakeEmailWorkspace key={communicationProfileId} profileId={communicationProfileId} intakeId={detail.intake.id} initialThreadId={initialEmailThreadId} onThreadNavigate={onEmailThreadNavigate} clientName={detail.intake.full_name} contactSuppressed={Boolean(detail.intake.client_contact_suppressed)} offerSelectionCount={availableOfferSelections.length} onComposeOffer={openCurrentOffersComposer} /> : <div className="empty">Email is unavailable until this file’s communication profile can be loaded.</div> : null}
                  {communicationChannel === "partner" ? <>
                    {canUnderwrite && currentUserState.authScope ? <OperatorPartnerComments
                      key={JSON.stringify([currentUserState.authScope, detail.intake.id])}
                      authScope={currentUserState.authScope}
                      intakeId={detail.intake.id}
                    /> : null}
                    <UnifiedThreadConversation threadId={`intake:${detail.intake.id}:partner`} emptyLabel="No dealer-partner messages yet." />
                  </> : null}
                  {communicationChannel === "internal" ? <UnifiedThreadConversation threadId={`intake:${detail.intake.id}:internal`} emptyLabel="No private internal notes yet." /> : null}
                </div>
              ) : null}

              {isDealerFile ? (
                <div hidden={prototypeView !== "production"}>
                <ProductionPackageTab intakeId={detail.intake.id} financialPlanDraft={currentFinancing?.plan} shareOpen={productionShareOpen} onShareClose={() => setProductionShareOpen(false)} termSheetOpen={productionTermSheetOpen} onTermSheetClose={closeTermSheet} />
                </div>
              ) : null}

              {prototypeView === "audit" ? (
                <Panel title="Audit trail">
                  <ApplicationAuditTimeline sourceKind="intake" sourceId={detail.intake.id} />
                </Panel>
              ) : null}
            </main>
            <aside className={cx(contextRailOpen ? "grid intake-file-context" : "intake-file-context-collapsed", panelStyles.contextRail)} aria-label="File contact details" ref={quidityFileDetails} tabIndex={-1}>
              <div className={panelStyles.railActions}>
                <button type="button" className="context-rail-expand" onClick={() => setContextRailOpen(open => !open)} aria-expanded={contextRailOpen} aria-label={contextRailOpen ? "Collapse file details" : "Expand file details"} title={contextRailOpen ? "Collapse file details" : "Expand file details"}>
                  <Icon name={contextRailOpen ? "chevR" : "chevL"} size={15} /><span>Contact</span>
                </button>
              </div>
              {contextRailOpen ? <div className={panelStyles.contactContents}>
                <Panel
                  title="Contact"
                  actions={
                    <IconBtn onClick={openContactEditor} aria-label="Edit contact details" title="Edit contact details">
                      <Icon name="pencil" size={14} />
                    </IconBtn>
                  }
                >
                  <Line label="Legal entity / LLC" value={detail.intake.business_name || "-"} />
                  {!merchantApplication && <FileEinControl profileId={profileId} canEdit={canUnderwrite} refreshKey={`${fileRevision}:${detail.intake.updated_at}:${detail.intake.business_name}:${detail.latest_review?.status}:${detail.files.map(file => `${file.id}:${file.status}`).join(",")}`} />}
                  {/* A real-estate file is about a property: it shows the property address, and business
                      details only where the file holds some. */}
                  {isRealEstate ? <PropertyAddressLine address={detail.intake.target_property_address} /> : null}
                  <BusinessContactDetails values={detail.intake} hideEmpty={isRealEstate} />
                  <Line label="Principal" value={principalName(detail.intake.full_name) || "Name needed"} />
                  <EmailContact email={detail.intake.email} onCompose={canUnderwrite ? () => setContactPopup("email") : undefined} />
                  <PhoneContact phone={detail.intake.phone} firstName={principalName(detail.intake.full_name).split(" ")[0]} onText={canUnderwrite ? () => setContactPopup("text") : undefined} />
                  {!merchantApplication && <>
                  <FundingRequestControl profileId={profileId} role={currentUser?.role} fallbackAmount={detail.intake.requested_loan_amount} onSaved={async () => { await onFundingRequestSaved?.(); await refreshProgramReadiness(); }} />
                  <Line label="Approved" value={underwriting?.approved_amount == null ? "Not approved" : formatMoney(underwriting.approved_amount)} />
                  <Line label="Accepted" value={underwriting?.accepted_amount == null ? "Not recorded" : formatMoney(underwriting.accepted_amount)} />
                  <Line label="Origination fee" value={projectedEconomics.originationPricing} />
                  <Line label="Consulting fee" value={projectedEconomics.consultingPricing} />
                  <Line label="Projected earnings" value={formatFeeMoney(projectedEconomics.total, projectedEconomics.currency)} />
                  <FileClosingMilestone milestone={economicsRow?.closing_milestone} />
                  <Line label="Purpose" value={detail.intake.loan_purpose || "-"} />
                  <Line label="Credit" value={detail.intake.estimated_credit_score ? String(detail.intake.estimated_credit_score) : "-"} />
                  </>}
                  <Line label="Source" value={detail.intake.referral_source || "Direct"} />
                  <Line label="Vertical" value={variantLabel(detail.intake.variant)} />
                </Panel>
                {canUnderwrite && !merchantApplication && detail.application_profile_id && <FileSsnPanel key={detail.application_profile_id} profileId={detail.application_profile_id} />}
                <FileTeamStrip profileId={profileId} canEdit={canUnderwrite} />
                {!merchantApplication && <ApplicationClassificationPanel sourceKind="intake" sourceId={detail.intake.id} />}
                <Panel title="Missing and blockers"><CompactList rows={missing.map((row) => ({ title: String(row.title || "Missing item"), body: String(row.detail || "") }))} empty={detail.latest_review ? "No blockers listed in the latest review." : "AI review has not run yet."} /></Panel>
              </div> : null}
            </aside>
          </div>
          {canUnderwrite ? <FileInternalNotesDock key={internalNotesScope} intakeId={detail.intake.id} open={internalNotesOpen} onOpenChange={setInternalNotesOpen} /> : null}
        </>
      )}

      <Drawer
        open={resendInvitationOpen}
        width="md"
        closeOnBackdrop={!resendInvitationSaving}
        onClose={() => { if (!resendInvitationSaving) setResendInvitationOpen(false); }}
        title="Resend invitation"
        headerActions={<ActionIcon icon="refresh" label={invitationRead.isError ? "Retry invitation status" : "Refresh invitation status"} onClick={() => void invitationRead.refetch()} busy={invitationRead.isFetching} disabled={resendInvitationSaving} />}
        footer={<><span className="sp" /><Btn disabled={resendInvitationSaving} onClick={() => setResendInvitationOpen(false)}>{resendInvitationResult ? "Done" : "Cancel"}</Btn>{!resendInvitationResult && invitationStatus?.can_resend ? <Btn variant="pri" disabled={resendInvitationSaving || invitationRead.isFetching} onClick={() => void resendClientInvitation()}>{resendInvitationSaving ? "Sending…" : "Resend invitation"}</Btn> : null}</>}
      >
        <div className="grid g12">
          {invitationRead.isFetching ? <p role="status">Checking invitation access…</p> : null}
          {invitationRead.isError ? <Callout tone="warn">Invitation access could not be checked. No invitation has been sent.</Callout> : null}
          {invitationStatus?.can_resend ? <><p>This client has never signed in. Email their secure application invitation to <strong>{invitationStatus.recipient_email}</strong>.</p><p className="sub">Their existing room link and PIN stay valid. Share the PIN separately.</p></> : invitationStatus ? <p>{invitationStatus.unavailable_reason || (invitationStatus.client_has_signed_in ? "This client has already signed in. Use a room reminder instead." : "An invitation cannot be resent for this file.")}</p> : null}
          {resendInvitationError ? <Callout tone="warn">{resendInvitationError}</Callout> : null}
          {resendInvitationResult ? <Callout tone={resendInvitationResult.overall_status === "success" ? "ok" : "warn"}>{resendInvitationResult.overall_status === "success" ? "The email provider accepted the invitation." : "The invitation was not accepted for delivery."}{resendInvitationResult.deliveries.map((receipt) => <div key={receipt.id}>{receipt.recipient_masked}: {receipt.detail}</div>)}</Callout> : null}
        </div>
      </Drawer>
      {detail && underwriting?.profile_id ? <OpenedWorkspace open={offerComposerOpen}><OfferDeliveryComposer
        profileId={underwriting.profile_id}
        clientName={detail.intake.full_name}
        open={offerComposerOpen && selectedOfferSelections.length > 0}
        selections={selectedOfferSelections}
        contactSuppressed={Boolean(detail.intake.client_contact_suppressed)}
        onClose={() => setOfferComposerOpen(false)}
        onSent={(receipt) => {
          setOfferDeliveryReceipt(receipt);
          setMerchantOfferStatus((current) => receipt.items.some((item) => item.kind === "merchant_offer") ? "sent" : current);
        }}
      /></OpenedWorkspace> : null}
      {detail ? <OpenedWorkspace open={notificationRoutingOpen}><IntakeNotificationRoutingDrawer
        open={notificationRoutingOpen}
        onClose={() => setNotificationRoutingOpen(false)}
        intakeId={detail.intake.id}
        fileLabel={detail.intake.business_name || detail.intake.full_name || "AI Intake file"}
      /></OpenedWorkspace> : null}
      <Drawer
        open={pendingApprovalPatch != null}
        onClose={cancelApproval}
        title="Record approval"
        sub={detail ? `${detail.intake.business_name || detail.intake.full_name || "This file"} will move from ${underwritingStatusLabel(underwriting?.underwriting_status)} to Approved.` : undefined}
        width="md"
        closeOnBackdrop={!underwritingSaving}
        footer={(
          <>
            <Btn style={{ minHeight: 44 }} onClick={cancelApproval} disabled={underwritingSaving}>Cancel</Btn>
            <span className="sp" />
            <Btn style={{ minHeight: 44 }} variant="pri" onClick={() => void confirmApproval()} disabled={underwritingSaving}>
              {underwritingSaving ? "Approving..." : "Confirm approval"}
            </Btn>
          </>
        )}
      >
        {underwritingError ? <WarnLine>{underwritingError}</WarnLine> : null}
        <div className="review-list" style={{ marginBottom: 16 }}>
          <div><b>Approval record</b></div>
          <div className="sub">The amount, optional DSCR, notes, and lifecycle change are saved together in one pipeline move.</div>
          <div className="sub">If this intake has no funding file, the move creates or reuses its linked funding loan.</div>
        </div>
        <PipelineApprovalFields
          value={approvalDraft}
          onChange={(value) => {
            setApprovalDraft(value);
            setApprovalError(null);
            setUnderwritingError(null);
          }}
          error={approvalError}
          autoFocus
        />
      </Drawer>
      <Toast msg={toast.msg} />
      <DriveFilePicker open={ingestPickerOpen} mode="ingest" busy={busy === "ingest"} maxSelect={50} onClose={() => setIngestPickerOpen(false)} selectedIds={ingestFiles.map((file) => file.id)} onPick={(file) => setIngestFiles((current) => current.some((item) => item.id === file.id) ? current : [...current, file])} onUnpick={(id) => setIngestFiles((current) => current.filter((file) => file.id !== id))} onConfirm={runIngest} />
      {detail && canDelete ? <ConfirmDeleteLeadModal open={confirmDeleteOpen} onClose={() => setConfirmDeleteOpen(false)} expectedName={detail.intake.business_name || detail.intake.full_name} onConfirm={async (name) => { await onConfirmDeletion(name); setConfirmDeleteOpen(false); }} /> : null}
      <ConfirmDialog open={sendReviewOpen} onClose={() => setSendReviewOpen(false)} title={`Send investor package to ${toEmails || "recipient"}`} body="This sends the reviewed message and selected package from the connected desk mailbox and records the delivery result." confirmLabel="Send package" busy={busy === "send"} onConfirm={() => { void sendEmail().then(() => setSendReviewOpen(false)); }} />
      <Drawer
        open={contactPopup === "text"}
        onClose={() => setContactPopup(null)}
        title={`Text ${detail?.intake.full_name || "the client"}`}
        sub="The client conversation. Replies go to their secure portal and, when they have agreed to texts, to their phone."
        width="lg"
        footer={<><Btn onClick={() => { setContactPopup(null); navigateCommunication("client"); }}>Open in Communications</Btn><span className="sp" /><Btn onClick={() => setContactPopup(null)}>Close</Btn></>}
      >
        {contactPopup === "text" && detail ? (
          cockpitAdapter ? (
            <AIIntakeClientConversation adapter={cockpitAdapter} intakeId={detail.intake.id} profileId={underwriting?.profile_id ?? null} clientName={detail.intake.full_name} preferSms />
          ) : <div className="empty"><span className="spinner solo" />Loading the client conversation...</div>
        ) : null}
      </Drawer>
      <Drawer
        open={contactPopup === "email"}
        onClose={() => setContactPopup(null)}
        title={`Email ${detail?.intake.full_name || "the client"}`}
        sub="Written from your connected mailbox and kept on the file."
        width="lg"
        footer={<><Btn onClick={() => { setContactPopup(null); navigateCommunication("email"); }}>Open in Communications</Btn><span className="sp" /><Btn onClick={() => setContactPopup(null)}>Close</Btn></>}
      >
        {contactPopup === "email" && detail ? (
          underwriting?.profile_id ? (
            <AIIntakeEmailWorkspace key={`popup-${underwriting.profile_id}`} profileId={underwriting.profile_id} intakeId={detail.intake.id} clientName={detail.intake.full_name} contactSuppressed={Boolean(detail.intake.client_contact_suppressed)} startComposing />
          ) : <div className="empty"><span className="spinner solo" />Loading email...</div>
        ) : null}
      </Drawer>
      <Drawer
        open={contactEditOpen}
        onClose={() => setContactEditOpen(false)}
        title="Edit contact and entity"
        sub="Update the intake record without changing other files owned by this client."
        width="md"
        footer={<><span className="sp" /><Btn onClick={() => setContactEditOpen(false)} disabled={contactSaving}>Cancel</Btn><Btn variant="pri" onClick={() => void saveContact()} disabled={contactSaving}>{contactSaving ? "Saving..." : "Save details"}</Btn></>}
      >
        <div className="fldgrid two">
          <Field label="Principal name"><Input aria-label="Principal name" value={contactDraft.full_name} onChange={(event) => setContactDraft({ ...contactDraft, full_name: event.target.value })} /></Field>
          <Field label="Legal entity / LLC"><Input aria-label="Legal entity / LLC" value={contactDraft.business_name} onChange={(event) => setContactDraft({ ...contactDraft, business_name: event.target.value })} /></Field>
          <Field label="Email"><Input aria-label="Email" type="email" value={contactDraft.email} onChange={(event) => setContactDraft({ ...contactDraft, email: event.target.value })} /></Field>
          <Field label="Mobile"><Input aria-label="Mobile" type="tel" value={contactDraft.phone} onChange={(event) => setContactDraft({ ...contactDraft, phone: event.target.value })} /></Field>
          {isRealEstate ? <div style={{ gridColumn: "1 / -1" }}><Field label="Property address" hint="The property this file is for."><Input aria-label="Property address" autoComplete="off" maxLength={PROPERTY_ADDRESS_MAX} placeholder="Number and street, city, state and ZIP" value={contactDraft.target_property_address} onChange={(event) => setContactDraft({ ...contactDraft, target_property_address: event.target.value })} /></Field></div> : null}
          <BusinessContactFields value={contactDraft} onChange={(patch) => setContactDraft((current) => ({ ...current, ...patch }))} />
          <Field label="Current requested amount" hint="Use the edit icon next to Current request in File details to update the amount and its use of funds together."><Input aria-label="Requested amount (read only)" value={formatMoney(detail?.intake.requested_loan_amount)} readOnly /></Field>
          <Field label="Estimated credit"><Input aria-label="Estimated credit" type="number" min="300" max="850" value={contactDraft.estimated_credit_score} onChange={(event) => setContactDraft({ ...contactDraft, estimated_credit_score: event.target.value })} /></Field>
          <Field label="Years in business"><Input aria-label="Years in business" type="number" min="0" max="150" step="0.5" value={contactDraft.years_in_business} onChange={(event) => setContactDraft({ ...contactDraft, years_in_business: event.target.value })} /></Field>
          <Field label="Website" hint="Type N/A if the business has none."><Input aria-label="Website" inputMode="url" value={contactDraft.business_website} onChange={(event) => setContactDraft({ ...contactDraft, business_website: event.target.value })} /></Field>
          <Field label="Loan purpose"><Input aria-label="Loan purpose" value={contactDraft.loan_purpose} onChange={(event) => setContactDraft({ ...contactDraft, loan_purpose: event.target.value })} /></Field>
          <Field label="Referral source"><Input aria-label="Referral source" value={contactDraft.referral_source} onChange={(event) => setContactDraft({ ...contactDraft, referral_source: event.target.value })} /></Field>
        </div>
        <Field label="About the business" hint="What the client does, in their words or yours."><Textarea aria-label="About the business" rows={3} maxLength={1000} value={contactDraft.business_description} onChange={(event) => setContactDraft({ ...contactDraft, business_description: event.target.value })} /></Field>
      </Drawer>
      <Drawer
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title="Request missing evidence"
        sub="Add a required item to the client room. The request is recorded in the room audit trail."
        width="md"
        closeOnBackdrop={!requestSaving}
        footer={requestResult ? <><span className="sp" /><Btn variant="pri" onClick={() => setRequestOpen(false)}>Done</Btn></> : <><span className="sp" /><Btn onClick={() => setRequestOpen(false)} disabled={requestSaving}>Cancel</Btn><Btn variant="pri" onClick={() => void createDocumentRequest()} disabled={requestSaving || requestDraft.name.trim().length < 2}>{requestSaving ? "Creating..." : "Create request"}</Btn></>}
      >
        {requestResult ? <div className="grid g12">
          <Callout tone={requestResult.overall_status === "success" ? "ok" : requestResult.overall_status === "failed" ? "bad" : "warn"} icon={<Icon name={requestResult.overall_status === "success" ? "check" : "alert"} size={16} />}>
            {requestResult.overall_status === "success" ? "The request was created and the provider accepted every selected delivery." : requestResult.overall_status === "partial" ? "The request was created, but one selected channel did not send." : requestResult.overall_status === "failed" ? "The request is in the room, but delivery was not accepted." : "The request is in the room and was not sent."}
          </Callout>
          <div className="request-delivery-results">{requestResult.deliveries.map((receipt) => <div key={receipt.id}><span className="request-delivery-icon"><Icon name={receipt.provider_accepted ? "check" : receipt.channel === "none" ? "link" : "alert"} size={14} /></span><div className="grow"><b>{receipt.channel === "none" ? "Created without sending" : receipt.channel.toUpperCase()} {receipt.recipient_masked ? `· ${receipt.recipient_masked}` : ""}</b><span className="sub">{receipt.detail || receipt.status} · {formatDateTime(receipt.created_at)}</span></div><CellChip tone={receipt.provider_accepted ? "ok" : receipt.channel === "none" ? "mut" : "bad"}>{receipt.status}</CellChip></div>)}</div>
          <Row><ActionIcon icon="copy" label={"Copy room link"} onClick={() => void navigator.clipboard.writeText(requestResult.room_url)} />{requestResult.deliveries.some((receipt) => receipt.channel !== "none" && !receipt.provider_accepted) ? <Btn onClick={() => void retryRequestDelivery()} disabled={requestSaving}><Icon name="refresh" size={14} />{requestSaving ? "Retrying..." : "Retry failed delivery"}</Btn> : null}</Row>
          <Callout tone="warn">The room PIN is never included in this email. Share it separately.</Callout>
        </div> : <div className="grid g12">
          <Field label="Document or information needed"><Input autoFocus value={requestDraft.name} onChange={(event) => setRequestDraft({ ...requestDraft, name: event.target.value })} placeholder="Current year profit and loss statement" /></Field>
          <Field label="Category"><Select value={requestDraft.category} onChange={(event) => setRequestDraft({ ...requestDraft, category: event.target.value })}><option>Business documents</option><option>Bank statements</option><option>Tax returns</option><option>Ownership</option><option>Collateral</option><option>Debts</option><option>Personal financials</option><option>Other</option></Select></Field>
          <Field label="Client instructions"><Textarea value={requestDraft.description} onChange={(event) => setRequestDraft({ ...requestDraft, description: event.target.value })} placeholder="Describe the period, entity, and pages needed." /></Field>
          <label className="verification-sms"><input type="checkbox" checked={requestDraft.allow_multiple_files} onChange={(event) => setRequestDraft({ ...requestDraft, allow_multiple_files: event.target.checked })} />Allow multiple files for this request</label>
          <div className="fldgrid two"><Field label="Recipient email"><Input type="email" value={requestDraft.recipient_email} onChange={(event) => setRequestDraft({ ...requestDraft, recipient_email: event.target.value })} /></Field><Field label="Recipient phone"><Input type="tel" value={requestDraft.recipient_phone} onChange={(event) => setRequestDraft({ ...requestDraft, recipient_phone: event.target.value })} /></Field></div>
          <div className="request-channel-options">
            <label className={cx("pick", requestDraft.email_room_link && "on")}><input type="checkbox" checked={requestDraft.email_room_link} onChange={(event) => setRequestDraft({ ...requestDraft, email_room_link: event.target.checked })} />Email room link</label>
            <label className={cx("pick", requestDraft.sms_reminder && "on")}><input type="checkbox" checked={requestDraft.sms_reminder} onChange={(event) => setRequestDraft({ ...requestDraft, sms_reminder: event.target.checked })} />SMS reminder when consent exists</label>
            <label className={cx("pick", !requestDraft.email_room_link && !requestDraft.sms_reminder && "on")}><input type="radio" checked={!requestDraft.email_room_link && !requestDraft.sms_reminder} onChange={() => setRequestDraft({ ...requestDraft, email_room_link: false, sms_reminder: false })} />Create without sending</label>
          </div>
          <Callout tone="warn" icon={<Icon name="alert" size={15} />}>This changes the client checklist immediately. Review the title and instructions before creating it.</Callout>
        </div>}
      </Drawer>
      <Drawer
        open={rotatePinOpen}
        onClose={() => setRotatePinOpen(false)}
        title={rotatePinDone ? "Room PIN rotated" : "Review before running"}
        sub={rotatePinDone ? "The previous PIN was invalidated immediately." : "Rotate the secure application-room PIN."}
        width="md"
        closeOnBackdrop={!rotatePinSaving}
        footer={<><span className="sp" />{rotatePinDone ? <Btn variant="pri" onClick={() => setRotatePinOpen(false)}>Done</Btn> : <><Btn onClick={() => setRotatePinOpen(false)} disabled={rotatePinSaving}>Cancel</Btn><Btn variant="pri" onClick={() => void rotateApplicationRoomPin()} disabled={rotatePinSaving || !/^\d{6}$/.test(rotatePin) || rotatePin !== rotatePinConfirm}>{rotatePinSaving ? "Rotating..." : "Rotate room PIN"}</Btn></>}</>}
      >
        {rotatePinDone ? <div className="grid g12"><Callout tone="ok" icon={<Icon name="check" size={16} />}>The new PIN is active. Share it separately from the room link.</Callout><div className="secure-room-created-grid"><div><span className="lbl">New room PIN</span><b className="secure-room-pin num">{rotatePin}</b><ActionIcon icon="copy" label={"Copy PIN"} onClick={() => void navigator.clipboard.writeText(rotatePin)} /></div></div></div> : <div className="grid g12"><Callout tone="warn" icon={<Icon name="alert" size={16} />}>This immediately invalidates the current PIN. Existing room URLs remain valid, but the client must use the new PIN.</Callout><div className="fldgrid two"><Field label="New six-digit PIN"><Input value={rotatePin} onChange={(event) => setRotatePin(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6} autoComplete="off" /></Field><Field label="Confirm PIN"><Input value={rotatePinConfirm} onChange={(event) => setRotatePinConfirm(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6} autoComplete="off" /></Field></div>{rotatePin && rotatePin.length < 6 ? <div className="sub" role="status">Enter all 6 digits.</div> : rotatePinConfirm.length === 6 && rotatePin !== rotatePinConfirm ? <div className="sub" role="status">The two PINs do not match.</div> : null}<div className="review-effects"><div><span>Actor</span><b>Current operator</b></div><div><span>Execution</span><b>Immediately</b></div><div><span>Reversible</span><b>Rotate again</b></div></div></div>}
      </Drawer>
      <OpenedWorkspace open={Boolean(openBucketId)}><BucketWorkspaceOverlay bucketId={openBucketId} onClose={() => setOpenBucketId(null)} /></OpenedWorkspace>
    </div>
  );

  return (
    <div className="panel" style={{ minHeight: 0 }}>
      <div className="panel-h" style={{ flexShrink: 0 }}>
        <div style={{ minWidth: 0 }}>
          <h3>{detail?.intake.business_name || principalName(detail?.intake.full_name) || "AI lead"}</h3>
          <p className="sub">
            {detail ? `${variantLabel(detail.intake.variant)} · ${detail.intake.email}` : "Loading"}
          </p>
        </div>
        <span className="sp" />
        <Btn
          aria-label="Messages with the referral partner"
          title="Messages with the referral partner"
          onClick={() => setNotesOpen(true)}
        >
          <Icon name="chat" size={14} /> Messages
          {detail?.notes && detail.notes.length > 0 ? (
            <span className="cnt sm">{detail.notes.length}</span>
          ) : null}
        </Btn>
        {detail ? (
          <Select
            value={detail.intake.outcome_status}
            disabled={outcomeBusy || detail.intake.outcome_status === "screening"}
            onChange={(e) => changeOutcomeStatus(e.target.value)}
            aria-label="Outcome status"
          >
            <option value="screening">Screening</option>
            <option value="submitted">Submitted</option>
            <option value="closed">Closed</option>
            <option value="denied">Denied</option>
          </Select>
        ) : null}
        {detail ? (
          <Select
            value={detail.intake.preferred_language}
            disabled={languageBusy}
            onChange={(e) => changeLanguage(e.target.value)}
            title="Client language"
            aria-label="Client language"
          >
            <option value="en">English</option>
            <option value="es">Español</option>
          </Select>
        ) : null}
        {detail?.intake.delete_requested_at ? (
          <CellChip tone="warn" title={`Requested by ${detail.intake.delete_requested_by || "unknown"} on ${new Date(detail.intake.delete_requested_at).toLocaleString()}`}>
            Partner requested delete
          </CellChip>
        ) : null}
        {canDelete ? <Btn disabled={deletionBusy} onClick={() => setConfirmDeleteOpen(true)}>Archive lead</Btn> : null}
        {canDelete && detail?.intake.delete_requested_at ? (
          <Btn disabled={deletionBusy} onClick={handleCancelDeletionRequest}>Keep</Btn>
        ) : null}
        <IconBtn aria-label="Close" title="Close" onClick={onClose}>
          <Icon name="x" size={16} />
        </IconBtn>
      </div>
      {loading || !detail ? (
        loading ? <PreparationProgress title="Opening file" description="Loading the application, linked evidence and financial workspace." /> : null
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div className="row" style={{ flexShrink: 0, padding: "12px 16px 0" }}>
            <Seg
              value={activeTab}
              onChange={setActiveTab}
              ariaLabel="Lead view"
              options={[
                { value: "conversation", label: "Conversation" },
                { value: "workspace", label: "Workspace" },
              ]}
            />
          </div>
          {activeTab === "workspace" ? (
            <div className="row" style={{ flexShrink: 0, padding: "10px 16px 12px", borderBottom: "1px solid var(--line)" }}>
              <Seg
                value={workspaceSub}
                onChange={setWorkspaceSub}
                ariaLabel="Workspace section"
                options={[
                  { value: "overview", label: "Overview" },
                  { value: "documents", label: "Documents" },
                  { value: "client", label: "Client conversation" },
                  { value: "credit", label: "Credit" },
                  { value: "contracts", label: "Contracts" },
                  { value: "package", label: "Package" },
                ]}
              />
            </div>
          ) : (
            <div style={{ flexShrink: 0, borderBottom: "1px solid var(--line)", marginTop: 12 }} />
          )}
          <div style={{ flex: 1, minHeight: 0, padding: 16, display: "grid", gap: 14, overflowY: "auto" }}>
          <Row>
            <CellChip tone={probabilityTone(String(result?.probability_status || ""))}>
              {String(result?.probability_status || "No screen yet")}
            </CellChip>
            <CellChip tone={detail.intake.call_booked ? "ok" : "mut"}>
              {detail.intake.call_booked ? "Call booked" : "Call not booked"}
            </CellChip>
          </Row>

          {activeTab === "conversation" ? (
            cockpitResponse && cockpitAdapter ? (
              <div style={{ flex: 1, minHeight: 460, position: "relative", overflow: "hidden" }}>
                <LeadCockpit
                  financialProfileId={canUnderwrite ? profileId : null}
                  canEditFinancials={canUnderwrite}
                  onOpenFinancialAction={() => { setPrototypeView("financials"); requestSharedCoverage(); }}
                  onOpenEvidence={openEvidenceFiles}
                  hideFinancialForms
                  response={cockpitResponse}
                  adapter={cockpitAdapter}
                  variant={detail.intake.variant}
                  initialMessages={detail.messages}
                  onResponse={handleCockpitResponse}
                  onRequestRerun={onRerun}
                  reviewStanding={reviewStanding}
                  programReadiness={programReadiness}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => setNotesOpen((v) => !v)}
                  aria-label={notesOpen ? "Hide referral partner messages" : "Show referral partner messages"}
                  style={{
                    position: "absolute",
                    top: "50%",
                    right: notesOpen ? 360 : 0,
                    transform: "translateY(-50%)",
                    zIndex: 21,
                    flexDirection: "column",
                    transition: "right 200ms ease",
                  }}
                >
                  <Icon name={notesOpen ? "chevR" : "chevL"} size={12} />
                  <span style={{ writingMode: "vertical-rl" }}>
                    Partner messages{detail.notes?.length ? ` (${detail.notes.length})` : ""}
                  </span>
                </button>
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: 0,
                    width: 360,
                    zIndex: 20,
                    display: "grid",
                    transform: notesOpen ? "translateX(0)" : "translateX(100%)",
                    transition: "transform 200ms ease",
                    boxShadow: notesOpen ? "-8px 0 24px rgba(0,0,0,0.18)" : "none",
                  }}
                >
                  <LeadNotesPanel
                    notes={detail.notes ?? []}
                    onPost={postNote}
                    posting={notesPosting}
                    error={notesError}
                    subtitle="Private channel with this lead's referral partner — never visible to the client."
                    emptyLabel="No messages yet. Start the conversation with this lead's referral partner."
                  />
                </div>
              </div>
            ) : (
              <span className="sub">Loading conversation…</span>
            )
          ) : null}

          {activeTab === "workspace" && workspaceSub === "overview" ? (
            <>
              {merchantApplication ? <MerchantApplicationSummary application={merchantApplication} contact={detail.intake} onOpenReports={() => setWorkspaceSub("documents")} /> : null}
              <InfoBlock title="Contact">
                <Line label="Name" value={principalName(detail.intake.full_name) || "Name needed"} />
                <Line label="Email" value={detail.intake.email} />
                <Line label="Phone" value={detail.intake.phone || "-"} />
                <FundingRequestControl profileId={profileId} role={currentUser?.role} fallbackAmount={detail.intake.requested_loan_amount} onSaved={async () => { await onFundingRequestSaved?.(); await refreshProgramReadiness(); }} />
                <Line label="Use of funds" value={detail.intake.loan_purpose || "-"} />
                <Line label="Referral" value={detail.intake.referral_source || "-"} />
              </InfoBlock>

              <InfoBlock title="Actions">
                <Row>
                  <Btn variant="pri" onClick={onRerun} disabled={rerunning || mcaAutoReviewBlocked}>
                    {mcaAutoReviewBlocked ? "Automatic review disabled" : rerunning ? "Re-running AI review…" : "Re-run AI review on latest uploads"}
                  </Btn>
                  <ActionIcon icon="download" label={"Export intelligence PDF"} disabled={busy !== "" || zipBusy} onClick={() => void prepareArtifact("export", "Preparing intelligence PDF", "Rendering the file’s intelligence report for download.", "Intelligence PDF download started", onExport)} />
                  <Btn onClick={() => setOpenBucketId(detail.intake.bucket_id)}>Open documents</Btn>
                  <ActionIcon icon="link" label={"Link room"} onClick={onLinkBucketIntake} />
                  <ActionIcon icon="copy" label={"Copy room ID"} onClick={() => navigator.clipboard.writeText(detail.intake.bucket_id)} />
                </Row>
                {detail.latest_review?.status ? (
                  <StatusLine className="mt" tone={detail.latest_review.status === "failed" ? "bad" : "mut"}>
                    Latest review: {detail.latest_review.status}
                    {detail.latest_review.error ? ` — ${detail.latest_review.error}` : ""}
                  </StatusLine>
                ) : null}
              </InfoBlock>

              <InfoBlock title="AI next step">
                <p>{String(result?.one_next_step || result?.executive_summary || "Awaiting AI review.")}</p>
              </InfoBlock>

              <InfoBlock title="Evidence coverage">
                <CompactList rows={arrayOfRecords(evidence?.baseline_coverage).map((row) => ({
                  title: String(row.category || "Evidence"),
                  body: `${String(row.status || "unclear")} · ${Array.isArray(row.evidence) ? row.evidence.join(" | ") : String(row.evidence || row.gap || "")}`,
                }))} empty="No evidence map yet." />
              </InfoBlock>

              <InfoBlock title="Missing / blockers">
                <CompactList rows={missing.map((row) => ({ title: String(row.title || "Missing item"), body: String(row.detail || "") }))} empty="No missing items listed." />
              </InfoBlock>

              <InfoBlock title="Strengths / risks">
                <CompactList rows={[...strengths.map((item) => ({ title: "Strength", body: item })), ...risks.map((item) => ({ title: "Risk", body: item }))]} empty="Awaiting strengths and risks." />
              </InfoBlock>
            </>
          ) : null}

          {activeTab === "workspace" && workspaceSub === "documents" ? (
            <InfoBlock title={`Uploaded files (${evidenceFileCount})`}>
              <div className="grid g10">
                <Row>
                  <span className="sub" style={{ flex: 1, minWidth: 200 }}>
                    Import files from your Google Drive so the AI reads and learns from them — imported files are analyzed and folded into the review, just like uploads.
                  </span>
                  <Btn
                    disabled={busy !== ""}
                    title="Pick files from your connected Google Drive to analyze with the AI"
                    onClick={() => setIngestPickerOpen(true)}
                  >
                    {busy === "ingest" ? <><Spinner /> Importing…</> : `Add from Google Drive${ingestFiles.length ? ` (${ingestFiles.length})` : ""}`}
                  </Btn>
                </Row>
                <div>
                  {evidenceFiles.length ? evidenceFiles.slice(0, 60).map((file) => (
                    <div key={file.id} className="filerow">
                      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.zip_entry_path || file.file_name}</span>
                      <span className="sub">{formatSize(file.size_bytes)}</span>
                    </div>
                  )) : <span className="sub">No uploaded files yet.</span>}
                </div>
              </div>
            </InfoBlock>
          ) : null}

          {activeTab === "workspace" && workspaceSub === "client" && cockpitAdapter ? (
            <AIIntakeClientConversation adapter={cockpitAdapter} intakeId={detail.intake.id} profileId={underwriting?.profile_id ?? null} clientName={detail.intake.full_name} />
          ) : null}

          {activeTab === "workspace" && workspaceSub === "credit" ? (
            <div className="grid">
              <LeadCreditPanel intakeId={detail.intake.id} />
              {!isRealEstate ? <LeadProgramFitPanel intakeId={detail.intake.id} /> : null}
              {isRealEstate ? <LeadDscrPanel intakeId={detail.intake.id} /> : null}
            </div>
          ) : null}

          {activeTab === "workspace" && workspaceSub === "contracts" ? (
            <LeadContractsPanel intakeId={detail.intake.id} />
          ) : null}

          {activeTab === "workspace" && workspaceSub === "package" ? (
            <>
              {/* Step 0 — Prequalification draft (real estate only — the AI also
                  auto-drafts this in chat once baseline+credit+details are ready;
                  this button lets an admin draft or redraft it manually). */}
              {isRealEstate ? (
                <InfoBlock title="0 · Prequalification draft">
                  <div className="grid g10">
                    <span className="sub">
                      A borrower-facing preliminary prequalification — program fit, sizing, and next step. The AI also generates this automatically in chat once baseline documents, the credit pull, and the down payment/prior-ownership/property-type details are all on file.
                    </span>
                    <Row>
                      <Btn variant="pri" onClick={() => void prepareArtifact("prequal", "Preparing prequalification", "Drafting the preliminary report from the file’s analyzed evidence.", "Prequalification drafted", onGeneratePrequalification)} disabled={busy !== "" || zipBusy}>
                        {busy === "prequal" ? <><Spinner /> Drafting…</> : prequalification ? "Redraft prequalification" : "Draft prequalification"}
                      </Btn>
                      <CellChip tone={prequalification ? "ok" : "mut"}>{prequalification ? "Ready" : "Not started"}</CellChip>
                      {prequalification ? <ActionIcon icon="copy" label={"Copy text"} onClick={() => copyText("Prequalification", prequalification.body_text || String(prequalification.body_json?.prequalification_summary || ""))} /> : null}
                    </Row>
                    {prequalification ? (
                      <div className="card grid g6" style={{ maxHeight: 260, overflowY: "auto" }}>
                        <strong>{prequalification.title}</strong>
                        <p style={{ whiteSpace: "pre-wrap" }}>{prequalification.body_text || String(prequalification.body_json?.prequalification_summary || "")}</p>
                        <span className="sub">Generated {formatDateTime(prequalification.created_at)}</span>
                      </div>
                    ) : <span className="sub">Draft a preliminary prequalification from the analyzed evidence.</span>}
                  </div>
                </InfoBlock>
              ) : null}

              {/* Step 1 — Executive summary (short on-screen narrative) */}
              <InfoBlock title="1 · Executive summary">
                <div className="grid g10">
                  <span className="sub">
                    A short credit-officer memo in plain prose — read it here and copy it into notes or a message. It also becomes the opening of the lender packet PDF in step 2.
                  </span>
                  <Row>
                    <Btn variant="pri" onClick={() => void prepareArtifact("summary", "Preparing executive summary", "Building the credit brief from the file’s analyzed evidence.", "Executive summary ready", onGenerateSummary)} disabled={busy !== "" || zipBusy}>
                      {busy === "summary" ? <><Spinner /> Generating…</> : summary ? "Regenerate summary" : "Generate executive summary"}
                    </Btn>
                    <CellChip tone={summary ? "ok" : "mut"}>{summary ? "Ready" : "Not started"}</CellChip>
                    {summary ? <ActionIcon icon="copy" label={"Copy summary"} onClick={() => copyText("Summary", summary.body_text || String(summary.body_json?.executive_summary || ""))} /> : null}
                    {summary?.title ? <ActionIcon icon="copy" label={"Copy title"} onClick={() => copyText("Title", summary.title)} /> : null}
                  </Row>
                  {summary ? (
                    <div className="card grid g6" style={{ maxHeight: 260, overflowY: "auto" }}>
                      <strong>{summary.title}</strong>
                      <p style={{ whiteSpace: "pre-wrap" }}>{summary.body_text || String(summary.body_json?.executive_summary || "")}</p>
                      <span className="sub">Generated {formatDateTime(summary.created_at)}</span>
                    </div>
                  ) : <span className="sub">Generate a polished underwriter summary from the analyzed evidence.</span>}
                </div>
              </InfoBlock>

              {/* Step 2 — Lender packet PDF (the full branded document) */}
              <InfoBlock title="2 · Lender packet PDF">
                <div className="grid g10">
                  <span className="sub">
                    The full branded document for a bank underwriter — landscape, white background, month-over-month bank charts (deposits, withdrawals, ending balance), a 2-year tax summary, Excel-style tables, our logo, and a CONFIDENTIAL watermark. Sensitive account and ID numbers are redacted.
                  </span>
                  <Row>
                    <Btn variant="pri" onClick={() => void prepareArtifact("packet", "Preparing lender package", "Rendering the financial report and supporting schedules.", "Lender packet ready", onGeneratePacket)} disabled={busy !== "" || zipBusy}>
                      {busy === "packet" ? <><Spinner /> Generating…</> : packet ? "Regenerate packet" : "Generate lender packet PDF"}
                    </Btn>
                    <CellChip tone={packet ? "ok" : "mut"}>{packet ? "Ready" : "Not started"}</CellChip>
                    {packet?.download_url ? <ActionIcon icon="download" label={"Download / preview PDF"} href={packet.download_url} target="_blank" rel="noreferrer" className="btn" /> : null}
                    {packet ? <span className="sub">{formatDateTime(packet.created_at)}</span> : null}
                  </Row>
                </div>
              </InfoBlock>

              {/* Step 3 — Ship it: full package + copy affordances */}
              <InfoBlock title="3 · Ship the package">
                <div className="grid g10">
                  <Row>
                    <ActionIcon icon="download" tone="pri" label={zipBusy ? "Building ZIP…" : "Download full package (.zip)"} busy={zipBusy} onClick={downloadZip} disabled={busy !== ""} />
                    <ActionIcon icon="link" label={"Link room"} onClick={onLinkBucketIntake} />
                    <ActionIcon icon="copy" label={"Copy room ID"} onClick={() => copyText("Room ID", detail.intake.bucket_id)} />
                  </Row>
                  <p className="sub">
                    The ZIP bundles every uploaded document, the lender packet PDF, the executive summary, and an editable email template — ready to attach, upload, or archive anywhere.
                  </p>
                </div>
              </InfoBlock>

              {/* Step 4 — Draft, then either copy to your inbox OR send from your connected Gmail */}
              <InfoBlock title="4 · Email — draft, then copy or send">
                <div className="grid g10">
                  <span className="sub">
                    Draft a lender/vendor email from the analyzed evidence. Copy the subject and body into your own mail client, or add recipients below and send it from your connected Gmail with the current investor report or legacy lender packet and any selected Google Drive files attached.
                  </span>

                  <div className="grid g6">
                    <Row>
                      <Lbl>Subject</Lbl>
                      <span className="sp" />
                      <CopyIconButton disabled={!subject.trim()} onCopy={() => copyText("Subject", subject)} />
                    </Row>
                    <Input value={subject} maxLength={512} onChange={(event) => setSubject(event.target.value)} placeholder="Email subject line" aria-label="Email subject line" />
                  </div>

                  <div className="grid g6">
                    <Row>
                      <Lbl>Body</Lbl>
                      <span className="sp" />
                      <CopyIconButton disabled={!body.trim()} onCopy={() => copyText("Body", body)} />
                    </Row>
                    <Textarea value={body} maxLength={12000} onChange={(event) => setBody(event.target.value)} placeholder="Prepare a draft, or write the email body here" aria-label="Email body" style={{ minHeight: 200, resize: "vertical" }} />
                  </div>

                  {/* Recipients — only used by the "Send via your Gmail" path. */}
                  <div className="fldgrid two">
                    <Field label="To">
                      <Input value={toEmails} onChange={(e) => setToEmails(e.target.value)} placeholder="lender@bank.com" />
                    </Field>
                    <Field label="Cc (optional)">
                      <Input value={ccEmails} onChange={(e) => setCcEmails(e.target.value)} placeholder="comma-separated" />
                    </Field>
                  </div>

                  {/* Selected Google Drive attachments */}
                  {driveFiles.length > 0 ? (
                    <Row>
                      {driveFiles.map((f) => (
                        <span key={f.id} className="chip">
                          <span style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                          <Linky
                            aria-label={`Remove ${f.name}`}
                            onClick={() => setDriveFiles((prev) => prev.filter((x) => x.id !== f.id))}
                          >
                            ×
                          </Linky>
                        </span>
                      ))}
                    </Row>
                  ) : null}

                  {/* Attachments + secure-bucket access — controls what actually
                      goes out when "Send via your Gmail" is used. */}
                  <div className="card grid g8">
                    <Lbl>Attach to the email</Lbl>
                    <div>
                      <label className={cx("pick", attachPacket && "on")}>
                        <input type="checkbox" checked={attachPacket} onChange={(e) => setAttachPacket(e.target.checked)} /> {condensedInvestorReport ? "Investor report PDF (up to 5 pages)" : "Lender packet PDF"}
                      </label>
                      <label className={cx("pick", attachSummary && "on")}>
                        <input type="checkbox" checked={attachSummary} onChange={(e) => setAttachSummary(e.target.checked)} /> Executive summary PDF
                      </label>
                      <label className={cx("pick", attachZip && "on")}>
                        <input type="checkbox" checked={attachZip} onChange={(e) => setAttachZip(e.target.checked)} /> Full package (.zip)
                      </label>
                    </div>
                    <Row>
                      <Lbl>Room access</Lbl>
                      <Select value={bucketAccess} onChange={(e) => setBucketAccess(e.target.value as BucketAccessMode)} aria-label="Room access" style={{ minWidth: 210 }}>
                        <option value="login">Vendor login link (invited email)</option>
                        <option value="passcode">Link + access code (no login)</option>
                        <option value="none">No room access</option>
                      </Select>
                      <span className="sub">
                        {bucketAccess === "passcode"
                          ? "A one-time access code is generated and included in the email."
                          : bucketAccess === "login"
                            ? "Recipient logs in with their invited vendor email."
                            : "The email carries only the attachments above."}
                      </span>
                    </Row>
                    <span className="sub">
                      Files over 8&nbsp;MB (or a combined set over ~18&nbsp;MB) fall back to the secure room link instead of attaching.
                    </span>
                  </div>

                  <Row>
                    <Btn variant="pri" onClick={async () => { setBusy("preview"); try { await previewEmail(); toast.show("Draft ready"); } finally { setBusy(""); } }} disabled={busy !== ""}>
                      {busy === "preview" ? <><Spinner /> Drafting…</> : (subject || body) ? "Regenerate draft" : "Draft email with AI"}
                    </Btn>
                    <Btn
                      disabled={busy !== "" || !subject.trim() || !body.trim() || !toEmails.trim()}
                      title={!subject.trim() || !body.trim() ? "Draft a subject and body first" : !toEmails.trim() ? "Add at least one recipient in the To field" : "Send from your connected Gmail (falls back to firm email)"}
                      onClick={sendEmail}
                    >
                      {busy === "send" ? <><Spinner /> Sending…</> : "Send via your Gmail"}
                    </Btn>
                    <Btn
                      disabled={busy !== ""}
                      title="Attach files from your connected Google Drive"
                      onClick={() => setDrivePickerOpen(true)}
                    >
                      Attach from Drive{driveFiles.length ? ` (${driveFiles.length})` : ""}
                    </Btn>
                    <Btn
                      disabled={!bookingLink.data?.url}
                      title={bookingLink.data?.url ? "Append your booking link to the body" : "Enable your Booking Page first (Booking Page in the sidebar)"}
                      onClick={() => {
                        const url = bookingLink.data?.url;
                        if (!url) return;
                        setBody((b) => `${b}${b && !b.endsWith("\n") ? "\n\n" : ""}Book a time with me: ${url}`);
                        toast.show("Booking link inserted");
                      }}
                    >
                      Insert booking link
                    </Btn>
                  </Row>
                </div>
              </InfoBlock>

              {/* Final step — assemble the normalized JSON payload for the
                  banker's own intake system. Dealer leads only, mirroring the
                  Program Fit panel's dealer-only gate. */}
              {!isRealEstate ? (
                <InfoBlock title="Prepare banker submission">
                  <div className="grid g10">
                    <span className="sub">
                      Assemble a normalized JSON payload — borrower, entity, key metrics, and program fit — for
                      an admin to hand to the banker's own intake system. Identifiers entered in the submission modal
                      are used only for that export.
                    </span>
                    <div>
                      <Btn variant="pri" onClick={() => setBankerModalOpen(true)}>
                        Open banker submission
                      </Btn>
                    </div>
                  </div>
                </InfoBlock>
              ) : null}
            </>
          ) : null}
          </div>
        </div>
      )}
      {/* Toast mounted at Card level so success/error messages show on every
          tab (Documents ingest, Overview, etc.), not just the package composer. */}
      <Toast msg={toast.msg} />
      <DriveFilePicker
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        selectedIds={driveFiles.map((f) => f.id)}
        onPick={(file) => {
          setDriveFiles((prev) => (prev.some((f) => f.id === file.id) ? prev : [...prev, file]));
        }}
        onUnpick={(id) => setDriveFiles((prev) => prev.filter((f) => f.id !== id))}
      />
      <DriveFilePicker
        open={ingestPickerOpen}
        mode="ingest"
        busy={busy === "ingest"}
        maxSelect={50}
        onClose={() => setIngestPickerOpen(false)}
        selectedIds={ingestFiles.map((f) => f.id)}
        onPick={(file) => {
          setIngestFiles((prev) => {
            if (prev.some((f) => f.id === file.id)) return prev;
            if (prev.length >= 50) return prev;
            return [...prev, file];
          });
        }}
        onUnpick={(id) => setIngestFiles((prev) => prev.filter((f) => f.id !== id))}
        onConfirm={runIngest}
      />
      {detail ? (<OpenedWorkspace open={bankerModalOpen}>
        <BankerSubmissionModal
          open={bankerModalOpen}
          onClose={() => setBankerModalOpen(false)}
          intakeId={detail.intake.id}
        /></OpenedWorkspace>
      ) : null}
      {detail && canDelete ? (
        <ConfirmDeleteLeadModal
          open={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          expectedName={detail.intake.business_name || detail.intake.full_name}
          onConfirm={async (confirmName) => {
            await onConfirmDeletion(confirmName);
            setConfirmDeleteOpen(false);
          }}
        />
      ) : null}
      <OpenedWorkspace open={Boolean(openBucketId)}><BucketWorkspaceOverlay bucketId={openBucketId} onClose={() => setOpenBucketId(null)} /></OpenedWorkspace>
    </div>
  );
}
