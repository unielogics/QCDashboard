"use client";

import { requestedProgramLabel } from "@/lib/requestedProgramLabel";

import { asksBusinessProfile, emptyBusinessProfile, newBusinessProfileBody, newBusinessProfileProblem, type NewBusinessProfile } from "@/lib/businessProfile";
import { PROPERTY_ADDRESS_MAX, cleanPropertyAddress, propertyAddressProblem } from "@/lib/subjectProperty";
import { BusinessProfileFields } from "@/components/intake/BusinessProfileFields";

// Referral portal: start program-specific applications on
// behalf of your own clients, chat/upload/run-review on them, and leave
// internal notes with the underwriting team. Curated subset of the admin
// "AI Underwriter Leads" cockpit — no credit-pull, program-fit, vendor-email,
// exports, or client-thread reply here; those stay admin-only. Every fetch in
// this file targets /broker/ai-underwriter-leads* only, by construction — the
// one exception is the read-only file lookup behind the Updates tab
// (/application-profiles/find), which the backend scopes to files the partner
// may already see and never creates.
//
// Styling only: migrated off the inline `t.*` token objects onto the plain-CSS
// design system. The outcome board is `.kcol` / `.kcard` — the kanban column
// and tile the sheet already carries for /pipeline — so a dealer partner's
// board and an operator's board are visibly the same object. Behaviour,
// endpoints, the DEALER_PARTNER gate and both deep links are unchanged.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { PartnerFileDirectory } from "@/components/broker/workspace/PartnerFileDirectory";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import type { PartnerLead, PartnerProspect } from "@/lib/partnerWorkspace";
import { usePartnerFirmWorkspace, usePartnerRead } from "@/hooks/usePartnerRead";
import { PartnerRoomAccess } from "@/components/broker/workspace/PartnerRoomAccess";
import { PartnerMessageAccess } from "@/components/broker/workspace/PartnerMessageAccess";
import { PartnerDocuments } from "@/components/broker/workspace/PartnerDocuments";
import { PartnerFinancials } from "@/components/broker/workspace/PartnerFinancials";
import { PartnerFileOverview, PartnerEnableFinancials } from "@/components/broker/workspace/PartnerFileOverview";
import {
  Btn,
  Callout,
  Card,
  CellChip,
  Field,
  Input,
  Select,
  StatusLine,
  type ChipTone,
} from "@/components/ds";
import { Modal } from "@/components/design-system/Modal";
import { Tabs, type TabOption } from "@/components/design-system/Tabs";
import { IconButton } from "@/components/design-system/IconButton";
import { ConfirmDialog } from "@/components/design-system/ConfirmDialog";
import { useUI } from "@/store/ui";
import { ApiError } from "@/lib/api";
import { OriginatorFileDirectory } from "@/components/broker/workspace/OriginatorFileDirectory";
import { canUseReferralIntake, isReferralPartner } from "@/lib/roleAccess";
import Link from "next/link";
import { useReferralPrograms, REFERRAL_TYPE_LABELS } from "@/hooks/useReferralPrograms";
import { MAIN_STREET_INTENTS } from "@/lib/intakeIndustries";
import { useCurrentUser } from "@/hooks/useApi";
import { useReviewStanding } from "@/hooks/useReviewStanding";
import type { ReviewStanding } from "@/lib/reviewStanding";
import { usePartnerApi, isPartnerAbort } from "@/hooks/usePartnerApi";
import { LeadCockpit, type LeadCockpitAdapter } from "@/components/admin/LeadCockpit";
import { RunReviewDialog, type ReviewProgress } from "@/components/admin/RunReviewDialog";
import { LeadNotesPanel, type LeadNote } from "@/components/broker/LeadNotesPanel";
import { PartnerProductionPackageTab } from "@/components/broker/PartnerProductionPackageTab";
import { FileTimeline } from "@/components/file/FileTimeline";
import type { IntakeResponse } from "@/lib/intake";
import { validPhone } from "@/lib/formCoerce";

type LeadRow = {
  id: string;
  // The server returns all intake variants owned by the current partner.
  variant?: string;
  requested_program_names?: string[] | null;
  requested_program_name?: string | null;
  bucket_id: string;
  bucket_name: string;
  full_name: string;
  email: string;
  phone?: string | null;
  business_name?: string | null;
  status: string;
  outcome_status: string;
  probability_status?: string | null;
  one_next_step?: string | null;
  file_count: number;
  missing_required_count: number;
  updated_at: string;
  channel_unread_count?: number;
};


// Files & Review | Messages | Production package (dealer-variant leads only) | Updates.
type DetailTab = "overview" | "financials" | "files" | "messages" | "production" | "updates";

// The file record behind the open lead, resolved lazily when its Updates tab
// is opened: `id` is null when nobody has opened this intake as a file yet.
type LeadFileProfile = { intakeId: string; id: string | null };

function isDealerVariant(variant?: string | null): boolean {
  return variant === "dealer_gatekeeper_v1";
}

type RequestedDoc = { id: string; name: string; description?: string | null; required: boolean; status: string };
type UploadedFile = {
  id: string;
  requested_document_id?: string | null;
  parent_zip_file_id?: string | null;
  zip_entry_path?: string | null;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
};

type LeadDetail = {
  application_profile_id?: string | null;
  financial_access_available?: boolean;
  upload_url?: string | null;
  room_delivery_detail?: string | null;
  intake: LeadRow & {
    loan_purpose?: string | null;
    result_snapshot?: Record<string, unknown> | null;
  };
  requested_documents: RequestedDoc[];
  files: UploadedFile[];
  latest_review?: { status: string; result?: Record<string, unknown> | null; error?: string | null } | null;
  messages?: Array<{ id: string; role: string; content: string; created_at: string }>;
  notes?: LeadNote[];
};

// An operating business states its business profile; a real-estate referral
// states the property it is for and has no business profile.
type CreateLeadPayload = Partial<NewBusinessProfile> & {
  prospect_id?: string;
  variant: string;
  program_key: string;
  full_name: string;
  email: string;
  phone: string;
  business_name?: string;
  investor_name?: string;
  target_property_address?: string;
  requested_amount?: number;
  industry?: string;
  intent?: string;
  notify_client: boolean;
  invitation_channels: ("email" | "sms")[];
  secure_room_pin: string;
  preferred_language: "en" | "es";
};

// Outcome accent: a lifecycle state maps to one chip tone, and the column's
// stripe reads the matching CSS variable. One mapping, two consumers — the
// stripe and the pill can no longer disagree about what "denied" looks like.
function outcomeTone(key: string): ChipTone {
  if (key === "closed" || key === "funded") return "ok";
  if (key === "denied") return "bad";
  return "mut";
}
export default function BrokerAIUnderwriterLeadsPage() {
  const viewer = useCurrentUser();
  const scope = partnerViewerKey(viewer);
  return <BrokerFilesWorkspace key={scope} />;
}

function BrokerFilesWorkspace() {
  const sidebarCollapsed = useUI((s) => s.sidebarCollapsed);
  const sidebarWidth = sidebarCollapsed ? 68 : 232;

  const { call: authedFetch } = usePartnerApi();
  const { data: me, isLoading: meLoading } = useCurrentUser();
  const firm = usePartnerFirmWorkspace();
  const legacyOriginator = me?.role === "broker" && !firm.eligible;
  const searchParams = useSearchParams();
  const router = useRouter();
  const submittedParam = searchParams.get("submitted");
  const submittedLinkId = submittedParam && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(submittedParam) ? submittedParam : null;
  const initialFilesFilter = searchParams.get("drafts") === "1" ? "draft" : "all";

  const queryClient = useQueryClient();
  const [prospectSeed, setProspectSeed] = useState<PartnerProspect | null>(null);
  const [notice, setNotice] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const [notesPosting, setNotesPosting] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [programKey, setProgramKey] = useState("");
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [rerunGeneration, setRerunGeneration] = useState<{ id: string | null; sequence: number; controller: AbortController } | null>(null);
  const detailGeneration = useRef({ id: null as string | null, sequence: 0, controller: new AbortController() });
  const listGeneration = useRef({ sequence: 0, controller: new AbortController() });
  const creationGeneration = useRef(new AbortController());
  const openCreation = () => { creationGeneration.current.abort(); creationGeneration.current = new AbortController(); setCreating(false); setCreateOpen(true); };
  const closeCreation = () => { creationGeneration.current.abort(); setCreating(false); setCreateOpen(false); setProgramKey(""); };
  useEffect(() => () => { detailGeneration.current.controller.abort(); listGeneration.current.controller.abort(); creationGeneration.current.abort(); }, []);
  const [fileProfile, setFileProfile] = useState<LeadFileProfile | null>(null);

  // Resolve the lead's file record the first time its Updates tab is opened.
  // Read-only: `/find` never creates a file, and a 404 just means there is
  // nothing on this file yet.
  const partnerRecord = usePartnerRead<PartnerLead>(`/partner-workspace/leads/${encodeURIComponent(selectedId ?? "none")}`, Boolean(selectedId) && firm.eligible, selectedId ?? "none");
  useEffect(() => {
    if (!selectedId || !partnerRecord.isError || !(partnerRecord.error instanceof ApiError) || ![401, 403, 404].includes(partnerRecord.error.status)) return;
    detailGeneration.current.controller.abort();
    setSelectedId(null); setDetail(null); setRerunGeneration(null); setNotice("Access to this client file is no longer available.");
  }, [selectedId, partnerRecord.isError, partnerRecord.error]);
  const financialProfileId = detail?.intake.id === selectedId && detail.application_profile_id ? detail.application_profile_id : partnerRecord.data?.intake_id === selectedId ? partnerRecord.data.profile_id ?? (fileProfile?.intakeId === selectedId ? fileProfile.id : null) : fileProfile?.intakeId === selectedId ? fileProfile.id : null;
  const openIntakeId = detail?.intake.id ?? null;
  useEffect(() => {
    if (detailTab !== "updates" || !openIntakeId) return;
    const generation = detailGeneration.current;
    if (fileProfile?.intakeId === openIntakeId) return;
    let cancelled = false;
    call<{ id: string }>(`/application-profiles/find?source_kind=intake&source_id=${encodeURIComponent(openIntakeId)}`)
      .then((found) => { if (!cancelled && sameLead(generation)) setFileProfile({ intakeId: openIntakeId, id: found.id }); })
      .catch(() => { if (!cancelled && sameLead(generation)) setFileProfile({ intakeId: openIntakeId, id: null }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailTab, openIntakeId]);

  // Coming from a "Start" button on /broker/programs -- auto-open the
  // create-file modal. The selected canonical key is validated and saved.
  useEffect(() => {
    const slug = searchParams.get("program");
    if (slug) {
      setProgramKey(slug);
      openCreation();
    }
  }, [searchParams]);

  // Deep link from the global Messages inbox: ?lead=<id>&tab=messages opens
  // that lead straight on its Messages tab (files one click away).
  useEffect(() => {
    if (submittedLinkId) return;
    const leadId = searchParams.get("lead");
    if (!leadId) return;
    const tab = searchParams.get("tab") === "messages" ? "messages" : "overview";
    void openLead(leadId, tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    return authedFetch<T>(path, init);
  }

  async function loadLeads() {
    await queryClient.invalidateQueries({ queryKey: ["partner-workspace"] });
  }

  const sameLead = (generation: typeof detailGeneration.current) => detailGeneration.current === generation && !generation.controller.signal.aborted;
  async function openLead(id: string, initialTab: DetailTab = "overview") {
    detailGeneration.current.controller.abort();
    const generation = { id, sequence: detailGeneration.current.sequence + 1, controller: new AbortController() };
    detailGeneration.current = generation;
    setSelectedId(id); setDetail(null); setDetailTab(initialTab); setDetailLoading(true); setNotice("");
    setNotesPosting(false); setNotesError(null); setDeletionBusy(false); setConfirmDeleteOpen(false); setRerunGeneration(null);
    if (initialTab === "messages") void markMessagesSeen(id);
    try {
      const data = await call<LeadDetail>(`/broker/ai-underwriter-leads/${id}`, { signal: generation.controller.signal });
      if (sameLead(generation) && data.intake.id === id) setDetail(data);
    } catch (error) {
      if (sameLead(generation) && !isPartnerAbort(error)) setNotice(error instanceof Error ? error.message : "Lead detail is unavailable.");
    } finally { if (sameLead(generation)) setDetailLoading(false); }
  }

  async function markMessagesSeen(id: string) {
    const generation = detailGeneration.current;
    if (generation.id !== id || !sameLead(generation)) return;
    try {
      await call(`/broker/ai-underwriter-leads/${id}/messages/seen`, { method: "POST", signal: generation.controller.signal });
      if (sameLead(generation)) void loadLeads();
    } catch {
      // Non-fatal — the badge just stays until the next load.
    }
  }

  function openDetailTab(tab: DetailTab) {
    setDetailTab(tab);
    if (tab === "messages" && selectedId) void markMessagesSeen(selectedId);
  }

  function closeLead() {
    detailGeneration.current.controller.abort();
    detailGeneration.current = { id: null, sequence: detailGeneration.current.sequence + 1, controller: new AbortController() };
    setSelectedId(null);
    setDetail(null);
    setNotesPosting(false); setNotesError(null); setDeletionBusy(false); setConfirmDeleteOpen(false); setRerunGeneration(null);
    setDetailTab("overview");
    loadLeads().catch(() => undefined);
  }

  async function refreshSelectedLead() {
    const generation = detailGeneration.current;
    if (!generation.id || !sameLead(generation)) return;
    try {
      const refreshed = await call<LeadDetail>(`/broker/ai-underwriter-leads/${generation.id}`, { signal: generation.controller.signal });
      if (sameLead(generation) && refreshed.intake.id === generation.id) setDetail(refreshed);
    } catch (error) {
      if (sameLead(generation) && error instanceof ApiError && [401, 403, 404].includes(error.status)) { closeLead(); setNotice("Access to this client file is no longer available."); }
      if (!isPartnerAbort(error)) throw error;
    }
  }

  async function createLead(payload: CreateLeadPayload) {
    const generation = creationGeneration.current;
    if (generation.signal.aborted) return;
    setCreating(true);
    setNotice("");
    try {
      const res = await call<LeadDetail>("/broker/ai-underwriter-leads", {
        method: "POST",
        signal: generation.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, ...(prospectSeed ? { prospect_id: prospectSeed.id } : {}) }),
      });
      if (creationGeneration.current !== generation || generation.signal.aborted) return;
      await loadLeads();
      if (creationGeneration.current !== generation || generation.signal.aborted) return;
      return res;
    } catch (error) {
      if (creationGeneration.current !== generation || generation.signal.aborted || isPartnerAbort(error)) return;
      if (error instanceof ApiError && error.status === 409) {
        const body = (error.body as { detail?: { intake_id?: string; message?: string } } | undefined)?.detail;
        if (body?.intake_id) {
          setCreateOpen(false);
          setNotice(body.message || "An active lead already exists for this email — opening it.");
          await openLead(body.intake_id);
          return;
        }
      }
      setNotice(error instanceof Error ? error.message : "Could not create the lead.");
    } finally {
      if (creationGeneration.current === generation && !generation.signal.aborted) setCreating(false);
    }
  }

  async function postNote(content: string, imageIds: string[] = []) {
    if (!selectedId || detailGeneration.current.id !== selectedId) return;
    const generation = detailGeneration.current;
    setNotesPosting(true);
    setNotesError(null);
    try {
      await call(`/broker/ai-underwriter-leads/${generation.id}/notes`, {
        signal: generation.controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, image_ids: imageIds }),
      });
      if (sameLead(generation)) await refreshSelectedLead();
    } catch (error) {
      if (!sameLead(generation) || isPartnerAbort(error)) return;
      setNotesError(error instanceof Error ? error.message : "Could not post the note.");
    } finally {
      if (sameLead(generation)) setNotesPosting(false);
    }
  }

  function openRerun() {
    if (selectedId && sameLead(detailGeneration.current)) setRerunGeneration(detailGeneration.current);
  }

  async function requestDeletion() {
    if (!selectedId) return;
    setConfirmDeleteOpen(true);
  }

  async function performDeletion() {
    if (!selectedId || detailGeneration.current.id !== selectedId) return;
    const generation = detailGeneration.current;
    setDeletionBusy(true);
    try {
      await call(`/broker/ai-underwriter-leads/${generation.id}/request-deletion`, {
        signal: generation.controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: null }),
      });
      // The lead vanishes from this board once flagged — close and reload.
      if (sameLead(generation)) closeLead();
    } catch (error) {
      if (sameLead(generation) && !isPartnerAbort(error)) setNotice(error instanceof Error ? error.message : "Could not flag this lead for deletion.");
    } finally {
      if (sameLead(generation)) { setDeletionBusy(false); setConfirmDeleteOpen(false); }
    }
  }

  // A file's review also runs by itself when the file changes. Ask where it
  // stands, and load the new review when one lands.
  const reviewStanding = useReviewStanding({
    fileId: selectedId,
    enabled: Boolean(selectedId),
    read: (signal) => call<ReviewStanding>(`/broker/ai-underwriter-leads/${selectedId}/review-standing`, { signal }),
    onFinished: () => {
      void refreshSelectedLead();
      void loadLeads();
    },
  });

  async function startRerun(generation: typeof detailGeneration.current): Promise<{ review_id: string }> {
    if (!generation.id || !sameLead(generation)) throw new Error("No lead selected.");
    return call<{ review_id: string }>(`/broker/ai-underwriter-leads/${generation.id}/run-review`, { method: "POST", signal: generation.controller.signal });
  }

  async function pollRerun(reviewId: string, generation: typeof detailGeneration.current) {
    if (!generation.id || !sameLead(generation)) throw new Error("No lead selected.");
    return call<ReviewProgress>(`/broker/ai-underwriter-leads/${generation.id}/review-progress?review_id=${reviewId}`, { signal: generation.controller.signal });
  }

  async function onRerunDone(completed: boolean, generation: typeof detailGeneration.current) {
    if (completed && sameLead(generation)) {
      await refreshSelectedLead();
      await loadLeads();
      if (sameLead(generation)) setNotice("AI review re-run complete.");
    }
  }

  const cockpitResponse = useMemo<IntakeResponse | null>(() => {
    if (!detail || detail.intake.id !== selectedId) return null;
    return {
      token: null,
      session_token: null,
      intake: {
        id: detail.intake.id,
        bucket_id: detail.intake.bucket_id,
        variant: detail.intake.variant,
        full_name: detail.intake.full_name,
        email: detail.intake.email,
        phone: detail.intake.phone ?? null,
        business_name: detail.intake.business_name ?? null,
        loan_purpose: detail.intake.loan_purpose ?? null,
        status: detail.intake.status,
        result_snapshot: detail.intake.result_snapshot ?? null,
      },
      requested_documents: detail.requested_documents,
      files: detail.files,
      latest_review: detail.latest_review ?? null,
      messages: detail.messages,
      assistant_message: "",
      widget: null,
    } as unknown as IntakeResponse;
  }, [detail, selectedId]);

  const cockpitAdapter = useMemo<LeadCockpitAdapter | null>(() => {
    if (!selectedId || detail?.intake.id !== selectedId) return null;
    const generation = detailGeneration.current;
    const base = `/broker/ai-underwriter-leads/${selectedId}`;
    const post = async <T,>(path: string, body?: unknown) => {
      if (!sameLead(generation)) throw new DOMException("The selected file changed.", "AbortError");
      const result = await call<T>(`${base}${path}`, {
        signal: generation.controller.signal,
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!sameLead(generation)) throw new DOMException("The selected file changed.", "AbortError");
      return result;
    };
    return {
      sendChat: (message: string) => post<IntakeResponse>("/chat", { message }),
      uploadInit: (payload) => post("/files/upload-init", payload),
      uploadComplete: async (fileId: string) => {
        await post("/files/complete", { file_id: fileId });
      },
      runReview: () => post<IntakeResponse>("/run-review"),
      reload: async () => {
        if (!sameLead(generation)) throw new DOMException("The selected file changed.", "AbortError");
        const result = await call<IntakeResponse>(base, { signal: generation.controller.signal });
        if (!sameLead(generation)) throw new DOMException("The selected file changed.", "AbortError");
        return result;
      },
      // Not offered to dealer partners — the broker page never renders a UI
      // element that would call these, so throwing is safe (never invoked).
      loadClientThread: () => {
        throw new Error("Client thread is not available in the broker portal.");
      },
      replyClientThread: () => {
        throw new Error("Client thread is not available in the broker portal.");
      },
      // The server checks file ownership and requested-form eligibility.
      requestPfs: async (ownerName?: string) => { await post("/request-pfs", { owner_name: ownerName || null }); },
      requestDebtSchedule: async () => { await post("/request-debt-schedule"); },
      submitPfs: async (payload) => { await post("/requested-documents/pfs", payload); },
      submitDebtSchedule: async (payload) => { await post("/requested-documents/debt-schedule", payload); },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, detail?.intake.id]);

  if (meLoading) {
    return (
      <Card>
        <span className="sub">Loading…</span>
      </Card>
    );
  }
  if (me && !canUseReferralIntake(me.role)) {
    return <Card>This page is only available to referral partner accounts.</Card>;
  }
  const selectedUnread = 0;

  // Files & Review | Messages | Production package. The third tab is the
  // stage-one Production Package on the partner's own lead: the partner fills
  // and sends it, the desk picks the sponsor. Dealer-variant leads only.
  const detailTabOptions: TabOption<DetailTab>[] = [
    { id: "overview", label: "Overview" },
    { id: "financials", label: "Financials" },
    { id: "files", label: "Documents & AI review" },
    {
      id: "messages",
      label: "Messages",
      badge: selectedUnread > 0 ? <span className="cnt sm">{selectedUnread}</span> : undefined,
    },
    ...(isDealerVariant(detail?.intake.variant) ? [{ id: "production" as const, label: "Production package" }] : []),
    { id: "updates", label: "Updates" },
  ];

  return (
    <div className="grid">
      {firm.checking ? <p role="status">Checking your firm workspace…</p>
        : firm.eligible ? <PartnerFileDirectory key={initialFilesFilter} initialStatus={initialFilesFilter}
          compactSubmittedFiles={firm.data?.company.portal_type === "accountant"}
          submittedLinkId={submittedLinkId}
          onCloseSubmittedLink={() => {
            const params = new URLSearchParams(searchParams);
            params.delete("submitted");
            params.delete("lead");
            params.delete("tab");
            const remaining = params.toString();
            router.replace("/broker/ai-underwriter-leads" + (remaining ? "?" + remaining : ""), { scroll: false });
          }}
          onOpen={id => void openLead(id)}
          onStartFile={() => { setProspectSeed(null); openCreation(); }}
          onConvert={prospect => { setProspectSeed(prospect); setProgramKey(prospect.program_key || ""); openCreation(); }} />
        : legacyOriginator ? <OriginatorFileDirectory onOpen={id => void openLead(id)}
          onStartFile={() => { setProspectSeed(null); openCreation(); }} />
        : <Callout tone="warn">An approved firm workspace is required to open your files.</Callout>}
      {notice ? <Callout tone="acc">{notice}</Callout> : null}

      <Modal
        open={!!selectedId}
        onClose={closeLead}
        size="stage"
        insetLeft={isReferralPartner(me?.role) || firm.data?.company.portal_type === "accountant" ? 0 : sidebarWidth}
        icon="layers"
        title={detail?.intake.business_name || detail?.intake.full_name || "Lead"}
        headerAccessory={
          detail ? (
            <div className="row">
              <CellChip tone={outcomeTone(detail.intake.outcome_status)}>
                {detail.intake.outcome_status}
              </CellChip>
              <IconButton
                name="trash"
                label="Request deletion"
                tone="danger"
                disabled={deletionBusy}
                onClick={requestDeletion}
              />
            </div>
          ) : null
        }
        bodyStyle={{ display: "flex", flexDirection: "column" }}
      >
        {selectedId ? (
          detailLoading || !cockpitResponse || !cockpitAdapter ? (
            <div className="sub" style={{ padding: 24 }}>Loading lead…</div>
          ) : (
            // Bespoke: a tab strip over a single flexible pane, filling the
            // stage modal. Nothing in the twelve-column vocabulary describes
            // "auto 1fr, full height, allowed to shrink".
            <div style={{ display: "grid", gridTemplateRows: "auto 1fr", gap: 12, height: "100%", padding: 16, minHeight: 0 }}>
              <Tabs<DetailTab>
                variant="underline"
                value={detailTab}
                onChange={openDetailTab}
                options={detailTabOptions}
              />
              {/* Both panels stay mounted (toggled via display) so the cockpit's
                  in-progress chat/uploads survive switching to Messages. */}
              <div style={{ minHeight: 0, overflowY: "auto" }}>
                {detailTab === "overview" ? <div className="grid"><PartnerFileOverview lead={legacyOriginator && detail ? { ...detail.intake, intake_id: detail.intake.id, contact_name: detail.intake.full_name, program_keys: detail.intake.requested_program_name ? [detail.intake.requested_program_name] : [], status: detail.intake.outcome_status, archived: false, expected_version: 1, created_at: detail.intake.updated_at, assignee_name: null, follow_up_on: null } as unknown as PartnerLead : partnerRecord.data} canEdit={!legacyOriginator} loading={partnerRecord.isPending} onChanged={() => void refreshSelectedLead()} />{financialProfileId ? <PartnerRoomAccess key={`${selectedId}:${financialProfileId}`} profileId={financialProfileId} /> : <PartnerEnableFinancials intakeId={selectedId} onReady={id => { if (detailGeneration.current.id === selectedId) { setFileProfile({ intakeId: selectedId, id }); void partnerRecord.refetch(); } }} />}</div> : null}
                {detailTab === "financials" && cockpitResponse ? financialProfileId ? <PartnerFinancials key={`${selectedId}:${financialProfileId}`} profileId={financialProfileId} response={cockpitResponse} onReload={() => void refreshSelectedLead()} /> : <PartnerEnableFinancials intakeId={selectedId} onReady={id => { if (detailGeneration.current.id === selectedId) { setFileProfile({ intakeId: selectedId, id }); void partnerRecord.refetch(); } }} /> : null}
                <div style={{ height: "100%", minHeight: 0, overflow: "hidden", display: detailTab === "files" ? "block" : "none" }}>
                  <PartnerDocuments profileId={financialProfileId} files={detail?.files ?? []} onAuthorization={() => setDetailTab("financials")}>{canSubmit => <LeadCockpit canRunReview={canSubmit}
                    response={cockpitResponse}
                    adapter={cockpitAdapter}
                    reviewStanding={reviewStanding}
                    hideFinancialForms
                    initialMessages={detail?.messages}
                    onResponse={(r) => {
                      if (detailGeneration.current.id !== r.intake?.id) return;
                      // Keep detail in sync with live cockpit turns so any
                      // remount (reopen) seeds the full thread.
                      setDetail((current) =>
                        current
                          ? {
                              ...current,
                              messages: r.messages ?? current.messages,
                              files: r.files ?? current.files,
                              requested_documents: r.requested_documents ?? current.requested_documents,
                              latest_review: r.latest_review ?? current.latest_review,
                              intake: { ...current.intake, result_snapshot: r.intake?.result_snapshot ?? current.intake.result_snapshot },
                            }
                          : current,
                      );
                    }}
                    onRequestRerun={openRerun}
                  />}</PartnerDocuments>
                </div>
                <div style={{ height: "100%", minHeight: 0, overflow: "hidden", display: detailTab === "messages" ? "block" : "none" }}>
                  <PartnerMessageAccess profileId={financialProfileId} onAuthorization={() => setDetailTab("financials")}><LeadNotesPanel notes={detail?.notes ?? []} onPost={postNote} posting={notesPosting} error={notesError} /></PartnerMessageAccess>
                </div>
                {detailTab === "production" && detail ? (
                  <div style={{ height: "100%", minHeight: 0, overflow: "auto" }}>
                    <PartnerProductionPackageTab intakeId={detail.intake.id} />
                  </div>
                ) : null}
                {detailTab === "updates" && detail ? (
                  <div style={{ height: "100%", minHeight: 0, overflow: "auto" }}>
                    {fileProfile?.intakeId !== detail.intake.id ? (
                      <span className="sub">Loading updates…</span>
                    ) : fileProfile.id ? (
                      <FileTimeline profileId={fileProfile.id} tier="team" />
                    ) : (
                      <span className="sub">Nothing on this file yet.</span>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )
        ) : null}
      </Modal>

      {rerunGeneration ? <RunReviewDialog key={rerunGeneration.sequence} open onClose={() => setRerunGeneration(null)} onStart={() => startRerun(rerunGeneration)} poll={id => pollRerun(id, rerunGeneration)} onDone={completed => onRerunDone(completed, rerunGeneration)} /> : null}

      <ConfirmDialog
        open={confirmDeleteOpen}
        tone="danger"
        busy={deletionBusy}
        title="Flag this lead for deletion?"
        body="This does not delete anything yet — a super admin must confirm before it's removed from the board."
        confirmLabel="Flag for deletion"
        cancelLabel="Keep lead"
        onConfirm={performDeletion}
        onClose={() => setConfirmDeleteOpen(false)}
      />

      {createOpen ? (
        <CreateBrokerLeadModal
          onClose={closeCreation}
          onCreate={createLead}
          creating={creating}
          initialProgramKey={programKey}
          initialVariant={searchParams.get("variant") || ""}
          prospect={prospectSeed ?? undefined}
        />
      ) : null}
    </div>
  );
}

function CreateBrokerLeadModal({ onClose, onCreate, creating, initialProgramKey, initialVariant, prospect }: {
  onClose: () => void;
  onCreate: (payload: CreateLeadPayload) => Promise<LeadDetail | undefined>;
  creating: boolean;
  initialProgramKey: string;
  initialVariant: string;
  prospect?: PartnerProspect;
}) {
  const programs = useReferralPrograms();
  const [programKey, setProgramKey] = useState(initialProgramKey);
  const [variant, setVariant] = useState(initialVariant);
  const [fullName, setFullName] = useState(prospect?.contact_name ?? "");
  const [email, setEmail] = useState(prospect?.email ?? "");
  const [phone, setPhone] = useState(prospect?.phone ?? "");
  const [businessName, setBusinessName] = useState(prospect?.business_name ?? "");
  const [businessProfile, setBusinessProfile] = useState(emptyBusinessProfile);
  const [propertyAddress, setPropertyAddress] = useState("");
  const [intent, setIntent] = useState("working_capital");
  const [roomPin, setRoomPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [notifyClient, setNotifyClient] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState<"en" | "es">("en");
  const [error, setError] = useState("");
  const program = programs.data?.find((item) => item.program_key === programKey);
  const selectedVariant = program?.variants.includes(variant) ? variant : program?.variants[0] || "";
  const allowedIntents = program?.intent_keys_by_variant?.[selectedVariant] || [];
  const selectedIntent = allowedIntents.length && !allowedIntents.includes(intent) ? allowedIntents[0] : intent;
  const [created, setCreated] = useState<LeadDetail | null>(null);
  // A real-estate referral is about a property: it is asked for the property
  // address and never for the business profile.
  const asksProfile = asksBusinessProfile(selectedVariant);

  async function submit() {
    if (!program || !selectedVariant) { setError("Choose an active program and application type."); return; }
    if (!fullName.trim()) { setError("Client name is required."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("A valid client email is required."); return; }
    if (!validPhone(phone)) { setError("Enter a complete client mobile number."); return; }
    if (!/^\d{6}$/.test(roomPin) || roomPin !== pinConfirm) { setError("Enter and confirm a matching six-digit room PIN."); return; }
    const answersProblem = asksProfile ? newBusinessProfileProblem(businessProfile) : propertyAddressProblem(propertyAddress);
    if (answersProblem) { setError(answersProblem); return; }
    setError("");
    const result = await onCreate({
      program_key: program.program_key,
      variant: selectedVariant,
      full_name: fullName.trim(), email: email.trim(), phone: phone.trim(),
      business_name: businessName.trim() || undefined,
      ...(asksProfile ? newBusinessProfileBody(businessProfile) : {}),
      investor_name: selectedVariant === "real_estate" ? businessName.trim() || undefined : undefined,
      target_property_address: selectedVariant === "real_estate" ? cleanPropertyAddress(propertyAddress) || undefined : undefined,
      industry: asksProfile ? businessProfile.industry : undefined,
      intent: selectedVariant === "main_street" ? selectedIntent : undefined,
      notify_client: false,
      invitation_channels: notifyClient ? ["email"] : [],
      secure_room_pin: roomPin,
      preferred_language: preferredLanguage,
    });
    if (result) setCreated(result);
  }

  if (created) return <Modal open onClose={onClose} title="Referral file created" size="md"><div className="grid g10">
    <Callout tone="ok">The file is saved under your account. {created.room_delivery_detail || "Share the secure room link and PIN separately with your client."}</Callout>
    <Field label="Secure application link"><Input readOnly value={created.upload_url || ""} onFocus={(event) => event.target.select()} /></Field>
    <Field label="Room PIN"><Input readOnly value={roomPin} /></Field>
    <Link className="btn pri" href={`/broker/ai-underwriter-leads?lead=${created.intake.id}`} onClick={onClose}>Open file</Link>
    <Btn onClick={onClose}>Done</Btn>
  </div></Modal>;

  return <Modal open onClose={onClose} title="Start a referral file" size="md"><div className="grid g10">
    <p className="sub">Choose an active program and start a secure file for your client. Eligibility and final program selection are reviewed by underwriting.</p>
    {programs.isLoading ? <StatusLine>Loading active programs…</StatusLine> : null}
    {programs.error ? <Callout tone="bad">Programs could not be loaded. <Btn onClick={() => void programs.refetch()}>Try again</Btn></Callout> : null}
    <Field label="Program *"><Select aria-label="Program" value={programKey} onChange={(event) => { setProgramKey(event.target.value); setVariant(""); }}><option value="">Select an active program</option>{programs.data?.map((item) => <option key={item.program_key} value={item.program_key}>{item.name}</option>)}</Select></Field>
    {initialProgramKey && programs.data && !program ? <Callout tone="warn">That program is no longer available. Choose an active program.</Callout> : null}
    {program ? <Field label="Application type"><Select aria-label="Application type" value={selectedVariant} onChange={(event) => setVariant(event.target.value)}>{program.variants.map((item) => <option key={item} value={item}>{REFERRAL_TYPE_LABELS[item] || item}</option>)}</Select></Field> : null}
    {selectedVariant === "foreclosure_rescue" ? <Link className="btn pri" href="/foreclosure-rescues?new=1">Continue to foreclosure rescue intake</Link> : <>
      <div className="fldgrid two">
        <Field label="Client full name *"><Input aria-label="Client full name" value={fullName} onChange={(event) => setFullName(event.target.value)} /></Field>
        <Field label="Client email *"><Input aria-label="Client email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <Field label="Client mobile *"><Input aria-label="Client mobile" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label={selectedVariant === "real_estate" ? "Borrower entity / investor" : "Business name"}><Input value={businessName} onChange={(event) => setBusinessName(event.target.value)} /></Field>
        {selectedVariant === "real_estate" ? <Field label="Property address *"><Input aria-label="Property address" value={propertyAddress} maxLength={PROPERTY_ADDRESS_MAX} autoComplete="off" placeholder="Number and street, city, state and ZIP" onChange={(event) => setPropertyAddress(event.target.value)} /></Field> : null}
        {selectedVariant === "main_street" ? <>

          <Field label="Funding need"><Select value={selectedIntent} onChange={(event) => setIntent(event.target.value)}>{(allowedIntents.length ? allowedIntents.map((slug) => ({ slug, label: MAIN_STREET_INTENTS.find((item) => item.slug === slug)?.label || slug.replaceAll("_", " ") })) : MAIN_STREET_INTENTS).map((item) => <option key={item.slug} value={item.slug}>{item.label}</option>)}</Select></Field>
        </> : null}
        <Field label="Six-digit room PIN *"><Input aria-label="Six-digit room PIN" inputMode="numeric" maxLength={6} value={roomPin} onChange={(event) => setRoomPin(event.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Confirm room PIN *"><Input aria-label="Confirm room PIN" inputMode="numeric" maxLength={6} value={pinConfirm} onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="Client language"><Select value={preferredLanguage} onChange={(event) => setPreferredLanguage(event.target.value as "en" | "es")}><option value="en">English</option><option value="es">Español</option></Select></Field>
      </div>
      {asksProfile ? <BusinessProfileFields value={businessProfile} onChange={(patch) => setBusinessProfile((current) => ({ ...current, ...patch }))} /> : null}
      <label className="row"><input type="checkbox" checked={notifyClient} onChange={(event) => setNotifyClient(event.target.checked)} />Email the secure room link to the client</label>
      <p className="sub">Share the PIN separately. Invitations follow the client’s saved communication consent.</p>
      {error ? <StatusLine tone="bad">{error}</StatusLine> : null}
      <div className="row end"><Btn onClick={onClose} disabled={creating}>Cancel</Btn><Btn variant="pri" onClick={() => void submit()} disabled={creating || !program || !selectedVariant}>{creating ? "Creating…" : "Create file"}</Btn></div>
    </>}
  </div></Modal>;
}
