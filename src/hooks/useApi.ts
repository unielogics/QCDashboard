"use client";
import { clientTermsSummaryKey } from "@/lib/fileOpening";
import { completePipeline } from "@/lib/pipelineReviews";
import { invalidateFundingOpportunityCaches } from "@/lib/fundingOpportunityCache";

import type { ApplicationClientTerms } from "@/lib/applicationProfile";
import type { InlineImage } from "@/lib/inlineImages";
import { useCallback, useRef } from "react";
import type { AttentionItemKind, AttentionQueue, AttentionQueueActionResult, AttentionQueueActionWrite, AttentionQueueView, BucketAIActionItemQueueItem } from "@/lib/types";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, apiBase, type ApiOptions } from "@/lib/api";
import { LIVE_MESSAGE_QUERY_OPTIONS } from "@/lib/communications";
import { moveOperatorPipelineFile, type PipelineMoveVariables } from "@/lib/pipelineMove";
import type { AdvanceIn, AdvancesRead, BankAccountsRead, BankAccountsWrite, DebtScheduleVoidWrite, FinancialCockpit, FinancialPlanRead, FinancialPlanWrite, StatementRereadResult } from "@/lib/financialCockpit";
import { useConsoleAuth, visualQaUser } from "@/lib/consoleAuth";
import { assertPdfUploadUnlocked } from "@/lib/documentUpload";
import { useActiveProfile } from "@/store/role";
import type {
  AccessMutationResult,
  ClientAccessDetail,
  ClientAccessDirectoryResponse,
  NotificationList,
  NotificationGroup,
  IntakeCommunicationUnread,
  ProductAccountType,
  User,
  LeadDscrPotentialResponse,
  WhatsNewResponse,
} from "@/lib/types";
import type {
  Activity,
  AIChatRequest,
  AIChatMessage,
  AIChatResponse,
  AIChatSendResponse,
  AIChatThread,
  AIChatThreadDetail,
  AIFeedback,
  ClientLivingProfile,
  ConnectLenderHealth,
  ConnectLenderRequest,
  ConnectLenderResponse,
  GmailTestResult,
  InjectLenderEmailRequest,
  InjectLenderEmailResponse,
  Lender,
  LenderAttachmentInitRequest,
  LenderAttachmentInitResponse,
  LenderAttachmentRef,
  LenderCreate,
  LenderDownloadResponse,
  LenderLoansResponse,
  LenderPackageCreate,
  LenderPackageRead,
  LenderPortalPackageListItem,
  LenderUpdate,
  LenderSendRequest,
  LenderSendResponse,
  LenderTermFields,
  LenderTermManualCreate,
  LenderTermRead,
  LenderTermUpdate,
  LenderThreadEntryAudit,
  LenderThreadPreviewRequest,
  LenderThreadPreviewResponse,
  LenderThreadReplyRequest,
  LenderThreadReplyResponse,
  LenderThreadResponse,
  LenderThreadSummary,
  RequiredDocument,
  AITask,
  AITaskDecisionRequest,
  AIModifyCorrection,
  AppSettingsRead,
  AppSettingsUpdate,
  SignatureUploadInitResponse,
  BookingAssetUploadInitResponse,
  Broker,
  CalendarActivityItem,
  CalendarEvent,
  CalendarEventUpdate,
  ChatSendResponse,
  Client,
  PrequalHandoffResponse,
  CreditPull,
  CreditSummary,
  BillingAddress,
  PaymentAuthorizationClientSummaryRead,
  PaymentAuthorizationStatusRead,
  PaymentAuthorizationStartResponse,
  PaymentAuthorizationCompleteResponse,
  SetupIntentResponse,
  CreditPullAccessRead,
  LeadCreditStatusResponse,
  LeadProgramFitResponse,
  PrepareBankerSubmissionResponse,
  BucketRequestedDocumentRead,
  BucketFileUploadInitResponse,
  ParsedReport,
  DashboardReport,
  Document,
  DocumentUploadInitResponse,
  VaultDocumentPage,
  VaultLoanPage,
  EmailDraft,
  EmailDraftDecisionRequest,
  FredRefreshResult,
  FredSeriesSummary,
  GroupedResults,
  HudLine,
  HudShareLink,
  InboundEmailRequest,
  InboundEmailResponse,
  LenderSpread,
  Loan,
  LoanChatMessage,
  LoanInstruction,
  LoanParticipant,
  LoanParticipantCreate,
  LoanParticipantUpdate,
  LoanScenario,
  Message,
  MetaResponse,
  PrequalRequest,
  PrequalRequestApprove,
  PrequalRequestCreate,
  PrequalRequestReject,
  PrequalSellerOutcome,
  PrequalStatus,
  RateSKU,
  RateSKUInput,
  RateSKUUpdate,
  RecalcResponse,
  ScenarioCreate,
  SmartIntakePayload,
  SmartIntakeResponse,
  StageTransitionRequest,
  SummaryRefreshResponse,
  HeadshotUploadInitResponse,
  BookingPlaceholdersResponse,
  BookingSequenceDraftRequest,
  BookingSequenceDraftResponse,
  BookingTemplateDraft,
  BookingTemplateDraftRequest,
  BookingTestSendRequest,
  BookingTestSendResult,
  UserBookingSettings,
  UserRow,
  DealerProspectUserAccess,
  DealerProspectUserAccessList,
  WorkspaceState,
  WorkspaceData,
  Deal,
  DealType,
  DealSide,
  PipelineClientSummary,
  AgentTask,
  AgentTaskCategory,
  AgentTaskOwnerType,
  AgentTaskStatus,
  AgentTaskVisibility,
  AddressResolveResponse,
  AddressSuggestion,
  AnalysisProduct,
  AnalysisRun,
  AnalysisRunCreate,
  AnalysisRunPrequalRequest,
  AnalysisRunPrequalResponse,
  AnalysisSource,
  AnalysisRunUpdate,
  ProviderSettingsRead,
  ProviderSettingsUpdate,
  PropertyIntelligenceLookupRequest,
  PropertyIntelligenceSnapshot,
  ManagedAgent,
  RegionalManagerDetail,
  RegionalManagerSummary,
  ShareAnalysisResponse,
} from "@/lib/types";
import type { CalendarEventKind, AITaskPriority, MessageFrom, LoanType, LoanPurpose, PropertyType, Role, DealChatMode, DealChatRole, FeedbackOutputType, FeedbackRating, AmortizationStyle } from "@/lib/enums.generated";
import type { ClosingCostTier } from "@/lib/fixFlip/types";
import type {
  BucketIntakeLinkPayload,
  BucketIntakeLinkOptions,
  BucketIntakeLinkRead,
  BucketIntakeLinkResult,
  OperatorBucketFile,
  OperatorFileForecastPatch,
  OperatorFileForecastResult,
  UnifiedActionDefinition,
  UnifiedFileDetail,
  UnifiedFilePage,
  UnifiedOrigin,
  UnifiedSourceKind,
  UnifiedVertical,
} from "@/lib/unifiedOperator";

export function useDevUser(): string {
  return visualQaUser(useActiveProfile().email);
}

/**
 * Authenticated fetch wrapper.
 *
 * In production the backend has CLERK_SECRET_KEY set and rejects any request
 * without a valid Bearer token. This hook fetches the current Clerk JWT via
 * @clerk/nextjs's `useAuth().getToken()` for every request, so each call
 * always carries a fresh token. We also still send the legacy `X-Dev-User`
 * header — the backend ignores it whenever Clerk is configured, but it
 * keeps local dev (no Clerk key) working end-to-end.
 *
 * Auth-readiness gate: when Clerk hasn't finished loading, we return a
 * never-resolving promise instead of firing the request. React Query treats
 * the query as `pending` (not `error`), so the network tab never sees a
 * tokenless 401. Once Clerk resolves, the useCallback deps change and the
 * query refetches with a real Bearer token.
 */
/**
 * True when the error indicates the AI backend routes (Phases 1–7,
 * /me/ai-playbook/*, /clients/{id}/ai-plan, /lending-admin/*,
 * /ai-preview/*) aren't deployed yet. Components use this to swap in
 * a "Backend not deployed" banner instead of a broken loading state.
 */
export function isAINotDeployed(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

/**
 * Default react-query retry policy used by every AI hook below.
 * Without this, react-query retries 3 times on 404 — which produces
 * the storm of failing requests we see in the console when the
 * backend isn't deployed yet.
 */
function aiQueryRetry(failureCount: number, err: unknown): boolean {
  if (err instanceof ApiError && err.status >= 400 && err.status < 500 && ![408, 429].includes(err.status)) return false;
  return failureCount < 1;
}

export function useAuthedApi() {
  const { getToken, isLoaded, isSignedIn } = useConsoleAuth();
  const devUser = useDevUser();

  // Live mirror of Clerk's auth state. The api callback closes over a
  // ref instead of the render-time values so an in-flight request that
  // mounted before Clerk resolved can still pick up `getToken` /
  // `isSignedIn` the instant they become available.
  const authRef = useRef({ isLoaded, isSignedIn, getToken });
  authRef.current = { isLoaded, isSignedIn, getToken };

  return useCallback(
    async function authedApi<T>(path: string, opts: ApiOptions = {}): Promise<T> {
      // Block until Clerk has finished resolving the session. Without this,
      // the first wave of queries (ai-tasks, settings, /auth/me) fires before
      // getToken() is wired and the backend 401s every one of them.
      //
      // We WAIT on a ref (which tracks the live value) rather than
      // returning a never-resolving promise. A never-resolving promise
      // leaves the query stuck in `fetching` forever — changing the
      // queryFn identity does NOT restart an already-pending query — so
      // any query that mounted during the brief pre-Clerk window (e.g.
      // on a hard page load) would hang on its loading state forever.
      let waited = 0;
      while (!authRef.current.isLoaded && waited < 15000) {
        await new Promise((r) => setTimeout(r, 120));
        waited += 120;
      }
      const { isSignedIn: signedIn, getToken: getTok } = authRef.current;
      let token: string | null = null;
      if (signedIn) {
        try {
          token = await getTok();
        } catch {
          token = null;
        }
      }
      return api<T>(path, {
        ...opts,
        devUser: opts.devUser ?? devUser,
        authToken: opts.authToken ?? token ?? undefined,
      });
    },
    [getToken, isLoaded, isSignedIn, devUser]);
}

// /auth/me — the canonical "who am I?" endpoint. Drives the sidebar avatar,
// the role gates throughout the UI, and the audit-log actor for outbound
// mutations. Returns User | null while loading.
//
// staleTime is intentionally short (30s) and refetchOnWindowFocus is on so
// that backend-side role changes (scripts/demote_to_client.py, the
// invite/promote flow in Settings → Team) propagate within a tab-switch.
// Without this, a user demoted from super_admin → client would keep seeing
// the operator console for up to 5 minutes after the DB change.
/** Cache ownership follows the actual authenticated principal and session. */
export function currentUserIdentity(auth: { isLoaded: boolean; isSignedIn?: boolean; userId?: string | null; sessionId?: string | null }, devIdentity: string, visualMode = process.env.NEXT_PUBLIC_QC_VISUAL_QA === "1"): string | null {
  if (!auth.isLoaded || auth.isSignedIn !== true) return null;
  if (visualMode) return `visual:${devIdentity}`;
  return auth.userId ? `clerk:${auth.userId}:${auth.sessionId ?? ""}` : null;
}

export function useCurrentUser() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const auth = useConsoleAuth();
  const authScope = currentUserIdentity(auth, devUser);
  const activeScope = useRef(authScope); activeScope.current = authScope;
  const query = useQuery({
    queryKey: ["auth-me", authScope],
    queryFn: async ({ signal }) => {
      const result = await apiCall<User>("/auth/me", { signal });
      if (activeScope.current !== authScope) throw new Error("The signed-in account changed while its permissions were loading.");
      return result;
    },
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    retry: false, // 401s should not retry
    // Don't fire until Clerk has resolved a signed-in session. When Clerk is
    // loaded but signed out (expired session, explicit sign-out, or a stale
    // protected tab), a request here would intentionally have no bearer token
    // and the backend would correctly 401.
    enabled: Boolean(authScope),
  });
  return { ...query, data: authScope && !query.isError ? query.data : undefined, authScope, authReady: Boolean(authScope) };
}

// Dealer-partner communication inbox: one row per lead with a team<->partner
// message thread, newest first, with this partner's unread count. Backs
// /broker/messages and the nav unread dot.
export type DealerChannelMessage = {
  content: string;
  author_name: string | null;
  author_role: string | null;
  created_at: string;
};
export type DealerChannelInboxItem = {
  intake_id: string;
  name: string;
  business_name: string | null;
  full_name: string;
  status: string;
  outcome_status: string;
  unread_count: number;
  last_message: DealerChannelMessage | null;
  last_message_at: string | null;
};
export type DealerChannelInbox = { items: DealerChannelInboxItem[]; total_unread: number };

// scope "broker" = the dealer partner's own leads (/broker); "admin" = the
// internal team's view across all leads (/admin). Same shape both sides.
export function useDealerChannelInbox(enabled = true, scope: "broker" | "admin" = "broker") {
  const apiCall = useAuthedApi();
  const { isLoaded, isSignedIn } = useConsoleAuth();
  const path = scope === "admin"
    ? "/admin/ai-underwriter-leads/messages"
    : "/broker/ai-underwriter-leads/messages";
  return useQuery({
    queryKey: ["dealer-channel-inbox", scope],
    queryFn: () => apiCall<DealerChannelInbox>(path),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: false,
    enabled: enabled && isLoaded && isSignedIn === true,
  });
}

// ── Queries ────────────────────────────────────────────────────────────────

// `scope` is optional. When omitted, the backend decides based on the JWT
// role (Agent → "mine", Super Admin / Funding Team → "all"). Pass it
// explicitly only when a UI needs to assert a non-default filter (e.g.
// Super Admin's "show me only my own assignments" toggle, or a request to
// surface unassigned records). Architecture Rule #1 — `scope: "mine"`
// excludes records with NULL agent_id; only Super Admin gets `scope: "all"`.
export function useLoans(scope?: import("@/lib/types").ListScope) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = scope ? `?scope=${scope}` : "";
  return useQuery({
    queryKey: ["loans", scope ?? "auto", devUser],
    queryFn: () => apiCall<Loan[]>(`/loans${qs}`),
  });
}

export function useLoan(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loan", loanId, devUser],
    queryFn: () => apiCall<Loan>(`/loans/${loanId}`),
    enabled: !!loanId,
    // Poll every 15s so CLIENTs see operator/AI edits propagate without
    // a page refresh. Slice 3 will replace this with WebSocket push.
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}

// See `useLoans` for the `scope` contract — same rule.
export function useClients(scope?: import("@/lib/types").ListScope) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = scope ? `?scope=${scope}` : "";
  return useQuery({
    queryKey: ["clients", scope ?? "auto", devUser],
    queryFn: () => apiCall<Client[]>(`/clients${qs}`),
  });
}

export function useClient(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["client", clientId, devUser],
    queryFn: () => apiCall<Client>(`/clients/${clientId}`),
    enabled: !!clientId,
  });
}

export function useAITasks(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["aiTasks", devUser],
    queryFn: () => apiCall<AITask[]>("/ai-tasks"),
    enabled,
  });
}

/** What is stalling on the desk, each row with the link that opens its file. */
export function useAttentionQueue(enabled = true, options?: { limit?: number; offset?: number; kind?: AttentionItemKind; q?: string; view?: AttentionQueueView }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const search = options?.q?.trim().replace(/\s+/g, " ") ?? "";
  const params = new URLSearchParams();
  if (options?.limit != null) params.set("limit", String(options.limit));
  if (options?.offset != null) params.set("offset", String(options.offset));
  if (options?.kind) params.set("kind", options.kind);
  if (search) params.set("q", search);
  if (options?.view) params.set("view", options.view);
  return useQuery({
    queryKey: ["attention-queue", devUser, options?.limit ?? 60, options?.offset ?? 0, options?.kind ?? "", search, options?.view ?? "active"],
    queryFn: () => apiCall<AttentionQueue>(`/operator-files/attention${params.size ? `?${params}` : ""}`),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Queue cleanup is reversible and never archives the underlying file. */
export function useUpdateAttentionItem() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AttentionQueueActionWrite) => apiCall<AttentionQueueActionResult>("/operator-files/attention/actions", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attention-queue"] }),
    onError: (error) => { if (error instanceof ApiError && error.status === 409) void qc.invalidateQueries({ queryKey: ["attention-queue"] }); },
  });
}

/** AI suggestions across every live room, oldest first — the Elara inbox. */
export function useProposedActionItems(
  enabled = true,
  status: "proposed" | "approved" | "rejected" | "completed" = "proposed",
  /** Only this room's suggestions: how a file reads its own, past the cross-room cap. */
  bucketId?: string | null,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  // The most the API returns in one read; the queue is oldest first, so a
  // smaller page would hide the newest suggestions.
  const params = new URLSearchParams({ status, limit: "500" });
  if (bucketId) params.set("bucket_id", bucketId);
  return useQuery({
    queryKey: ["ai-action-items", status, bucketId ?? "all", devUser],
    queryFn: () => apiCall<BucketAIActionItemQueueItem[]>(`/buckets/admin/ai-action-items?${params}`),
    enabled,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useDecideActionItem() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["ai-action-items"], ["attention-queue"]
    mutationFn: ({ bucketId, itemId, status }: { bucketId: string; itemId: string; status: "approved" | "rejected" }) =>
      apiCall<BucketAIActionItemQueueItem>(`/buckets/admin/${bucketId}/ai-action-items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-action-items"] });
      qc.invalidateQueries({ queryKey: ["attention-queue"] });
    },
  });
}

/** Re-send the client their room link; the one-click nudge for a file that never received a document. */
export function useSendRoomReminder() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ profileId, purpose = "room" }: { profileId: string; purpose?: "documents" | "business_banking" | "bank_connect" | "room" }) =>
      apiCall<{ overall_status: string; room_url: string }>(`/application-profiles/${profileId}/room/reminders`, {
        method: "POST",
        body: JSON.stringify({ purpose, email_room_link: true, sms_reminder: false }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attention-queue"] }),
  });
}

export function useNotifications(status: "all" | "unread" = "all") {
  const identity = currentUserIdentity(useConsoleAuth(), useDevUser());
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["notifications", status, identity],
    queryFn: ({ signal }) => apiCall<NotificationList>(`/notifications?status=${status}&limit=1`, { signal }),
    enabled: Boolean(identity),
    gcTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useNotificationFeed(group: NotificationGroup | null, status: "all" | "unread") {
  const identity = currentUserIdentity(useConsoleAuth(), useDevUser());
  const apiCall = useAuthedApi();
  return useInfiniteQuery({
    queryKey: ["notifications", "feed", group, status, identity],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => apiCall<NotificationList>(
      `/notifications?group=${group}&status=${status}&limit=20&offset=${pageParam}`,
      { signal },
    ),
    getNextPageParam: (page) => page.items.length > 0 && page.offset + page.items.length < page.total
      ? page.offset + page.items.length : undefined,
    enabled: group !== null && Boolean(identity),
    gcTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useIntakeCommunicationUnread(intakeId: string | null | undefined, options?: { enabled?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["intake-communication-unread", intakeId, devUser],
    queryFn: () => apiCall<IntakeCommunicationUnread>(`/communications/intakes/${intakeId}/unread`),
    enabled: Boolean(intakeId) && (options?.enabled ?? true),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

/** Poll only the visible page, using the same scoped read state as the file header. */
export function useIntakeCommunicationUnreadBatch(intakeIds: string[], options?: { enabled?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const ids = [...new Set(intakeIds)].sort();
  return useQuery({
    queryKey: ["intake-communication-unread", "batch", ids, devUser],
    queryFn: () => apiCall<{ items: IntakeCommunicationUnread[] }>("/communications/intakes/unread-batch", {
      method: "POST", body: JSON.stringify({ intake_ids: ids }),
    }),
    enabled: ids.length > 0 && (options?.enabled ?? true),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (id: string) => apiCall(`/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["notifications"] }),
      qc.invalidateQueries({ queryKey: ["intake-communication-unread"] }),
      qc.invalidateQueries({ queryKey: ["unified-communication-contacts"] }),
    ]),
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (group: NotificationGroup) => apiCall<void>(`/notifications/read-all?group=${group}`, { method: "POST" }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["notifications"] }),
      qc.invalidateQueries({ queryKey: ["intake-communication-unread"] }),
      qc.invalidateQueries({ queryKey: ["unified-communication-contacts"] }),
    ]),
  });
}

export function useDocuments(loanId?: string, options?: { enabled?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["documents", loanId, devUser],
    queryFn: () => apiCall<Document[]>(loanId ? `/documents?loan_id=${loanId}` : "/documents"),
    enabled: options?.enabled ?? true,
  });
}

export interface DocAnalysisItem {
  document_id: string;
  name: string;
  status: string;
  detected_type: string | null;
  confidence: number | null;
  ai_notes: string | null;
  ai_scan_status: string | null;
  issues: Record<string, unknown>[];
}
export interface DocAnalysisResponse {
  summary: {
    total: number;
    reviewed: number;
    flagged: number;
    conflicts: number;
    verdict: "clean" | "needs_review" | "pending";
    headline: string;
  };
  documents: DocAnalysisItem[];
}
// Aggregate AI underwriting read for a loan/client (GET /documents/analysis).
export function useDocumentsAnalysis(
  opts: { loanId?: string | null; clientId?: string | null },
  options?: { enabled?: boolean },
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = opts.loanId
    ? `?loan_id=${opts.loanId}`
    : opts.clientId
      ? `?client_id=${opts.clientId}`
      : "";
  return useQuery({
    queryKey: ["documents-analysis", opts.loanId ?? null, opts.clientId ?? null, devUser],
    queryFn: () => apiCall<DocAnalysisResponse>(`/documents/analysis${qs}`),
    enabled: (options?.enabled ?? true) && !!(opts.loanId || opts.clientId),
    staleTime: 30 * 1000,
  });
}

// /loans/{id}/workflow — the AI's collection plan for one loan.
// One row per Document with computed scenario + days_until_due +
// editable due_date override. Drives the Workflow tab.
export interface WorkflowDoc {
  document_id: string;
  name: string;
  status: string;
  checklist_key: string | null;
  is_other: boolean;
  requested_on: string | null;
  received_on: string | null;
  due_date: string | null;
  default_due_date: string | null;
  effective_due_date: string | null;
  days_until_due: number | null;
  scenario: string | null;
  next_scenario: string | null;
  next_scenario_in_days: number | null;
  // alembic 0023 — which side of the transaction this doc applies to.
  // Falls back to "both" for is_other / custom rows.
  side?: string;
}

export function useLoanWorkflow(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanWorkflow", loanId, devUser],
    queryFn: () => apiCall<WorkflowDoc[]>(`/loans/${loanId}/workflow`),
    enabled: !!loanId,
    refetchInterval: 30_000,
  });
}

// PATCH /documents/{id}. Today only `due_date` is editable through
// this — set to YYYY-MM-DD string to override; pass null to clear.
export function usePatchDocument() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      due_date,
      status,
      name,
    }: {
      documentId: string;
      // due_date: undefined = leave alone, null = clear, string = set
      due_date?: string | null;
      // alembic 0023 — flip in/out of the AI's collection plan
      status?: "requested" | "skipped";
      // rename a custom doc
      name?: string;
    }) => {
      const body: Record<string, unknown> = {};
      if (due_date !== undefined) body.due_date = due_date;
      if (status !== undefined) body.status = status;
      if (name !== undefined) body.name = name;
      return apiCall<Document>(`/documents/${documentId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loanWorkflow"] });
      qc.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

// POST /loans/{id}/documents/custom — agent adds a one-off doc to
// this loan's collection plan. Used by WorkflowTab's "+ Add custom
// item" button.
export function useAddCustomDocument() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      name,
      due_date,
      checklist_key,
    }: {
      loanId: string;
      name: string;
      due_date?: string | null;
      checklist_key?: string | null;
    }) =>
      apiCall<Document>(`/loans/${loanId}/documents/custom`, {
        method: "POST",
        body: JSON.stringify({
          name,
          due_date: due_date ?? null,
          checklist_key: checklist_key ?? null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loanWorkflow"] });
      qc.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

// /me/broker-settings — agent's per-broker overlay (alembic 0023).
// GET returns AgentSettingsData (empty defaults if NULL); PUT does
// a whole-document replacement so the desktop /agent-settings page
// can save the entire form in one call.
export function useBrokerSettings() {
  const apiCall = useAuthedApi();
  const devUser = useDevUser();
  // /me/broker-settings is BROKER-only (returns 403 for super-admin /
  // loan-exec / borrower roles). Gate the query so non-brokers don't
  // spam the network with 403s. We use the activeProfile from the
  // role store; before the profile resolves we default to disabled.
  const role = useActiveProfile().role;
  const enabled = role === "broker";
  return useQuery({
    queryKey: ["brokerSettings", devUser, role],
    queryFn: () =>
      apiCall<{ data: import("@/lib/types").AgentSettingsData }>(
        `/me/broker-settings`,
      ),
    enabled,
    retry: (failureCount, err) => {
      // Don't retry on 403 — role mismatch, not a transient failure.
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return false;
      return failureCount < 1;
    },
  });
}

export function useUpdateBrokerSettings() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const devUser = useDevUser();
  return useMutation({
    mutationFn: (data: import("@/lib/types").AgentSettingsData) =>
      apiCall<{ data: import("@/lib/types").AgentSettingsData }>(
        `/me/broker-settings`,
        {
          method: "PUT",
          body: JSON.stringify(data),
        },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["brokerSettings", devUser] });
      // Resolution changed — re-fetch any open workflow views.
      qc.invalidateQueries({ queryKey: ["loanWorkflow"] });
    },
  });
}

// /me/booking-settings — user-owned public booking page settings. Unlike
// broker-settings, this is available to every authenticated role.
export function useBookingSettings() {
  const apiCall = useAuthedApi();
  const devUser = useDevUser();
  return useQuery({
    queryKey: ["bookingSettings", devUser],
    queryFn: () => apiCall<UserBookingSettings>("/me/booking-settings"),
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return false;
      return failureCount < 1;
    },
  });
}

// ---------------------------------------------------------------------------
// Communications audit — every message we sent, and the activity that caused
// it. Backend: app/routers/communications_audit.py. Operator-only, and scoped
// inside that: `scope` comes back "all" for a super admin and "own" otherwise.
// ---------------------------------------------------------------------------

export type CommsMessageRow = {
  id: string; source: string; channel: string; direction: string; context: string;
  to: string | null; subject: string | null; status: string; detail: string;
  provider: string; provider_message_id: string | null;
  occurred_at: string; delivered_at: string | null; opened_at: string | null;
  actor_name: string | null; actor_label: string; job: string | null;
  request_id: string | null; has_body: boolean; secrets_masked: boolean;
};

export type CommsActivityRow = {
  id: string; occurred_at: string; action: string; summary: string;
  actor_name: string | null; actor_role: string | null; source: string; request_id: string | null;
};

export type CommsMessageDetail = CommsMessageRow & {
  body_text: string | null; body_html: string | null;
  cc: string[]; attachments: string[]; caused_by: CommsActivityRow[];
};

export type CommsMessageFilters = {
  q?: string; channel?: string; status_filter?: string; context?: string;
  limit?: number; offset?: number;
};

export function useCommsMessages(filters: CommsMessageFilters = {}, options: { enabled?: boolean } = {}) {
  const apiCall = useAuthedApi();
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.channel && filters.channel !== "all") params.set("channel", filters.channel);
  if (filters.status_filter && filters.status_filter !== "all") params.set("status_filter", filters.status_filter);
  if (filters.context && filters.context !== "all") params.set("context", filters.context);
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  return useQuery({
    queryKey: ["comms-messages", filters],
    queryFn: () =>
      apiCall<{ rows: CommsMessageRow[]; total: number; scope: string; contexts: string[] }>(
        `/admin/communications/messages?${params.toString()}`,
      ),
    enabled: options.enabled ?? true,
    placeholderData: (previous) => previous,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useCommsMessage(messageId: string | null) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["comms-message", messageId],
    queryFn: () => apiCall<CommsMessageDetail>(`/admin/communications/messages/${messageId}`),
    enabled: Boolean(messageId),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useCommsActivity(
  filters: { q?: string; source?: string; request_id?: string; limit?: number; offset?: number } = {},
  options: { enabled?: boolean } = {},
) {
  const apiCall = useAuthedApi();
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.source && filters.source !== "all") params.set("source", filters.source);
  if (filters.request_id) params.set("request_id", filters.request_id);
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  return useQuery({
    queryKey: ["comms-activity", filters],
    queryFn: () => apiCall<{ rows: CommsActivityRow[]; total: number }>(
      `/admin/communications/activity?${params.toString()}`,
    ),
    enabled: options.enabled ?? true,
    placeholderData: (previous) => previous,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useUpdateProfile() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { phone?: string | null; title?: string | null; ui_locale?: "en" | "es" }) =>
      apiCall<{ name: string; email: string; phone: string | null; title: string | null; ui_locale: "en" | "es" }>("/me/profile", {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth-me"] }),
  });
}

export function useUpdateBookingSettings() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const devUser = useDevUser();
  return useMutation({
    mutationFn: (data: UserBookingSettings) =>
      apiCall<UserBookingSettings>("/me/booking-settings", {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bookingSettings", devUser] });
      qc.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

// The placeholder contract, the drafter and the test sender. The placeholder list
// is served rather than duplicated in the UI — three copies had already drifted.
export function useBookingPlaceholders() {
  const apiCall = useAuthedApi();
  const devUser = useDevUser();
  return useQuery({
    queryKey: ["bookingPlaceholders", devUser],
    queryFn: () => apiCall<BookingPlaceholdersResponse>("/me/booking-settings/placeholders"),
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
}

export function useDraftBookingTemplate() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: BookingTemplateDraftRequest) =>
      apiCall<BookingTemplateDraft>("/me/booking-settings/draft-template", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

// Drafts the whole sequence in one call. It writes nothing — the drafts come
// back for the host to review and save — so there is no cache to invalidate,
// and no retry: ten model calls are slow and expensive enough that a silent
// second attempt would be worse than an error the host can act on.
export function useDraftBookingSequence() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: BookingSequenceDraftRequest) =>
      apiCall<BookingSequenceDraftResponse>("/me/booking-settings/draft-sequence", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    retry: false,
  });
}

export function useTestSendBookingMessage() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: BookingTestSendRequest) =>
      apiCall<BookingTestSendResult>("/me/booking-settings/test-send", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export function useUploadBookingAsset(asset: "logo" | "profile-photo") {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: async (file: File): Promise<{ kind: "s3"; s3_key: string } | { kind: "data_url"; data_url: string }> => {
      const contentType: "image/png" | "image/jpeg" =
        file.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const init = await apiCall<BookingAssetUploadInitResponse>(
        `/me/booking-settings/${asset}/upload-init`,
        { method: "POST", body: JSON.stringify({ content_type: contentType }) },
      );
      if (!init.upload_url) {
        const data_url = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === "string" ? r.result : "");
          r.onerror = () => reject(r.error);
          r.readAsDataURL(file);
        });
        return { kind: "data_url", data_url };
      }
      const putRes = await fetch(init.upload_url, {
        method: "PUT",
        headers: { "Content-Type": contentType, "x-amz-server-side-encryption": "AES256" },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Booking image upload failed: ${putRes.status}`);
      }
      return { kind: "s3", s3_key: init.s3_key };
    },
  });
}

// POST /loans/{id}/run-doc-reminders — manually fires the
// doc-collection evaluator for this loan. Used by the Workflow
// tab's "Send reminders now" button.
export function useRunDocReminders() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (loanId: string) =>
      apiCall<{ counts: Record<string, number> }>(
        `/loans/${loanId}/run-doc-reminders`,
        { method: "POST" },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loanWorkflow"] });
      qc.invalidateQueries({ queryKey: ["aiChatThread"] });
      qc.invalidateQueries({ queryKey: ["aiChatThreads"] });
    },
  });
}

export function useMessages(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["messages", loanId, devUser],
    queryFn: () => apiCall<Message[]>(`/messages?loan_id=${loanId}`),
    enabled: !!loanId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export interface CalendarQueryParams {
  from?: string | null;
  to?: string | null;
  days?: number;
  include_cancelled?: boolean;
}

function calendarQuery(params?: CalendarQueryParams): string {
  const qs = new URLSearchParams();
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  if (params?.days != null) qs.set("days", String(params.days));
  if (params?.include_cancelled != null) qs.set("include_cancelled", String(params.include_cancelled));
  const query = qs.toString();
  return query ? `?${query}` : "";
}

export function useCalendar(params?: CalendarQueryParams) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["calendar", params ?? {}, devUser],
    queryFn: () => apiCall<CalendarEvent[]>(`/calendar${calendarQuery(params)}`),
  });
}

export function useCalendarActivity(params?: CalendarQueryParams & { limit?: number }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["calendarActivity", params ?? {}, devUser],
    queryFn: () => {
      const base = calendarQuery(params);
      const join = base ? "&" : "?";
      const limit = params?.limit != null ? `${join}limit=${encodeURIComponent(String(params.limit))}` : "";
      return apiCall<CalendarActivityItem[]>(`/calendar/activity${base}${limit}`);
    },
  });
}

export function useBrokerLeaderboard() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["leaderboard", devUser],
    queryFn: () => apiCall<Broker[]>("/brokers/leaderboard"),
  });
}

export function useBrokers() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["brokers", devUser],
    queryFn: () => apiCall<Broker[]>("/brokers"),
  });
}

export function useMeta() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["meta", devUser],
    queryFn: () => apiCall<MetaResponse>("/meta"),
    staleTime: 5 * 60 * 1000, // 5 min — enums rarely change
  });
}

export function useGlobalSearch(query: string) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["search", query, devUser],
    queryFn: () => apiCall<GroupedResults[]>(`/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length >= 2,
  });
}

export function useCurrentCredit(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const access = useCreditPullAccess();
  return useQuery({
    queryKey: ["credit", clientId, devUser],
    queryFn: () => apiCall<CreditPull | null>(`/credit/current?client_id=${clientId}`),
    enabled: !!clientId && (access.data ? access.data.can_run_credit : false),
  });
}

// Borrower-safe summary derived from the parsed credit report.
// Backend: GET /credit/pulls/{id}/summary. Auth: client (own pull) / operator (any).
export function useCreditSummary(pullId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const access = useCreditPullAccess();
  return useQuery({
    queryKey: ["credit-summary", pullId, devUser],
    queryFn: () => apiCall<CreditSummary>(`/credit/pulls/${pullId}/summary`),
    enabled: !!pullId && (access.data ? access.data.can_run_credit : false),
  });
}

// Operator-only full structured report (every field iSoftPull surfaced).
// Backend: GET /credit/pulls/{id}/parsed. 403 for clients.
export function useParsedReport(pullId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["credit-parsed", pullId, devUser],
    queryFn: () => apiCall<ParsedReport>(`/credit/pulls/${pullId}/parsed`),
    enabled: !!pullId,
    retry: false, // 403/404 should not retry
  });
}

// Admin credit panel on an AI Underwriter Lead — request signature,
// check status, run the pull. Identical for dealer and real-estate leads.
export function useLeadCreditStatus(intakeId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lead-credit-status", intakeId, devUser],
    queryFn: () => apiCall<LeadCreditStatusResponse>(`/admin/ai-underwriter-leads/${intakeId}/credit-status`),
    enabled: !!intakeId,
  });
}

// Admin-only, deterministic program-fit screen (SBA / real-estate-backed /
// reinsurance-backed / jumbo-DSCR) — dealer leads only. Never shown to the
// borrower.
export function useLeadProgramFit(intakeId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lead-program-fit", intakeId, devUser],
    queryFn: () => apiCall<LeadProgramFitResponse>(`/admin/ai-underwriter-leads/${intakeId}/program-fit`),
    enabled: !!intakeId,
  });
}

/** The file's numbers, read deterministically: bank months, tax years,
 *  expenses, debt service, DSCR and the net-profit conclusion. */
export function useFinancialCockpit(profileId: string | null | undefined, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["financial-cockpit", profileId, devUser],
    queryFn: () => apiCall<FinancialCockpit>(`/application-profiles/${profileId}/financial-cockpit`),
    enabled: !!profileId && enabled,
    staleTime: 30_000,
    // Statement reads can finish while this tab stays open.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

/** Lightweight saved terms, isolated from the editor's full current-plan payload. */
export function useClientTermsSummary(profileId: string | null | undefined, enabled = true) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: clientTermsSummaryKey(profileId),
    queryFn: () => apiCall<ApplicationClientTerms>(`/application-profiles/${profileId}/client-terms?include_current_plan=false`),
    enabled: !!profileId && enabled,
    staleTime: 15_000,
  });
}

export type ClosingStipulationItem = { id?: string | null; text: string; source?: "term_sheet" | "desk" | null; status: "open" | "received" | "waived"; note?: string | null; updated_at?: string | null; updated_by?: string | null; created_at?: string | null };
export type ClosingStipulationsRead = { profile_id: string; accepted: boolean; accepted_amount: number | null; estimated_close_date: string | null; items: ClosingStipulationItem[]; open_count: number; received_count: number; waived_count: number; terms_conditions: string[]; ready_to_close: boolean };

/** Stipulations to close and the estimated close date, once the client has accepted. */
export function useClosingStipulations(profileId: string | null | undefined, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["closing-stipulations", profileId, devUser],
    queryFn: () => apiCall<ClosingStipulationsRead>(`/application-profiles/${profileId}/closing-stipulations`),
    enabled: !!profileId && enabled,
  });
}

/** The list as the desk keeps it; an item left out is kept as waived on the server. */
export function useSaveClosingStipulations(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: ClosingStipulationItem[]) => apiCall<ClosingStipulationsRead>(`/application-profiles/${profileId}/closing-stipulations`, { method: "PUT", body: JSON.stringify({ items }) }),
    onSuccess: (block) => {
      queryClient.setQueriesData({ queryKey: ["closing-stipulations", profileId] }, block);
      void queryClient.invalidateQueries({ queryKey: ["coverage-closing", profileId] });
    },
  });
}

/** Adds the conditions on the accepted terms as open stipulations, once each. */
export function useSeedClosingStipulations(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<ClosingStipulationsRead>(`/application-profiles/${profileId}/closing-stipulations/seed`, { method: "POST" }),
    onSuccess: (block) => {
      queryClient.setQueriesData({ queryKey: ["closing-stipulations", profileId] }, block);
      void queryClient.invalidateQueries({ queryKey: ["coverage-closing", profileId] });
    },
  });
}

/** The fees the desk sets from the Financials tab (origination points, consulting fee): the same
 *  profile fields the Underwriting tab's offer acceptance and the fee allocation read. */
export function useSaveFileEconomics(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: { forecast_fee_points?: number | null; forecast_consulting_fee?: number | null }) => apiCall<unknown>(`/application-profiles/${profileId}/underwriting`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["closing-stipulations", profileId] });
      void queryClient.invalidateQueries({ queryKey: profileId ? ["file-deal-budget", profileId] : ["file-deal-budget"] });
    },
  });
}

/** The merchant cash advances on the file's debt schedule, whoever wrote them. */
export function useAdvances(profileId: string | null | undefined, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["advances", profileId, devUser],
    queryFn: () => apiCall<AdvancesRead>(`/application-profiles/${profileId}/advances`),
    enabled: !!profileId && enabled,
  });
}

/** Records the desk's advance rows (from the client's verbal breakdown) and refreshes the cockpit. */
export function useSaveAdvances(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rows: AdvanceIn[]) => apiCall<AdvancesRead>(`/application-profiles/${profileId}/advances`, { method: "PUT", body: JSON.stringify({ rows }) }),
    onSuccess: () => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] });
    },
  });
}

/** Queues every bank statement on the file for a fresh AI read (recurring payees). */
export function useRereadStatements(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<StatementRereadResult>(`/application-profiles/${profileId}/financial-cockpit/reread-statements`, { method: "POST" }),
    onSuccess: () => invalidateFundingOpportunityCaches(queryClient, profileId),
  });
}

/** The checking accounts the AI found on the statements and which ones count. */
export function useBankAccounts(profileId: string | null | undefined, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["bank-accounts", profileId, devUser],
    queryFn: () => apiCall<BankAccountsRead>(`/application-profiles/${profileId}/bank-accounts`),
    enabled: !!profileId && enabled,
  });
}

/** Chooses which accounts count; readiness, the evidence workspace and the cockpit all re-read. */
export function useSaveBankAccounts(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BankAccountsWrite) => apiCall<BankAccountsRead>(`/application-profiles/${profileId}/bank-accounts`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      void queryClient.invalidateQueries({ queryKey: ["bank-accounts", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["application-evidence-workspace", profileId] });
    },
  });
}

/** Saves the file's financial plan; coverage, the offer and the debt service all re-read it. */
export function useSaveFinancialPlan(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: FinancialPlanWrite) => apiCall<FinancialPlanRead>(`/application-profiles/${profileId}/financial-plan`, { method: "PUT", body: JSON.stringify(plan) }),
    onSuccess: () => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      void queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["operating-plan-summary", profileId] });
    },
  });
}

/** The desk declares the business carries no debt: the standing debt schedule
 *  requirement is set aside and the cockpit comes back re-read. */
export function useVoidDebtSchedule(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DebtScheduleVoidWrite) => apiCall<FinancialCockpit>(`/application-profiles/${profileId}/debt-schedule/void`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (cockpit) => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      queryClient.setQueriesData({ queryKey: ["financial-cockpit", profileId] }, cockpit);
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
    },
  });
}

/** The lines the AI read off the uploaded debt schedule become the file's own rows. */
export function useAdoptUploadedDebtSchedule(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<FinancialCockpit>(`/application-profiles/${profileId}/debt-schedule/adopt-document`, { method: "POST" }),
    onSuccess: (cockpit) => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      queryClient.setQueriesData({ queryKey: ["financial-cockpit", profileId] }, cockpit);
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
    },
  });
}

export type DebtRowPatch = { lender?: string; category?: string; monthly_payment?: number | null; balance?: number | null; payoff_amount?: number | null; payment_amount?: number | null; payment_frequency?: "daily" | "weekly" | "biweekly" | "monthly" | null; count_in_dscr?: boolean; vendor_key?: string; status?: "active" | "dismissed" };

/** One schedule row edited in place on the coverage card; the cockpit comes back as edited. */
export function usePatchDebtRow(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rowId, patch }: { rowId: string; patch: DebtRowPatch }) => apiCall<FinancialCockpit>(`/application-profiles/${profileId}/debt-schedule/rows/${rowId}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (cockpit) => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      queryClient.setQueriesData({ queryKey: ["financial-cockpit", profileId] }, cockpit);
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
    },
  });
}

/** Puts the debt schedule on the borrower's checklist. */
export function useRequestDebtSchedule(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<{ requested: boolean; already: boolean }>(`/application-profiles/${profileId}/financial-forms/debt_schedule/request`, { method: "POST" }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["financial-cockpit", profileId] }); },
  });
}

export function useRestoreDebtSchedule(profileId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<FinancialCockpit>(`/application-profiles/${profileId}/debt-schedule/restore`, { method: "POST" }),
    onSuccess: (cockpit) => {
      invalidateFundingOpportunityCaches(queryClient, profileId);
      queryClient.setQueriesData({ queryKey: ["financial-cockpit", profileId] }, cockpit);
      void queryClient.invalidateQueries({ queryKey: ["advances", profileId] });
    },
  });
}

export function useLeadDscrPotential(intakeId: string | null | undefined, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lead-dscr-potential", intakeId, devUser],
    queryFn: () => apiCall<LeadDscrPotentialResponse>(`/admin/ai-underwriter-leads/${intakeId}/dscr-potential`),
    enabled: !!intakeId && enabled,
  });
}

export function useLeadsWhatsNew(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["leads-whats-new", devUser],
    queryFn: () => apiCall<WhatsNewResponse>("/admin/ai-underwriter-leads/whats-new"),
    refetchInterval: 60 * 1000,
    enabled,
  });
}

export function useMarkWhatsNewSeen() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<WhatsNewResponse>("/admin/ai-underwriter-leads/whats-new/seen", { method: "POST" }),
    onSuccess: (data) => {
      qc.setQueryData(["leads-whats-new", devUser], data);
    },
  });
}

export function useRequestLeadCreditAuthorization(intakeId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { template_file_id?: string | null; document_text?: string | null }) =>
      apiCall<BucketRequestedDocumentRead>(`/admin/ai-underwriter-leads/${intakeId}/credit-authorization`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lead-credit-status", intakeId] }),
  });
}

export function useRunLeadCreditPull(intakeId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { ssn?: string; force?: boolean }) =>
      apiCall<LeadCreditStatusResponse>(`/admin/ai-underwriter-leads/${intakeId}/credit-pull`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lead-credit-status", intakeId] }),
  });
}

// Admin-only "prepare banker submission" — assembles the normalized JSON
// payload an admin hands to the banker's own intake system (dealer leads
// only). Stateless on the backend: nothing is persisted or invalidated by
// this call, so unlike useRunLeadCreditPull there is no onSuccess cache
// invalidation. See BankerSubmissionModal for the SSN/Tax ID collection UI.
export function usePrepareBankerSubmission(intakeId: string) {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (payload: { identifiers: { ssn?: string; personal_tax_id?: string } }) =>
      apiCall<PrepareBankerSubmissionResponse>(`/admin/ai-underwriter-leads/${intakeId}/prepare-banker-submission`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

// Admin "Request X" contract panel on an AI Underwriter Lead — the 3
// client-facing contract types (SBA/Client Engagement, Consulting Addendum)
// delivered through the existing requested-document/chat sign flow. See
// app/routers/dealer_ai_intake.py's request_lead_contract.
export type AdminContractRequestStatus = {
  contract_type: string;
  requested: boolean;
  signed: boolean;
  requested_document_id: string | null;
};

export function useLeadContractStatus(intakeId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lead-contract-status", intakeId, devUser],
    queryFn: () => apiCall<AdminContractRequestStatus[]>(`/admin/ai-underwriter-leads/${intakeId}/contracts`),
    enabled: !!intakeId,
  });
}

export function useRequestLeadContract(intakeId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { contract_type: string; field_values?: Record<string, string> }) =>
      apiCall<BucketRequestedDocumentRead>(`/admin/ai-underwriter-leads/${intakeId}/contracts`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lead-contract-status", intakeId] }),
  });
}

// Uploads an admin-supplied template file (e.g. the dealer-specific
// authorization document) into this lead's bucket and returns its file_id,
// for passing as `template_file_id` on useRequestLeadCreditAuthorization.
export function useUploadLeadCreditTemplate(intakeId: string) {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: async (file: File): Promise<string> => {
      await assertPdfUploadUnlocked(file);
      const init = await apiCall<BucketFileUploadInitResponse>(`/admin/ai-underwriter-leads/${intakeId}/files/upload-init`, {
        method: "POST",
        body: JSON.stringify({
          requested_document_id: null,
          file_name: file.name,
          content_type: file.type || "application/octet-stream",
          size_bytes: file.size,
        }),
      });
      const putRes = await fetch(init.upload_url, { method: "PUT", body: file, headers: init.required_headers });
      if (!putRes.ok) throw new Error(`S3 upload failed (HTTP ${putRes.status})`);
      await apiCall(`/admin/ai-underwriter-leads/${intakeId}/files/complete`, {
        method: "POST",
        body: JSON.stringify({ file_id: init.file_id }),
      });
      return init.file_id;
    },
  });
}

export function useLoanActivity(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanActivity", loanId, devUser],
    queryFn: () => apiCall<Activity[]>(`/loans/${loanId}/activity`),
    enabled: !!loanId,
  });
}

export function useRates() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["rates", devUser],
    queryFn: () => apiCall<RateSKU[]>("/rates"),
    staleTime: 60 * 1000,
  });
}

export function useCreateRate() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: RateSKUInput) =>
      apiCall<RateSKU>("/rates", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rates"] }),
  });
}

export function useUpdateRate() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: RateSKUUpdate }) =>
      apiCall<RateSKU>(`/rates/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rates"] }),
  });
}

export function useDeleteRate() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall<{ status: string }>(`/rates/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rates"] }),
  });
}

export function useDashboardReport() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["dashboard-report", devUser],
    queryFn: () => apiCall<DashboardReport>("/reports/dashboard"),
    staleTime: 30 * 1000,
  });
}

// ── Agent dashboard metrics — funnel + Next Best Actions ──────────
//
// Backed by /agents/me/funnel and /agents/me/next-actions (alembic
// 0024). Both endpoints scope by role: BROKER → their book,
// SUPER_ADMIN/LOAN_EXEC → firm-wide, CLIENT → 403.

export interface FunnelStat {
  value: number | null;
  sample_size: number;
}

export interface FunnelMetrics {
  leads_this_week: number;
  contacted: number;
  stale_lead_count: number;
  intake_completion: FunnelStat;
  prequal_conversion: FunnelStat;
  lead_to_prequal: FunnelStat;
  prequal_to_funded: FunnelStat;
  clients_by_stage: Record<string, number>;
}

export interface NextAction {
  id: string;
  kind: "call_lead" | "chase_doc" | "closing_prep" | "pending_task";
  priority: "high" | "medium" | "low";
  title: string;
  subtitle: string;
  target_type: "client" | "loan" | "document" | "ai_task";
  target_id: string;
  deeplink: string;
  created_at: string;
  client_id: string | null;
  loan_id: string | null;
}

export function useLeadFunnel() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["leadFunnel", devUser],
    queryFn: () => apiCall<FunnelMetrics>("/agents/me/funnel"),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}

export function useNextActions() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["nextActions", devUser],
    queryFn: () => apiCall<NextAction[]>("/agents/me/next-actions"),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useSettings() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["settings", devUser],
    queryFn: () => apiCall<AppSettingsRead>("/settings"),
    staleTime: 30 * 1000,
  });
}

export function useUpdateSettings() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["settings"]
    mutationFn: (patch: AppSettingsUpdate) =>
      apiCall<AppSettingsRead>("/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["settings", devUser], data);
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

// Mints a presigned PUT URL for the firm's letterhead signature image.
// Called from the firm-letterhead settings page; the browser then PUTs
// the file bytes directly and PATCHes /settings with the returned key.
// Super-admin only — backend gates this.
export function useInitSignatureUpload() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (contentType: "image/png" | "image/jpeg" = "image/png") =>
      apiCall<SignatureUploadInitResponse>(
        "/settings/letterhead/signature/upload-init",
        { method: "POST", body: JSON.stringify({ content_type: contentType }) },
      ),
  });
}

// One-shot helper that bundles the 3-step S3 upload for the broker's
// headshot:
//   1. POST /me/broker-settings/headshot/upload-init → presigned PUT URL
//   2. PUT bytes directly to S3
//   3. Returns the s3_key — caller PUTs /me/broker-settings with
//      letterhead.headshot_s3_key set to this value.
//
// When the backend has no S3 bucket (local dev), falls back to a
// data-URL roundtrip so the UI still has SOMETHING to render. The
// caller distinguishes via the returned `kind` field.
export function useUploadHeadshot() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: async (file: File): Promise<{ kind: "s3"; s3_key: string } | { kind: "data_url"; data_url: string }> => {
      const contentType: "image/png" | "image/jpeg" =
        file.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const init = await apiCall<HeadshotUploadInitResponse>(
        "/broker-settings/headshot/upload-init",
        { method: "POST", body: JSON.stringify({ content_type: contentType }) },
      );
      if (!init.upload_url) {
        // Local dev — read as data URL so the picker still works.
        const data_url = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === "string" ? r.result : "");
          r.onerror = () => reject(r.error);
          r.readAsDataURL(file);
        });
        return { kind: "data_url", data_url };
      }
      const putRes = await fetch(init.upload_url, {
        method: "PUT",
        headers: { "Content-Type": contentType, "x-amz-server-side-encryption": "AES256" },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Headshot upload failed: ${putRes.status}`);
      }
      return { kind: "s3", s3_key: init.s3_key };
    },
  });
}

export function useUsers() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["users", devUser],
    queryFn: () => apiCall<UserRow[]>("/users"),
  });
}

export function useDealerProspectUserAccess(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["dealer-prospect-user-access", devUser],
    queryFn: () => apiCall<DealerProspectUserAccessList>("/dealer-os/admin/prospect-access"),
    enabled,
    staleTime: 15_000,
    retry: aiQueryRetry,
  });
}

export function useUpdateDealerProspectUserAccess() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, enabled, reason }: { userId: string; enabled: boolean; reason?: string }) =>
      apiCall<DealerProspectUserAccess>(`/dealer-os/admin/prospect-access/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled, reason: reason?.trim() || null }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData<DealerProspectUserAccessList>(["dealer-prospect-user-access", devUser], (current) => current ? {
        ...current,
        items: current.items.some((item) => item.user_id === updated.user_id)
          ? current.items.map((item) => item.user_id === updated.user_id ? updated : item)
          : [...current.items, updated],
      } : current);
      void qc.invalidateQueries({ queryKey: ["dealer-prospect-user-access"] });
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}

export function useSignedReferralCompanies() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["signed-referral-companies"],
    queryFn: () => apiCall<import("@/lib/types").SignedReferralCompany[]>("/users/referral-companies/signed"),
  });
}

export function useReferralCompanies() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["referral-companies"],
    queryFn: () => apiCall<import("@/lib/types").ReferralCompany[]>("/users/referral-companies"),
  });
}

export function useInviteUser() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["users"]
    mutationFn: (body: { email: string; name: string; role: Role; company_name?: string; referral_partner_company_id?: string; phone?: string; account_types?: import("@/lib/types").OperatorAccountAccessType[]; partner_onboarding?: import("@/lib/types").TeamPartnerOnboarding }) =>
      apiCall<UserRow>("/users", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["referral-companies"] });
      void qc.invalidateQueries({ queryKey: ["admin-partner-workspace"] });
    },
  });
}

export function useUpdateUserRole() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["users"]
    mutationFn: ({ userId, ...patch }: { userId: string; role?: Role; name?: string; phone?: string | null; company_name?: string; referral_partner_company_id?: string | null; account_types?: import("@/lib/types").OperatorAccountAccessType[]; partner_onboarding?: import("@/lib/types").TeamPartnerStaffAttachment }) =>
      apiCall<UserRow>(`/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["dealer-prospect-user-access"] });
      void qc.invalidateQueries({ queryKey: ["referral-companies"] });
      void qc.invalidateQueries({ queryKey: ["admin-partner-workspace"] });
    },
  });
}

export function useDeleteUser() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["users"]
    mutationFn: ({ userId }: { userId: string }) =>
      apiCall<void>(`/users/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["dealer-prospect-user-access"] });
    },
  });
}

function useTeamAccessAction(path: (userId: string) => string, method: "POST" | "PATCH" = "POST") {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body?: Record<string, unknown> }) =>
      apiCall<import("@/lib/types").TeamAccessActionResult>(path(userId), {
        method,
        body: body ? JSON.stringify(body) : undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void qc.invalidateQueries({ queryKey: ["dealer-prospect-user-access"] });
    },
  });
}

export function useResendTeamInvite() {
  return useTeamAccessAction((userId) => `/users/${userId}/resend-invite`);
}

export function useSendTeamPasswordReset() {
  return useTeamAccessAction((userId) => `/users/${userId}/send-password-reset`);
}

export function useRevokeTeamSessions() {
  return useTeamAccessAction((userId) => `/users/${userId}/revoke-sessions`);
}

export function useSetTeamAccountStatus() {
  return useTeamAccessAction((userId) => `/users/${userId}/account-status`, "PATCH");
}

// Borrower-self credit pull (mirrors mobile useCurrentCredit / useStartCreditPull).
// The backend derives client_id from the authenticated user's `user.client.id`,
// so no client_id is required in the request body.
export function useCreditPullAccess() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["credit-pull-access", devUser],
    queryFn: () => apiCall<CreditPullAccessRead>("/credit/pull-access"),
    staleTime: 30 * 1000,
  });
}

export function usePaymentAuthorizationStatus() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["payment-authorization-status", devUser],
    queryFn: () => apiCall<PaymentAuthorizationStatusRead>("/billing/payment-authorization/status"),
    staleTime: 30 * 1000,
  });
}

export function useClientPaymentAuthorizationStatus(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["client-payment-authorization-status", clientId, devUser],
    queryFn: () =>
      apiCall<PaymentAuthorizationStatusRead>(
        `/billing/clients/${clientId}/payment-authorization/status`,
      ),
    enabled: !!clientId,
    staleTime: 30 * 1000,
  });
}

export function useClientPaymentAuthorizationSummaries(options?: { enabled?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["client-payment-authorization-summaries", devUser],
    queryFn: () =>
      apiCall<PaymentAuthorizationClientSummaryRead[]>(
        "/billing/clients/payment-authorizations",
      ),
    enabled: options?.enabled ?? true,
    staleTime: 30 * 1000,
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return false;
      return failureCount < 1;
    },
  });
}

export function useStartPaymentAuthorization() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<PaymentAuthorizationStartResponse>("/billing/payment-authorization/start", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["payment-authorization-status"] }),
  });
}

export function useCreateSetupIntent() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (payload: { authorization_id?: string; billing?: BillingAddress }) =>
      apiCall<SetupIntentResponse>("/billing/setup-intents", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useCompletePaymentAuthorization() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      authorization_id: string;
      setup_intent_id: string;
      typed_name: string;
      esign_consent: boolean;
      payment_terms_consent: boolean;
      signature_data_url: string;
      billing: BillingAddress;
      device_metadata?: Record<string, unknown>;
    }) =>
      apiCall<PaymentAuthorizationCompleteResponse>("/billing/payment-authorization/complete", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payment-authorization-status"] });
      qc.invalidateQueries({ queryKey: ["client-payment-authorization-status"] });
      qc.invalidateQueries({ queryKey: ["client-payment-authorization-summaries"] });
      qc.invalidateQueries({ queryKey: ["credit-pull-access"] });
      qc.invalidateQueries({ queryKey: ["my-credit"] });
    },
  });
}

export function useMyCredit() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const access = useCreditPullAccess();
  return useQuery({
    queryKey: ["my-credit", devUser],
    queryFn: () => apiCall<CreditPull | null>("/credit/current?client_id=self"),
    enabled: access.data ? access.data.can_run_credit : false,
  });
}

export function useStartMyCreditPull() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      legal_first_name: string;
      legal_last_name: string;
      dob: string;
      street: string;
      city: string;
      state: string;
      zip: string;
      // SSN is optional — backend tries name+address+DOB first, asks
      // for SSN only when the bureau can't match.
      ssn?: string;
      fcra_consent: boolean;
    }) =>
      apiCall<CreditPull>("/credit/pull", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      // Populate the cache synchronously so the simulator reflects the
      // new pull the moment the modal closes — avoids the race where a
      // slow refetch leaves the calculator briefly in its locked state.
      qc.setQueryData(["my-credit", devUser], data);
      qc.invalidateQueries({ queryKey: ["my-credit", devUser] });
      qc.invalidateQueries({ queryKey: ["credit"] });
    },
  });
}

export function useAIChat() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (payload: AIChatRequest) =>
      apiCall<AIChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export interface AIUsageBucket {
  key: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
}

export interface AIUsageSummary {
  day_start: string;
  total_calls: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_estimated_cost_usd: number;
  alert_level: "ok" | "warning" | "critical" | string;
  daily_warning_usd: number;
  daily_critical_usd: number;
  avg_client_file_warning_usd: number;
  avg_client_file_critical_usd: number;
  avg_cost_per_client_usd: number;
  avg_cost_per_loan_file_usd: number;
  master_enabled: boolean;
  chat_enabled: boolean;
  automations_enabled: boolean;
  document_scanning_enabled: boolean;
  summaries_enabled: boolean;
  lender_ai_enabled: boolean;
  by_category: AIUsageBucket[];
  by_feature: AIUsageBucket[];
  by_client: AIUsageBucket[];
  by_loan_file: AIUsageBucket[];
  top_calls: Array<{
    id: string;
    created_at: string | null;
    feature: string;
    category: string;
    model: string;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
    user_id: string | null;
    broker_id: string | null;
    client_id: string | null;
    loan_id: string | null;
    thread_id: string | null;
    metadata: Record<string, unknown> | null;
  }>;
}

export function useAdminAIUsageToday() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["adminAIUsageToday", devUser],
    queryFn: () => apiCall<AIUsageSummary>("/admin/ai-usage/today"),
    refetchInterval: 60_000,
  });
}

// ── Persisted Underwriter chat threads (Phase 8) ──────────────────────────

export function useAIChatThreads() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["aiChatThreads", devUser],
    queryFn: () => apiCall<AIChatThread[]>("/ai/chat/threads"),
    // The list and open thread share the same fallback cadence so unread
    // state cannot lag behind the conversation itself.
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useAIChatThread(threadId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["aiChatThread", threadId, devUser],
    queryFn: () => apiCall<AIChatThreadDetail>(`/ai/chat/threads/${threadId}`),
    enabled: !!threadId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

// Bumps `last_seen_at = now()` on the thread. Called when the user
// opens a thread so the unread dot clears.
export function useMarkThreadSeen() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) =>
      apiCall<AIChatThread>(`/ai/chat/threads/${threadId}/seen`, {
        method: "POST",
      }),
    onSuccess: (_, threadId) => {
      qc.invalidateQueries({ queryKey: ["aiChatThread", threadId, devUser] });
      qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] });
    },
  });
}

export function useCreateAIChatThread() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { title?: string | null }) =>
      apiCall<AIChatThread>("/ai/chat/threads", {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] }),
  });
}

export function useSendAIChatMessage() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      body,
      loan_id,
      attachment_tokens,
    }: {
      threadId: string;
      body: string;
      loan_id?: string | null;
      attachment_tokens?: string[] | null;
    }) =>
      apiCall<AIChatSendResponse>(`/ai/chat/threads/${threadId}/message`, {
        method: "POST",
        body: JSON.stringify({
          body,
          loan_id: loan_id ?? null,
          attachment_tokens: attachment_tokens ?? null,
        }),
      }),
    onMutate: async (vars) => {
      const optimisticId = `local-${Date.now()}`;
      const optimistic: AIChatMessage = {
        id: optimisticId,
        role: "user",
        body: vars.body || "Uploaded attachments",
        created_at: new Date().toISOString(),
        actions: null,
        attachments: null,
      };
      qc.setQueryData<AIChatThreadDetail>(
        ["aiChatThread", vars.threadId, devUser],
        (old) => old ? { ...old, messages: [...old.messages, optimistic] } : old,
      );
      return { optimisticId };
    },
    onSuccess: (res, vars, ctx) => {
      if (ctx?.optimisticId) {
        qc.setQueryData<AIChatThreadDetail>(
          ["aiChatThread", vars.threadId, devUser],
          (old) => {
            if (!old) return old;
            const withoutOptimistic = old.messages.filter((m) => m.id !== ctx.optimisticId);
            const next = [...withoutOptimistic];
            if (res.user_message && !next.some((m) => m.id === res.user_message.id)) next.push(res.user_message);
            if (res.assistant_message && !next.some((m) => m.id === res.assistant_message.id)) next.push(res.assistant_message);
            return { ...old, messages: next };
          },
        );
      }
      qc.invalidateQueries({ queryKey: ["aiChatThread", vars.threadId, devUser] });
      qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] });
      qc.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (_err, vars, ctx) => {
      if (!ctx?.optimisticId) return;
      qc.setQueryData<AIChatThreadDetail>(
        ["aiChatThread", vars.threadId, devUser],
        (old) => old ? { ...old, messages: old.messages.filter((m) => m.id !== ctx.optimisticId) } : old,
      );
    },
  });
}

// Mints a presigned PUT for a file the user drops into a loan-scoped
// chat thread, uploads the bytes to S3, returns the document_id.
// Caller stages the id and includes it in the next /message send.
export function useChatAttachmentInit() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: async (vars: {
      threadId: string;
      file: File;
    }): Promise<{ document_id: string }> => {
      await assertPdfUploadUnlocked(vars.file);
      const init = await apiCall<{
        document_id: string;
        upload_url: string | null;
        s3_key: string;
      }>(`/ai/chat/threads/${vars.threadId}/attachments/upload-init`, {
        method: "POST",
        body: JSON.stringify({
          name: vars.file.name,
          content_type: vars.file.type || "application/octet-stream",
        }),
      });
      if (init.upload_url) {
        const put = await fetch(init.upload_url, {
          method: "PUT",
          body: vars.file,
          headers: {
            "Content-Type": vars.file.type || "application/octet-stream",
            "x-amz-server-side-encryption": "AES256",
          },
        });
        if (!put.ok) throw new Error(`S3 upload failed: ${put.status} ${put.statusText}`);
      }
      return { document_id: init.document_id };
    },
  });
}

// Hit by the chat's confirm_document_routing CTA. Relinks an
// orphan upload to a checklist slot (or merges it into the slot's
// existing REQUESTED row).
export function useRouteDocument() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      checklist_key,
    }: {
      documentId: string;
      checklist_key: string | null;
    }) =>
      apiCall(`/documents/${documentId}/route`, {
        method: "POST",
        body: JSON.stringify({
          checklist_key,
          is_other: checklist_key == null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["aiChatThread"] });
      qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] });
    },
  });
}

export function useRenameAIChatThread() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, title }: { threadId: string; title: string }) =>
      apiCall<AIChatThread>(`/ai/chat/threads/${threadId}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["aiChatThread", vars.threadId, devUser] });
      qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] });
    },
  });
}

export function useDeleteAIChatThread() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) =>
      apiCall<void>(`/ai/chat/threads/${threadId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] });
    },
  });
}

// ── Account-wide living profile (Phase 8) ─────────────────────────────────

export function useMyLivingProfile() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["myLivingProfile", devUser],
    queryFn: () => apiCall<ClientLivingProfile>("/clients/me/living-profile"),
    staleTime: 60_000,
  });
}

export function useRefreshMyLivingProfile() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<ClientLivingProfile>("/clients/me/summary/refresh", { method: "POST" }),
    onSuccess: (data) => {
      qc.setQueryData(["myLivingProfile", devUser], data);
    },
  });
}

export function useClientLivingProfile(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientLivingProfile", clientId, devUser],
    queryFn: () => apiCall<ClientLivingProfile>(`/clients/${clientId}/living-profile`),
    enabled: !!clientId,
    staleTime: 60_000,
  });
}

// ── Fintech Orchestrator: per-loan participants ────────────────────────────

export function useLoanParticipants(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanParticipants", loanId, devUser],
    queryFn: () => apiCall<LoanParticipant[]>(`/loans/${loanId}/participants`),
    enabled: !!loanId,
  });
}

export function useCreateParticipant() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loanParticipants", loanId]
    mutationFn: ({ loanId, ...payload }: { loanId: string } & LoanParticipantCreate) =>
      apiCall<LoanParticipant>(`/loans/${loanId}/participants`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["loanParticipants", vars.loanId] }),
  });
}

export function useUpdateParticipant() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loanParticipants", loanId]
    mutationFn: ({ loanId, participantId, ...patch }: { loanId: string; participantId: string } & LoanParticipantUpdate) =>
      apiCall<LoanParticipant>(`/loans/${loanId}/participants/${participantId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["loanParticipants", vars.loanId] }),
  });
}

export function useDeleteParticipant() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, participantId }: { loanId: string; participantId: string }) =>
      apiCall<void>(`/loans/${loanId}/participants/${participantId}`, {
        method: "DELETE",
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["loanParticipants", vars.loanId] }),
  });
}

// ── Living Loan File: refresh + simulated inbound ──────────────────────────

export function useRefreshLoanSummary() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loan", loanId], ["loanActivity", loanId]
    mutationFn: ({ loanId }: { loanId: string }) =>
      apiCall<SummaryRefreshResponse>(`/loans/${loanId}/summary/refresh`, {
        method: "POST",
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loanActivity", vars.loanId] });
    },
  });
}

export function useSimulateInboundEmail() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, ...payload }: { loanId: string } & InboundEmailRequest) =>
      apiCall<InboundEmailResponse>(`/loans/${loanId}/inbound-email`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loanActivity", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["emailDrafts", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["aiTasks"] });
    },
  });
}

// ── Email Drafts (broker-approval inbox) ───────────────────────────────────

export function useEmailDrafts(loanId?: string | null) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["emailDrafts", loanId, devUser],
    queryFn: () => apiCall<EmailDraft[]>(loanId ? `/email-drafts?loan_id=${loanId}` : "/email-drafts"),
  });
}

export function useEmailDraftDecision() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ draftId, ...payload }: { draftId: string } & EmailDraftDecisionRequest) =>
      apiCall<EmailDraft>(`/email-drafts/${draftId}/decision`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["emailDrafts"] });
      qc.invalidateQueries({ queryKey: ["loan", data.loan_id] });
      qc.invalidateQueries({ queryKey: ["loanActivity", data.loan_id] });
    },
  });
}

// ── Mutations ──────────────────────────────────────────────────────────────

export function useRecalc() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useMutation({
    // Pure calculation; persisted loan writes invalidate through useUpdateLoan.
    mutationFn: ({
      loanId,
      ...body
    }: {
      loanId: string;
      discount_points: number;
      loan_amount?: number;
      base_rate?: number;
      annual_taxes?: number;
      annual_insurance?: number;
      monthly_hoa?: number;
      term_months?: number | null;
      monthly_rent?: number | null;
      ltv?: number;
      purpose?: LoanPurpose | null;
      arv?: number | null;
      brv?: number | null;
      rehab_budget?: number | null;
      payoff?: number | null;
      ltv_tier_cap?: number | null;
      // Underwriter fine-tuning overrides (alembic 0044).
      amortization_style?: AmortizationStyle | null;
      origination_pct?: number | null;
      vacancy_pct?: number | null;
      expense_ratio_pct?: number | null;
      reserves_required?: number | null;
      lender_fees?: number | null;
      construction_holdback_pct?: number | null;
    }) =>
      apiCall<RecalcResponse>(`/loans/${loanId}/recalc`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export function useCreateIntake() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loans"]
    mutationFn: (payload: SmartIntakePayload) =>
      apiCall<SmartIntakeResponse>("/intake", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useAITaskDecision() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["aiTasks"], ["loan", task.loan_id]
    mutationFn: ({ taskId, decision, edited_payload, loanId }: { taskId: string; decision: AITaskDecisionRequest["decision"]; edited_payload?: Record<string, unknown> | null; loanId?: string | null }) =>
      apiCall<AITask>(`/ai-tasks/${taskId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, edited_payload }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["aiTasks"] });
      if (vars.loanId) qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
    },
  });
}

export function useSendMessage() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["messages", loanId]
    mutationFn: ({ loan_id, body, from_role, is_draft }: { loan_id: string; body: string; from_role: MessageFrom; is_draft?: boolean }) =>
      apiCall<Message>("/messages", {
        method: "POST",
        body: JSON.stringify({ loan_id, body, from_role, is_draft: !!is_draft }),
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["messages", vars.loan_id] }),
  });
}

export function useRequestDocument() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["documents", loan_id], ["loan", loan_id]
    mutationFn: ({ loan_id, name, category, due_in_days }: { loan_id: string; name: string; category?: string; due_in_days?: number }) =>
      apiCall<Document>("/documents/request", {
        method: "POST",
        body: JSON.stringify({ loan_id, name, category, due_in_days }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["documents", vars.loan_id] });
      qc.invalidateQueries({ queryKey: ["documents", undefined] });
      qc.invalidateQueries({ queryKey: ["loan", vars.loan_id] });
    },
  });
}

export function useUploadDocument() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["documents", loan_id], ["required-documents", loan_id]
    mutationFn: async ({
      loan_id,
      file,
      name,
      category,
      fulfill_document_id,
      checklist_key,
      is_other,
    }: {
      loan_id: string;
      file: File;
      name?: string;
      category?: string;
      // Categorization (alembic 0017): pick exactly ONE of these
      // three to link the upload to the loan's checklist.
      fulfill_document_id?: string | null;
      checklist_key?: string | null;
      is_other?: boolean;
    }) => {
      await assertPdfUploadUnlocked(file);
      const init = await apiCall<DocumentUploadInitResponse>("/documents/upload-init", {
        method: "POST",
        body: JSON.stringify({
          loan_id,
          name: name ?? file.name,
          content_type: file.type || "application/octet-stream",
          category,
          fulfill_document_id: fulfill_document_id ?? null,
          checklist_key: checklist_key ?? null,
          is_other: !!is_other,
        }),
      });
      // Dev path: backend returns null upload_url when AWS keys are absent.
      if (init.upload_url) {
        const res = await fetch(init.upload_url, {
          method: "PUT",
          body: file,
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            // Mandatory — presigned URL was signed with AES256 SSE.
            "x-amz-server-side-encryption": "AES256",
          },
        });
        if (!res.ok) throw new Error(`S3 upload failed: ${res.status} ${res.statusText}`);
        // Flip the doc to RECEIVED + queue the vision scan. Skipping
        // this step in dev mode (no S3) is fine — there's nothing
        // to scan anyway.
        await apiCall(`/documents/upload-complete`, {
          method: "POST",
          body: JSON.stringify({ document_id: init.document_id, ...(init.version_id ? { version_id: init.version_id } : {}) }),
        });
      }
      return init;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["documents", vars.loan_id] });
      qc.invalidateQueries({ queryKey: ["documents", undefined] });
      qc.invalidateQueries({ queryKey: ["required-documents", vars.loan_id] });
    },
  });
}

// /loans/{id}/required-documents — drives the vault upload modal's
// checklist picker. Returns the loan's product checklist joined
// against existing Document rows so the operator/borrower sees
// which slots are filled, in flight, or empty.
export function useRequiredDocuments(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["required-documents", loanId, devUser],
    queryFn: () => apiCall<RequiredDocument[]>(`/loans/${loanId}/required-documents`),
    enabled: !!loanId,
  });
}

// AI chat thread find-or-create — used by the Messages thread list
// to lazy-spawn a thread the first time the user taps on a loan
// row (or the Account thread).
export function useFindOrCreateChatThread() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // alembic 0030 added client_id alongside loan_id for the Realtor AI's
    // per-client threads. Routing precedence: loan_id wins over client_id;
    // both null = account-wide thread.
    mutationFn: ({ loan_id, client_id }: { loan_id?: string | null; client_id?: string | null }) =>
      apiCall<AIChatThread>("/ai/chat/threads/find-or-create", {
        method: "POST",
        body: JSON.stringify({ loan_id: loan_id ?? null, client_id: client_id ?? null }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["aiChatThreads", devUser] }),
  });
}

export function useCreateEvent() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["calendar"]
    mutationFn: (payload: {
      loan_id?: string | null;
      kind: CalendarEventKind;
      title: string;
      description?: string | null;
      who?: string | null;
      starts_at: string; // ISO datetime
      duration_min?: number | null;
      priority?: AITaskPriority | null;
      owner_user_id?: string | null;
    }) =>
      apiCall<CalendarEvent>("/calendar", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["calendarActivity"] });
    },
  });
}

// Partial update — typically used to flip status to "done" or
// "cancelled", or to edit title/who/starts_at on a manual row.
// Borrowers may only patch status (backend enforces this).
export function useUpdateCalendarEvent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: CalendarEventUpdate;
    }) =>
      apiCall<CalendarEvent>(`/calendar/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["calendarActivity"] });
    },
  });
}

// Hard delete — operator-only. Prefer status='cancelled' via PATCH
// for anything you might want to audit; this is the trapdoor for
// typos and demo cleanup.
export function useDeleteCalendarEvent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiCall<void>(`/calendar/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["calendarActivity"] });
    },
  });
}

export function useStageTransition() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loan", loanId], ["loans"], ["loanActivity", loanId]
    mutationFn: ({ loanId, ...body }: { loanId: string } & StageTransitionRequest) =>
      apiCall<Loan>(`/loans/${loanId}/stage`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["loanActivity", vars.loanId] });
    },
  });
}

export function useUpdateLoan() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["loan", loanId], ["loans"]
    mutationFn: ({ loanId, ...patch }: { loanId: string } & Partial<Loan>) =>
      apiCall<Loan>(`/loans/${loanId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

// Download a generated PDF term sheet for a loan. Goes through a raw
// fetch (not the JSON-typed api helper) so we get the binary blob,
// then turns it into a Blob URL the caller can open / save.
export function useDownloadTermSheet() {
  const { getToken, isSignedIn } = useConsoleAuth();
  const devUser = useDevUser();
  return useMutation({
    mutationFn: async ({ loanId, interestOnlyMonths }: { loanId: string; interestOnlyMonths?: number }) => {
      const qs = interestOnlyMonths ? `?interest_only_months=${interestOnlyMonths}` : "";
      let token: string | null = null;
      if (isSignedIn) {
        try { token = await getToken(); } catch { token = null; }
      }
      const res = await fetch(`${apiBase}/api/v1/loans/${loanId}/term-sheet.pdf${qs}`, {
        method: "GET",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(devUser ? { "X-Dev-User": devUser } : {}),
        },
      });
      if (!res.ok) {
        let body: unknown = null;
        try { body = await res.json(); } catch { /* ignore */ }
        throw new ApiError(res.status, `${res.status} ${res.statusText}`, body);
      }
      return await res.blob();
    },
  });
}

// Dedicated property/listing patch — open to brokers as well as the
// funding team. Backend gates the field set so this can't accidentally
// be used to escalate (e.g. modify ltv).
export function useUpdateProperty() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, ...patch }: { loanId: string } & Partial<Loan>) =>
      apiCall<Loan>(`/loans/${loanId}/property`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

export function useCreateClient() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["clients"]
    // Note: brokers do NOT send broker_id — backend hard-stamps it
    // from the session for Role.BROKER (see app/routers/clients.py).
    // Sending it would be ignored anyway; we keep the field for
    // super-admin / loan_exec who can assign explicitly.
    mutationFn: (payload: {
      name: string;
      email?: string;
      phone?: string;
      city?: string;
      referral_source?: string;
      broker_id?: string;
      // Lead-funnel fields (alembic 0024). Default 'lead' is fine
      // for the broker's "+ Add Lead" path.
      stage?: "lead" | "contacted" | "verified" | "ready_for_lending" | "processing" | "funded" | "lost";
      client_type?: "buyer" | "seller";
      // Per-lead overrides (alembic 0025). Captured by AddLeadWizard:
      // lead_intake = property/financial context, checklist_overrides =
      // disable+extras for THIS lead, ai_cadence_override = nudge frequency.
      lead_intake?: Record<string, unknown> | null;
      checklist_overrides?: Record<string, unknown> | null;
      ai_cadence_override?: Record<string, unknown> | null;
      // Lead routing / ownership / attribution (alembic 0029).
      lead_source?: string;
      lead_temperature?: string;
      financing_support_needed?: string;
      contact_permission?: string;
      relationship_context?: string;
      originating_agent_id?: string;
      current_agent_id?: string;
      source_channel?: string;
    }) =>
      apiCall<Client>("/clients", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clients"] }),
  });
}

// Hand a lead off to the funding team for prequalification review.
// Creates a PrequalRequest server-side + spawns an AITask in the
// funding queue. Used by:
//   - "Ready for Prequalification" button on /clients/[id]
//   - Elara action card (kind: "request_prequalification")
export function useRequestPrequalification() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["client", clientId], ["clients"], ["ai-tasks"]
    mutationFn: (clientId: string) =>
      apiCall<{
        prequal_request_id: string;
        client_id: string;
        lead_promotion_status: string;
        // Lending Handoff Packet (alembic 0031). Returned so the
        // confirmation modal can show what the AI inherited.
        handoff_packet_id?: string | null;
        lending_thread_id?: string | null;
        handoff_summary?: string | null;
        first_lending_question?: string | null;
        missing_lending_items?: string[];
      }>(`/clients/${clientId}/request-prequalification`, {
        method: "POST",
      }),
    onSuccess: (_data, clientId) => {
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["ai-tasks"] });
    },
  });
}

export function useRegionalManagers() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["regional-managers", devUser],
    queryFn: () => apiCall<RegionalManagerSummary[]>("/regional-managers"),
  });
}

export function useInviteRegionalManager() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; name: string }) =>
      apiCall<RegionalManagerSummary>("/regional-managers", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regional-managers"] });
      qc.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useRegionalManagerDetail(managerId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["regional-manager", managerId, devUser],
    queryFn: () => apiCall<RegionalManagerDetail>(`/regional-managers/${managerId}`),
    enabled: !!managerId,
  });
}

export function useAddRegionalManagerAgent(managerId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { agent_user_id?: string; email?: string; name?: string }) =>
      apiCall<ManagedAgent>(`/regional-managers/${managerId}/agents`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regional-manager", managerId] });
      qc.invalidateQueries({ queryKey: ["regional-managers"] });
    },
  });
}

export function useRemoveRegionalManagerAgent(managerId: string | null | undefined) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentUserId: string) =>
      apiCall<void>(`/regional-managers/${managerId}/agents/${agentUserId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regional-manager", managerId] });
      qc.invalidateQueries({ queryKey: ["regional-managers"] });
    },
  });
}

export function useMyRegionalAgents() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["regional-manager-agents", devUser],
    queryFn: () => apiCall<ManagedAgent[]>("/regional-managers/me/agents"),
  });
}

export function useInviteMyRegionalAgent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; name: string }) =>
      apiCall<ManagedAgent>("/regional-managers/me/agents", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regional-manager-agents"] });
      qc.invalidateQueries({ queryKey: ["dashboard-report"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useRemoveMyRegionalAgent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentUserId: string) =>
      apiCall<void>(`/regional-managers/me/agents/${agentUserId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regional-manager-agents"] });
      qc.invalidateQueries({ queryKey: ["dashboard-report"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export interface SendIntakeLinkResponse {
  url: string;
  sent_via: "portal" | "email" | "sms";
  sent_at: string;
}

export function useSendIntakeLink() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, channel }: { clientId: string; channel?: "portal" | "email" | "sms" }) =>
      apiCall<SendIntakeLinkResponse>(`/clients/${clientId}/send-intake-link`, {
        method: "POST",
        body: JSON.stringify({ channel: channel ?? null }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["client", vars.clientId] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["engagement", vars.clientId] });
    },
  });
}

// Realtor AI ChatAction confirm-endpoints (alembic 0030). Each fires
// when the agent taps a card the AI emitted in chat. v1 stubs record
// intent + spawn an AITask; full integrations land in follow-up.

interface RealtorActionResult {
  client_id: string;
  action_kind: string;
  ai_task_id: string | null;
}

function useRealtorAction(path: (id: string) => string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (clientId: string) =>
      apiCall<RealtorActionResult>(path(clientId), { method: "POST" }),
    onSuccess: (_data, clientId) => {
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["ai-tasks"] });
    },
  });
}

export function useSendBuyerAgreement() {
  return useRealtorAction((id) => `/clients/${id}/send-buyer-agreement`);
}

export function useSendListingAgreement() {
  return useRealtorAction((id) => `/clients/${id}/send-listing-agreement`);
}

export function useMarkClientFinanceReady() {
  return useRealtorAction((id) => `/clients/${id}/mark-finance-ready`);
}

export function useUpdateClient() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["client", clientId], ["clients"]
    mutationFn: ({ clientId, ...patch }: { clientId: string } & Partial<Client>) =>
      apiCall<Client>(`/clients/${clientId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["client", vars.clientId] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useCreditPull() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // invalidates: ["credit", client_id]
    mutationFn: (payload: {
      client_id: string;
      legal_first_name: string;
      legal_last_name: string;
      dob: string;
      street: string;
      city: string;
      state: string;
      zip: string;
      ssn: string; // 9 digits, no dashes
      fcra_consent: boolean;
    }) =>
      apiCall<CreditPull>("/credit/pull", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["credit", vars.client_id] }),
  });
}

// ── Deal Workspace ─────────────────────────────────────────────────────────

export function useDealWorkspace(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["workspace", loanId, devUser],
    queryFn: () => apiCall<WorkspaceState>(`/loans/${loanId}/workspace/state`),
    enabled: !!loanId,
  });
}

export function useLoanInstructions(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanInstructions", loanId, devUser],
    queryFn: () => apiCall<LoanInstruction[]>(`/loans/${loanId}/instructions`),
    enabled: !!loanId,
  });
}

export function useCreateInstruction() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, body }: { loanId: string; body: string }) =>
      apiCall<LoanInstruction>(`/loans/${loanId}/instructions`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanInstructions", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
    },
  });
}

export function useDeactivateInstruction() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, instructionId }: { loanId: string; instructionId: string }) =>
      apiCall<void>(`/loans/${loanId}/instructions/${instructionId}`, { method: "DELETE" }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanInstructions", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
    },
  });
}

export function useDealChat(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["dealChat", loanId, devUser],
    queryFn: () => apiCall<LoanChatMessage[]>(`/loans/${loanId}/chat`),
    enabled: !!loanId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useSendDealChat() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      body,
      mode,
      attachment_document_id,
      optimistic_from_role,
      optimistic_client_visible,
    }: {
      loanId: string;
      body: string;
      mode: DealChatMode;
      attachment_document_id?: string | null;
      optimistic_from_role?: DealChatRole;
      optimistic_client_visible?: boolean;
    }) =>
      apiCall<ChatSendResponse>(`/loans/${loanId}/chat`, {
        method: "POST",
        body: JSON.stringify({ body, mode, attachment_document_id }),
      }),
    onMutate: async (vars) => {
      if (vars.mode === "instruct" || vars.mode === "broker_suggestion") return null;
      const optimisticId = `local-${Date.now()}`;
      const role = vars.optimistic_from_role ?? (vars.mode === "broker_question" ? "broker_internal" : "client");
      const optimistic: LoanChatMessage = {
        id: optimisticId,
        loan_id: vars.loanId,
        body: vars.body,
        from_role: role,
        from_user_id: null,
        from_name: "You",
        client_visible: vars.optimistic_client_visible ?? vars.mode !== "broker_question",
        created_at: new Date().toISOString(),
        attachment: vars.attachment_document_id
          ? { document_id: vars.attachment_document_id, name: "Attachment" }
          : null,
      };
      qc.setQueriesData<LoanChatMessage[]>(
        { queryKey: ["dealChat", vars.loanId] },
        (old) => (old ? [...old, optimistic] : [optimistic]),
      );
      return { optimisticId };
    },
    onSuccess: (res, vars, ctx) => {
      if (ctx?.optimisticId) {
        qc.setQueriesData<LoanChatMessage[]>(
          { queryKey: ["dealChat", vars.loanId] },
          (old) => {
            if (!old) return old;
            const withoutOptimistic = old.filter((m) => m.id !== ctx.optimisticId);
            const next = res.message ? [...withoutOptimistic, res.message] : withoutOptimistic;
            if (res.ai_reply && !next.some((m) => m.id === res.ai_reply?.id)) next.push(res.ai_reply);
            return next;
          },
        );
      }
      qc.invalidateQueries({ queryKey: ["dealChat", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loanInstructions", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["aiTasks"] });
    },
    onError: (_err, vars, ctx) => {
      if (!ctx?.optimisticId) return;
      qc.setQueriesData<LoanChatMessage[]>(
        { queryKey: ["dealChat", vars.loanId] },
        (old) => old?.filter((m) => m.id !== ctx.optimisticId),
      );
    },
  });
}

// ── Fix & Flip Deal Analyzer scenarios ────────────────────────────────
export interface FixFlipScenarioRow {
  id: string;
  created_by: string | null;
  client_id: string | null;
  deal_id: string | null;
  loan_id: string | null;
  status: string;
  payload: Record<string, unknown> | null;
  deal_score: number | null;
  deal_grade: string | null;
  created_at: string;
  updated_at: string;
  created_by_name?: string | null;
  created_by_email?: string | null;
}
interface FixFlipScenarioBody {
  client_id?: string | null;
  deal_id?: string | null;
  loan_id?: string | null;
  status?: string;
  payload: Record<string, unknown>;
  deal_score?: number | null;
  deal_grade?: string | null;
}
export function useSaveFixFlipScenario() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: FixFlipScenarioBody) =>
      apiCall<FixFlipScenarioRow>(`/fix-flip/scenarios`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixFlipScenarios"] }),
  });
}
export function useUpdateFixFlipScenario() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<FixFlipScenarioBody>) =>
      apiCall<FixFlipScenarioRow>(`/fix-flip/scenarios/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fixFlipScenarios"] }),
  });
}
export function useFixFlipScenarios() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["fixFlipScenarios", devUser],
    queryFn: () => apiCall<FixFlipScenarioRow[]>(`/fix-flip/scenarios`),
  });
}
export function useFixFlipScenario(id: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["fixFlipScenario", id, devUser],
    queryFn: () => apiCall<FixFlipScenarioRow>(`/fix-flip/scenarios/${id}`),
    enabled: !!id,
  });
}

// System-wide simulator runs (operator-only). Backed by
// GET /admin/loan-scenarios — every loan scenario across all users.
export interface AdminLoanScenarioRow {
  id: string;
  name: string;
  discount_points: number;
  loan_amount: number | null;
  base_rate: number | null;
  ltv: number | null;
  recalc_snapshot: {
    final_rate?: number;
    monthly_pi?: number;
    dscr?: number | null;
    cash_to_close_pricing?: number;
    total_cash_to_close?: number | null;
  } | null;
  created_at: string;
  loan_id: string;
  loan_deal_id: string | null;
  loan_address: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
}
export function useAdminLoanScenarios(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["adminLoanScenarios", devUser],
    queryFn: () => apiCall<AdminLoanScenarioRow[]>(`/admin/loan-scenarios`),
    enabled,
    staleTime: 15 * 1000,
  });
}

// ── Loan To-Do (parity with mobile) ───────────────────────────────────
export interface LoanTodoItem {
  id: string;
  kind: "document" | "call" | "task";
  title: string;
  subtitle?: string | null;
  status?: string | null;
  due_at?: string | null;
  deeplink?: string | null;
}
export type TodoStatusFilter = "pending" | "completed" | "all";

export function useLoanTodo(
  loanId: string | null | undefined,
  status: TodoStatusFilter = "pending",
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanTodo", loanId, status, devUser],
    queryFn: () =>
      apiCall<LoanTodoItem[]>(`/loans/${loanId}/todo?status=${status}`),
    enabled: !!loanId,
    refetchInterval: 60_000,
  });
}

export function useCreateCalendarEvent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      loan_id: string;
      kind: string;
      title: string;
      description?: string | null;
      who?: string | null;
      starts_at: string;
      duration_min?: number | null;
    }) => apiCall(`/calendar`, { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanTodo", vars.loan_id] });
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["calendarActivity"] });
    },
  });
}

// ── (A) Agent deal-chat — multi-party thread per Deal ─────────────────
//
// Distinct from useDealChat above (which is misnamed and actually
// reads /loans/{id}/chat — the (L) post-promotion thread). These
// hooks hit the new backend endpoints introduced by the qcbackend
// patch in /tmp/qcbackend-patch: GET + POST /deals/{deal_id}/chat,
// backed by deal_chat_messages.

export function useDealAgentChat(dealId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["dealAgentChat", dealId, devUser],
    queryFn: () => apiCall<LoanChatMessage[]>(`/deals/${dealId}/chat`),
    enabled: !!dealId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
  });
}

export function useSendDealAgentChat() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      dealId,
      body,
      mode,
      optimistic_from_role,
      optimistic_client_visible,
    }: {
      dealId: string;
      body: string;
      mode: DealChatMode;
      optimistic_from_role?: DealChatRole;
      optimistic_client_visible?: boolean;
    }) =>
      apiCall<ChatSendResponse>(`/deals/${dealId}/chat`, {
        method: "POST",
        body: JSON.stringify({ body, mode }),
      }),
    onMutate: async (vars) => {
      if (vars.mode === "instruct" || vars.mode === "broker_suggestion") return null;
      const optimisticId = `local-${Date.now()}`;
      const optimistic: LoanChatMessage = {
        id: optimisticId,
        loan_id: null,
        body: vars.body,
        from_role: vars.optimistic_from_role ?? (vars.mode === "broker_question" ? "broker_internal" : "broker"),
        from_user_id: null,
        from_name: "You",
        client_visible: vars.optimistic_client_visible ?? vars.mode !== "broker_question",
        created_at: new Date().toISOString(),
        attachment: null,
      };
      qc.setQueriesData<LoanChatMessage[]>(
        { queryKey: ["dealAgentChat", vars.dealId] },
        (old) => (old ? [...old, optimistic] : [optimistic]),
      );
      return { optimisticId };
    },
    onSuccess: (res, vars, ctx) => {
      if (ctx?.optimisticId) {
        qc.setQueriesData<LoanChatMessage[]>(
          { queryKey: ["dealAgentChat", vars.dealId] },
          (old) => {
            if (!old) return old;
            const withoutOptimistic = old.filter((m) => m.id !== ctx.optimisticId);
            const next = res.message ? [...withoutOptimistic, res.message] : withoutOptimistic;
            if (res.ai_reply && !next.some((m) => m.id === res.ai_reply?.id)) next.push(res.ai_reply);
            return next;
          },
        );
      }
      qc.invalidateQueries({ queryKey: ["dealAgentChat", vars.dealId] });
    },
    onError: (_err, vars, ctx) => {
      if (!ctx?.optimisticId) return;
      qc.setQueriesData<LoanChatMessage[]>(
        { queryKey: ["dealAgentChat", vars.dealId] },
        (old) => old?.filter((m) => m.id !== ctx.optimisticId),
      );
    },
  });
}

export function useAttachAIModifyCorrection() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      messageId,
      correction,
    }: {
      loanId: string;
      messageId: string;
      correction: string;
    }) =>
      apiCall<AIModifyCorrection>(`/loans/${loanId}/chat/${messageId}/correction`, {
        method: "POST",
        body: JSON.stringify({ correction }),
      }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["dealChat", vars.loanId] }),
  });
}

export function useResumeAI() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId }: { loanId: string }) =>
      apiCall<void>(`/loans/${loanId}/ai/resume`, { method: "POST" }),
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] }),
  });
}

export function useLoanScenarios(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["loanScenarios", loanId, devUser],
    queryFn: () => apiCall<LoanScenario[]>(`/loans/${loanId}/scenarios`),
    enabled: !!loanId,
  });
}

export function useSaveScenario() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, ...body }: { loanId: string } & ScenarioCreate) =>
      apiCall<LoanScenario>(`/loans/${loanId}/scenarios`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanScenarios", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
    },
  });
}

export function useDeleteScenario() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, scenarioId }: { loanId: string; scenarioId: string }) =>
      apiCall<void>(`/loans/${loanId}/scenarios/${scenarioId}`, { method: "DELETE" }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanScenarios", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
    },
  });
}

export function useUpdateHudLine() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      lineId,
      ...patch
    }: {
      loanId: string;
      lineId: string;
      label?: string;
      amount?: number;
      category?: string;
      payee?: string | null;
      note?: string | null;
    }) =>
      apiCall<HudLine>(`/loans/${loanId}/hud/${lineId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["workspace", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["hudLines", vars.loanId] });
    },
  });
}

// Operator force-mark a document (or workflow condition) VERIFIED.
// Hits the new POST /documents/{id}/mark-verified — open to BROKER /
// LOAN_EXEC / SUPER_ADMIN. Used by the right-click "Mark complete"
// affordance on the Documents + Conditions tabs.
export function useMarkDocumentVerified() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, loanId }: { documentId: string; loanId: string }) =>
      apiCall<import("@/lib/types").Document>(
        `/documents/${documentId}/mark-verified`,
        { method: "POST" },
      ).then((doc) => ({ doc, loanId })),
    onSuccess: ({ loanId }) => {
      qc.invalidateQueries({ queryKey: ["documents", loanId] });
      qc.invalidateQueries({ queryKey: ["loanWorkflow", loanId] });
      qc.invalidateQueries({ queryKey: ["loan", loanId] });
    },
  });
}

// ── HUD list + create + delete (alembic 0042) ─────────────────────────

export function useHudLines(loanId: string | null | undefined) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["hudLines", loanId ?? ""],
    queryFn: () => apiCall<HudLine[]>(`/loans/${loanId}/hud`),
    enabled: !!loanId,
  });
}

export function useCreateHudLine(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      label: string;
      amount?: number;
      category?: string;
      code?: string;
      payee?: string | null;
      note?: string | null;
    }) =>
      apiCall<HudLine>(`/loans/${loanId}/hud`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hudLines", loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", loanId] });
    },
  });
}

export function useDeleteHudLine(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lineId: string) =>
      apiCall<void>(`/loans/${loanId}/hud/${lineId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hudLines", loanId] });
      qc.invalidateQueries({ queryKey: ["workspace", loanId] });
    },
  });
}

// ── HUD share links (alembic 0042) ─────────────────────────────────────

export function useHudShareLinks(loanId: string | null | undefined) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["hudShares", loanId ?? ""],
    queryFn: () => apiCall<HudShareLink[]>(`/loans/${loanId}/hud/shares`),
    enabled: !!loanId,
  });
}

export function useCreateHudShareLink(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      label?: string | null;
      invitee_email?: string | null;
      invitee_role?: string | null;
      expires_at?: string | null;
    }) =>
      apiCall<HudShareLink>(`/loans/${loanId}/hud/shares`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hudShares", loanId] }),
  });
}

export function useRevokeHudShareLink(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      apiCall<void>(`/loans/${loanId}/hud/shares/${shareId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hudShares", loanId] }),
  });
}

// ── AI Feedback ────────────────────────────────────────────────────────────

export function useFeedbackForOutput(
  outputType: FeedbackOutputType | null,
  outputId: string | null,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["aiFeedback", outputType, outputId, devUser],
    queryFn: () =>
      apiCall<AIFeedback[]>(
        `/ai-feedback?output_type=${outputType}&output_id=${outputId}`,
      ),
    enabled: !!outputType && !!outputId,
  });
}

export function useUpsertFeedback() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      output_type: FeedbackOutputType;
      output_id: string;
      loan_id?: string | null;
      rating: FeedbackRating;
      comment?: string | null;
    }) =>
      apiCall<AIFeedback>("/ai-feedback", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["aiFeedback", vars.output_type, vars.output_id] });
      if (vars.loan_id) qc.invalidateQueries({ queryKey: ["workspace", vars.loan_id] });
    },
  });
}

// ── FRED + Lender Spreads ──────────────────────────────────────────────────

// Treat 404 as "endpoint not deployed yet" — return [] silently instead of
// looping retries / spamming the console. Deploys can lag behind frontend
// pushes (the FRED router was added in a recent backend release).
function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

export function useFredSeries(days?: number) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  // Days is part of the queryKey so different ranges are cached independently
  // — switching the explorer between 7/14/30/60/90 doesn't refetch the
  // ranges that have already been seen.
  const requested = days != null ? Math.max(1, Math.min(days, 90)) : undefined;
  const path = requested ? `/fred/series?days=${requested}` : "/fred/series";
  return useQuery({
    queryKey: ["fredSeries", devUser, requested ?? "default"],
    queryFn: () => apiCall<FredSeriesSummary[]>(path),
    staleTime: 5 * 60 * 1000, // 5 min — cron updates daily
    // Don't retry on 404 (router not mounted) — wastes requests, fills the
    // console with errors, and the empty-state UI handles it cleanly.
    retry: (failureCount, error) => !isNotFound(error) && failureCount < 1,
  });
}

export function useFredSeriesDetail(seriesId: string | null, days = 30) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["fredSeries", seriesId, days, devUser],
    queryFn: () => apiCall<FredSeriesSummary>(`/fred/series/${seriesId}?days=${days}`),
    enabled: !!seriesId,
  });
}

export function useRefreshFred() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<FredRefreshResult>("/admin/fred/refresh", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fredSeries"] }),
  });
}

export function useLenderSpreads() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderSpreads", devUser],
    queryFn: () => apiCall<LenderSpread[]>("/lender-spreads"),
  });
}

export function useUpsertLenderSpread() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { series_id: string; spread_bps: number; notes?: string | null }) =>
      apiCall<LenderSpread>("/lender-spreads", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["lenderSpreads"] });
      qc.invalidateQueries({ queryKey: ["fredSeries"] });
    },
  });
}

// Manual minimal-loan creation — used by the Messages → New Thread flow when
// a client doesn't have a loan to link a thread to. The doc-collection
// workflow then runs via the existing per-loan-type checklist (Settings →
// Doc checklists) and the AI cadence settings.
export function useCreateLoan() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      client_id: string;
      address: string;
      type: LoanType;
      amount: number;
      property_type?: PropertyType;
      city?: string | null;
    }) =>
      apiCall<Loan>("/loans", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

// Loan-less what-if math — used by the standalone Simulator's "Free
// calculation" mode. Backend: POST /api/v1/loans/calc.
export function useFreeCalc() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: {
      type: LoanType;
      property_type?: PropertyType;
      loan_amount: number;
      base_rate: number;
      discount_points: number;
      term_months?: number | null;
      monthly_rent?: number | null;
      annual_taxes?: number;
      annual_insurance?: number;
      monthly_hoa?: number;
      purpose?: LoanPurpose | null;
      arv?: number | null;
      brv?: number | null;
      rehab_budget?: number | null;
      payoff?: number | null;
      ltv_tier_cap?: number | null;
    }) =>
      apiCall<RecalcResponse>("/loans/calc", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

// Property intelligence and shared analysis-run workflow. Backend:
// /property-intelligence/* and /analysis-runs/*.
export function useProviderSettings() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["property-intelligence", "provider-settings", devUser],
    queryFn: () => apiCall<ProviderSettingsRead>("/property-intelligence/provider-settings"),
    retry: aiQueryRetry,
  });
}

export function useUpdateProviderSettings() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ProviderSettingsUpdate) =>
      apiCall<ProviderSettingsRead>("/property-intelligence/provider-settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["property-intelligence", "provider-settings"] }),
  });
}

export function useAddressAutocomplete(input: string, sessionToken?: string | null, publicAccess = false) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const q = input.trim();
  return useQuery({
    queryKey: ["property-intelligence", "address-autocomplete", q, sessionToken ?? null, publicAccess, devUser],
    queryFn: () =>
      (publicAccess ? api : apiCall)<AddressSuggestion[]>(
        publicAccess ? "/public/address/autocomplete" : "/property-intelligence/address/autocomplete",
        {
        method: "POST",
        body: JSON.stringify({ input: q, session_token: sessionToken ?? null }),
        },
      ),
    enabled: q.length >= 2,
    staleTime: 5 * 60 * 1000,
    retry: aiQueryRetry,
  });
}

export function useResolveAddress(publicAccess = false) {
  const apiCall = useAuthedApi();
  return useMutation({
    // `typed` is what the person had typed when they picked the suggestion. A
    // lookup that only knows the street answers without their house number;
    // the server keeps the number (and a unit) from this.
    mutationFn: (payload: { place_id?: string | null; address?: string | null; session_token?: string | null; typed?: string | null }) =>
      (publicAccess ? api : apiCall)<AddressResolveResponse>(
        publicAccess ? "/public/address/resolve" : "/property-intelligence/address/resolve",
        {
        method: "POST",
        body: JSON.stringify(payload),
        },
      ),
  });
}

export function usePropertyIntelligenceLookup() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PropertyIntelligenceLookupRequest) =>
      apiCall<PropertyIntelligenceSnapshot>("/property-intelligence/lookup", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["property-intelligence"] }),
  });
}

export function useAnalysisRuns(filters?: {
  client_id?: string | null;
  loan_id?: string | null;
  product?: AnalysisProduct | null;
  tool_source?: AnalysisSource | null;
  updated_since?: string | null;
  limit?: number | null;
}) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = new URLSearchParams();
  if (filters?.client_id) qs.set("client_id", filters.client_id);
  if (filters?.loan_id) qs.set("loan_id", filters.loan_id);
  if (filters?.product) qs.set("product", filters.product);
  if (filters?.tool_source) qs.set("tool_source", filters.tool_source);
  if (filters?.updated_since) qs.set("updated_since", filters.updated_since);
  if (filters?.limit) qs.set("limit", String(filters.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return useQuery({
    queryKey: ["analysis-runs", filters ?? {}, devUser],
    queryFn: () => apiCall<AnalysisRun[]>(`/analysis-runs${suffix}`),
  });
}

export function useAnalysisRun(runId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["analysis-run", runId, devUser],
    queryFn: () => apiCall<AnalysisRun>(`/analysis-runs/${runId}`),
    enabled: !!runId,
  });
}

export function useCreateAnalysisRun() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AnalysisRunCreate) =>
      apiCall<AnalysisRun>("/analysis-runs", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: ["analysis-runs"] });
      qc.invalidateQueries({ queryKey: ["analysis-run", row.id] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useUpdateAnalysisRun() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AnalysisRunUpdate }) =>
      apiCall<AnalysisRun>(`/analysis-runs/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: ["analysis-runs"] });
      qc.invalidateQueries({ queryKey: ["analysis-run", row.id] });
    },
  });
}

export function useShareAnalysisRun() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) =>
      apiCall<ShareAnalysisResponse>(`/analysis-runs/${runId}/share-to-client`, {
        method: "POST",
      }),
    onSuccess: ({ analysis_run }) => {
      qc.invalidateQueries({ queryKey: ["analysis-runs"] });
      qc.invalidateQueries({ queryKey: ["analysis-run", analysis_run.id] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

export function useConvertAnalysisRunToPrequal() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ runId, payload }: { runId: string; payload: AnalysisRunPrequalRequest }) =>
      apiCall<AnalysisRunPrequalResponse>(`/analysis-runs/${runId}/prequal-request`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: ({ analysis_run }) => {
      qc.invalidateQueries({ queryKey: ["analysis-runs"] });
      qc.invalidateQueries({ queryKey: ["analysis-run", analysis_run.id] });
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

// Self-edit profile hooks for borrower (Profile → Investor Profile dialog).
// Backed by /clients/me on the backend (super-admins / brokers should use
// /clients/{id} + useUpdateClient instead).
export function useMyClient(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["my-client", devUser],
    queryFn: () => apiCall<Client>("/clients/me"),
    enabled,
    // 404 is expected for operator users with no client linkage — don't retry.
    retry: (failureCount, error) => !isNotFound(error) && failureCount < 1,
  });
}

export function useUpdateMyClient() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: {
      name?: string;
      phone?: string;
      address?: string;
      city?: string;
      properties?: string;
      experience?: string;
    }) =>
      apiCall<Client>("/clients/me", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-client"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

// Legal acceptance — backed by /legal/accept (server captures IP + UA).
// Used by useRecordPendingConsent (below) to flush a localStorage-pending
// signup acceptance into the audit table once the user's session resolves.
export function useAcceptLegal() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      terms_version: string;
      privacy_version: string;
      // Funding/AI/Communications Disclosure added with the v1.0 deploy
      // (2026-05-19). Optional so legacy pending blobs still POST cleanly.
      disclosure_version?: string;
    }) =>
      apiCall<{ id: string }>("/legal/accept", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    // auth-me is what lifts the AcknowledgmentGate — after the click, and
    // after useRecordPendingConsent's sign-up flush, without a second click.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["legalAcceptance"] });
      qc.invalidateQueries({ queryKey: ["acknowledgment"] });
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}

/** What the acknowledgment screen shows this login: versions in force, documents, latest row, the company's agreement. */
export function useAcknowledgment() {
  const apiCall = useAuthedApi();
  const { isSignedIn } = useConsoleAuth();
  return useQuery({
    queryKey: ["acknowledgment"],
    queryFn: () => apiCall<import("@/lib/types").AcknowledgmentRead>("/legal/acknowledgment"),
    enabled: isSignedIn === true,
    staleTime: 30_000,
  });
}

// Real contract templates (Platform Access, Referral Protection, and the 3
// client-facing types) — hard-gates Role.DEALER_PARTNER access in
// AppShell.tsx until BOTH the individual and their company have signed.
// See app/routers/contracts.py.
export type TableColumn = {
  key: string;
  label: string;
  input_type: string; // "text" | "date" | "checkbox" | "select"
  options: string[] | null;
};
export type ContractField = {
  name: string;
  label: string;
  field_type: string; // includes "disclosure_rows" for Schedule A's signer-submitted tables
  default: string;
  row_group: string | null;
  in_scope_for_initial_signing: boolean;
  table_columns: TableColumn[] | null;
};
export type ContractSection = {
  heading: string;
  paragraphs: string[];
  // Static reference tables (fee schedules, registries, Exhibit 1) --
  // when set, render an actual <table> instead of the paragraph loop.
  columns: string[] | null;
  rows: string[][] | null;
  // Only set on Schedule A's 3 disclosure sections -- names the
  // "disclosure_rows"-type field whose signer-submitted rows this section's
  // `rows` reflects (placeholder text when nothing has been submitted yet).
  disclosure_field: string | null;
};
export type ContractDocument = {
  title: string;
  party_facing_notice: string | null;
  preamble: string[];
  sections: ContractSection[];
};
export type ContractStatus = {
  required: boolean;
  owner_signing_required?: boolean;
  can_sign_as_owner?: boolean;
  signed_at: string | null;
  document_version: string;
  document: ContractDocument;
  fields: ContractField[];
  certificate_download_url: string | null;
};

export function useContractStatus(contractType: string) {
  const apiCall = useAuthedApi();
  const auth = useConsoleAuth();
  const devUser = useDevUser();
  const identity = currentUserIdentity(auth, devUser);
  return useQuery({
    queryKey: ["contract-status", contractType, identity],
    queryFn: ({ signal }) => apiCall<ContractStatus>(`/contracts/${contractType}/status`, { signal }),
    enabled: Boolean(identity),
    staleTime: 30 * 1000,
  });
}

export type ContractAgreementRead = {
  id: string;
  contract_type: string;
  contract_number: string;
  subject_type: string;
  subject_id: string;
  typed_name: string;
  esign_consent: boolean;
  signed_at: string | null;
  certificate_download_url: string | null;
  email_delivery_status: string | null;
};

export function useSignPlatformAccess() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      typed_name: string;
      esign_consent: boolean;
      signature_data_url: string;
      field_values?: Record<string, string>;
    }) =>
      apiCall<ContractAgreementRead>("/contracts/platform-access/sign", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contract-status"] });
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}

// Public, token-free preview — powers the agreement.qualifiedcommercial.com
// portal (unauthenticated, no Clerk session). Fetches the blank template +
// field schema directly via `api()`, not `useAuthedApi()`'s wrapper, since
// there's no signed-in user to attach a dev-user/auth header for.
export type ContractPreview = {
  document_version: string;
  document: ContractDocument;
  fields: ContractField[];
};

export function useContractPreview(contractType: string) {
  return useQuery({
    queryKey: ["contract-preview", contractType],
    queryFn: () => api<ContractPreview>(`/contracts/${contractType}/preview`),
    staleTime: 5 * 60 * 1000,
  });
}

// Public, token-free render-with-values — same shape as useContractPreview,
// but folds the signer's own typed field values into the document so the
// portal can show the actual filled agreement (review step) before signing.
export function useRenderContract() {
  return useMutation({
    mutationFn: ({ contractType, fieldValues }: { contractType: string; fieldValues: Record<string, unknown> }) =>
      api<ContractPreview>(`/contracts/${contractType}/render`, {
        method: "POST",
        body: JSON.stringify({ field_values: fieldValues }),
      }),
  });
}

// Public, token-free sign — creates the ReferralPartnerCompany (find-or-create
// by name) and the ContractAgreement in one call. No auth token, no dev-user
// header; this is reachable by anyone at the public portal.
export function useSignReferralProtection() {
  return useMutation({
    mutationFn: (body: {
      typed_name: string;
      esign_consent: boolean;
      signature_data_url: string;
      field_values?: Record<string, unknown>;
      signer_email?: string;
      company_name: string;
      company_entity_type?: string;
      company_state_of_formation?: string;
      company_principal_address?: string;
    }) =>
      api<ContractAgreementRead>("/contracts/referral-protection/sign", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

// Deal Registrations (Exhibit 1 of a signed Referral Protection Agreement) --
// admin-issued each time Qualified Commercial introduces a specific
// financing opportunity to a referral partner company, per Article 4. See
// app/routers/agreements.py.
export type DealRegistrationRead = {
  id: string;
  referral_partner_company_id: string;
  registration_number: string;
  introduced_at: string;
  client_borrower: string;
  financing_opportunity: string;
  introduced_capital_source: string;
  introduced_program: string | null;
  introduced_contact: string | null;
  method_of_introduction: string;
  method_other_description: string | null;
  documents_transmitted: string | null;
  coded_designation: string | null;
  capital_source_number: string | null;
  date_identity_disclosed: string | null;
  certificate_download_url: string | null;
  created_at: string;
};

export function useDealRegistrations(companyId: string | null | undefined) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["deal-registrations", companyId],
    queryFn: () => apiCall<DealRegistrationRead[]>(`/admin/agreements/deal-registrations?company_id=${companyId}`),
    enabled: !!companyId,
  });
}

export function useIssueDealRegistration() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      referral_partner_company_id: string;
      introduced_at: string;
      client_borrower: string;
      financing_opportunity: string;
      introduced_capital_source: string;
      introduced_program?: string;
      introduced_contact?: string;
      method_of_introduction: string;
      method_other_description?: string;
      documents_transmitted?: string;
      coded_designation?: string;
      capital_source_number?: string;
      date_identity_disclosed?: string;
    }) =>
      apiCall<DealRegistrationRead>("/admin/agreements/deal-registrations", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["deal-registrations", variables.referral_partner_company_id] });
    },
  });
}

// Operator-side view of a client's vault — drives the Vault section on
// the Client detail page. Joins Document → Loan → client_id server-side
// so we don't need the loans list first.
export function useDocumentsForClient(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["documents", "by-client", clientId, devUser],
    queryFn: () => apiCall<Document[]>(`/documents?client_id=${clientId}`),
    enabled: !!clientId,
  });
}

// ── Pre-qualification letter requests ──────────────────────────────────
// Backend: app/routers/prequal.py
//
//   useMyPrequalRequests        - borrower's own list across all loans
//   useLoanPrequalRequests(id)  - per-loan list (operator drill-down or
//                                 borrower viewing their own loan)
//   useSubmitPrequalRequest()   - borrower POST; spawns Loan stub if
//                                 no loan_id given
//   useAdminPrequalQueue()      - prequal queue (broker-scoped or firm-wide)
//   useApprovePrequalRequest()  - PUT approve; renders PDF
//   useRejectPrequalRequest()   - PUT reject; mandatory admin_notes

export function useMyPrequalRequests() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["prequal-requests", "me", devUser],
    queryFn: () => apiCall<PrequalRequest[]>("/me/prequal-requests"),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    staleTime: 30 * 1000,
  });
}

export function useLoanPrequalRequests(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["prequal-requests", "loan", loanId, devUser],
    queryFn: () =>
      apiCall<PrequalRequest[]>(`/loans/${loanId}/prequal-requests`),
    enabled: !!loanId,
    refetchOnWindowFocus: true,
    staleTime: 30 * 1000,
  });
}

export function useAdminPrequalQueue(statusFilter?: PrequalStatus) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = statusFilter ? `?status=${statusFilter}` : "";
  return useQuery({
    queryKey: ["prequal-requests", "admin", statusFilter ?? "all", devUser],
    queryFn: () => apiCall<PrequalRequest[]>(`/admin/prequal-requests${qs}`),
    refetchOnWindowFocus: true,
    staleTime: 15 * 1000,
  });
}

export function useSubmitPrequalRequest() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    // loanId is optional. Without it, backend spawns or attaches to a
    // Loan record at the same property.
    mutationFn: ({
      loanId,
      payload,
    }: {
      loanId?: string;
      payload: PrequalRequestCreate;
    }) => {
      const path = loanId
        ? `/loans/${loanId}/prequal-requests`
        : `/prequal-requests`;
      return apiCall<PrequalRequest>(path, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
      // Also invalidate /loans because we may have just spawned a Loan stub.
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

// Broker/funding-team manual prequalification creation. Backend dependency:
// POST /admin/prequal-requests must accept client_id (stamps the
// requester from the linked Client) and persist manual_credit_override
// so the approve / PDF path can compute LTV without a real CreditSummary.
export function useAdminCreateManualPrequal() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      client_id: string;
      target_property_address: string;
      purchase_price: number;
      requested_loan_amount: number;
      loan_type: PrequalRequestCreate["loan_type"];
      expected_closing_date: string | null;
      borrower_notes: string | null;
      borrower_entity: string | null;
      arv_estimate: number | null;
      sow_items: PrequalRequestCreate["sow_items"];
      manual_credit_override: {
        fico: number;
        property_count: number;
        has_year_of_ownership: boolean;
      };
    }) =>
      apiCall<PrequalRequest>("/admin/prequal-requests", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

export function useApprovePrequalRequest() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: PrequalRequestApprove;
    }) =>
      apiCall<PrequalRequest>(
        `/admin/prequal-requests/${requestId}/approve`,
        { method: "PUT", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
    },
  });
}

// Create an Updated Version of an approved prequal — same payload shape
// as approve, but the backend spawns a new linked row instead of mutating
// the source. Returns the new (v2/v3/...) request.
export function useRevisePrequalRequest() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: PrequalRequestApprove;
    }) =>
      apiCall<PrequalRequest>(
        `/admin/prequal-requests/${requestId}/revise`,
        { method: "POST", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
    },
  });
}

export function useRejectPrequalRequest() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: PrequalRequestReject;
    }) =>
      apiCall<PrequalRequest>(
        `/admin/prequal-requests/${requestId}/reject`,
        { method: "PUT", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
    },
  });
}

// Borrower (or super-admin acting on their behalf) reports the seller's
// outcome on an approved prequal. Accept spawns a Loan; decline closes.
export function useAcceptPrequalOffer() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: PrequalSellerOutcome;
    }) =>
      apiCall<PrequalRequest>(
        `/me/prequal-requests/${requestId}/accept-offer`,
        { method: "PUT", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
      // The new Loan lands in /pipeline & /loans; refresh those too.
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}

export function useDeclinePrequalOffer() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: PrequalSellerOutcome;
    }) =>
      apiCall<PrequalRequest>(
        `/me/prequal-requests/${requestId}/decline-offer`,
        { method: "PUT", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prequal-requests"] });
    },
  });
}

// ── Lender admin (Phase: lenders v2) ──────────────────────────────────────

export function useLenders(opts?: { product?: string | null; activeOnly?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const product = opts?.product ?? null;
  const activeOnly = !!opts?.activeOnly;
  return useQuery({
    queryKey: ["lenders", devUser, product, activeOnly],
    queryFn: () => {
      const params = new URLSearchParams();
      if (product) params.set("product", product);
      if (activeOnly) params.set("active_only", "true");
      const qs = params.toString();
      return apiCall<Lender[]>(`/lenders${qs ? `?${qs}` : ""}`);
    },
  });
}

export function useLender(lenderId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lender", lenderId, devUser],
    queryFn: () => apiCall<Lender>(`/lenders/${lenderId}`),
    enabled: !!lenderId,
  });
}

export function useCreateLender() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: LenderCreate) =>
      apiCall<Lender>("/lenders", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lenders", devUser] }),
  });
}

export function useUpdateLender() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lenderId, ...patch }: { lenderId: string } & LenderUpdate) =>
      apiCall<Lender>(`/lenders/${lenderId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lender", vars.lenderId, devUser] });
      qc.invalidateQueries({ queryKey: ["lenders", devUser] });
    },
  });
}

export function useDeleteLender() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lenderId, hard }: { lenderId: string; hard?: boolean }) =>
      apiCall<{ status: string; mode: string }>(
        `/lenders/${lenderId}${hard ? "?hard=true" : ""}`,
        { method: "DELETE" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lenders", devUser] }),
  });
}

// ── Closing-cost tiers (SUPER_ADMIN config; analyzer reads) ───────────

interface ClosingCostTierRow {
  id: string;
  from_amount: number | null;
  to_amount: number | null;
  percentage: number;
  percentage_no_construction: number;
  sort_order: number;
}

function toTier(r: ClosingCostTierRow): ClosingCostTier {
  return {
    id: r.id,
    fromAmount: r.from_amount,
    toAmount: r.to_amount,
    percentage: Number(r.percentage),
    percentageNoConstruction: Number(r.percentage_no_construction),
  };
}

export function useClosingCostTiers() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["closingCostTiers", devUser],
    queryFn: async (): Promise<ClosingCostTier[]> => {
      const rows = await apiCall<ClosingCostTierRow[]>(`/closing-costs`);
      return rows.map(toTier);
    },
    staleTime: 5 * 60 * 1000,
  });
}

// Bulk replace — backs the Excel-grid Save (single transaction).
export function useReplaceClosingCostTiers() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tiers: ClosingCostTier[]) =>
      apiCall<ClosingCostTierRow[]>(`/closing-costs`, {
        method: "PUT",
        body: JSON.stringify({
          tiers: tiers.map((tr, idx) => ({
            from_amount: tr.fromAmount,
            to_amount: tr.toAmount,
            percentage: tr.percentage,
            percentage_no_construction: tr.percentageNoConstruction,
            sort_order: idx,
          })),
        }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["closingCostTiers", devUser] }),
  });
}

export function useConnectLender() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, payload }: { loanId: string; payload: ConnectLenderRequest }) =>
      apiCall<ConnectLenderResponse>(`/loans/${loanId}/connect-lender`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["loanParticipants", vars.loanId] });
    },
  });
}

export function useDisconnectLender() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (loanId: string) =>
      apiCall<Loan>(`/loans/${loanId}/disconnect-lender`, { method: "POST" }),
    onSuccess: (_, loanId) => {
      qc.invalidateQueries({ queryKey: ["loan", loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["loanParticipants", loanId] });
    },
  });
}

export function useDraftLenderSend() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, payload }: { loanId: string; payload: LenderSendRequest }) =>
      apiCall<LenderSendResponse>(`/loans/${loanId}/lender/send`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["emailDrafts", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useLoanLenderPackages(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderPackages", loanId, devUser],
    queryFn: () => apiCall<LenderPackageRead[]>(`/loans/${loanId}/lender-packages`),
    enabled: !!loanId,
    staleTime: 0,
    retry: aiQueryRetry,
  });
}

export function useCreateLenderPackage() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, payload }: { loanId: string; payload: LenderPackageCreate }) =>
      apiCall<LenderPackageRead>(`/loans/${loanId}/lender-packages`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPackages", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["emailDrafts", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useRevokeLenderPackage() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      packageId,
      reason,
    }: {
      loanId: string;
      packageId: string;
      reason?: string | null;
    }) =>
      apiCall<LenderPackageRead>(`/loans/${loanId}/lender-packages/${packageId}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason: reason ?? null }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPackages", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useCreateManualLenderTerms() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, payload }: { loanId: string; payload: LenderTermManualCreate }) =>
      apiCall<LenderTermRead>(`/loans/${loanId}/lender-terms`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPackages", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useUpdateLenderTerms() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      termId,
      payload,
    }: {
      loanId: string;
      termId: string;
      payload: LenderTermUpdate;
    }) =>
      apiCall<LenderTermRead>(`/loans/${loanId}/lender-terms/${termId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPackages", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useSelectLenderTerms() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      termId,
      applyToLoan,
    }: {
      loanId: string;
      termId: string;
      applyToLoan: boolean;
    }) =>
      apiCall<LenderTermRead>(`/loans/${loanId}/lender-terms/${termId}/select`, {
        method: "POST",
        body: JSON.stringify({ apply_to_loan: applyToLoan }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPackages", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["loanParticipants", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
    },
  });
}

export function useLenderPortalPackages() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderPortalPackages", devUser],
    queryFn: () => apiCall<LenderPortalPackageListItem[]>("/lender/packages"),
    staleTime: 0,
    retry: aiQueryRetry,
  });
}

export function useLenderPortalPackage(packageId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderPortalPackage", packageId, devUser],
    queryFn: () => apiCall<LenderPackageRead>(`/lender/packages/${packageId}`),
    enabled: !!packageId,
    staleTime: 0,
    retry: aiQueryRetry,
  });
}

export function useLenderPackageDownload() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({
      packageId,
      documentId,
    }: {
      packageId: string;
      documentId: string;
    }) =>
      apiCall<LenderDownloadResponse>(
        `/lender/packages/${packageId}/documents/${documentId}/download`,
      ),
  });
}

export function useSubmitLenderPortalTerms() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ packageId, payload }: { packageId: string; payload: LenderTermFields }) =>
      apiCall<LenderTermRead>(`/lender/packages/${packageId}/terms`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderPortalPackage", vars.packageId, devUser] });
      qc.invalidateQueries({ queryKey: ["lenderPortalPackages", devUser] });
    },
  });
}

export function useMarkLenderNoQuote() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (packageId: string) =>
      apiCall<LenderPackageRead>(`/lender/packages/${packageId}/no-quote`, {
        method: "POST",
      }),
    onSuccess: (_, packageId) => {
      qc.invalidateQueries({ queryKey: ["lenderPortalPackage", packageId, devUser] });
      qc.invalidateQueries({ queryKey: ["lenderPortalPackages", devUser] });
    },
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Connect-Lender diagnostics, per-lender drilldown, and lender thread
// ────────────────────────────────────────────────────────────────────────────

export function useConnectLenderHealth(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["connectLenderHealth", devUser],
    queryFn: () => apiCall<ConnectLenderHealth>("/admin/connect-lender/health"),
    enabled,
    staleTime: 30 * 1000,
    retry: aiQueryRetry,
  });
}

export function useLenderLoans(lenderId: string | null) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderLoans", lenderId, devUser],
    queryFn: () => apiCall<LenderLoansResponse>(`/lenders/${lenderId}/loans`),
    enabled: !!lenderId,
    staleTime: 30 * 1000,
    retry: aiQueryRetry,
  });
}

export function useLenderThread(loanId: string | null) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderThread", loanId, devUser],
    queryFn: () => apiCall<LenderThreadResponse>(`/loans/${loanId}/lender-thread`),
    enabled: !!loanId,
    // Round-2: drop staleTime so the timeline always reflects the
    // latest DB state. User explicitly reported they couldn't see
    // messages they had just sent — staleTime=10s was masking
    // freshly-committed rows.
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useLenderThreadSummary(loanId: string | null) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderThreadSummary", loanId, devUser],
    queryFn: () => apiCall<LenderThreadSummary>(`/loans/${loanId}/lender-thread/summary`),
    enabled: !!loanId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useLenderThreadReply() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      loanId,
      payload,
    }: {
      loanId: string;
      payload: LenderThreadReplyRequest;
    }) =>
      apiCall<LenderThreadReplyResponse>(`/loans/${loanId}/lender-thread/reply`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      // Round-2: force a refetch (not just invalidate) so the new row
      // appears immediately rather than on next focus.
      qc.refetchQueries({ queryKey: ["lenderThread", vars.loanId, devUser] });
      qc.refetchQueries({ queryKey: ["lenderThreadSummary", vars.loanId, devUser] });
      qc.invalidateQueries({ queryKey: ["emailDrafts", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loanId] });
      qc.invalidateQueries({ queryKey: ["loan", vars.loanId, devUser] });
    },
  });
}

export function useLenderThreadEntryAudit(
  loanId: string | null,
  entryId: string | null,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lenderThreadEntryAudit", loanId, entryId, devUser],
    queryFn: () =>
      apiCall<LenderThreadEntryAudit>(
        `/loans/${loanId}/lender-thread/entry/${entryId}/audit`,
      ),
    enabled: !!(loanId && entryId),
    staleTime: 0,
    retry: aiQueryRetry,
  });
}

export function useLenderThreadPreview() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({
      loanId,
      payload,
    }: {
      loanId: string;
      payload: LenderThreadPreviewRequest;
    }) =>
      apiCall<LenderThreadPreviewResponse>(`/loans/${loanId}/lender-thread/preview`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  });
}

export function useGmailTest() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<GmailTestResult>("/admin/gmail/test", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["connectLenderHealth"] });
    },
  });
}

// ────────────────────────────────────────────────────────────────────
// Lender-thread attachments (round 4)
// ────────────────────────────────────────────────────────────────────

/** Initialize an outbound attachment upload — returns presigned PUT URL. */
export function useLenderAttachmentInit() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({
      loanId,
      payload,
    }: {
      loanId: string;
      payload: LenderAttachmentInitRequest;
    }) =>
      apiCall<LenderAttachmentInitResponse>(
        `/loans/${loanId}/lender-thread/attachment/upload-init`,
        { method: "POST", body: JSON.stringify(payload) },
      ),
  });
}

/** Mark a staged attachment as upload-complete. */
export function useLenderAttachmentComplete() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({
      loanId,
      attachmentId,
    }: {
      loanId: string;
      attachmentId: string;
    }) =>
      apiCall<LenderAttachmentRef>(
        `/loans/${loanId}/lender-thread/attachment/upload-complete?attachment_id=${encodeURIComponent(attachmentId)}`,
        { method: "POST" },
      ),
  });
}

/** Stage an existing loan Document as a reply attachment. */
export function useLenderAttachmentFromDoc() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({
      loanId,
      documentId,
    }: {
      loanId: string;
      documentId: string;
    }) =>
      apiCall<LenderAttachmentRef>(
        `/loans/${loanId}/lender-thread/attachment/from-doc`,
        {
          method: "POST",
          body: JSON.stringify({ document_id: documentId }),
        },
      ),
  });
}

/** Build the helper that uploads a single browser File to S3 via the
 * two-phase init → S3 PUT → complete flow. Returns the attachment ref
 * the composer can include in its reply payload. */
export function useUploadLenderAttachment(loanId: string) {
  const init = useLenderAttachmentInit();
  const complete = useLenderAttachmentComplete();
  return async function upload(file: File): Promise<LenderAttachmentRef> {
    await assertPdfUploadUnlocked(file);
    const res = await init.mutateAsync({
      loanId,
      payload: {
        filename: file.name,
        mime_type: file.type || "application/octet-stream",
        size_bytes: file.size,
      },
    });
    if (!res.upload_url) {
      throw new Error("S3 not configured on the backend.");
    }
    const put = await fetch(res.upload_url, {
      method: "PUT",
      headers: {
        "Content-Type": res.mime_type,
        "x-amz-server-side-encryption": "AES256",
      },
      body: file,
    });
    if (!put.ok) {
      throw new Error(`S3 upload failed: HTTP ${put.status}`);
    }
    return await complete.mutateAsync({
      loanId,
      attachmentId: res.attachment_id,
    });
  };
}

export function useInjectLenderEmail() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: InjectLenderEmailRequest) =>
      apiCall<InjectLenderEmailResponse>("/admin/dev/inject-lender-email", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["lenderThread", vars.loan_id, devUser] });
      qc.invalidateQueries({ queryKey: ["lenderThreadSummary", vars.loan_id, devUser] });
      qc.invalidateQueries({ queryKey: ["activities", vars.loan_id] });
      qc.invalidateQueries({ queryKey: ["loan", vars.loan_id, devUser] });
    },
  });
}

// ────────────────────────────────────────────────────────────────────────────
// Agent Funding Command Center — Client / Engagement / Reassignment hooks
//
// The earlier separate Lead + Deal entities were folded back into Client (with
// a `stage` column) per real-estate domain rules: a Lead is just a Client at
// stage = "lead", and a Deal emerges from Pipeline status transitions rather
// than being manually created. The hooks below cover only the surfaces the
// Agent UI actually needs:
//   - GET    /clients/{id}/engagement       → EngagementSignal[]
//   - PATCH  /clients/{id}/agent            → Super Admin reassignment (audit logged)
//   - PATCH  /clients/{id}/stage            → advance stage in the early funnel
//   - POST   /clients/{id}/start-funding    → "Start Funding" — promotes to
//                                              ready_for_lending, marks prequal
//                                              approved, creates Loan, notifies
//                                              Funding Team
// ────────────────────────────────────────────────────────────────────────────

import type { ClientStage } from "@/lib/types";

// The backend GET /clients/{id}/engagement returns Activity rows shaped
// {id, kind, summary, actor_label, created_at, payload} (EngagementSignalRead) —
// NOT the older signal_type/occurred_at shape. The legacy fields are kept optional
// so any straggler consumer still compiles, but new code should read kind/summary/
// created_at. (Previously mis-typed as EngagementSignal[], which crashed the client
// page the moment the endpoint started returning real rows.)
export type EngagementRow = {
  id: string;
  kind?: string;
  summary?: string;
  actor_label?: string | null;
  created_at?: string;
  payload?: Record<string, unknown> | null;
  // legacy/optional — not returned by the current backend:
  signal_type?: string;
  occurred_at?: string;
};

export function useEngagement(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["engagement", clientId, devUser],
    queryFn: () =>
      apiCall<EngagementRow[]>(`/clients/${clientId}/engagement`).catch(() => [] as EngagementRow[]),
    enabled: !!clientId,
    retry: false,
  });
}

// ─── Agent reassignment (Super Admin only) ─────────────────────────────────
// PATCH /clients/{id}/agent — Body: { to_agent_id: string, reason?: string }
//
// Backend writes an AgentReassignmentAudit row, updates
// Client.current_agent_id (originating_agent_id stays put), and reassigns
// Loan.broker_id on the client's active loans so open AITasks follow the
// new agent (AITask has no agent column of its own — ownership is
// transitive via loan_id -> Loan.broker_id).

export function useReassignAgent() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      clientId,
      toAgentId,
      reason,
    }: {
      clientId: string;
      toAgentId: string;
      reason?: string;
    }) =>
      apiCall<Client>(`/clients/${clientId}/agent`, {
        method: "PATCH",
        body: JSON.stringify({ to_agent_id: toAgentId, reason }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", vars.clientId] });
    },
  });
}

// ─── Client stage transitions ──────────────────────────────────────────────
// Two related mutations, both pointed at existing endpoints (there is no
// dedicated /stage or /start-funding route — this repoints to the generic
// client PATCH and the real handoff endpoint that already implement these
// side effects):
//   - useUpdateClientStage   PATCH /clients/{id}   { stage }  — advances
//                            through lead → contacted → verified (or "lost").
//                            Backend auto-stamps contacted_at on first
//                            CONTACTED transition.
//   - useStartFunding        POST  /clients/{id}/request-prequalification —
//                            builds the PrequalRequest + AITask + handoff
//                            packet + lending AI thread in one atomic,
//                            idempotent call.

export function useUpdateClientStage() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, stage }: { clientId: string; stage: ClientStage }) =>
      apiCall<Client>(`/clients/${clientId}`, {
        method: "PATCH",
        body: JSON.stringify({ stage }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", vars.clientId] });
    },
  });
}

export function useStartFunding() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (clientId: string) =>
      apiCall<PrequalHandoffResponse>(`/clients/${clientId}/request-prequalification`, { method: "POST" }),
    onSuccess: (_, clientId) => {
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}


// ── AI Plan / Playbooks / Preview hooks (Phase 2/3/6/7) ─────────────

export interface ClientAIPlanItem {
  requirement_key: string;
  label: string;
  category: string;
  required_level: string;
  blocks_stage: string | null;
  visibility: string[];
  can_agent_override: boolean;
  can_underwriter_waive: boolean;
  verification_required: boolean;
  expiration_days: number | null;
  ai_request_message_template: string | null;
  display_order: number;
  status: string;
  source: string;
  evidence_id: string | null;
  playbook_id: string;
  playbook_version: number;
  playbook_name: string;
}

export interface ClientAIPlanRead {
  client_id: string;
  loan_id: string | null;
  current_phase: string;
  custom_instructions: string | null;
  required_items: ClientAIPlanItem[];
  waived_items: ClientAIPlanItem[];
  ai_suggested_items: ClientAIPlanItem[];
  next_best_question: string | null;
  next_best_action: { kind: string; requirement_key?: string; label?: string; category?: string } | null;
  readiness_score: number | null;
  active_playbook_versions: { playbook_id: string; version: number }[];
  computed_at: string;
}

// GET /clients/{id}/ai-plan — resolved active plan + auto-rebuild
export function useClientAIPlan(clientId: string | null | undefined, loanId?: string | null) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientAIPlan", clientId, loanId ?? null],
    queryFn: () =>
      apiCall<ClientAIPlanRead>(
        `/clients/${clientId}/ai-plan${loanId ? `?loan_id=${loanId}` : ""}`,
      ),
    enabled: !!clientId,
    retry: aiQueryRetry,
  });
}

// PATCH /clients/{id}/ai-plan — apply per-client overrides
export function usePatchClientAIPlan() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, loanId, ...body }: {
      clientId: string;
      loanId?: string | null;
      custom_instructions?: string | null;
      waive_keys?: string[];
      unwaive_keys?: string[];
      rebuild?: boolean;
    }) =>
      apiCall<ClientAIPlanRead>(
        `/clients/${clientId}/ai-plan${loanId ? `?loan_id=${loanId}` : ""}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["clientAIPlan", vars.clientId] });
      qc.invalidateQueries({ queryKey: ["client", vars.clientId] });
    },
  });
}

// AI Preview endpoints (no persistence)
export function usePreviewAIPlan() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: {
      client_id: string;
      loan_id?: string | null;
      waive_keys?: string[];
      custom_instructions?: string;
    }) =>
      apiCall<ClientAIPlanRead>(`/ai-preview/plan`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export function usePreviewHandoffPacket() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (clientId: string) =>
      apiCall<{
        handoff_summary: string | null;
        realtor_summary: Record<string, unknown> | null;
        extracted_facts: { field: string; value: unknown; source: string; confidence: number; visibility: string }[];
        missing_lending_items: string[] | null;
        first_lending_question: string | null;
        recommended_lending_path: Record<string, unknown> | null;
      }>(`/ai-preview/handoff`, {
        method: "POST",
        body: JSON.stringify({ client_id: clientId }),
      }),
  });
}

export interface CadencePreviewItem {
  rule_id: string;
  trigger_event: string;
  action_type: string;
  approval_required: boolean;
  visibility: string;
  client_id: string;
  client_name: string;
  requirement_key: string | null;
  message_preview: string | null;
  fires_now: boolean;
}

export function usePreviewCadence() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: { client_id?: string | null }) =>
      apiCall<CadencePreviewItem[]>(`/ai-preview/cadence`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

// Agent playbook overlay
export interface PlaybookRequirement {
  id: string;
  requirement_key: string;
  label: string;
  // Widened to the 12-value closed taxonomy in alembic 0038 (the old
  // narrow set fact/document/appointment/agreement/task is remapped
  // by the migration). Treat as opaque string in the type; render with
  // DS_CATEGORY_META from lib/types for display.
  category: string;
  required_level: "required" | "recommended" | "optional";
  applies_when: Record<string, unknown> | null;
  blocks_stage: string | null;
  visibility: string[];
  can_agent_override: boolean;
  can_underwriter_waive: boolean;
  verification_required: boolean;
  expiration_days: number | null;
  ai_request_message_template: string | null;
  display_order: number;
  // AI Deal Secretary fields (alembic 0038). Optional on the wire so
  // older Settings responses still type-check.
  default_owner_type?: string;
  default_channels?: string[];
  default_cadence_hours?: number;
  link_url?: string | null;
  link_label?: string | null;
  link_kind?: string | null;
  objective_text?: string;
  completion_criteria?: string;
  completion_mode?: string;
  wrong_upload_response_template?: string | null;
  // Timeline + grouping (alembic 0040)
  depends_on?: string[];
  parent_key?: string | null;
  inferred_depends_on?: string[];
  deps_confirmed?: boolean;
}

export interface AgentPlaybook {
  playbook_type: string;
  platform_id: string | null;
  platform_version: number | null;
  agent_id: string | null;
  agent_version: number | null;
  rules: Record<string, unknown>;
  platform_requirements: PlaybookRequirement[];
  agent_requirements: PlaybookRequirement[];
}

export function useAgentPlaybook(playbookType: "buyer" | "seller" | "cadence") {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["agentPlaybook", playbookType],
    queryFn: () => apiCall<AgentPlaybook>(`/me/ai-playbook/${playbookType}`),
    retry: aiQueryRetry,
  });
}

export function useUpsertAgentRequirement(playbookType: "buyer" | "seller") {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<PlaybookRequirement> & { requirement_key: string; label: string; category: string; required_level: string }) =>
      apiCall<PlaybookRequirement>(`/me/ai-playbook/${playbookType}/requirements`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentPlaybook", playbookType] });
    },
  });
}

export function useDeleteAgentRequirement(playbookType: "buyer" | "seller") {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (requirementId: string) =>
      apiCall<{ ok: boolean }>(`/me/ai-playbook/${playbookType}/requirements/${requirementId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentPlaybook", playbookType] });
    },
  });
}

export function usePatchAgentPlaybookRules(playbookType: "buyer" | "seller" | "cadence") {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rules: Record<string, unknown>) =>
      apiCall<AgentPlaybook>(`/me/ai-playbook/${playbookType}/rules`, {
        method: "PATCH",
        body: JSON.stringify({ rules }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentPlaybook", playbookType] });
    },
  });
}

// Agent cadence rules
export interface AgentCadenceRule {
  id: string;
  trigger_event: string;
  applies_to_requirement_key: string | null;
  condition: Record<string, unknown> | null;
  wait_hours: number;
  action_type: string;
  approval_required: boolean;
  message_template: string | null;
  visibility: string;
  is_active: boolean;
  requires_ai_owner?: boolean;
}

export function useAgentCadenceRules() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["agentCadenceRules"],
    queryFn: () => apiCall<AgentCadenceRule[]>(`/me/ai-playbook/cadence/rules`),
    retry: aiQueryRetry,
  });
}

export function useUpsertAgentCadenceRule() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AgentCadenceRule> & { trigger_event: string; action_type: string }) =>
      apiCall<AgentCadenceRule>(`/me/ai-playbook/cadence/rules`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentCadenceRules"] });
    },
  });
}

export function useDeleteAgentCadenceRule() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) =>
      apiCall<{ ok: boolean }>(`/me/ai-playbook/cadence/rules/${ruleId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentCadenceRules"] });
    },
  });
}

// ── Agent AI Knowledge (PDF / FAQ) ─────────────────────────────────
//
// Backs the "Knowledge & Voice" section of /agent-settings/ai. Two-step
// upload — backend mints a presigned PUT URL, frontend does the PUT to
// S3 directly, then upload-complete kicks off parsing.

export interface AgentKnowledgeDocument {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  status: "uploading" | "parsing" | "ready" | "failed";
  error: string | null;
  created_at: string | null;
}

interface KnowledgeUploadInitResponse {
  document: AgentKnowledgeDocument;
  upload_url: string | null;
  s3_key: string;
}

export function useAgentKnowledge() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["agentKnowledge"],
    queryFn: () => apiCall<AgentKnowledgeDocument[]>(`/me/ai-knowledge`),
    retry: aiQueryRetry,
  });
}

export function useUploadAgentKnowledge() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<AgentKnowledgeDocument> => {
      await assertPdfUploadUnlocked(file);
      const content_type = file.type || "application/pdf";
      const init = await apiCall<KnowledgeUploadInitResponse>(
        `/me/ai-knowledge/upload-init`,
        {
          method: "POST",
          body: JSON.stringify({
            filename: file.name,
            content_type,
            size_bytes: file.size,
          }),
        },
      );
      if (init.upload_url) {
        // Direct PUT to S3 — outside our authed wrapper so the Clerk
        // bearer token doesn't get forwarded to AWS.
        const putRes = await fetch(init.upload_url, {
          method: "PUT",
          headers: {
            "Content-Type": content_type,
            "x-amz-server-side-encryption": "AES256",
          },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error(`S3 upload failed (HTTP ${putRes.status})`);
        }
      }
      const done = await apiCall<AgentKnowledgeDocument>(
        `/me/ai-knowledge/upload-complete`,
        {
          method: "POST",
          body: JSON.stringify({ document_id: init.document.id }),
        },
      );
      return done;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentKnowledge"] });
    },
  });
}

export function useAddPastedKnowledge() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ filename, text }: { filename: string; text: string }) =>
      apiCall<AgentKnowledgeDocument>(`/me/ai-knowledge/paste`, {
        method: "POST",
        body: JSON.stringify({ filename, text }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentKnowledge"] });
    },
  });
}

export function useDeleteAgentKnowledge() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) =>
      apiCall<{ ok: boolean }>(`/me/ai-knowledge/${docId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agentKnowledge"] });
    },
  });
}

// ── Lending admin (Phase 3) ────────────────────────────────────────

export interface LendingPlaybook {
  id: string;
  owner_type: string;
  owner_id: string | null;
  playbook_type: string;
  product_key: string | null;
  name: string;
  description: string | null;
  rules: Record<string, unknown>;
  version: number;
  status: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export function useLendingPlaybooks(playbookType?: string) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lendingPlaybooks", playbookType ?? null],
    queryFn: () =>
      apiCall<LendingPlaybook[]>(
        `/lending-admin/playbooks${playbookType ? `?playbook_type=${playbookType}` : ""}`,
      ),
    retry: aiQueryRetry,
  });
}

export function useCreateLendingPlaybook() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<LendingPlaybook>) =>
      apiCall<LendingPlaybook>(`/lending-admin/playbooks`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybooks"] }),
  });
}

export function useUpdateLendingPlaybook() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; description?: string; rules?: Record<string, unknown>; fork?: boolean }) =>
      apiCall<LendingPlaybook>(`/lending-admin/playbooks/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybooks"] }),
  });
}

export function usePublishLendingPlaybook() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (playbookId: string) =>
      apiCall<LendingPlaybook>(`/lending-admin/playbooks/${playbookId}/publish`, {
        method: "POST",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybooks"] }),
  });
}

export function useDuplicatePlatformPlaybook() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ platformPlaybookId, name }: { platformPlaybookId: string; name?: string }) =>
      apiCall<LendingPlaybook>(
        `/lending-admin/playbooks/duplicate-from-platform/${platformPlaybookId}${name ? `?name=${encodeURIComponent(name)}` : ""}`,
        { method: "POST" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybooks"] }),
  });
}

export function useLendingPlaybookRequirements(playbookId: string | null | undefined) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["lendingPlaybookReqs", playbookId],
    queryFn: () => apiCall<PlaybookRequirement[]>(`/lending-admin/playbooks/${playbookId}/requirements`),
    enabled: !!playbookId,
    retry: aiQueryRetry,
  });
}

export function useUpsertLendingRequirement(playbookId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<PlaybookRequirement> & { requirement_key: string; label: string; category: string; required_level: string }) =>
      apiCall<PlaybookRequirement>(`/lending-admin/playbooks/${playbookId}/requirements`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybookReqs", playbookId] }),
  });
}

export function useDeleteLendingRequirement(playbookId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (requirementId: string) =>
      apiCall<{ ok: boolean }>(
        `/lending-admin/playbooks/${playbookId}/requirements/${requirementId}`,
        { method: "DELETE" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybookReqs", playbookId] }),
  });
}

// AI Deal Secretary — Phase B: Claude-driven dependency inference
// against a whole playbook. Operator clicks "Run AI inference" → backend
// asks Claude to suggest depends_on + parent_key per row, writes those
// into inferred_depends_on / parent_key + flips deps_confirmed=false.
// Operator then accepts/rejects per row via useConfirmInferredDeps.
export interface InferredDepsRow {
  requirement_key: string;
  suggested_depends_on: string[];
  suggested_parent_key: string | null;
  rationale: string | null;
}
export interface InferDepsResponse {
  playbook_id: string;
  inferred: InferredDepsRow[];
  applied_to_db: boolean;
}

export function useInferPlaybookDeps(playbookId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<InferDepsResponse>(
        `/lending-admin/playbooks/${playbookId}/infer-deps`,
        { method: "POST" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybookReqs", playbookId] }),
  });
}

export function useConfirmInferredDeps(playbookId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { requirement_key: string; accept_depends_on?: boolean; accept_parent_key?: boolean }) =>
      apiCall<{ ok: boolean }>(
        `/lending-admin/playbooks/${playbookId}/confirm-inferred`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lendingPlaybookReqs", playbookId] }),
  });
}

// Funding cadence rules
export function useFundingCadenceRules() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["fundingCadenceRules"],
    queryFn: () => apiCall<AgentCadenceRule[]>(`/lending-admin/cadence-rules`),
    retry: aiQueryRetry,
  });
}

export function useUpsertFundingCadenceRule() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AgentCadenceRule> & { trigger_event: string; action_type: string }) =>
      apiCall<AgentCadenceRule>(`/lending-admin/cadence-rules`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fundingCadenceRules"] }),
  });
}

export function useDeleteFundingCadenceRule() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) =>
      apiCall<{ ok: boolean }>(`/lending-admin/cadence-rules/${ruleId}`, {
        method: "DELETE",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fundingCadenceRules"] }),
  });
}

// Verification / Escalation / Communication / Follow-up rules — JSONB blobs.
// Backend route names use kebab-case ("/follow-up-rules"); we translate
// the underscore kind to the hyphenated URL segment here so callers can
// pass a type-safe Literal.
type FundingMetaKind = "verification" | "escalation" | "communication" | "follow_up";
const _kindToSlug = (k: FundingMetaKind) => k.replace(/_/g, "-");

export function useFundingMetaRules(kind: FundingMetaKind) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["fundingMetaRules", kind],
    queryFn: () => apiCall<{ playbook_id: string; rules: Record<string, unknown> }>(`/lending-admin/${_kindToSlug(kind)}-rules`),
    retry: aiQueryRetry,
  });
}

export function usePatchFundingMetaRules(kind: FundingMetaKind) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rules: Record<string, unknown>) =>
      apiCall<{ playbook_id: string; rules: Record<string, unknown> }>(`/lending-admin/${_kindToSlug(kind)}-rules`, {
        method: "PATCH",
        body: JSON.stringify({ rules }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fundingMetaRules", kind] }),
  });
}

// Audit feed
export interface AuditEvent {
  id: string;
  event_type: string;
  actor_type: string;
  actor_id: string | null;
  client_id: string | null;
  loan_id: string | null;
  playbook_id: string | null;
  requirement_key: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export function useAuditEvents(filter: {
  client_id?: string;
  loan_id?: string;
  playbook_id?: string;
  event_type?: string;
  limit?: number;
} = {}) {
  const apiCall = useAuthedApi();
  const qs = new URLSearchParams();
  Object.entries(filter).forEach(([k, v]) => v !== undefined && v !== null && qs.append(k, String(v)));
  return useQuery({
    queryKey: ["auditEvents", filter],
    queryFn: () => apiCall<AuditEvent[]>(`/lending-admin/audit?${qs.toString()}`),
    retry: aiQueryRetry,
  });
}


// ── Client Properties (alembic 0034) ────────────────────────────────

export interface ClientProperty {
  id: string;
  client_id: string;
  side: "buyer_target" | "seller_listing";
  status: "active" | "offered" | "under_contract" | "listed" | "sold" | "dropped" | "archived";
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  property_type: string | null;
  target_price: string | null;  // Decimal serialized as string
  list_price: string | null;
  sold_price: string | null;
  bedrooms: number | null;
  bathrooms: string | null;
  sqft: number | null;
  units: number | null;
  notes: string | null;
  linked_loan_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientPropertyInput {
  side: "buyer_target" | "seller_listing";
  status?: ClientProperty["status"];
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  property_type?: string | null;
  target_price?: number | null;
  list_price?: number | null;
  sold_price?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  sqft?: number | null;
  units?: number | null;
  notes?: string | null;
  linked_loan_id?: string | null;
}

export function useClientProperties(clientId: string | null | undefined) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientProperties", clientId],
    queryFn: () => apiCall<ClientProperty[]>(`/clients/${clientId}/properties`),
    enabled: !!clientId,
    retry: aiQueryRetry,
  });
}

export function useCreateClientProperty(clientId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ClientPropertyInput) =>
      apiCall<ClientProperty>(`/clients/${clientId}/properties`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clientProperties", clientId] }),
  });
}

export function useUpdateClientProperty(clientId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ propertyId, ...body }: { propertyId: string } & Partial<ClientPropertyInput>) =>
      apiCall<ClientProperty>(`/clients/${clientId}/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clientProperties", clientId] }),
  });
}

export function useDeleteClientProperty(clientId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (propertyId: string) =>
      apiCall<void>(`/clients/${clientId}/properties/${propertyId}`, {
        method: "DELETE",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clientProperties", clientId] }),
  });
}


// Free-form agent note — appends a known_fact with source=agent.
export function useAddAgentNote(clientId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ text, field }: { text: string; field?: string }) =>
      apiCall<{ ok: boolean }>(`/clients/${clientId}/notes`, {
        method: "POST",
        body: JSON.stringify({ text, field }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client", clientId] });
    },
  });
}


// Log a call / SMS / meeting / note against a client.
export function useLogClientEngagement(clientId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, summary, payload }: { kind: string; summary: string; payload?: Record<string, unknown> }) =>
      apiCall<unknown>(`/clients/${clientId}/engagement`, {
        method: "POST",
        body: JSON.stringify({ kind, summary, payload }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["engagement", clientId] });
    },
  });
}


// ────────────────────────────────────────────────────────────────────
// AI Deal Secretary (Phase 1) — workbench picker, wizard step 4,
// pipeline summary. Mirrors /api/v1 deal-secretary endpoints.
// ────────────────────────────────────────────────────────────────────

import type {
  DSAssignRequest,
  DSAssignmentUpdateRequest,
  DSBootstrapResponse,
  DSDealSecretaryView,
  DSFileSettings,
  DSFileSettingsUpdate,
  DSTaskRow,
  DSWizardIntentRequest,
  DSWizardIntentResponse,
} from "@/lib/types";

export function useDealSecretary(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["deal-secretary", loanId ?? "", devUser],
    queryFn: () => apiCall<DSDealSecretaryView>(`/loans/${loanId}/deal-secretary`),
    enabled: !!loanId,
    retry: aiQueryRetry,
  });
}

export function useAssignToAI(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DSAssignRequest) =>
      apiCall<DSTaskRow>(`/loans/${loanId}/deal-secretary/assign`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
    },
  });
}

export function useUnassignFromAI(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (requirement_key: string) =>
      apiCall<DSTaskRow>(`/loans/${loanId}/deal-secretary/unassign`, {
        method: "POST",
        body: JSON.stringify({ requirement_key }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
    },
  });
}

export function useUpdateAssignment(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ assignment_id, ...body }: DSAssignmentUpdateRequest & { assignment_id: string }) =>
      apiCall<DSTaskRow>(
        `/loans/${loanId}/deal-secretary/assignments/${assignment_id}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
    },
  });
}

export function useUpdateFileSettings(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DSFileSettingsUpdate) =>
      apiCall<DSFileSettings>(`/loans/${loanId}/deal-secretary/file-settings`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
    },
  });
}

// AI clarifying questions — the 3rd mode in the Loan Chat container.
// Phase A returns []; Phase B has Claude populate when the AI needs
// context before contacting the borrower.
export interface DSAIQuestion {
  id: string;
  requirement_key: string | null;
  question: string;
  context: string | null;
  created_at: string;
  answered_at: string | null;
  answer: string | null;
}
export function useAIQuestions(loanId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["ai-questions", loanId ?? "", devUser],
    queryFn: () => apiCall<DSAIQuestion[]>(`/loans/${loanId}/deal-secretary/ai-questions`),
    enabled: !!loanId,
    retry: aiQueryRetry,
  });
}
export function useAnswerAIQuestion(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ question_id, answer }: { question_id: string; answer: string }) =>
      apiCall<{ ok: boolean }>(
        `/loans/${loanId}/deal-secretary/ai-questions/${question_id}/answer`,
        { method: "POST", body: JSON.stringify({ answer }) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-questions", loanId] });
    },
  });
}

// Create an ad-hoc task on a loan — NOT tied to a playbook. Useful for
// one-off workflow items the agent/operator adds mid-deal ("follow up
// about tenant leaving on the 1st", "confirm construction finish").
// Lands as a real CRS row with source='client_custom' so it shows on
// the timeline alongside playbook tasks.
export interface DSCustomTaskCreate {
  label: string;
  owner_type?: "human" | "ai" | "shared";
  objective_text?: string;
  completion_criteria?: string;
  parent_key?: string | null;
  depends_on?: string[];
  category?: import("@/lib/types").DSRequirementCategory;
  due_at?: string | null;
}
export function useCreateCustomTask(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DSCustomTaskCreate) =>
      apiCall<import("@/lib/types").DSTaskRow>(
        `/loans/${loanId}/deal-secretary/custom-task`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
      qc.invalidateQueries({ queryKey: ["deal-secretary-summary"] });
    },
  });
}

export function useBootstrapDealSecretary(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<DSBootstrapResponse>(`/loans/${loanId}/deal-secretary/bootstrap`, {
        method: "POST",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
    },
  });
}

// One-click "Start Elara". Flips outreach_mode to portal_auto
// (or whatever's passed) AND fires first-touch outreach immediately
// for every AI-owned task — no 30-min cron wait.
export interface DSStartResponse {
  outreach_mode: string;
  fired_count: number;
  skipped_count: number;
  skipped: string[];
}
export function useStartAISecretary(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mode?: import("@/lib/types").DSOutreachMode) =>
      apiCall<DSStartResponse>(`/loans/${loanId}/deal-secretary/start`, {
        method: "POST",
        body: JSON.stringify(mode ? { mode } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
      qc.invalidateQueries({ queryKey: ["deal-secretary-summary"] });
    },
  });
}

export function usePauseAISecretary(loanId: string) {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiCall<import("@/lib/types").DSFileSettings>(
        `/loans/${loanId}/deal-secretary/pause`, { method: "POST" },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal-secretary", loanId] });
      qc.invalidateQueries({ queryKey: ["deal-secretary-summary"] });
    },
  });
}

export interface DSPipelineSummaryItem {
  loan_id: string;
  outreach_mode: string;
  ai_task_count: number;
  ai_completed_count: number;
  blocked_count: number;
  next_outreach_at: string | null;
  current_blocker: string | null;
  state: "setup" | "active_work" | "waiting_borrower" | "blocked";
}

export function useDealSecretarySummary(loanIds: string[]) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const csv = loanIds.join(",");
  return useQuery({
    queryKey: ["deal-secretary-summary", csv, devUser],
    queryFn: () =>
      apiCall<DSPipelineSummaryItem[]>(`/pipeline/deal-secretary-summary?loan_ids=${csv}`),
    enabled: loanIds.length > 0,
    retry: aiQueryRetry,
  });
}

// Used by AgentLeadModal Step 4 + SmartIntakeModal Step 3 to buffer
// pre-loan picks. The client_id only exists AFTER the parent create
// call succeeds, so it's a mutation arg rather than a hook param.
// Materializes into real AITaskAssignment rows when the prequal
// eventually spawns a Loan (see qcbackend's
// app/services/ai/deal_secretary.materialize_pending_assignments).
export function useBufferWizardIntent() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: ({ clientId, body }: { clientId: string; body: DSWizardIntentRequest }) =>
      apiCall<DSWizardIntentResponse>(
        `/clients/${clientId}/deal-secretary/wizard-intent`,
        { method: "POST", body: JSON.stringify(body) },
      ),
  });
}


// ── Unified Client Workspace v2 (Phase 2+) ──────────────────────────


export interface ClientWorkspaceParams {
  tab?: string;
  dealId?: string;
  fundingFileId?: string;
  loanId?: string;
}

function buildWorkspaceQs(params?: ClientWorkspaceParams): string {
  if (!params) return "";
  const q = new URLSearchParams();
  if (params.tab) q.set("tab", params.tab);
  if (params.dealId) q.set("deal_id", params.dealId);
  if (params.fundingFileId) q.set("funding_file_id", params.fundingFileId);
  if (params.loanId) q.set("loan_id", params.loanId);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function useClientWorkspace(
  clientId: string | null | undefined,
  params?: ClientWorkspaceParams,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = buildWorkspaceQs(params);
  return useQuery({
    queryKey: ["client-workspace", clientId, qs, devUser] as const,
    queryFn: () => apiCall<WorkspaceData>(`/clients/${clientId}/workspace${qs}`),
    enabled: !!clientId,
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}


// ── Deals (Phase 3) ─────────────────────────────────────────────────


/** GET /deals/{deal_id} — single deal fetch for the /deals/[id] page. */
export function useDeal(dealId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["deal", dealId, devUser] as const,
    queryFn: () => apiCall<Deal>(`/deals/${dealId}`),
    enabled: !!dealId,
    refetchInterval: 30_000,
  });
}

/** PATCH /clients/{clientId}/deals/{dealId} when you know both ids and
 * just want a simpler call site than useUpdateDeal. Same endpoint. */
export function useUpdateDealById() {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      clientId,
      dealId,
      body,
    }: {
      clientId: string;
      dealId: string;
      body: DealUpdateBody;
    }) =>
      apiCall<Deal>(`/clients/${clientId}/deals/${dealId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["deal", data.id] });
      queryClient.invalidateQueries({ queryKey: ["client-deals", data.client_id] });
    },
  });
}


export function useClientDeals(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["client-deals", clientId, devUser] as const,
    queryFn: () => apiCall<Deal[]>(`/clients/${clientId}/deals`),
    enabled: !!clientId,
  });
}

export interface DealCreateBody {
  deal_type: DealType;
  title: string;
  side?: DealSide;
  property_id?: string | null;
  assigned_agent_id?: string | null;
  summary?: string | null;
}

export function useCreateDeal(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DealCreateBody) =>
      apiCall<Deal>(`/clients/${clientId}/deals`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-deals", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

export interface DealUpdateBody {
  title?: string;
  summary?: string | null;
  status?: "open" | "active" | "paused" | "won" | "lost";
  handoff_status?: "none" | "requested" | "packet_built" | "promoted";
  ai_status?: "idle" | "active" | "paused";
  assigned_agent_id?: string | null;
  property_id?: string | null;
  // Property snapshot fields edited on the Property tab.
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  property_type?: string | null;
  beds?: number | null;
  baths?: number | null;
  sqft?: number | null;
  year_built?: number | null;
  list_price?: number | null;
  target_price?: number | null;
  listing_status?: string | null;
  mls_number?: string | null;
  // Private agent notes (Notes tab + floating widget).
  notes_text?: string | null;
  notes_entries?: { id: string; at: string; body: string; author_id?: string | null }[] | null;
}

export function useUpdateDeal(clientId: string, dealId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DealUpdateBody) =>
      apiCall<Deal>(`/clients/${clientId}/deals/${dealId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-deals", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}


// ── Funding handoff (Phase 4) ───────────────────────────────────────


export interface MarkReadyBody {
  override_loan_type?: string | null;
  override_purpose?: string | null;
  notes?: string | null;
}

export interface MarkReadyResponse {
  loan_id: string;
  deal_id: string;
  handoff_packet_id: string | null;
  prequal_request_id: string | null;
  lending_thread_id: string | null;
  handoff_summary: string | null;
  missing_lending_items: string[];
}

export function useMarkDealReadyForLending(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ dealId, body }: { dealId: string; body?: MarkReadyBody }) =>
      apiCall<MarkReadyResponse>(
        `/clients/${clientId}/deals/${dealId}/mark-ready-for-lending`,
        { method: "POST", body: JSON.stringify(body ?? {}) },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-deals", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-funding-files", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
      queryClient.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}


// ── Client-scoped AI Follow-Up (Phase 5) ────────────────────────────


export interface ClientAiFollowUpArgs {
  clientId: string;
  dealId?: string | null;
  loanId?: string | null;
}

function aiFollowUpQs(args: ClientAiFollowUpArgs): string {
  const q = new URLSearchParams();
  if (args.dealId) q.set("deal_id", args.dealId);
  if (args.loanId) q.set("loan_id", args.loanId);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function useClientAiFollowUp(args: ClientAiFollowUpArgs) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = aiFollowUpQs(args);
  return useQuery({
    queryKey: ["client-ai-follow-up", args.clientId, args.dealId ?? "", args.loanId ?? "", devUser] as const,
    queryFn: () => apiCall<DSDealSecretaryView>(`/clients/${args.clientId}/ai-follow-up${qs}`),
    enabled: !!args.clientId,
    retry: aiQueryRetry,
  });
}

export function useAssignClientTask(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      dealId,
      loanId,
    }: {
      body: DSAssignRequest;
      dealId?: string | null;
      loanId?: string | null;
    }) => {
      const q = new URLSearchParams();
      if (dealId) q.set("deal_id", dealId);
      if (loanId) q.set("loan_id", loanId);
      const qs = q.toString();
      return apiCall<DSTaskRow>(
        `/clients/${clientId}/ai-follow-up/assign${qs ? `?${qs}` : ""}`,
        { method: "POST", body: JSON.stringify(body) },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-ai-follow-up", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

export function useUnassignClientTask(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requirementKey,
      dealId,
      loanId,
    }: {
      requirementKey: string;
      dealId?: string | null;
      loanId?: string | null;
    }) => {
      const q = new URLSearchParams();
      if (dealId) q.set("deal_id", dealId);
      if (loanId) q.set("loan_id", loanId);
      const qs = q.toString();
      return apiCall<DSTaskRow>(
        `/clients/${clientId}/ai-follow-up/unassign${qs ? `?${qs}` : ""}`,
        { method: "POST", body: JSON.stringify({ requirement_key: requirementKey }) },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-ai-follow-up", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

/** POST /clients/{id}/ai-follow-up/bootstrap?deal_id=… or ?loan_id=…
 *  Idempotently re-seeds CRS + ClientAIPlan for the selected scope.
 *  Used by Elara tab's "Bootstrap" repair button on
 *  /deals/[id] when the workbench is empty. */
export function useBootstrapClientAiFollowUp(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ dealId, loanId }: { dealId?: string | null; loanId?: string | null }) => {
      const q = new URLSearchParams();
      if (dealId) q.set("deal_id", dealId);
      if (loanId) q.set("loan_id", loanId);
      const qs = q.toString();
      return apiCall<{ crs_inserted: number; crs_skipped: number; plan_created?: boolean }>(
        `/clients/${clientId}/ai-follow-up/bootstrap${qs ? `?${qs}` : ""}`,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-ai-follow-up", clientId] });
    },
  });
}


export function useUpdateClientFileSettings(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      dealId,
      loanId,
    }: {
      body: Partial<DSFileSettings>;
      dealId?: string | null;
      loanId?: string | null;
    }) => {
      const q = new URLSearchParams();
      if (dealId) q.set("deal_id", dealId);
      if (loanId) q.set("loan_id", loanId);
      const qs = q.toString();
      return apiCall<DSFileSettings>(
        `/clients/${clientId}/ai-follow-up/file-settings${qs ? `?${qs}` : ""}`,
        { method: "PATCH", body: JSON.stringify(body) },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-ai-follow-up", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}


// ── Pipeline batch summary (Phase 6) ────────────────────────────────


export function usePipelineClientSummary(clientIds: readonly string[]) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const csv = [...clientIds].sort().join(",");
  return useQuery({
    queryKey: ["pipeline-client-summary", csv, devUser] as const,
    queryFn: () =>
      apiCall<PipelineClientSummary[]>(`/pipeline/client-summary?client_ids=${encodeURIComponent(csv)}`),
    enabled: clientIds.length > 0,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}


// ── Agent CRM tasks (Phase 7) ───────────────────────────────────────


export interface AgentTaskFilter {
  dealId?: string | null;
  loanId?: string | null;
  status?: AgentTaskStatus;
  visibility?: AgentTaskVisibility;
}

export function useClientTasks(clientId: string | null | undefined, filter?: AgentTaskFilter) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const q = new URLSearchParams();
  if (filter?.dealId) q.set("deal_id", filter.dealId);
  if (filter?.loanId) q.set("loan_id", filter.loanId);
  if (filter?.status) q.set("status", filter.status);
  if (filter?.visibility) q.set("visibility", filter.visibility);
  const qs = q.toString();
  const url = `/clients/${clientId}/tasks${qs ? `?${qs}` : ""}`;
  return useQuery({
    queryKey: ["client-tasks", clientId, qs, devUser] as const,
    queryFn: () => apiCall<AgentTask[]>(url),
    enabled: !!clientId,
  });
}

export interface AgentTaskCreateBody {
  title: string;
  description?: string | null;
  category?: AgentTaskCategory;
  visibility?: AgentTaskVisibility;
  owner_type?: AgentTaskOwnerType;
  deal_id?: string | null;
  loan_id?: string | null;
  assigned_user_id?: string | null;
  due_at?: string | null;
  reminder_at?: string | null;
  priority?: "low" | "medium" | "high";
  notes?: string | null;
}

export function useCreateAgentTask(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AgentTaskCreateBody) =>
      apiCall<AgentTask>(`/clients/${clientId}/tasks`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-tasks", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

export interface AgentTaskUpdateBody extends Partial<AgentTaskCreateBody> {
  status?: AgentTaskStatus;
}

export function useUpdateAgentTask(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, body }: { taskId: string; body: AgentTaskUpdateBody }) =>
      apiCall<AgentTask>(`/clients/${clientId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-tasks", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

export function useDeleteAgentTask(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) =>
      apiCall<void>(`/clients/${clientId}/tasks/${taskId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-tasks", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

export function useCompleteAgentTask(clientId: string) {
  const update = useUpdateAgentTask(clientId);
  return {
    ...update,
    mutate: (taskId: string) => update.mutate({ taskId, body: { status: "done" } }),
    mutateAsync: (taskId: string) => update.mutateAsync({ taskId, body: { status: "done" } }),
  };
}

export interface PromoteToAiResponse {
  task: AgentTask;
  assignment_id: string;
  requirement_key: string;
}

export function usePromoteAgentTaskToAi(clientId: string) {
  const apiCall = useAuthedApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) =>
      apiCall<PromoteToAiResponse>(`/clients/${clientId}/tasks/${taskId}/promote-to-ai`, {
        method: "POST",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-tasks", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-ai-follow-up", clientId] });
      queryClient.invalidateQueries({ queryKey: ["client-workspace", clientId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Capital partner (lender) applications — super-admin review queue.
//
// Backed by app/routers/admin.py:
//   GET  /admin/capital-partner-applications[?status_filter=...]
//   GET  /admin/capital-partner-applications/{id}
//   POST /admin/capital-partner-applications/{id}/decision
// ---------------------------------------------------------------------------

export type CapitalPartnerStatus = "pending" | "approved" | "denied";

export interface CapitalPartnerAppListRow {
  id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  loan_types: string[];
  geographic_states: string[];
  monthly_origination_band: string | null;
  status: CapitalPartnerStatus;
  reviewed_at: string | null;
  promoted_lender_id: string | null;
  created_at: string;
}

export interface CapitalPartnerApp {
  id: string;
  // Company
  company_name: string;
  legal_entity_type: string | null;
  formation_state: string | null;
  ein: string | null;
  years_in_business: number | null;
  website: string | null;
  // Lending appetite
  loan_types: string[];
  loan_size_min: number | null;
  loan_size_max: number | null;
  geographic_states: string[];
  asset_classes: string[];
  // Capital & volume
  capital_source: string | null;
  aum_band: string | null;
  monthly_origination_band: string | null;
  // Underwriting box
  max_ltv: number | null;
  max_ltc: number | null;
  min_dscr: number | null;
  min_fico: number | null;
  rate_range: string | null;
  // Contact
  contact_name: string;
  contact_title: string | null;
  contact_email: string;
  contact_phone: string | null;
  submission_email: string | null;
  submission_portal_url: string | null;
  average_response_time: string | null;
  notes: string | null;
  // Review state
  status: CapitalPartnerStatus;
  review_notes: string | null;
  reviewed_by_id: string | null;
  reviewed_at: string | null;
  promoted_lender_id: string | null;
  // Audit
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  updated_at: string;
}

export interface CapitalPartnerDecisionPayload {
  decision: "approved" | "denied";
  review_notes?: string | null;
  promote_to_lender?: boolean;
}

export function useCapitalPartnerApplications(
  statusFilter?: CapitalPartnerStatus,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = statusFilter ? `?status_filter=${statusFilter}` : "";
  return useQuery({
    queryKey: ["capital-partner-applications", statusFilter ?? "all", devUser],
    queryFn: () =>
      apiCall<CapitalPartnerAppListRow[]>(
        `/admin/capital-partner-applications${qs}`,
      ),
    refetchOnWindowFocus: true,
    staleTime: 15 * 1000,
  });
}

export function useCapitalPartnerApplication(id: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    enabled: !!id,
    queryKey: ["capital-partner-applications", "detail", id, devUser],
    queryFn: () =>
      apiCall<CapitalPartnerApp>(`/admin/capital-partner-applications/${id}`),
  });
}

export function useDecideCapitalPartnerApplication() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: CapitalPartnerDecisionPayload;
    }) =>
      apiCall<CapitalPartnerApp>(
        `/admin/capital-partner-applications/${id}/decision`,
        { method: "POST", body: JSON.stringify(payload) },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["capital-partner-applications"] });
    },
  });
}

// ---------------------------------------------------------------------------
// Borrower file pipeline — GET /me/files.
//
// The deduped union of the logged-in borrower's Deals (re_working) +
// Loans (in_funding / funded / lost). Drives the client-side /pipeline
// table. Borrower-only on the backend.
// ---------------------------------------------------------------------------

export type MyFileStatus =
  | "re_working"
  | "in_funding"
  | "funded"
  | "lost";

export interface MyFileRow {
  id: string;
  kind: "deal" | "loan";
  ref: string;
  status: MyFileStatus;
  stage_detail: string;
  address: string | null;
  city: string | null;
  loan_type: string | null;
  amount: number | null;
  /** Canonical corrected request, distinct from the recorded loan amount. */
  requested_amount?: number | null;
  requested_amount_source?: string | null;
  ai_status: string | null;
  updated_at: string;
  deal_uuid: string | null;
  loan_uuid: string | null;
}

export function useMyFiles() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["my-files", devUser],
    queryFn: () => apiCall<MyFileRow[]>("/me/files"),
    refetchOnWindowFocus: true,
    staleTime: 20 * 1000,
  });
}

// ---------------------------------------------------------------------------
// AI training — per-task instructions/tone config + corrections review.
// Backed by /lending-admin/ai-training/* (super-admin).
// ---------------------------------------------------------------------------

export interface AiTaskConfig {
  task_key: string;
  label: string;
  instructions: string;
  tone: string;
  dos: string[];
  donts: string[];
  examples: string[];
}

export interface AiTrainingFeedbackItem {
  kind: "rating" | "correction";
  output_type: string | null;
  loan_id: string | null;
  text: string;
  created_at: string;
}

export function useAiTaskConfigs() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["ai-training", "tasks"],
    queryFn: () =>
      apiCall<{ tasks: AiTaskConfig[] }>("/lending-admin/ai-training/tasks"),
  });
}

export function useSaveAiTaskConfig() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      taskKey,
      payload,
    }: {
      taskKey: string;
      payload: {
        instructions: string;
        tone: string;
        dos: string[];
        donts: string[];
        examples: string[];
      };
    }) =>
      apiCall<AiTaskConfig>(`/lending-admin/ai-training/tasks/${taskKey}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-training", "tasks"] });
    },
  });
}

export function useAiTrainingFeedback() {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["ai-training", "feedback"],
    queryFn: () =>
      apiCall<AiTrainingFeedbackItem[]>("/lending-admin/ai-training/feedback"),
  });
}

// ── Token-usage reporting (super-admin) ────────────────────────────

export interface TokenUsageSummary {
  from: string;
  to: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  total_tokens: number;
  cache_hit_pct: number;
  cost_usd: number;
}

export interface TokenUsageRow {
  key: string;
  label: string;
  kind?: string;
  id?: string;
  calls: number;
  tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface TokenUsagePoint {
  day: string;
  calls: number;
  tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface TokenUsageAttributionSource {
  key: string;
  kind: string;
  id?: string | null;
  label: string;
  href?: string | null;
}

export interface TokenUsageAttributionRow extends TokenUsageAttributionSource {
  calls: number;
  tokens: number;
  cost_usd: number;
  top_feature?: string | null;
  top_provider?: string | null;
}

export interface TokenUsageEventRow {
  id: string;
  created_at?: string | null;
  provider: string;
  model: string;
  feature: string;
  category: string;
  tokens: number;
  cost_usd: number;
  source: TokenUsageAttributionSource;
  ledger: "bedrock" | "legacy" | string;
  cost_basis: "actual_estimated" | "actual_legacy" | string;
  metadata?: Record<string, unknown>;
}

export interface TokenUsageAttribution {
  from: string;
  to: string;
  actual: {
    calls: number;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
  };
  previous_actual: {
    calls: number;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
  };
  trend: {
    delta_usd: number;
    pct?: number | null;
    direction: "up" | "down" | "flat" | string;
  };
  projection: {
    projected_30_day_usd: number;
    daily_run_rate_usd: number;
    basis_days: number;
    basis: string;
  };
  source_rows: TokenUsageAttributionRow[];
  feature_rows: TokenUsageAttributionRow[];
  recent_events: TokenUsageEventRow[];
}

export type TokenUsageDimension =
  | "activity"
  | "model"
  | "agent"
  | "broker"
  | "file";

function _usageQs(from?: string, to?: string): string {
  const p = new URLSearchParams();
  if (from) p.set("from_date", from);
  if (to) p.set("to_date", to);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function useTokenUsageSummary(from?: string, to?: string) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["token-usage", "summary", from ?? "", to ?? ""],
    queryFn: () =>
      apiCall<TokenUsageSummary>(
        `/lending-admin/token-usage/summary${_usageQs(from, to)}`,
      ),
  });
}

export function useTokenUsageBreakdown(
  dimension: TokenUsageDimension,
  from?: string,
  to?: string,
) {
  const apiCall = useAuthedApi();
  const qs = _usageQs(from, to);
  const sep = qs ? "&" : "?";
  return useQuery({
    queryKey: ["token-usage", "breakdown", dimension, from ?? "", to ?? ""],
    queryFn: () =>
      apiCall<TokenUsageRow[]>(
        `/lending-admin/token-usage/breakdown${qs}${sep}dimension=${dimension}`,
      ),
  });
}

export function useTokenUsageTimeseries(from?: string, to?: string) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["token-usage", "timeseries", from ?? "", to ?? ""],
    queryFn: () =>
      apiCall<TokenUsagePoint[]>(
        `/lending-admin/token-usage/timeseries${_usageQs(from, to)}`,
      ),
  });
}

export function useTokenUsageAttribution(from?: string, to?: string) {
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["token-usage", "attribution", from ?? "", to ?? ""],
    queryFn: () =>
      apiCall<TokenUsageAttribution>(
        `/lending-admin/token-usage/attribution${_usageQs(from, to)}`,
      ),
  });
}

// ── Google connections (per-user Gmail/Calendar/Drive) ──────────────────────
export type GoogleConnectionStatus = {
  connected: boolean;
  oauth_configured: boolean;
  oauth_configuration_message?: string | null;
  google_email?: string | null;
  gmail_connected: boolean;
  calendar_connected: boolean;
  drive_connected: boolean;
  scopes: string[];
  status?: string | null;
  last_error?: string | null;
};

export function useGoogleConnection(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["google-connection", devUser],
    queryFn: () => apiCall<GoogleConnectionStatus>("/google/connection"),
    enabled,
  });
}

export function useStartGoogleOAuth() {
  const apiCall = useAuthedApi();
  // services: comma-separated e.g. "gmail" | "gmail,calendar,drive"
  return useMutation({
    mutationFn: (services: string) =>
      apiCall<{ auth_url: string }>(`/google/oauth/start?services=${encodeURIComponent(services)}`),
  });
}

export function useDisconnectGoogle() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiCall<{ disconnected: boolean }>("/google/connection", { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["google-connection"] }),
  });
}

export type GoogleAutomationSettings = {
  re_agent_auto_emails: boolean;
  merged_updates_auto: boolean;
  status_change_emails: boolean;
};

export function useGoogleAutomationSettings() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["google-automation", devUser],
    queryFn: () => apiCall<GoogleAutomationSettings>("/google/connection/settings"),
  });
}

export function useUpdateGoogleAutomationSettings() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GoogleAutomationSettings) =>
      apiCall<GoogleAutomationSettings>("/google/connection/settings", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["google-automation"] }),
  });
}

export type DriveFile = { id: string; name: string; mime_type?: string | null; size?: string | null; modified_time?: string | null };

export function useDriveFiles(query?: string, enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["drive-files", devUser, query ?? ""],
    queryFn: () => apiCall<{ files: DriveFile[] }>(`/google/drive/files${query ? `?q=${encodeURIComponent(query)}` : ""}`),
    enabled,
  });
}

export function useBookingLink() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["booking-link", devUser],
    queryFn: () => apiCall<{ enabled: boolean; slug: string | null; url: string | null }>("/me/booking-link"),
  });
}

export type PublicContractSession = {
  token: string;
  expires_at: string;
};

export function useCreateMutualNdaSession() {
  return useMutation({
    mutationFn: (honeypot: string) =>
      api<PublicContractSession>("/contracts/mutual-nda-non-circumvention/public-session", {
        method: "POST",
        body: JSON.stringify({ honeypot }),
      }),
  });
}

export function useSignMutualNda() {
  return useMutation({
    mutationFn: (body: {
      typed_name: string;
      esign_consent: boolean;
      signature_data_url: string;
      field_values: Record<string, unknown>;
      signer_email: string;
      public_session_token: string;
      no_preexisting_relationships: boolean;
      honeypot?: string;
    }) =>
      api<ContractAgreementRead>("/contracts/mutual-nda-non-circumvention/sign", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export type BookingInviteSharePayload = {
  to_emails: string[];
  subject: string;
  body: string;
};

export type BookingInviteShareResult = {
  ok: boolean;
  detail: string | null;
  message_id: string | null;
  booking_url: string;
};

export function useShareBookingInvite() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: BookingInviteSharePayload) =>
      apiCall<BookingInviteShareResult>("/me/booking-link/share", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export type ClientEmailPayload = { subject: string; body: string; cc_emails: string[]; image_ids?: string[] };
export type ClientEmailResult = { ok: boolean; to_email: string; detail?: string | null; delivery_warning?: string | null };

/** Email the loan's borrower from the acting user's connected Gmail (SES fallback). */
export function useSendClientEmail() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ loanId, ...body }: { loanId: string } & ClientEmailPayload) =>
      apiCall<ClientEmailResult>(`/loans/${loanId}/client-email`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["loanActivity", vars.loanId] });
    },
  });
}

// ── Workspace inbox (owner-scoped; backed by EmailMessage) ──────────────────
// Every read is scoped to the current user's mailbox by the backend. The queryKey
// ends with `devUser` so a profile switch never bleeds another user's threads out
// of the cache. `retry: aiQueryRetry` keeps a dormant/gated backend (404/403) from
// storming the console.
export type InboxThreadSummary = {
  thread_id: string;
  subject: string | null;
  last_from: string | null;
  preview: string | null;
  last_received_at: string | null;
  message_count: number;
  unread_count: number;
  is_starred: boolean;
  has_attachments: boolean;
  participants: string[];
  loan_id: string | null;
  client_id: string | null;
  matched_party_role: string | null;
};
export type InboxThreadListResponse = { threads: InboxThreadSummary[]; total: number; truncated: boolean };
export type InboxMessage = {
  id: string;
  gmail_thread_id: string | null;
  gmail_message_id: string | null;
  direction: string;
  from_email: string | null;
  to_emails: string[] | null;
  cc_emails: string[] | null;
  subject: string | null;
  body_text: string | null;
  received_at: string | null;
  is_read: boolean;
  is_starred: boolean;
  has_attachments: boolean;
  images?: InlineImage[];
  loan_id: string | null;
  client_id: string | null;
  matched_party_role: string | null;
};
export type InboxThreadDetail = {
  thread_id: string;
  subject: string | null;
  loan_id: string | null;
  client_id: string | null;
  matched_party_role: string | null;
  messages: InboxMessage[];
};
export type InboxReplyPayload = { body: string; to_emails?: string[]; cc_emails?: string[]; subject?: string; image_ids?: string[] };
export type InboxReplyResult = { ok: boolean; detail?: string | null; message_id?: string | null; delivery_warning?: string | null };

export function useInboxThreads(opts?: { unreadOnly?: boolean; starredOnly?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const params = new URLSearchParams();
  if (opts?.unreadOnly) params.set("unread_only", "true");
  if (opts?.starredOnly) params.set("starred_only", "true");
  const qs = params.toString();
  return useQuery({
    queryKey: ["inboxThreads", devUser, qs],
    queryFn: () => apiCall<InboxThreadListResponse>(`/inbox/threads${qs ? `?${qs}` : ""}`),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useInboxThread(threadId: string | null) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["inboxThread", threadId, devUser],
    queryFn: () => apiCall<InboxThreadDetail>(`/inbox/threads/${encodeURIComponent(threadId!)}`),
    enabled: !!threadId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useInboxSearch(query: string) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["inboxSearch", query, devUser],
    queryFn: () => apiCall<InboxThreadListResponse>(`/inbox/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length >= 2,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useInboxReply() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, ...payload }: { threadId: string } & InboxReplyPayload) =>
      apiCall<InboxReplyResult>(`/inbox/threads/${encodeURIComponent(threadId)}/reply`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      // refetch (not just invalidate) so the sent reply appears in-thread at once
      qc.refetchQueries({ queryKey: ["inboxThread", vars.threadId, devUser] });
      qc.invalidateQueries({ queryKey: ["inboxThreads", devUser] });
      qc.invalidateQueries({ queryKey: ["inboxSearch"] }); // prefix-match: refresh any active search list
    },
  });
}

// Client-scoped activity rows (backs the client "Emails" breadcrumb tab). Shape
// matches the backend EngagementSignalRead; `.catch(() => [])` so a client with no
// rows (or the dormant email.tracked writer) renders empty rather than erroring.
export type ClientActivityRow = {
  id: string;
  kind: string;
  summary: string;
  actor_label: string | null;
  created_at: string;
  payload: Record<string, unknown> | null;
};
export function useClientActivity(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientActivity", clientId, devUser],
    queryFn: () =>
      apiCall<ClientActivityRow[]>(`/clients/${clientId}/engagement`).catch(() => [] as ClientActivityRow[]),
    enabled: !!clientId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export type SmsMessageRow = {
  id: string;
  direction: "outbound" | "inbound";
  phone_e164: string;
  body: string | null;
  images?: InlineImage[];
  provider: string;
  provider_message_id: string;
  status: "queued" | "sent" | "delivered" | "failed" | "blocked" | "received";
  detail: string;
  context: string;
  client_id: string | null;
  client_name: string | null;
  delivered_at: string | null;
  created_at: string;
};

// ── A client's files and messages, and the desk's view across files ────────
// Backend: app/services/file_clients.py. Every file has a client; these read
// the link back from the client's side, and across every file for the desk.

/** One of a client's files, in the Files directory's own vocabulary. */
export type ClientFileRow = {
  id: string;
  profile_id: string | null;
  bucket_id: string;
  variant: string;
  full_name: string;
  business_name: string | null;
  loan_purpose: string | null;
  status: string;
  outcome_status: string;
  underwriting_status: string | null;
  workspace_state: "active" | "closed" | "archived";
  workspace_state_reason: string | null;
  requested_loan_amount: number | null;
  file_count: number;
  missing_required_count: number;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
  archived_at: string | null;
};

/** Every file opened for a client, archived and closed ones included. Desk roles only. */
export function useClientFiles(clientId: string | null | undefined, options: { enabled?: boolean } = {}) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientFiles", clientId, devUser],
    queryFn: () => apiCall<{ items: ClientFileRow[] }>(`/clients/${clientId}/files`).then((r) => r.items),
    enabled: !!clientId && (options.enabled ?? true),
    staleTime: 30_000,
    retry: aiQueryRetry,
  });
}

/** One text or email with a client, or about one of their files. */
export type ClientCommunicationRow = {
  id: string;
  channel: "sms" | "email";
  direction: "outbound" | "inbound";
  occurred_at: string;
  counterpart: string | null;
  subject: string | null;
  snippet: string | null;
  status: string;
  detail: string;
  context: string;
  actor_name: string | null;
  delivered_at: string | null;
  opened_at: string | null;
  /** True when this viewer may read the full message in the communications log. */
  can_open: boolean;
  intake_id: string | null;
  file_title: string | null;
};

export type ClientCommunications = {
  items: ClientCommunicationRow[];
  counts: { sms: number; email: number };
  file_count: number;
};

/** Texts and emails with a client and about their files, newest first. Desk roles only. */
export function useClientCommunications(clientId: string | null | undefined, options: { enabled?: boolean } = {}) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientCommunications", clientId, devUser],
    queryFn: () => apiCall<ClientCommunications>(`/clients/${clientId}/communications?limit=200`),
    enabled: !!clientId && (options.enabled ?? true),
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

/** The desk's headline numbers across every live intake file. */
export type IntakeDeskSummary = {
  generated_at: string;
  active: number;
  new_7d: number;
  no_documents: number;
  without_client: number;
  stages: { key: string; count: number }[];
};

export function useIntakeDeskSummary(enabled = true) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["intake-desk-summary", devUser],
    queryFn: () => apiCall<IntakeDeskSummary>("/operator-files/intake-summary"),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: aiQueryRetry,
  });
}

export type FileActivityGroup = "documents" | "messages" | "status";

/** One line of a file's timeline, with the file and the client it belongs to. */
export type FileActivityItem = {
  id: string;
  occurred_at: string;
  kind: string;
  group: FileActivityGroup | "other";
  title: string;
  body: string | null;
  actor_label: string | null;
  visibility: "client" | "team" | "desk";
  profile_id: string;
  intake_id: string;
  file_title: string;
  client_id: string | null;
  client_name: string | null;
};

/** What happened across every intake file, newest first. Desk roles only. */
export function useFileActivity(group: FileActivityGroup | "all" = "all", options: { enabled?: boolean; limit?: number } = {}) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const limit = options.limit ?? 40;
  const params = new URLSearchParams({ limit: String(limit) });
  if (group !== "all") params.set("group", group);
  return useQuery({
    queryKey: ["file-activity", group, limit, devUser],
    queryFn: () => apiCall<{ items: FileActivityItem[]; next_before: string | null }>(`/operator-files/activity?${params}`),
    enabled: options.enabled ?? true,
    placeholderData: (previous) => previous,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: aiQueryRetry,
  });
}

/** A client's SMS thread from the sms_messages ledger — both directions,
 * refused sends included, newest first. */
export function useClientSms(clientId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["clientSms", clientId, devUser],
    queryFn: () =>
      apiCall<{ messages: SmsMessageRow[]; next_before: string | null }>(
        `/sms/messages?client_id=${clientId}&limit=100`,
      )
        .then((r) => r.messages)
        .catch(() => [] as SmsMessageRow[]),
    enabled: !!clientId,
    ...LIVE_MESSAGE_QUERY_OPTIONS,
    retry: aiQueryRetry,
  });
}

export function useMarkThreadRead() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, isRead = true }: { threadId: string; isRead?: boolean }) =>
      apiCall<void>(`/inbox/threads/${encodeURIComponent(threadId)}/mark-read`, {
        method: "POST",
        body: JSON.stringify({ is_read: isRead }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["inboxThreads", devUser] });
      qc.invalidateQueries({ queryKey: ["inboxThread", vars.threadId, devUser] });
      qc.invalidateQueries({ queryKey: ["inboxSearch"] });
    },
  });
}

export function useStarMessage() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, isStarred = true }: { messageId: string; isStarred?: boolean; threadId?: string }) =>
      apiCall<void>(`/inbox/messages/${encodeURIComponent(messageId)}/star`, {
        method: "POST",
        body: JSON.stringify({ is_starred: isStarred }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["inboxThreads", devUser] });
      qc.invalidateQueries({ queryKey: ["inboxSearch"] });
      if (vars.threadId) qc.invalidateQueries({ queryKey: ["inboxThread", vars.threadId, devUser] });
    },
  });
}

export type UnifiedOperatorFileFilters = {
  vertical?: UnifiedVertical | "all";
  origin?: UnifiedOrigin | "all";
  q?: string;
  limit?: number;
};

function operatorFileQueryString(filters: UnifiedOperatorFileFilters = {}): string {
  const params = new URLSearchParams();
  if (filters.vertical && filters.vertical !== "all") params.set("vertical", filters.vertical);
  if (filters.origin && filters.origin !== "all") params.set("origin", filters.origin);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useUnifiedOperatorFiles(filters: UnifiedOperatorFileFilters = {}, options: { enabled?: boolean; cacheScope?: string | null; refetchInterval?: number; allPages?: boolean } = {}) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qs = operatorFileQueryString(filters);
  return useQuery({
    queryKey: [
      "operator-files",
      devUser,
      filters.vertical ?? "all",
      filters.origin ?? "all",
      filters.q?.trim() ?? "",
      filters.limit ?? 200,
      options.cacheScope ?? "",
      options.allPages === true,
    ],
    queryFn: async ({ signal }) => {
      const first = await apiCall<UnifiedFilePage>(`/operator-files${qs}`, { signal });
      return options.allPages ? completePipeline(first, offset =>
        apiCall<UnifiedFilePage>(`/operator-files${qs}${qs ? "&" : "?"}offset=${offset}`, { signal })) : first;
    },
    enabled: options.enabled !== false,
    refetchInterval: options.refetchInterval,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
    retry: aiQueryRetry,
  });
}

export function useUnifiedOperatorFile(
  sourceKind: UnifiedSourceKind | null | undefined,
  sourceId: string | null | undefined,
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["operator-file", devUser, sourceKind ?? "", sourceId ?? ""],
    queryFn: () => apiCall<UnifiedFileDetail>(`/operator-files/${sourceKind}/${sourceId}`),
    enabled: Boolean(sourceKind && sourceId),
    staleTime: 15 * 1000,
    retry: aiQueryRetry,
  });
}

export function useRecordSignupAttribution() {
  const apiCall = useAuthedApi();
  return useMutation({
    mutationFn: (body: {
      source: string;
      page?: string;
      program?: string;
      funding_intent?: string;
      vertical?: string;
      campaign?: string;
      cta?: string;
    }) => apiCall<{ recorded: boolean }>("/auth/signup-attribution", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  });
}

export type ClientAccessFilters = {
  q?: string;
  source?: string;
  login_state?: string;
  account_type?: string;
  page?: number;
  page_size?: number;
};

export type ClientRights = Pick<import("@/lib/types").ClientAccessDirectoryRow, "client_id" | "phone" | "account_types" | "login_state">;

// Include clients beyond the first page of the access directory without
// fetching every public intake or login history.
export function useClientRights(enabled: boolean) {
  const apiCall = useAuthedApi();
  const { authScope } = useCurrentUser();
  return useQuery({
    queryKey: ["client-access", "client-rights", authScope],
    queryFn: () => apiCall<ClientRights[]>("/admin/client-access/client-rights"),
    enabled: enabled && Boolean(authScope),
  });
}

export function useClientAccessDirectory(
  filters: ClientAccessFilters = {},
  options: { enabled?: boolean } = {},
) {
  const apiCall = useAuthedApi();
  const { authScope } = useCurrentUser();
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.source && filters.source !== "all") params.set("source", filters.source);
  if (filters.login_state && filters.login_state !== "all") params.set("login_state", filters.login_state);
  if (filters.account_type && filters.account_type !== "all") params.set("account_type", filters.account_type);
  params.set("page", String(filters.page ?? 1));
  params.set("page_size", String(filters.page_size ?? 50));
  const query = params.toString();
  return useQuery({
    queryKey: ["client-access", authScope, filters],
    queryFn: () => apiCall<ClientAccessDirectoryResponse>(`/admin/client-access?${query}`),
    enabled: options.enabled ?? true,
  });
}

export function useClientAccessDetail(
  subjectKind: "client" | "intake" | "user" | null,
  subjectId: string | null,
) {
  const apiCall = useAuthedApi();
  const { authScope } = useCurrentUser();
  return useQuery({
    queryKey: ["client-access-detail", authScope, subjectKind, subjectId],
    refetchOnMount: "always",
    queryFn: () => apiCall<ClientAccessDetail>(`/admin/client-access/subjects/${subjectKind}/${subjectId}`),
    enabled: !!subjectKind && !!subjectId,
  });
}

type ClientAccessInviteBody = {
  loan_facility_ids?: string[];
  subject_kind: "client" | "intake";
  subject_id: string;
  email: string;
  name?: string;
  account_types: ProductAccountType[];
  audit_profile_ids: string[];
  reason: string;
};

export function useInviteClientAccess() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ClientAccessInviteBody) =>
      apiCall<AccessMutationResult>("/admin/client-access/invite", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-access"] });
      qc.invalidateQueries({ queryKey: ["client-access-detail"] });
    },
  });
}

export function useUpdateClientAccess() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, ...body }: {
      userId: string;
      account_types: ProductAccountType[];
      account_status: "active" | "suspended";
      audit_profile_ids: string[];
      audit_dealer_ids?: string[];
      loan_facility_ids?: string[];
      reason: string;
    }) => apiCall<AccessMutationResult>(`/admin/client-access/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-access"] });
      qc.invalidateQueries({ queryKey: ["client-access-detail"] });
    },
  });
}

export function useResendClientInvite() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      apiCall<AccessMutationResult>(`/admin/client-access/users/${userId}/resend-invite`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-access"] });
      qc.invalidateQueries({ queryKey: ["client-access-detail"] });
    },
  });
}

export function useRevokeClientSessions() {
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      apiCall<AccessMutationResult>(`/admin/client-access/users/${userId}/revoke-sessions`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-access"] });
      qc.invalidateQueries({ queryKey: ["client-access-detail"] });
    },
  });
}

export function useMoveOperatorPipelineFile() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  const refreshFile = async (sourceKind: UnifiedSourceKind, sourceId: string) => {
    const keys = [
      ["operator-files", devUser],
      ["operator-file", devUser],
      ["application-profile"],
      ["application-profile-audit"],
      ["ai-underwriter-leads"],
      ["lead-funnel"],
      ["loans"],
      ["loan"],
      ["financial-cockpit"],
      ["dashboard-report"],
      ...(sourceKind === "intake" ? [["ai-underwriter-lead", sourceId]] : []),
    ];
    await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
  };
  return useMutation({
    mutationFn: (vars: PipelineMoveVariables) => moveOperatorPipelineFile(apiCall, vars),
    onSuccess: (_, vars) => refreshFile(vars.sourceKind, vars.sourceId),
    onError: async (error, vars) => {
      if (error instanceof ApiError && error.status === 409) {
        await refreshFile(vars.sourceKind, vars.sourceId);
      }
    },
  });
}

export function useUpdateOperatorFileEconomics() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sourceKind, sourceId, body, signal }: {
      sourceKind: UnifiedSourceKind;
      sourceId: string;
      body: OperatorFileForecastPatch;
      signal?: AbortSignal;
    }) => apiCall<OperatorFileForecastResult>(`/operator-files/${sourceKind}/${sourceId}/economics`, {
      method: "PATCH",
      signal,
      body: JSON.stringify(body),
    }),
    onSuccess: (result, vars) => {
      qc.invalidateQueries({ queryKey: result.profile_id ? ["file-deal-budget", result.profile_id] : ["file-deal-budget"] });
      qc.invalidateQueries({ queryKey: result.profile_id ? ["financial-cockpit", result.profile_id] : ["financial-cockpit"] });
      qc.invalidateQueries({ queryKey: ["operator-files", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-file", devUser] });
      qc.invalidateQueries({ queryKey: ["application-profile"] });
      qc.invalidateQueries({ queryKey: ["dashboard-report"] });
      qc.invalidateQueries({ queryKey: ["calendar-v2-workspace"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["ai-underwriter-leads"] });
      qc.invalidateQueries({ queryKey: ["payments", "summary", result.profile_id] });
      qc.invalidateQueries({ queryKey: ["payments", "queue"] });
      if (vars.sourceKind === "intake") {
        qc.invalidateQueries({ queryKey: ["ai-underwriter-lead", vars.sourceId] });
      }
    },
  });
}

export function useLinkBucketIntake() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BucketIntakeLinkPayload) =>
      apiCall<BucketIntakeLinkResult>("/operator-files/bucket-intake-links", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["operator-files", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-file", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-links", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-link-options", devUser] });
      qc.invalidateQueries({ queryKey: ["buckets"] });
      qc.invalidateQueries({ queryKey: ["ai-underwriter-leads"] });
      qc.invalidateQueries({ queryKey: ["lead-funnel"] });
      if (vars.bucket_id) qc.invalidateQueries({ queryKey: ["bucket", vars.bucket_id] });
      if (vars.intake_id) qc.invalidateQueries({ queryKey: ["ai-underwriter-lead", vars.intake_id] });
    },
  });
}

export type VaultSection = "all" | "attention" | "requested" | "experience" | "active_asset";

export function useVaultLoanFiles(
  params: { search?: string; limit?: number; offset?: number },
  options?: { enabled?: boolean },
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const search = params.search?.trim() ?? "";
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;
  return useQuery({
    queryKey: ["vault-loan-files", search, limit, offset, devUser],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (search) qs.set("search", search);
      return apiCall<VaultLoanPage>(`/documents/vault?${qs.toString()}`);
    },
    enabled: options?.enabled ?? true,
    placeholderData: (previous) => previous,
  });
}

export function useVaultLoanDocuments(
  loanId: string | null,
  params: { section?: VaultSection; search?: string; limit?: number; offset?: number },
) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const section = params.section ?? "all";
  const search = params.search?.trim() ?? "";
  const limit = params.limit ?? 25;
  const offset = params.offset ?? 0;
  return useQuery({
    queryKey: ["vault-loan-documents", loanId, section, search, limit, offset, devUser],
    queryFn: () => {
      const qs = new URLSearchParams({
        section,
        limit: String(limit),
        offset: String(offset),
      });
      if (search) qs.set("search", search);
      return apiCall<VaultDocumentPage>(`/documents/vault/${loanId}?${qs.toString()}`);
    },
    enabled: !!loanId,
    placeholderData: (previous) => previous,
  });
}

export function useBucketIntakeLinkOptions() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["operator-link-options", devUser],
    queryFn: () => apiCall<BucketIntakeLinkOptions>("/operator-files/link-options"),
    staleTime: 30 * 1000,
  });
}

export function useBucketIntakeLinks(filters: { bucketId?: string | null; intakeId?: string | null; all?: boolean }) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const params = new URLSearchParams();
  if (filters.bucketId) params.set("bucket_id", filters.bucketId);
  if (filters.intakeId) params.set("intake_id", filters.intakeId);
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return useQuery({
    queryKey: ["operator-links", devUser, filters.bucketId ?? "", filters.intakeId ?? ""],
    queryFn: () => apiCall<BucketIntakeLinkRead[]>(`/operator-files/bucket-intake-links${suffix}`),
    enabled: Boolean(filters.all || filters.bucketId || filters.intakeId),
  });
}

export function useOperatorBucketFiles(bucketId: string | null | undefined) {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  return useQuery({
    queryKey: ["operator-bucket-files", devUser, bucketId ?? ""],
    queryFn: async () => {
      const detail = await apiCall<{ files: OperatorBucketFile[] }>(`/buckets/admin/${bucketId}`);
      return detail.files.filter((file) => file.status === "uploaded" && !file.deleted_at);
    },
    enabled: Boolean(bucketId),
  });
}

export function useUpdateBucketIntakeLink() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ linkId, ...body }: { linkId: string; relationship?: BucketIntakeLinkPayload["relationship"]; file_ids?: string[]; note?: string }) =>
      apiCall<BucketIntakeLinkResult>(`/operator-files/bucket-intake-links/${linkId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["operator-files", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-file", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-links", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-link-options", devUser] });
    },
  });
}

export function useUnlinkBucketIntake() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) =>
      apiCall<BucketIntakeLinkResult>(`/operator-files/bucket-intake-links/${linkId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["operator-files", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-file", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-links", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-link-options", devUser] });
    },
  });
}

export function useRunUnifiedAction() {
  const devUser = useDevUser();
  const apiCall = useAuthedApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body }: { action: UnifiedActionDefinition; body?: Record<string, unknown> }) =>
      apiCall<Record<string, unknown>>(action.path, {
        method: action.method,
        body: body ? JSON.stringify(body) : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["operator-files", devUser] });
      qc.invalidateQueries({ queryKey: ["operator-file", devUser] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
  });
}

// The filled financial form as a PDF, rendered from what the file holds now.
//
// Raw fetch rather than the JSON-typed helper, so we get the binary back — the
// same shape useDownloadTermSheet uses. The blob is the caller's to open or
// save; this hook does not decide which.
export function useFinancialFormPdf() {
  const { getToken, isSignedIn } = useConsoleAuth();
  const devUser = useDevUser();
  return useMutation({
    mutationFn: async ({ profileId, kind }: { profileId: string; kind: "pfs" | "debt_schedule" | "p_and_l" | "balance_sheet" | "real_estate_schedule" }) => {
      let token: string | null = null;
      if (isSignedIn) {
        try { token = await getToken(); } catch { token = null; }
      }
      const res = await fetch(
        `${apiBase}/api/v1/application-profiles/${profileId}/financial-forms/${kind}/pdf`,
        {
          method: "GET",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(devUser ? { "X-Dev-User": devUser } : {}),
          },
        },
      );
      if (!res.ok) {
        // The 404 here is a sentence worth showing — "nothing has been filled
        // in yet" is the answer, not a failure to report as one.
        let body: unknown = null;
        try { body = await res.json(); } catch { /* not JSON */ }
        const detail = body && typeof body === "object" && "detail" in body
          ? (body as { detail?: unknown }).detail
          : null;
        throw new ApiError(
          res.status,
          typeof detail === "string" && detail.trim() ? detail : `${res.status} ${res.statusText}`,
          body,
        );
      }
      // The server names the file — business, applicant and date — and that
      // name is what makes it findable in a downloads folder six weeks later.
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="?([^"';]+)"?/i.exec(disposition);
      return { blob: await res.blob(), filename: match?.[1] ?? "financial-form.pdf" };
    },
  });
}
