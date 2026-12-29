"use client";
import { BlueprintRoomPanel } from "@/components/room/BlueprintRoomPanel";
import { ClientPartnerAuthority } from "@/components/broker/workspace/ClientPartnerAuthority";

import type { DragEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { roomRowPrimaryAction } from "@/lib/roomBankRequest";
import { LockedEvidenceBadge } from "@/components/application/LockedEvidenceStatus";
import { ClientOfferInbox } from "@/components/client/ClientOfferInbox";
import { ClientPaymentsPanel } from "@/components/client/ClientPaymentsPanel";
import { QCMark } from "@/components/QCMark";
import { FieldIdentity } from "@/components/room/FieldIdentity";
import { RoomActions, type RoomKind } from "@/components/room/RoomActions";
import { MerchantOfferCard, type RoomMerchantOffer } from "@/components/room/MerchantOfferCard";
import { PrecallChecklist, type RoomPrecall } from "@/components/room/PrecallChecklist";
import { RoomPinSetup } from "@/components/room/RoomPinSetup";
import { SecureSsnPanel } from "@/components/room/SecureSsnPanel";
import { OLDER_ACCESS_CODE_MAX_LENGTH, roomEntryCodeReady } from "@/lib/roomPin";
import { RoomTimeline, type RoomTimelineEvent } from "@/components/room/RoomTimeline";
import { RoomUseOfFunds } from "@/components/room/RoomUseOfFunds";
import { RoomCollectionTasks } from "@/components/room/RoomCollectionTasks";
import { api, apiBase } from "@/lib/api";
import { collectionTaskReadModelKey } from "@/lib/applicationCollection";
import { DocumentVersionControl } from "@/components/documents/DocumentVersionControl";
import { documentVersionService, latestDocumentFiles, type DocumentVersionMetadata, type DocumentVersionService } from "@/lib/documentVersions";
import { RoomApplicationForm } from "@/components/room/RoomApplicationForm";
import { McaRoomReview } from "@/components/room/McaRoomReview";
import { clientActionNeeded, clientCoverageNeedsAnotherFile, clientRequirementProgress, type ClientRequirementCoverage, clientApiErrorDetail, clientQueuedUploadCanSubmit, clientRequestedDocumentState, clientUploadTarget, hasDuplicateSingleUseUploadTargets, isUnlockedCopyRequestedDocument, normalizeRoomPin, roomPinSetupMode } from "@/lib/clientRoomDocuments";
import { assertPdfUploadUnlocked, isPasswordProtectedPdfUploadError, passwordProtectedPdfUploadNotice } from "@/lib/documentUpload";
import { lockedEvidencePresentation, unlockedCopyActionState } from "@/lib/lockedEvidence";

type RequestedDoc = { id: string; name: string; category?: string | null; description?: string | null; required: boolean; allow_multiple_files?: boolean; status: string; requirement_key?: string | null; request_kind?: "unlocked_copy" | null; source_file_id?: string | null; replacement_review_state?: "requested" | "checking" | "received" | "needs_another_copy" | null };
type BucketSummary = { name: string; client_name?: string | null; purpose?: string | null };
type UploadedFile = DocumentVersionMetadata & { id: string; requested_document_id?: string | null; file_name: string; content_type: string; size_bytes: number; uploaded_by_name?: string | null; uploaded_by_email?: string | null; status: string; created_at: string; analysis_status?: string | null; analysis_reason_code?: string | null; analysis_classification?: string | null; analysis_review_state?: "checking" | "received" | "needs_another_copy" | null; is_password_protected?: boolean; unlocked_copy_request?: { requested_document_id?: string | null; request_status?: string | null; delivery_status?: string | null; requested_at?: string | null; last_delivery_at?: string | null; replacement_review_state?: "requested" | "checking" | "received" | "needs_another_copy" | null } | null };
type RequestInfo = { bucket: BucketSummary; recipient_name: string; recipient_email?: string | null; requires_passcode: boolean; status: string; locale?: "en" | "es"; experience_mode?: "blueprint" | "application" };
type ClientRequirementSummary = { requirement_key: string; label: string; required_level: "required" | "recommended" | "optional"; status: string; complete: boolean; coverage_complete?: boolean; evidence_count: number; accepted_evidence_count: number; processing_evidence_count: number; coverage?: ClientRequirementCoverage };
type ClientEvidenceBankingSummary = {
  requirements: ClientRequirementSummary[];
  required_count: number;
  completed_required_count: number;
  missing_required_count: number;
  processing_file_count: number;
  supporting_group_id?: string | null;
  supporting_group_name?: string | null;
  supporting_file_count: number;
  bank_evidence: {
    source: "none" | "plaid" | "uploaded_statements" | "mixed";
    connected_institutions: number;
    banking_access_complete: boolean;
    accepted_statement_months: string[];
    required_statement_months: number;
    statement_coverage_complete: boolean;
    processing_files: number;
    needs_attention_files: number;
    reconnect_required: boolean;
  };
};
type ClientRoomKind = RoomKind | "basic";
type UploadSession = { locale?: string; room_kind: ClientRoomKind; capabilities?: string[]; bucket: BucketSummary; recipient_name: string; recipient_email?: string | null; allow_notes: boolean; passcode_needs_setup?: boolean; requested_documents: RequestedDoc[]; files?: UploadedFile[]; evidence_banking_summary?: ClientEvidenceBankingSummary | null };
type RoomTab = "ai-review" | "application" | "inbox" | "precall" | "offer" | "updates" | "todo" | "documents" | "budget" | "banking" | "agreements" | "payments";
type QueuedFile = { id: string; file: File; requestedDocumentId: string; status: "ready" | "uploading" | "uploaded" | "error"; message?: string; requiresRetarget?: boolean };

const ROOM_TABS: Array<{ id: RoomTab; label: string; icon: "check" | "file" | "building" | "edit" | "cal" | "dollar" | "note" | "mail" | "chat" }> = [
  { id: "ai-review", label: "MCA AI review", icon: "chat" },
  { id: "application", label: "Application", icon: "edit" },
  { id: "inbox", label: "Inbox", icon: "mail" },
  { id: "precall", label: "Before your call", icon: "cal" },
  // Shown only while a processing offer is waiting on (or answered from) this room.
  { id: "offer", label: "Your offer", icon: "dollar" },
  // Shown only once the room is backed by a file record (the timeline call answers, even with no rows yet).
  { id: "updates", label: "Updates", icon: "note" },
  { id: "todo", label: "To-do", icon: "check" },
  { id: "documents", label: "Documents", icon: "file" },
  { id: "budget", label: "Use of funds", icon: "dollar" },
  { id: "banking", label: "Business banking", icon: "building" },
  { id: "agreements", label: "Agreements", icon: "edit" },
  { id: "payments", label: "Payments", icon: "dollar" },
];

export default function BucketRequestPage() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const token = params.token;
  const requestedTheme = searchParams.get("theme");
  const linkedOfferDeliveryId = searchParams.get("delivery") || "";
  const isOfferDeepLink = searchParams.get("tab") === "inbox" && Boolean(linkedOfferDeliveryId);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submitInFlightRef = useRef(false);
  const [info, setInfo] = useState<RequestInfo | null>(null);
  const [session, setSession] = useState<UploadSession | null>(null);
  const [passcode, setPasscode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [noteSubmitted, setNoteSubmitted] = useState(false);
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [status, setStatus] = useState("Loading invite...");
  const [isAccessing, setIsAccessing] = useState(false);
  // Rooms opened before every PIN was six digits may still hold an older
  // letters-and-numbers code. It still opens the room once, then the room asks
  // for a six-digit PIN.
  const [olderCode, setOlderCode] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [activeTab, setActiveTab] = useState<RoomTab>("documents");
  const [focusedAgreementId, setFocusedAgreementId] = useState<string | null>(null);
  // null means "honor the request id in the invite URL"; an empty string is
  // an explicit user choice to clear that target. Keeping those states
  // distinct makes the Clear selection control work for deep-linked rooms.
  const [activeRequestedDocumentId, setActiveRequestedDocumentId] = useState<string | null>(null);
  const [requiresExplicitUploadTarget, setRequiresExplicitUploadTarget] = useState(false);
  // Pre-call prep state for rooms opened by a booked call; null for every other room.
  const [precall, setPrecall] = useState<RoomPrecall | null>(null);
  const [precallRoomKind, setPrecallRoomKind] = useState<"dealer" | "application">("dealer");
  const [precallLoaded, setPrecallLoaded] = useState(false);
  // The merchant-processing offer, if the desk has sent one; null otherwise.
  const [offer, setOffer] = useState<RoomMerchantOffer | null>(null);
  // The client tier of the file's timeline; null while the room has no file record (the call 404s).
  const [updates, setUpdates] = useState<RoomTimelineEvent[] | null>(null);
  const [theme, setTheme] = useState<"light" | "obsidian">("light");
  const [offerOnlyAccess, setOfferOnlyAccess] = useState(false);
  const [structuredPending, setStructuredPending] = useState(0);
  const [hasApplication, setHasApplication] = useState(false);
  const [hasMcaReview, setHasMcaReview] = useState(false);
  const [reviewKind, setReviewKind] = useState<"mca" | "business">("mca");
  const [hasMcaAgreements, setHasMcaAgreements] = useState(false);
  const [hasMcaPayments, setHasMcaPayments] = useState(false);
  const blueprintGate = info?.experience_mode === "blueprint" || Boolean(session?.capabilities?.includes("blueprint"));
  const gateLocale = blueprintGate && (session?.locale || info?.locale) === "es" ? "es" : "en";
  const gateText = (english: string, spanish: string) => gateLocale === "es" ? spanish : english;

  useEffect(() => {
    // Theme is journey-local. A preference from another application on the
    // same device must never restyle this room; links without an explicit
    // choice therefore open in QC's public light theme.
    if (requestedTheme === "light" || requestedTheme === "obsidian") {
      setTheme(requestedTheme);
      return;
    }
    setTheme("light");
  }, [requestedTheme]);
  useEffect(() => {
    const requested = searchParams.get("tab");
    if (ROOM_TABS.some((tab) => tab.id === requested)) setActiveTab(requested as RoomTab);
    setFocusedAgreementId(requested === "agreements" ? searchParams.get("request") : null);
  }, [searchParams]);
  useEffect(() => {
    // A PIN in the fragment (from the confirmation link) prefills the gate and
    // is dropped from the URL so it never lands in history or a shared link.
    const match = /(?:^#|&)p=(\d{6})(?:&|$)/.exec(window.location.hash || "");
    // Arriving with the code in hand is the one moment the client has never
    // had to know their PIN; the room asks them to choose one before going on.
    if (match) { setPasscode(match[1]); window.history.replaceState(null, "", window.location.pathname + window.location.search); }
  }, []);
  useEffect(() => {
    fetch(`${apiBase}/api/v1/buckets/request/${token}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("This application room is unavailable.")))
      .then((data: RequestInfo) => { setInfo(data); setStatus(""); })
      .catch((error: Error) => {
        if (isOfferDeepLink) {
          // Sent packages retain a delivery-scoped token/PIN snapshot even if
          // the mutable document room is later rotated or closed. Expose only
          // the PIN gate here; the backend limits this credential to the exact
          // historical delivery and never reopens uploads or live room data.
          setInfo({ bucket: { name: "Offer package" }, recipient_name: "", requires_passcode: true, status: "offer_only" });
          setStatus("");
          return;
        }
        setStatus(error.message);
      });
  }, [isOfferDeepLink, token]);

  const pinSetup = roomPinSetupMode({ needsSetup: Boolean(session?.passcode_needs_setup), offerOnly: offerOnlyAccess });

  const uploadedFiles = useMemo(() => session?.files ?? [], [session?.files]);
  const versionedFiles = useMemo(() => latestDocumentFiles(uploadedFiles), [uploadedFiles]);
  const uploadedDocIds = useMemo(() => new Set(uploadedFiles.map((file) => file.requested_document_id).filter(Boolean) as string[]), [uploadedFiles]);
  const uploadedEvidenceByDocId = useMemo(() => {
    const result = new Map<string, UploadedFile[]>();
    for (const file of uploadedFiles) {
      if (!file.requested_document_id) continue;
      result.set(file.requested_document_id, [...(result.get(file.requested_document_id) ?? []), file]);
    }
    return result;
  }, [uploadedFiles]);
  const unlockedCopyDocIds = useMemo(() => new Set(uploadedFiles.map((file) => file.unlocked_copy_request?.requested_document_id).filter(Boolean) as string[]), [uploadedFiles]);
  // A room backed by a file can connect a bank from its banking tab; a basic
  // document room cannot, so its bank-statement row only uploads.
  const canConnectBank = Boolean(session && session.room_kind !== "basic") && !(session?.evidence_banking_summary?.bank_evidence?.connected_institutions ?? 0);
  const requirementSummaryByKey = useMemo(() => new Map((session?.evidence_banking_summary?.requirements ?? []).map((item) => [item.requirement_key, item])), [session?.evidence_banking_summary?.requirements]);
  const requestedDocumentStates = useMemo(() => {
    const result = new Map<string, { state: "needed" | "checking" | "accepted"; unlockedCopy: boolean; replacementCount: number; progress: string | null }>();
    for (const doc of session?.requested_documents ?? []) {
      const requirement = doc.requirement_key ? requirementSummaryByKey.get(doc.requirement_key) : undefined;
      const replacements = uploadedEvidenceByDocId.get(doc.id) ?? [];
      const unlockedCopy = isUnlockedCopyRequestedDocument({ id: doc.id, requestKind: doc.request_kind }, unlockedCopyDocIds);
      const reviewedState = clientRequestedDocumentState({ isUnlockedCopyRequest: unlockedCopy, documentStatus: doc.status, hasUploadedFile: uploadedDocIds.has(doc.id), requirementComplete: requirement?.complete, coverageComplete: requirement?.coverage_complete, processingEvidenceCount: requirement?.processing_evidence_count, replacementReviewState: doc.replacement_review_state, uploadedEvidence: replacements.map((file) => ({ analysisReviewState: file.analysis_review_state, analysisStatus: file.analysis_status, analysisReasonCode: file.analysis_reason_code, analysisClassification: file.analysis_classification, isPasswordProtected: file.is_password_protected })) });
      const state = !unlockedCopy && !requirement?.complete && clientCoverageNeedsAnotherFile(requirement?.coverage, requirement?.processing_evidence_count) ? "needed" : reviewedState;
      result.set(doc.id, { state, unlockedCopy, replacementCount: replacements.length, progress: clientRequirementProgress(requirement?.coverage, requirement?.processing_evidence_count) });
    }
    return result;
  }, [session?.requested_documents, requirementSummaryByKey, unlockedCopyDocIds, uploadedDocIds, uploadedEvidenceByDocId]);
  const missingDocs = useMemo(() => (session?.requested_documents ?? []).filter((doc) => doc.required && clientActionNeeded(requestedDocumentStates.get(doc.id)?.state ?? "needed")), [session?.requested_documents, requestedDocumentStates]);
  const totalPending = missingDocs.length + structuredPending;
  const coveredDocumentIds = useMemo(() => (session?.requested_documents ?? []).filter((doc) => doc.required).map((doc) => doc.id), [session?.requested_documents]);
  const hasCheckingUnlockedCopyTask = useMemo(() => [...requestedDocumentStates.values()].some((item) => item.unlockedCopy && item.state === "checking"), [requestedDocumentStates]);
  const repeatableRequestedDocumentIds = useMemo(() => new Set([...requestedDocumentStates.entries()].filter(([, item]) => item.unlockedCopy).map(([id]) => id)), [requestedDocumentStates]);
  const supportingDoc = useMemo(() => (session?.requested_documents ?? []).find((doc) => doc.id === session?.evidence_banking_summary?.supporting_group_id || (!doc.required && /supporting\s*\/\s*other/i.test(doc.name))), [session?.requested_documents, session?.evidence_banking_summary?.supporting_group_id]);
  const fieldId = session?.requested_documents.find(doc => doc.requirement_key === "field_identity");
  const fieldBank = session?.requested_documents.find(doc => doc.requirement_key === "field_bank");
  const bankEvidence = session?.evidence_banking_summary?.bank_evidence;
  const requestedFromLink = searchParams.get("request") || "";
  const highlightedRequest = activeRequestedDocumentId === null ? requestedFromLink : activeRequestedDocumentId;
  const activeRequestedDocument = session?.requested_documents.find((doc) => doc.id === highlightedRequest) ?? null;
  const mustChooseUploadTarget = requiresExplicitUploadTarget || Boolean(requestedFromLink && activeRequestedDocumentId === null && session && !activeRequestedDocument);
  const canSubmit = useMemo(() => {
    const pending = files.filter((item) => item.status !== "uploaded");
    return Boolean(session && name.trim() && pending.length > 0 && pending.every(clientQueuedUploadCanSubmit) && !hasDuplicateSingleUseDocs(files, session.requested_documents, repeatableRequestedDocumentIds));
  }, [files, name, repeatableRequestedDocumentIds, session]);
  const processingFileCount = session?.evidence_banking_summary?.processing_file_count ?? 0;

  useEffect(() => {
    if (pinSetup === "required" || (processingFileCount <= 0 && !hasCheckingUnlockedCopyTask)) return;
    let cancelled = false;
    let attempt = 0;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`${apiBase}/api/v1/buckets/request/${token}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: passcode.trim() }) });
        if (response.ok) {
          const data = await response.json() as UploadSession;
          data.room_kind ??= "basic";
          if (!cancelled) setSession(data);
        }
      } catch {
        // The room remains usable; the next bounded poll can recover.
      } finally {
        attempt += 1;
        if (!cancelled) timer = window.setTimeout(() => { void poll(); }, Math.min(30_000, 4_000 + attempt * 1_000));
      }
    };
    timer = window.setTimeout(() => { void poll(); }, 4_000);
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [hasCheckingUnlockedCopyTask, passcode, pinSetup, processingFileCount, token]);

  function chooseTheme(next: "light" | "obsidian") {
    setTheme(next);
    const url = new URL(window.location.href);
    url.searchParams.set("theme", next);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  // Entering the room records a sign-in; refreshing an open room must not,
  // so the first call goes to /access and every later one to /status.
  async function fetchSession(endpoint: "access" | "status", code = passcode.trim()): Promise<UploadSession> {
    const response = await fetch(`${apiBase}/api/v1/buckets/request/${token}/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
    if (!response.ok) throw await responseError(response, "The room PIN did not work.");
    const data = await response.json() as UploadSession;
    return { ...data, room_kind: data.room_kind ?? "basic" };
  }
  async function fetchAccessSession(): Promise<UploadSession> { return fetchSession("access"); }
  async function fetchOfferOnlySession(code: string): Promise<UploadSession> {
    const response = await fetch(`${apiBase}/api/v1/application-profiles/public/room/${token}/offer-deliveries`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
    if (!response.ok) throw await responseError(response, "The room PIN did not work.");
    const payload = await response.json() as { deliveries?: Array<{ id: string; subject?: string | null }> };
    const delivery = (payload.deliveries ?? []).find((item) => item.id === linkedOfferDeliveryId);
    if (!delivery) throw new Error("This offer package is unavailable for this secure link.");
    return {
      room_kind: "basic",
      bucket: { name: delivery.subject || "Your offer package", purpose: "Secure offer review" },
      recipient_name: "",
      allow_notes: false,
      requested_documents: [],
      files: [],
    };
  }
  async function fetchRoomContext(code: string, roomKind: ClientRoomKind): Promise<{
    precall: RoomPrecall | null;
    roomKind: RoomKind | null;
    hasMerchantOffer: boolean;
    hasTimeline: boolean;
    hasApplication: boolean;
    hasMcaReview: boolean;
    reviewKind: "mca" | "business";
    hasAgreements: boolean;
  }> {
    const empty = {
      precall: null,
      roomKind: roomKind === "basic" ? null : roomKind,
      hasMerchantOffer: false,
      hasTimeline: false,
      hasApplication: false,
      hasMcaReview: false,
      reviewKind: "mca" as const,
      hasAgreements: false,
    };
    if (roomKind === "basic") return empty;
    try {
      if (roomKind === "dealer") {
        const response = await fetch(`${apiBase}/api/v1/dealer-os/public/room/${token}/features`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
        if (!response.ok) return empty;
        const data = await response.json() as { precall?: RoomPrecall | null };
        return { ...empty, precall: data.precall?.enabled ? data.precall : null };
      }
      const application = await fetch(`${apiBase}/api/v1/application-profiles/public/room/${token}/state`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
      if (!application.ok) return empty;
      const state = await application.json() as {
        business_name: string;
        owners: Array<{ id: string; first_name: string; last_name: string; email: string | null; phone: string | null; ownership_pct: number | null; is_primary: boolean; has_invite: boolean; invite_opened_at: string | null; credit_required: boolean; credit_complete: boolean }>;
        verification: { ownership_complete: boolean; ownership_total: number; owner_contact_complete: boolean; business_banking_complete: boolean; bank_connection_count: number; bank_statement_months: number; owner_credit_complete: boolean; required_credit_owner_count: number; completed_credit_owner_count: number };
        precall: { status: "in_progress" | "complete" | "stopped" | "disabled"; complete: boolean; done_count: number; missing: string[] } | null;
        merchant_offer?: { id: string; status: string } | null;
        capabilities?: string[];
        signable?: unknown[]; contracts?: unknown[]; envelopes?: unknown[];
      };
      const hasApplication = state.capabilities?.includes("application") ?? false;
      const hasBusinessReview = state.capabilities?.includes("business_ai_review") ?? false;
      const hasMcaReview = hasBusinessReview || (state.capabilities?.includes("mca_ai_review") ?? false);
      const reviewKind = hasBusinessReview ? "business" as const : "mca" as const;
      if (hasMcaReview) return { ...empty, reviewKind, hasMerchantOffer: Boolean(state.merchant_offer), hasTimeline: true, hasApplication, hasMcaReview, hasAgreements: Boolean(state.signable?.length || state.contracts?.length || state.envelopes?.length) };
      if ((!state.precall || state.precall.status === "disabled") && !hasApplication) {
        return { ...empty, hasMerchantOffer: Boolean(state.merchant_offer), hasTimeline: true, hasApplication, hasMcaReview };
      }
      const verification = state.verification;
      return {
        roomKind: "application",
        hasMerchantOffer: Boolean(state.merchant_offer),
        hasTimeline: true,
        hasApplication,
        hasMcaReview,
        reviewKind,
        hasAgreements: false,
        precall: {
          enabled: true,
          scheduled: Boolean(state.precall && state.precall.status !== "disabled"),
          starts_at: null,
          host_name: null,
          business_name: state.business_name,
          passcode_needs_setup: false,
          ownership_complete: verification.ownership_complete,
          ownership_total: verification.ownership_total,
          contact_complete: verification.owner_contact_complete,
          owners: state.owners.map((owner) => ({
            id: owner.id,
            first_name: owner.first_name,
            last_name: owner.last_name,
            email: owner.email,
            phone: owner.phone,
            ownership_pct: owner.ownership_pct,
            is_primary: owner.is_primary,
            required: owner.credit_required,
            has_email: Boolean(owner.email),
            has_phone: Boolean(owner.phone),
            credit_status: owner.credit_complete ? "done" : owner.has_invite || owner.invite_opened_at ? "sent" : "not_started",
            editable: !owner.has_invite && !owner.credit_complete,
          })),
          max_owners: 5,
          credit_threshold_pct: 20,
          bank_complete: verification.business_banking_complete,
          bank_detail: verification.bank_connection_count
            ? `${verification.bank_connection_count} institution${verification.bank_connection_count === 1 ? "" : "s"} connected`
            : verification.bank_statement_months
              ? `${verification.bank_statement_months} statement month${verification.bank_statement_months === 1 ? "" : "s"} received`
              : "",
          credit_complete: verification.owner_credit_complete,
          credit_required: verification.required_credit_owner_count,
          credit_done: verification.completed_credit_owner_count,
          complete: state.precall?.complete ?? (verification.ownership_complete && verification.owner_contact_complete && verification.business_banking_complete && verification.owner_credit_complete),
          done_count: state.precall?.done_count ?? Number(verification.ownership_complete && verification.owner_contact_complete) + Number(verification.business_banking_complete) + Number(verification.owner_credit_complete),
          completed_at: null,
        },
      };
    } catch { return empty; }
  }
  async function fetchOffer(code: string): Promise<RoomMerchantOffer | null> {
    try {
      const response = await fetch(`${apiBase}/api/v1/application-profiles/public/room/${token}/merchant-offer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
      if (!response.ok) return null;
      return await response.json() as RoomMerchantOffer;
    } catch { return null; }
  }
  async function fetchUpdates(code: string): Promise<RoomTimelineEvent[] | null> {
    try {
      const response = await fetch(`${apiBase}/api/v1/application-profiles/public/room/${token}/timeline`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: code }) });
      if (!response.ok) return null;
      const data = await response.json() as { events?: RoomTimelineEvent[] };
      return Array.isArray(data.events) ? data.events : [];
    } catch { return null; }
  }
  async function refreshPrecall() {
    if (!session) return;
    const loaded = await fetchRoomContext(passcode.trim(), session.room_kind);
    setPrecall(loaded.precall);
    setHasApplication(loaded.hasApplication);
    setHasMcaReview(loaded.hasMcaReview);
    setReviewKind(loaded.reviewKind);
    setHasMcaAgreements(loaded.hasAgreements);
    if (loaded.roomKind) setPrecallRoomKind(loaded.roomKind);
  }
  async function refreshRoomWithCode(code: string) {
    const nextSession = await fetchSession("status", code);
    setSession(nextSession);
    if (nextSession.passcode_needs_setup) return;
    const context = await fetchRoomContext(code, nextSession.room_kind);
    const [nextOffer, nextUpdates] = await Promise.all([
      context.hasMerchantOffer ? fetchOffer(code) : Promise.resolve(null),
      context.hasTimeline ? fetchUpdates(code) : Promise.resolve(null),
    ]);
    setSession(nextSession);
    setPrecall(context.precall);
    setHasApplication(context.hasApplication);
    setHasMcaReview(context.hasMcaReview);
    setReviewKind(context.reviewKind);
    setHasMcaAgreements(context.hasAgreements);
    if (context.roomKind) setPrecallRoomKind(context.roomKind);
    setOffer(nextOffer);
    setUpdates(nextUpdates);
  }
  async function refreshRoom() { return refreshRoomWithCode(passcode.trim()); }
  async function openInvite() {
    if (!roomEntryCodeReady(passcode, olderCode)) return;
    setIsAccessing(true); setStatus("");
    try {
      let data: UploadSession;
      let historicalOfferOnly = false;
      try {
        data = await fetchAccessSession();
      } catch (roomError) {
        if (!isOfferDeepLink) throw roomError;
        data = await fetchOfferOnlySession(passcode.trim());
        historicalOfferOnly = true;
      }
      if (historicalOfferOnly) {
        setSession(data); setName(""); setEmail(""); setStatus("");
        setPrecall(null); setPrecallLoaded(true); setOffer(null); setUpdates(null);
        setOfferOnlyAccess(true); setActiveTab("inbox");
        setHasApplication(false);
        setHasMcaReview(false);
        setHasMcaAgreements(false); setHasMcaPayments(false);
        return;
      }
      if (data.passcode_needs_setup) {
        setSession(data); setName(data.recipient_name || ""); setEmail(data.recipient_email || ""); setStatus(""); setOfferOnlyAccess(false);
        return;
      }
      const context = await fetchRoomContext(passcode.trim(), data.room_kind);
      const [waitingOffer, fileUpdates] = await Promise.all([
        context.hasMerchantOffer ? fetchOffer(passcode.trim()) : Promise.resolve(null),
        context.hasTimeline ? fetchUpdates(passcode.trim()) : Promise.resolve(null),
      ]);
      setSession(data); setName(data.recipient_name || ""); setEmail(data.recipient_email || ""); setStatus(""); setOfferOnlyAccess(false);
      setPrecall(context.precall); setPrecallRoomKind(context.roomKind ?? "dealer"); setPrecallLoaded(true);
      setOffer(waitingOffer); setUpdates(fileUpdates);
      setHasApplication(context.hasApplication);
      setHasMcaReview(context.hasMcaReview);
      setReviewKind(context.reviewKind);
      setHasMcaAgreements(context.hasAgreements);
      // A booked call lands on its checklist until it is done; the URL still wins.
      if (!searchParams.get("tab")) {
        if (context.hasMcaReview) setActiveTab("ai-review");
        else if (context.hasApplication && context.precall?.scheduled === false) setActiveTab("application");
        else if (context.precall && !context.precall.complete) setActiveTab("precall");
      } else if (searchParams.get("tab") === "ai-review" && !context.hasMcaReview) {
        setActiveTab(context.hasApplication ? "application" : "documents");
      }
    } catch (error) { setStatus(blueprintGate ? gateText("The room PIN did not work. Please check it and try again.", "El PIN no funcionó. Revíselo e intente de nuevo.") : error instanceof Error ? error.message : "The room PIN did not work."); }
    finally { setIsAccessing(false); }
  }
  const visibleTabs = useMemo(() => ROOM_TABS.filter((tab) => (!offerOnlyAccess || tab.id === "inbox") && (!hasMcaReview || !["precall", "budget"].includes(tab.id) && (tab.id !== "agreements" || hasMcaAgreements) && (tab.id !== "payments" || hasMcaPayments) && (tab.id !== "inbox" || Boolean(offer))) && (tab.id !== "ai-review" || hasMcaReview) && (tab.id !== "application" || hasApplication) && (tab.id !== "budget" || Boolean(session && session.room_kind !== "basic")) && (tab.id !== "payments" || Boolean(session && session.room_kind !== "basic")) && (tab.id !== "precall" || Boolean(precall)) && (tab.id !== "offer" || Boolean(offer)) && (tab.id !== "updates" || updates !== null)).map((tab) => tab.id === "ai-review" && reviewKind === "business" ? { ...tab, label: "Business AI review" } : tab.id === "precall" && precall?.scheduled === false ? { ...tab, label: "Owners and verification" } : tab), [hasApplication, hasMcaReview, reviewKind, hasMcaAgreements, hasMcaPayments, offerOnlyAccess, precall, offer, updates, session]);

  function addFiles(nextFiles: FileList | File[], target?: string) {
    // The input is cleared below. Retain its files before React runs the
    // queued updater, because an input's FileList is live.
    const incomingFiles = Array.from(nextFiles);
    setFiles((current) => {
      const seen = new Set(current.map((item) => localFileKey(item.file)));
      const uploadTarget = target || (mustChooseUploadTarget ? "" : clientUploadTarget(highlightedRequest, (session?.requested_documents ?? []).filter(doc=>doc.requirement_key!=="field_identity").map((doc) => doc.id), supportingDoc?.id || ""));
      const incoming = incomingFiles.filter((file) => { const key = localFileKey(file); if (seen.has(key)) return false; seen.add(key); return true; }).map((file) => ({ id: `${file.name}-${file.size}-${file.lastModified}-${crypto.randomUUID()}`, file, requestedDocumentId: uploadTarget, status: "ready" as const, requiresRetarget: !target && mustChooseUploadTarget }));
      return [...current, ...incoming];
    });
    setStatus("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }
  function updateFileState(id: string, patch: Partial<QueuedFile>) { setFiles((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item)); }
  function onDrop(event: DragEvent<HTMLButtonElement>) { event.preventDefault(); setIsDragging(false); if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files); }

  async function submitDocuments() {
    if (!session || !canSubmit || submitInFlightRef.current) return;
    submitInFlightRef.current = true; setIsUploading(true); setStatus("Submitting documents...");
    let noteSaved = noteSubmitted; let uploadedCount = 0; let failedCount = 0; let staleRequestCount = 0; let staleRequestMessage = "";
    const lockedFiles: File[] = [];
    try {
      for (const item of files.filter((queued) => queued.status !== "uploaded")) {
        try {
          updateFileState(item.id, { status: "uploading", message: "Preparing secure upload" });
          await assertPdfUploadUnlocked(item.file);
          const init = await fetch(`${apiBase}/api/v1/buckets/request/${token}/upload-init`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requested_document_id: item.requestedDocumentId || null, file_name: item.file.name, content_type: item.file.type || "application/octet-stream", size_bytes: item.file.size, uploader_name: name.trim(), uploader_email: email.trim() || null, passcode: passcode.trim() }) });
          if (!init.ok) throw await responseError(init, `Could not start ${item.file.name}.`);
          const payload = await init.json() as { file_id: string; upload_url: string; required_headers: Record<string, string> };
          updateFileState(item.id, { message: "Uploading securely" });
          const put = await fetch(payload.upload_url, { method: "PUT", body: item.file, headers: payload.required_headers });
          if (!put.ok) throw new Error(`Secure storage rejected ${item.file.name}.`);
          const done = await fetch(`${apiBase}/api/v1/buckets/request/${token}/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file_id: payload.file_id, note: !noteSaved ? note.trim() || null : null }) });
          if (!done.ok) throw await responseError(done, `Could not confirm ${item.file.name}.`);
          if (!noteSaved && note.trim()) { noteSaved = true; setNoteSubmitted(true); }
          uploadedCount += 1; updateFileState(item.id, { status: "uploaded", message: "Received" });
        } catch (error) {
          failedCount += 1;
          const uploadError = error as CodedResponseError;
          const staleRequest = uploadError?.code === "stale_requested_document";
          const lockedPdf = isPasswordProtectedPdfUploadError(error);
          if (lockedPdf) {
            lockedFiles.push(item.file);
            setFiles((current) => current.filter((row) => row.id !== item.id));
            continue;
          }
          if (staleRequest) {
            staleRequestCount += 1;
            staleRequestMessage = uploadError.message;
            setActiveRequestedDocumentId("");
            setRequiresExplicitUploadTarget(true);
          }
          updateFileState(item.id, {
            status: "error",
            message: error instanceof Error ? error.message : "Upload failed.",
            ...(staleRequest ? { requestedDocumentId: "", requiresRetarget: true } : {}),
          });
        }
      }
      let roomRefreshed = false;
      if (uploadedCount) { setNote(""); setNoteSubmitted(false); }
      if (uploadedCount || staleRequestCount || lockedFiles.length) {
        try { await refreshRoom(); roomRefreshed = true; } catch { roomRefreshed = false; }
      }
      const staleGuidance = staleRequestCount
        ? `${staleRequestMessage || "The selected document request changed."} ${roomRefreshed ? "The room was refreshed; choose the current request and retry." : "Refresh the room, choose the current request, and retry."}`
        : "";
      const lockedGuidance = lockedFiles.length ? passwordProtectedPdfUploadNotice(lockedFiles) : "";
      setStatus([staleGuidance, lockedGuidance].filter(Boolean).join(" ") || (uploadedCount && !failedCount ? `${uploadedCount} file${uploadedCount === 1 ? "" : "s"} received.` : uploadedCount ? `${uploadedCount} received; ${failedCount} need retry.` : "No files were received. Review the messages and retry."));
    } finally { submitInFlightRef.current = false; setIsUploading(false); }
  }

  if (session && pinSetup === "required") return <main lang={blueprintGate ? gateLocale : undefined} className={`application-room ${theme === "obsidian" ? "is-obsidian" : "is-light"}`}>
    <div className="application-room-topline" />
    <section className="application-room-shell is-pin-setup"><header className="application-room-header"><RoomBrand locale={gateLocale} /></header>
      <RoomPinSetup token={token} passcode={passcode.trim()} locale={gateLocale} experienceMode={blueprintGate ? "blueprint" : "application"} onSaved={(pin) => {
        setPasscode(pin); setSession((current) => current ? { ...current, passcode_needs_setup: false } : current);
        void refreshRoomWithCode(pin).catch((error) => setStatus(blueprintGate ? gateText("Your PIN was saved. Refresh the room to continue.", "Su PIN se guardó. Actualice la sala para continuar.") : error instanceof Error ? error.message : "Your PIN was saved. Refresh the room to continue."));
      }} />
    </section>
  </main>;

  if (session?.capabilities?.includes("blueprint")) return <BlueprintRoomPanel token={token} passcode={passcode.trim()} recipient={session.recipient_name} locale={session.locale} requestedDocuments={session.requested_documents} />;

  return <main lang={blueprintGate ? gateLocale : undefined} className={`application-room ${theme === "obsidian" ? "is-obsidian" : "is-light"}`}>
    <div className="application-room-topline" />
    {!session ? <section className="application-room-gate">
      <RoomBrand locale={gateLocale} />
      <div className="application-room-gate-copy"><span className="application-room-eyebrow">{!info ? "…" : blueprintGate ? gateText("Secure blueprint room", "Sala privada de su plan") : "Secure application room"}</span><h1>{info ? gateText("Welcome", "Bienvenido") : "…"}{info?.recipient_name ? `, ${info.recipient_name}` : ""}</h1><p>{!info ? "…" : olderCode ? <>{gateText("Enter the access code you were sent for", "Ingrese el código de acceso que recibió para")} <strong>{info.bucket.name}</strong>. {gateText("You will choose a six-digit PIN next.", "Después elegirá un PIN de seis dígitos.")}</> : <>{gateText("Enter the six-digit room PIN for", "Ingrese el PIN de seis dígitos para")} <strong>{info.bucket.name}</strong>.</>}</p></div>
      {info && !info.requires_passcode ? <div className="application-room-alert bad">{gateText("Ask Qualified Commercial to regenerate this room with a PIN.", "Pídale a Qualified Commercial que genere un nuevo acceso a esta sala con un PIN.")}</div> : null}
      {olderCode
        ? <label className="application-room-field"><span>{gateText("Older access code", "Código de acceso anterior")}</span><input value={passcode} onChange={(event) => setPasscode(event.target.value.slice(0, OLDER_ACCESS_CODE_MAX_LENGTH))} onKeyDown={(event) => { if (event.key === "Enter") void openInvite(); }} placeholder={gateText("Letters and numbers", "Letras y números")} type="password" autoComplete="current-password" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={OLDER_ACCESS_CODE_MAX_LENGTH} disabled={!info || !info.requires_passcode || isAccessing} /></label>
        : <label className="application-room-field"><span>{gateText("Room PIN", "PIN de la sala")}</span><input value={passcode} onChange={(event) => setPasscode(normalizeRoomPin(event.target.value))} onKeyDown={(event) => { if (event.key === "Enter") void openInvite(); }} placeholder={gateText("6-digit PIN", "PIN de 6 dígitos")} type="password" autoComplete="current-password" inputMode="numeric" pattern="[0-9]*" maxLength={6} disabled={!info || !info.requires_passcode || isAccessing} /></label>}
      {info?.requires_passcode ? <button type="button" className="application-room-alt-link" onClick={() => { setOlderCode((value) => !value); setPasscode(""); setStatus(""); }} disabled={isAccessing}>{olderCode ? gateText("Use my 6-digit PIN instead", "Usar mi PIN de 6 dígitos") : gateText("Have an older code with letters? Enter it here", "¿Tiene un código anterior con letras? Ingréselo aquí")}</button> : null}
      <button className="application-room-primary" onClick={() => void openInvite()} disabled={!info || !info.requires_passcode || !roomEntryCodeReady(passcode, olderCode) || isAccessing}>{isAccessing ? gateText("Checking PIN...", "Verificando PIN...") : blueprintGate ? gateText("Open blueprint room", "Abrir mi sala del plan") : "Open application room"}</button>
      {status ? <div className={`application-room-status ${status.toLowerCase().includes("not") || status.toLowerCase().includes("unavailable") ? "bad" : ""}`}>{status}</div> : null}
      <button className="application-room-theme-link" onClick={() => chooseTheme(theme === "light" ? "obsidian" : "light")}><Icon name={theme === "light" ? "moon" : "sun"} size={14} />{theme === "light" ? gateText("Use Obsidian", "Usar tema oscuro") : gateText("Use light theme", "Usar tema claro")}</button>
    </section> : <section className={`application-room-shell${pinSetup === "required" ? " is-pin-setup" : ""}`}>
      <header className="application-room-header"><div className="application-room-header-main"><RoomBrand /><div><span className="application-room-eyebrow">Secure application room</span><h1>{session.bucket.name}</h1><p>{session.bucket.purpose || `Prepared for ${session.recipient_name}`}</p></div></div><div className="application-room-header-actions"><span className={`application-room-count ${totalPending || (hasApplication && !precall?.complete) ? "attention" : ""}`}>{totalPending ? `${totalPending} action${totalPending === 1 ? "" : "s"} needed` : hasMcaReview ? "Source verification pending" : hasApplication && !precall?.complete ? "Application in progress" : "Up to date"}</span><button className="application-room-icon-button" title={theme === "light" ? "Use Obsidian" : "Use light theme"} aria-label={theme === "light" ? "Use Obsidian" : "Use light theme"} onClick={() => chooseTheme(theme === "light" ? "obsidian" : "light")}><Icon name={theme === "light" ? "moon" : "sun"} size={17} /></button></div></header>
      <nav className="application-room-tabs" aria-label="Application room sections">{visibleTabs.map((tab) => <button key={tab.id} className={activeTab === tab.id ? "on" : undefined} onClick={() => setActiveTab(tab.id)}><Icon name={tab.icon} size={15} />{tab.label}{tab.id === "todo" && totalPending ? <span>{totalPending}</span> : null}</button>)}</nav>
      {!offerOnlyAccess && session.room_kind !== "basic" ? <ClientPartnerAuthority key={`${token}:${passcode.trim()}`} token={token} passcode={passcode.trim()} clientName={session.recipient_name} /> : null}
      {!offerOnlyAccess && session.capabilities?.includes("secure_ssns") && <SecureSsnPanel key={token} endpoint={`/secure-ssns/room/${encodeURIComponent(token)}`} pin={passcode.trim()} />}

      {hasMcaReview ? <div hidden={activeTab !== "ai-review"}><McaRoomReview key={`${token}:${reviewKind}`} kind={reviewKind} token={token} passcode={passcode.trim()} active={activeTab === "ai-review"} onPaymentMethods={setHasMcaPayments} refreshKey={collectionTaskReadModelKey(session.evidence_banking_summary?.requirements ?? [], [processingFileCount, uploadedFiles.length, missingDocs.length])} onUpload={() => { setActiveRequestedDocumentId(""); setRequiresExplicitUploadTarget(false); setActiveTab("documents"); }} onApplication={() => setActiveTab("application")} onDebtSchedule={() => setActiveTab("todo")} /></div> : null}

      {activeTab === "inbox" ? <ClientOfferInbox mode="room" token={token} passcode={passcode.trim()} defaultResponderName={name || session.recipient_name} focusDeliveryId={searchParams.get("delivery")} focusItemId={searchParams.get("item")} /> : null}

      {activeTab === "application" && hasApplication ? <RoomApplicationForm token={token} passcode={passcode.trim()} onChanged={refreshRoom} onContinue={() => setActiveTab(precall ? "precall" : "todo")} /> : null}

      {!hasMcaReview && !offerOnlyAccess && session.room_kind !== "basic" && activeTab === "todo" ? <section className="application-room-section application-room-section--teaser"><div className="application-room-section-head"><div><h2>How will you use the funds?</h2><p>Add a category and amount for each planned use so your team can review financing options.</p></div><button className="application-room-secondary" onClick={() => setActiveTab("budget")}><Icon name="dollar" size={14} />Review use of funds</button></div></section> : null}

      {activeTab === "precall" && precall ? <PrecallChecklist token={token} passcode={passcode.trim()} precall={precall} roomKind={precallRoomKind} onChanged={refreshPrecall} onGoToDocuments={() => setActiveTab("documents")} /> : null}
      {activeTab === "precall" && !precall && precallLoaded ? <section className="application-room-section"><p>This room has no call to prepare for.</p></section> : null}

      {activeTab === "offer" && offer ? <MerchantOfferCard token={token} passcode={passcode.trim()} offer={offer} responderName={name} onChanged={setOffer} /> : null}
      {activeTab === "offer" && !offer ? <section className="application-room-section"><p>There is no offer waiting on this room.</p></section> : null}

      {activeTab === "updates" && updates !== null ? <section className="application-room-section"><div className="application-room-section-head"><div><span className="application-room-eyebrow">Your file</span><h2>Updates</h2><p>What has happened on your file, newest first.</p></div><ActionIcon icon="refresh" label="Refresh file updates" onClick={() => { void refreshRoom().catch(() => undefined); }} /></div><RoomTimeline events={updates} /></section> : null}
      {activeTab === "updates" && updates === null ? <section className="application-room-section"><p>There are no updates on this room yet.</p></section> : null}

      <div hidden={activeTab !== "todo"}><RoomCollectionTasks token={token} passcode={passcode.trim()} onPendingCount={setStructuredPending} coveredDocumentIds={coveredDocumentIds} refreshKey={collectionTaskReadModelKey(session.evidence_banking_summary?.requirements ?? [], [processingFileCount, missingDocs.length, precall?.credit_complete, precall?.credit_done])} /></div>

      {activeTab === "todo" ? <section className="application-room-section"><div className="application-room-section-head"><div><span className="application-room-eyebrow">Next actions</span><h2>What we still need</h2></div><button className="application-room-secondary" onClick={() => { setActiveRequestedDocumentId(""); setRequiresExplicitUploadTarget(false); setActiveTab("documents"); }}><Icon name="upload" size={14} />Upload documents</button></div><div className="application-room-todo-list">{session.requested_documents.filter((doc) => doc.required).map((doc) => { const task = requestedDocumentStates.get(doc.id) ?? { state: "needed" as const, unlockedCopy: false, replacementCount: 0, progress: null }; const complete = task.state === "accepted"; const processing = task.state === "checking"; const actionable = clientActionNeeded(task.state); const partial = Boolean(task.progress && !complete); const needsAnotherCopy = task.unlockedCopy && task.replacementCount > 0 && actionable; return <article key={doc.id} className={`${complete ? "complete" : processing ? "checking" : "needed"} ${highlightedRequest === doc.id ? "highlighted" : ""}`}><span className="application-room-task-icon"><Icon name={complete ? "check" : processing ? "refresh" : "alert"} size={15} /></span><div><b>{doc.name}</b><p>{processing ? task.unlockedCopy ? "Replacement received; review is still in progress. No action is needed right now." : "Your file is being reviewed." : needsAnotherCopy ? "The replacement could not be read. Add another unlocked copy." : actionable && roomRowPrimaryAction(doc, canConnectBank) === "connect_bank" ? `${doc.description ? `${doc.description} ` : ""}Fastest: connect the business bank account, read-only through Plaid. Or upload the last six months of statements.` : doc.description || `Required · ${allowsMultipleFiles(doc) ? "Multiple files accepted" : "One file"}`}</p>{task.progress ? <p className="application-room-progress">{task.progress}</p> : null}</div><span className="application-room-task-state">{complete ? task.unlockedCopy ? "Unlocked copy received" : "Accepted" : processing ? "Received · checking" : "Needed"}</span>{actionable && roomRowPrimaryAction(doc, canConnectBank) === "connect_bank" ? <span className="application-room-task-actions"><button className="application-room-task-primary" onClick={() => setActiveTab("banking")}><Icon name="building" size={13} />Connect your bank</button><ActionIcon icon="upload" label={`${task.replacementCount || partial ? "Add another file" : "Add file"} for ${doc.name}`} onClick={() => { setActiveRequestedDocumentId(doc.id); setRequiresExplicitUploadTarget(false); setActiveTab("documents"); }} /></span> : actionable || partial ? <span className="application-room-task-actions"><ActionIcon icon="upload" label={`${task.replacementCount || partial ? "Add another file" : "Add file"} for ${doc.name}`} onClick={() => { setActiveRequestedDocumentId(doc.id); setRequiresExplicitUploadTarget(false); setActiveTab("documents"); }} /></span> : null}</article>; })}{!session.requested_documents.some((doc) => doc.required) ? <div className="application-room-empty">No action items have been requested.</div> : null}</div></section> : null}

      {activeTab === "documents" && activeRequestedDocument ? <div className="application-room-upload-target" aria-live="polite"><span><Icon name="check" size={15} aria-hidden="true" /></span><div><b>Adding files to {activeRequestedDocument.name}</b><small>Files selected below will be attached to this exact request.</small></div><button onClick={() => setActiveRequestedDocumentId("")}>Clear selection</button></div> : null}
      {activeTab === "documents" ? <section className="application-room-section application-room-documents"><div className="application-room-section-head"><div><span className="application-room-eyebrow">Documents</span><h2>Upload and review file history</h2></div><span className="application-room-count">{versionedFiles.length} documents</span></div><div className="application-room-document-grid"><div className="application-room-upload-column"><div className="application-room-identity"><label className="application-room-field"><span>Your name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label><label className="application-room-field"><span>Email optional</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label></div>{fieldBank && <label className="application-room-field">
        {session.locale==="es"?"Suba estados de cuenta en PDF o conecte su banco con Plaid en Banca.":"Upload bank statement PDFs or connect with Plaid under Banking."}
        <input type="file" multiple accept="application/pdf,.pdf" onChange={e=>{if(e.currentTarget.files)addFiles(e.currentTarget.files,fieldBank.id);e.currentTarget.value="";}}/>
      </label>}
      {fieldId && <FieldIdentity key={fieldId.id} es={session.locale === "es"} onPhoto={photo=>addFiles([photo],fieldId.id)}/>}
      <input ref={fileInputRef} type="file" multiple hidden onChange={(event) => event.target.files && addFiles(event.target.files)} /><button className={`application-room-dropzone ${isDragging ? "dragging" : ""}`} onClick={() => fileInputRef.current?.click()} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setIsDragging(false)} onDrop={onDrop}><Icon name="upload" size={24} /><b>Drop files here or click to browse</b><span>PDF, spreadsheet, image, CSV, or ZIP</span></button>{files.length ? <div className="application-room-queue">{files.map((item) => <div key={item.id}><span className="application-room-file-icon"><Icon name="file" size={15} /></span><div className="application-room-file-name"><b>{item.file.name}</b><small>{formatSize(item.file.size)} · {item.message || item.status}</small></div><select value={item.requestedDocumentId} onChange={(event) => { const requestedDocumentId = event.target.value; updateFileState(item.id, { requestedDocumentId, status: "ready", message: undefined, requiresRetarget: false }); if (requestedDocumentId) { setActiveRequestedDocumentId(requestedDocumentId); setRequiresExplicitUploadTarget(false); } }} disabled={isUploading || item.status === "uploaded" || item.requestedDocumentId===fieldId?.id}>{item.requiresRetarget ? <option value="" disabled>Choose the current request...</option> : !supportingDoc ? <option value="">Supporting / Other</option> : null}{session.requested_documents.filter(doc=>doc.id!==fieldId?.id || doc.id===item.requestedDocumentId).map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}</select>{item.status === "uploaded" ? <span className="application-room-received">Received</span> : <ActionIcon icon="x" label={`Remove ${item.file.name}`} onClick={() => setFiles((current) => current.filter((row) => row.id !== item.id))} />}</div>)}</div> : null}{session.allow_notes ? <label className="application-room-field"><span>Note for this upload</span><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional context for the review team" /></label> : null}<button className="application-room-primary" disabled={!canSubmit || isUploading} onClick={() => void submitDocuments()}>{isUploading ? "Submitting securely..." : `Submit ${files.filter((item) => item.status !== "uploaded").length || ""} file${files.filter((item) => item.status !== "uploaded").length === 1 ? "" : "s"}`}</button>{status ? <div className={`application-room-alert ${isUploadErrorStatus(status) ? "bad" : "good"}`}>{status}</div> : null}</div><aside className="application-room-history"><div className="application-room-history-head"><h3>Received files</h3><span>{versionedFiles.length}</span></div><div className="application-room-history-list">{versionedFiles.map((file) => <ReceivedFileRow key={file.id} file={file} versions={documentVersionService(api, `/buckets/request/${encodeURIComponent(token)}`, { historyMethod: "POST", credential: { passcode: passcode.trim() }, uploadTarget: { initPath: `/buckets/request/${encodeURIComponent(token)}/upload-init`, completePath: `/buckets/request/${encodeURIComponent(token)}/complete`, call: api }, extraInit: { uploader_name: name.trim(), uploader_email: email.trim() || null } })} onChanged={refreshRoom} />)}{!uploadedFiles.length ? <div className="application-room-empty">Uploaded files will appear here.</div> : null}</div></aside></div></section> : null}
      {!hasMcaReview && !offerOnlyAccess && session.room_kind !== "basic" ? <div hidden={activeTab !== "budget" && activeTab !== "documents"}><RoomUseOfFunds token={token} passcode={passcode.trim()} secondary={activeTab === "documents"} /></div> : null}

      {activeTab === "banking" ? <section className="application-room-section">
        <div className="application-room-section-head"><div>
          <span className="application-room-eyebrow">Business accounts only</span>
          <h2>Business banking</h2>
          <p>{session.room_kind !== "basic" ? "Connect your operating accounts through Plaid for read-only access, or upload the last six months of bank statements." : "Upload the last six months of business bank statements."}</p>
        </div></div>
        {bankEvidence?.statement_coverage_complete ? <div className="application-room-alert good">
          <b>Statement coverage complete.</b> {bankEvidence.accepted_statement_months.length} of {bankEvidence.required_statement_months} statement months accepted.
          {session.room_kind !== "basic" && !bankEvidence.connected_institutions ? " Uploaded statements do not create a Plaid connection." : null}
        </div> : null}
        {session.room_kind !== "basic" ? <RoomActions token={token} passcode={passcode.trim()} roomKind={session.room_kind} view="banking" locale={(session.locale || info?.locale) === "es" ? "es" : "en"} onChanged={() => { void refreshRoom(); }} /> : null}
        <button className="application-room-secondary" onClick={() => setActiveTab("documents")}><Icon name="upload" size={14} />{bankEvidence?.statement_coverage_complete ? "View uploaded statements" : "Upload bank statements"}</button>
      </section> : null}
      {activeTab === "agreements" ? <section className="application-room-section"><div className="application-room-section-head"><div><span className="application-room-eyebrow">Electronic signatures</span><h2>Agreements</h2><p>Review and sign only the documents assigned to this application room.</p></div></div>{session.room_kind !== "basic" ? <RoomActions token={token} passcode={passcode.trim()} roomKind={session.room_kind} view="agreements" focusRequestId={focusedAgreementId} onChanged={() => { void refreshRoom(); }} /> : null}</section> : null}
      {activeTab === "payments" && session.room_kind !== "basic" && (!hasMcaReview || hasMcaPayments) ? <ClientPaymentsPanel token={token} passcode={passcode.trim()} defaultPayerName={name || session.recipient_name} onOpenFeeAgreement={(requestedDocumentId) => { setFocusedAgreementId(requestedDocumentId); setActiveTab("agreements"); }} /> : null}
      <footer className="application-room-footer"><span><Icon name="lock" size={14} />Encrypted in transit and at rest</span><span>Qualified Commercial</span></footer>
    </section>}
  </main>;
}

function RoomBrand({locale = "en"}: {locale?: "en" | "es"}) { return <div className="application-room-brand"><QCMark size={36} /><div><b>QUALIFIED COMMERCIAL</b><span>{locale === "es" ? "Financiamiento y asesoría de capital" : "Financing & Capital Advisory"}</span></div></div>; }
function ReceivedFileRow({ file, versions, onChanged }: { file: UploadedFile; versions: DocumentVersionService; onChanged: () => Promise<unknown> }) {
  const locked = lockedEvidencePresentation({ fileName: file.file_name, isPasswordProtected: file.is_password_protected });
  const requestState = unlockedCopyActionState(file.unlocked_copy_request);
  const lockedDetail = requestState.kind === "replacement_received"
    ? "An unlocked replacement was accepted"
    : requestState.kind === "replacement_checking"
      ? "Replacement received; review is checking it"
      : requestState.kind === "needs_another_copy"
        ? "The replacement still cannot be read; upload another unlocked copy"
        : requestState.kind === "requested" || requestState.kind === "retry"
      ? "An unlocked replacement was requested"
      : "Upload an unlocked replacement so review can continue";
  return <article className={locked ? "password-protected" : undefined}><span className={`application-room-file-icon${locked ? " locked" : ""}`}><Icon name={locked ? "lock" : "file"} size={15} aria-hidden="true" /></span><div><b>{file.file_name}</b><small>{locked ? `${locked.title} · ${lockedDetail} · ${formatDate(file.created_at)}` : `${fileKindLabel(file)} · ${formatSize(file.size_bytes)} · ${formatDate(file.created_at)}`}</small><DocumentVersionControl file={file} service={versions} onChanged={onChanged} /></div>{locked ? <LockedEvidenceBadge presentation={locked} /> : <span className="application-room-received">Received</span>}</article>;
}
type CodedResponseError = Error & { code?: string };
async function responseError(response: Response, fallback: string): Promise<CodedResponseError> {
  let detail: ReturnType<typeof clientApiErrorDetail> = { message: fallback };
  try { detail = clientApiErrorDetail(await response.json(), fallback); } catch { /* use the safe fallback */ }
  const error = new Error(detail.message) as CodedResponseError;
  if (detail.code) error.code = detail.code;
  return error;
}
function formatSize(size: number) { if (size < 1024) return `${size} B`; if (size < 1048576) return `${Math.round(size / 1024)} KB`; return `${(size / 1048576).toFixed(1)} MB`; }
function localFileKey(file: File) { return `${file.name}|${file.size}|${file.lastModified}`; }
function isUploadErrorStatus(value: string) { return /failed|could not|rejected|retry|no files/i.test(value); }
function allowsMultipleFiles(doc: RequestedDoc) { if (typeof doc.allow_multiple_files === "boolean") return doc.allow_multiple_files; return /bank statement|tax return|irs/i.test(doc.name); }
function hasDuplicateSingleUseDocs(files: QueuedFile[], docs: RequestedDoc[], repeatableIds: ReadonlySet<string>) { return hasDuplicateSingleUseUploadTargets(files, new Set(docs.filter((doc) => !allowsMultipleFiles(doc)).map((doc) => doc.id)), repeatableIds); }
function formatDate(value?: string | null) { return value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Recently"; }
function fileKindLabel(file: UploadedFile) { const value = `${file.content_type} ${file.file_name}`.toLowerCase(); if (value.includes("pdf")) return "PDF"; if (value.includes("image/")) return "Image"; if (/xls|spreadsheet/.test(value)) return "Spreadsheet"; if (value.includes("csv")) return "CSV"; return "Document"; }
