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

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Btn,
  Callout,
  Card,
  CellChip,
  Field,
  Input,
  PageHeader,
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
import { canUseReferralIntake } from "@/lib/roleAccess";
import Link from "next/link";
import { useReferralPrograms, REFERRAL_TYPE_LABELS } from "@/hooks/useReferralPrograms";
import { MAIN_STREET_INTENTS } from "@/lib/intakeIndustries";
import { useCurrentUser } from "@/hooks/useApi";
import { useReviewStanding } from "@/hooks/useReviewStanding";
import type { ReviewStanding } from "@/lib/reviewStanding";
import { useAuthedFetch } from "@/hooks/useAuthedFetch";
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

type LeadPage = { items: LeadRow[]; total: number; limit: number; offset: number };

// Files & Review | Messages | Production package (dealer-variant leads only) | Updates.
type DetailTab = "files" | "messages" | "production" | "updates";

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

const OUTCOME_COLUMNS: Array<{ key: "submitted" | "closed" | "denied"; label: string }> = [
  { key: "submitted", label: "Submitted" },
  { key: "closed", label: "Closed" },
  { key: "denied", label: "Denied" },
];

// Relative "time ago" for lead cards — banking dashboards always show recency.
function timeAgo(iso?: string | null): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

// Outcome accent: a lifecycle state maps to one chip tone, and the column's
// stripe reads the matching CSS variable. One mapping, two consumers — the
// stripe and the pill can no longer disagree about what "denied" looks like.
function outcomeTone(key: string): ChipTone {
  if (key === "closed" || key === "funded") return "ok";
  if (key === "denied") return "bad";
  return "mut";
}
const TONE_VAR: Record<ChipTone, string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  bad: "var(--danger)",
  mut: "var(--muted)",
  acc: "var(--accent)",
  gold: "var(--gold)",
  pet: "var(--petrol)",
};

export default function BrokerAIUnderwriterLeadsPage() {
  const sidebarCollapsed = useUI((s) => s.sidebarCollapsed);
  const sidebarWidth = sidebarCollapsed ? 68 : 232;

  const authedFetch = useAuthedFetch();
  const { data: me, isLoading: meLoading } = useCurrentUser();
  const searchParams = useSearchParams();

  const [rows, setRows] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [rerunOpen, setRerunOpen] = useState(false);
  const [notesPosting, setNotesPosting] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("files");
  const [programKey, setProgramKey] = useState("");
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [fileProfile, setFileProfile] = useState<LeadFileProfile | null>(null);

  // Resolve the lead's file record the first time its Updates tab is opened.
  // Read-only: `/find` never creates a file, and a 404 just means there is
  // nothing on this file yet.
  const openIntakeId = detail?.intake.id ?? null;
  useEffect(() => {
    if (detailTab !== "updates" || !openIntakeId) return;
    if (fileProfile?.intakeId === openIntakeId) return;
    let cancelled = false;
    call<{ id: string }>(`/application-profiles/find?source_kind=intake&source_id=${encodeURIComponent(openIntakeId)}`)
      .then((found) => { if (!cancelled) setFileProfile({ intakeId: openIntakeId, id: found.id }); })
      .catch(() => { if (!cancelled) setFileProfile({ intakeId: openIntakeId, id: null }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailTab, openIntakeId]);

  // Coming from a "Start" button on /broker/programs -- auto-open the
  // create-file modal. The selected canonical key is validated and saved.
  useEffect(() => {
    const slug = searchParams.get("program");
    if (slug) {
      setProgramKey(slug);
      setCreateOpen(true);
    }
  }, [searchParams]);

  // Deep link from the global Messages inbox: ?lead=<id>&tab=messages opens
  // that lead straight on its Messages tab (files one click away).
  useEffect(() => {
    const leadId = searchParams.get("lead");
    if (!leadId) return;
    const tab = searchParams.get("tab") === "messages" ? "messages" : "files";
    void openLead(leadId, tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    return authedFetch<T>(path, init);
  }

  async function loadLeads() {
    setLoading(true);
    setNotice("");
    try {
      const items: LeadRow[] = [];
      let offset = 0;
      while (true) {
        const data = await call<LeadPage>(`/broker/ai-underwriter-leads?archived_filter=visible&limit=100&offset=${offset}`);
        items.push(...data.items);
        offset += data.items.length;
        if (!data.items.length || offset >= data.total) break;
      }
      setRows(items);
      setTotal(items.length);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Leads are unavailable.");
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }

  async function openLead(id: string, initialTab: DetailTab = "files") {
    setSelectedId(id);
    setDetailTab(initialTab);
    setDetailLoading(true);
    setNotice("");
    if (initialTab === "messages") void markMessagesSeen(id);
    try {
      const data = await call<LeadDetail>(`/broker/ai-underwriter-leads/${id}`);
      setDetail(data);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Lead detail is unavailable.");
    } finally {
      setDetailLoading(false);
    }
  }

  // Opening the Messages tab clears this lead's unread badge (server + local).
  async function markMessagesSeen(id: string) {
    try {
      await call(`/broker/ai-underwriter-leads/${id}/messages/seen`, { method: "POST" });
      setRows((current) => current.map((r) => (r.id === id ? { ...r, channel_unread_count: 0 } : r)));
    } catch {
      // Non-fatal — the badge just stays until the next load.
    }
  }

  function openDetailTab(tab: DetailTab) {
    setDetailTab(tab);
    if (tab === "messages" && selectedId) void markMessagesSeen(selectedId);
  }

  function closeLead() {
    setSelectedId(null);
    setDetail(null);
    setDetailTab("files");
    loadLeads().catch(() => undefined);
  }

  async function refreshSelectedLead() {
    if (selectedId) await openLead(selectedId);
  }

  async function createLead(payload: CreateLeadPayload) {
    setCreating(true);
    setNotice("");
    try {
      const res = await call<LeadDetail>("/broker/ai-underwriter-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await loadLeads();
      return res;
    } catch (error) {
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
      setCreating(false);
    }
  }

  async function postNote(content: string, imageIds: string[] = []) {
    if (!selectedId) return;
    setNotesPosting(true);
    setNotesError(null);
    try {
      await call(`/broker/ai-underwriter-leads/${selectedId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, image_ids: imageIds }),
      });
      await refreshSelectedLead();
    } catch (error) {
      setNotesError(error instanceof Error ? error.message : "Could not post the note.");
    } finally {
      setNotesPosting(false);
    }
  }

  function openRerun() {
    if (selectedId) setRerunOpen(true);
  }

  async function requestDeletion() {
    if (!selectedId) return;
    setConfirmDeleteOpen(true);
  }

  async function performDeletion() {
    if (!selectedId) return;
    setDeletionBusy(true);
    try {
      await call(`/broker/ai-underwriter-leads/${selectedId}/request-deletion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: null }),
      });
      // The lead vanishes from this board once flagged — close and reload.
      closeLead();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not flag this lead for deletion.");
    } finally {
      setDeletionBusy(false);
      setConfirmDeleteOpen(false);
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

  async function startRerun(): Promise<{ review_id: string }> {
    if (!selectedId) throw new Error("No lead selected.");
    return call<{ review_id: string }>(`/broker/ai-underwriter-leads/${selectedId}/run-review`, { method: "POST" });
  }

  async function pollRerun(reviewId: string) {
    if (!selectedId) throw new Error("No lead selected.");
    return call<ReviewProgress>(`/broker/ai-underwriter-leads/${selectedId}/review-progress?review_id=${reviewId}`);
  }

  async function onRerunDone(completed: boolean) {
    if (completed) {
      await refreshSelectedLead();
      await loadLeads();
      setNotice("AI review re-run complete.");
    }
  }

  const cockpitResponse = useMemo<IntakeResponse | null>(() => {
    if (!detail) return null;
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
  }, [detail]);

  const cockpitAdapter = useMemo<LeadCockpitAdapter | null>(() => {
    if (!selectedId) return null;
    const base = `/broker/ai-underwriter-leads/${selectedId}`;
    const post = <T,>(path: string, body?: unknown) =>
      call<T>(`${base}${path}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    return {
      sendChat: (message: string) => post<IntakeResponse>("/chat", { message }),
      uploadInit: (payload) => post("/files/upload-init", payload),
      uploadComplete: async (fileId: string) => {
        await post("/files/complete", { file_id: fileId });
      },
      runReview: () => post<IntakeResponse>("/run-review"),
      reload: () => call<IntakeResponse>(base),
      // Not offered to dealer partners — the broker page never renders a UI
      // element that would call these, so throwing is safe (never invoked).
      loadClientThread: () => {
        throw new Error("Client thread is not available in the broker portal.");
      },
      replyClientThread: () => {
        throw new Error("Client thread is not available in the broker portal.");
      },
      // Broker leads are always dealer-variant (create_broker_ai_lead never
      // offers a real-estate path), so these are unconditional here.
      requestPfs: async (ownerName?: string) => { await post("/request-pfs", { owner_name: ownerName || null }); },
      requestDebtSchedule: async () => { await post("/request-debt-schedule"); },
      submitPfs: async (payload) => { await post("/requested-documents/pfs", payload); },
      submitDebtSchedule: async (payload) => { await post("/requested-documents/debt-schedule", payload); },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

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
  if (!loaded && !loading) {
    loadLeads().catch(() => undefined);
  }

  const columns = OUTCOME_COLUMNS.map((col) => ({
    ...col,
    rows: rows.filter((r) => r.outcome_status === col.key),
  }));

  const selectedUnread = rows.find((r) => r.id === selectedId)?.channel_unread_count ?? 0;

  // Files & Review | Messages | Production package. The third tab is the
  // stage-one Production Package on the partner's own lead: the partner fills
  // and sends it, the desk picks the sponsor. Dealer-variant leads only.
  const detailTabOptions: TabOption<DetailTab>[] = [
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
      <PageHeader
        title="My referral files"
        lede={`${total} client file${total === 1 ? "" : "s"} and document room${total === 1 ? "" : "s"}`}
        actions={
          <Btn variant="pri" onClick={() => setCreateOpen(true)}>
            New file
          </Btn>
        }
      />

      {notice ? <Callout tone="acc">{notice}</Callout> : null}

      {/* Bespoke track: exactly three lifecycle columns, never a reflowing
          auto-fit. `.grid` owns display + gap; the template is the one thing
          it cannot own. Not `.kanban` — that column set is six wide. */}
      <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
        {columns.map((col) => {
          const tone = outcomeTone(col.key);
          return (
            <div key={col.key} className="kcol">
              <div className="lbl">
                {/* `.kcol > .lbl` is a space-between flex row, so the dot and
                    the label have to travel together as one child. */}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  {/* Data-derived: the dot takes the colour of this column's
                      lifecycle tone, so it cannot be a fixed class. */}
                  <span className="repdot" style={{ background: TONE_VAR[tone] }} />
                  {col.label}
                </span>
                <CellChip tone={tone}>{col.rows.length}</CellChip>
              </div>
              {/* Plain block, not `.grid`: `.kcard + .kcard` carries the
                  stacking gap and a grid container would double it. */}
              <div>
                {col.rows.length === 0 ? (
                  <span className="sub">No leads here yet.</span>
                ) : (
                  col.rows.map((row) => {
                    const missing = row.missing_required_count > 0;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => openLead(row.id)}
                        className="kcard btnreset"
                        // `.kcard` owns surface, border, radius, padding,
                        // shadow and cursor; `.btnreset` owns the box and type
                        // a <button> would otherwise impose. What is left is
                        // this tile's own stack and the stripe's positioning
                        // context.
                        style={{ position: "relative", display: "grid", gap: 6 }}
                      >
                        <span className="sub">{requestedProgramLabel(row) || ({ dealer_gatekeeper_v1: "Auto dealer", real_estate_dscr_v1: "Real estate", main_street_v1: "Operating business", mca_refi_v1: "MCA refinance", commercial_foreclosure_bailout_v1: "Foreclosure rescue" } as Record<string, string>)[row.variant || ""] || "Referral file"}</span>
                        {/* Left status stripe. Data-derived colour; it overlays
                            `.kcard`'s own left padding so no padding is
                            declared twice. */}
                        <span
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 8,
                            bottom: 8,
                            width: 3,
                            borderRadius: 999,
                            background: TONE_VAR[tone],
                          }}
                        />
                        {/* Bespoke: name and recency share a baseline and must
                            never wrap onto two lines — `.row` wraps and
                            centres, which is the wrong shape here. */}
                        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                          <b className="trunc">{row.business_name || row.full_name}</b>
                          <span className="sub" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                            {timeAgo(row.updated_at)}
                          </span>
                        </div>
                        <span className="sub trunc">
                          {row.full_name} · {row.email}
                        </span>
                        <div className="row">
                          <CellChip tone="mut">
                            <span className="num">{row.file_count}</span>&nbsp;files
                          </CellChip>
                          {missing ? (
                            <CellChip tone="warn">
                              <span className="num">{row.missing_required_count}</span>&nbsp;missing
                            </CellChip>
                          ) : (
                            <CellChip tone="ok">Complete</CellChip>
                          )}
                        </div>
                        {/* A sentence, not a chip: `.cellchip` is nowrap inside
                            an overflow-hidden tile and would clip this. */}
                        <span className="sub" style={{ lineHeight: 1.4 }}>
                          {row.probability_status || row.one_next_step || "Awaiting AI screen"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={!!selectedId}
        onClose={closeLead}
        size="stage"
        insetLeft={sidebarWidth}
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
              <div style={{ minHeight: 0 }}>
                <div style={{ height: "100%", minHeight: 0, overflow: "hidden", display: detailTab === "files" ? "block" : "none" }}>
                  <LeadCockpit
                    response={cockpitResponse}
                    adapter={cockpitAdapter}
                    reviewStanding={reviewStanding}
                    initialMessages={detail?.messages}
                    onResponse={(r) => {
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
                  />
                </div>
                <div style={{ height: "100%", minHeight: 0, overflow: "hidden", display: detailTab === "messages" ? "block" : "none" }}>
                  <LeadNotesPanel notes={detail?.notes ?? []} onPost={postNote} posting={notesPosting} error={notesError} />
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

      <RunReviewDialog open={rerunOpen} onClose={() => setRerunOpen(false)} onStart={startRerun} poll={pollRerun} onDone={onRerunDone} />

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
          onClose={() => { setCreateOpen(false); setProgramKey(""); }}
          onCreate={createLead}
          creating={creating}
          initialProgramKey={programKey}
          initialVariant={searchParams.get("variant") || ""}
        />
      ) : null}
    </div>
  );
}

function CreateBrokerLeadModal({ onClose, onCreate, creating, initialProgramKey, initialVariant }: {
  onClose: () => void;
  onCreate: (payload: CreateLeadPayload) => Promise<LeadDetail | undefined>;
  creating: boolean;
  initialProgramKey: string;
  initialVariant: string;
}) {
  const programs = useReferralPrograms();
  const [programKey, setProgramKey] = useState(initialProgramKey);
  const [variant, setVariant] = useState(initialVariant);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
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
