"use client";

import { asksBusinessProfile, emptyBusinessProfile, newBusinessProfileBody, newBusinessProfileProblem, type NewBusinessProfile } from "@/lib/businessProfile";
import { PROPERTY_ADDRESS_MAX, cleanPropertyAddress, propertyAddressProblem } from "@/lib/subjectProperty";
import { BusinessProfileFields } from "@/components/intake/BusinessProfileFields";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { uploadFile } from "@/lib/fileUpload";
import { fileHref } from "@/lib/fileRoutes";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/design-system/Icon";
import { useConfirmAction } from "@/components/design-system/ConfirmationProvider";
import { MAIN_STREET_INDUSTRIES, MAIN_STREET_INTENTS } from "@/lib/intakeIndustries";
import {
  Btn,
  Callout,
  CellChip,
  Field,
  IconBtn,
  Input,
  Panel,
  Select,
  StatusLine,
  Sub,
  Textarea,
  cx,
} from "@/components/ds";
import { Drawer, DrawerSteps } from "@/components/ds/Drawer";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import { PinRowButton, TableWorkspace } from "@/components/ds/TableWorkspace";
import { BucketFileReviewPanel, type BucketFileAnnotation, type BucketFileReview } from "@/components/buckets/BucketFileReviewPanel";
import { DocumentVersionControl } from "@/components/documents/DocumentVersionControl";
import { documentVersionService, latestDocumentFiles, type DocumentVersionMetadata } from "@/lib/documentVersions";
import { EmailComposer } from "@/components/email/EmailComposer";
import { BucketIntakeLinkDrawer } from "@/components/operator/UnifiedOperator";
import { useBucketIntakeLinks, useCurrentUser, useUnifiedOperatorFiles } from "@/hooks/useApi";
import type { BucketIntakeLinkRead } from "@/lib/unifiedOperator";
import type { UnifiedFilePage } from "@/lib/unifiedOperator";
import { api, ApiError, apiBase } from "@/lib/api";
import { OPERATOR_BUCKET_TYPES, bucketTypeLabel, isBucketType } from "@/lib/bucketTypes";
import { validPhone } from "@/lib/formCoerce";
import { Role } from "@/lib/enums.generated";
import { APP_ORIGIN, SIGN_IN_URL } from "@/lib/appUrl";
import { openSignedUrl } from "@/lib/safeOpen";
import { semanticStatusClass } from "@/lib/semanticStatus";
import { bucketArchiveLabel, bucketListPath, isBucketArchived, type BucketArchiveFilter } from "@/lib/bucketArchive";
import { sortBucketFiles, type BucketFileSort } from "@/lib/bucketFileOrder";
import { bucketFileRemovalError, bucketFileRetentionPresentation } from "@/lib/bucketRetention";
import { archiveFileName, attachmentFileName, fileNamesPreview, removalSummary, saveBlobAs, type BucketFilesRemoveResult } from "@/lib/bucketFileSelection";
import { bucketUploadIssue, type BucketUploadIssue } from "@/lib/bucketUploadError";
import { clientQueuedUploadCanSubmit, isStaleRequestedDocumentError } from "@/lib/clientRoomDocuments";
import { ACCESS_PIN_LENGTH, accessPinProblem, generateAccessPin, normalizeAccessPin } from "@/lib/roomPin";
import { isPasswordProtectedPdfUploadError, passwordProtectedPdfUploadNotice } from "@/lib/documentUpload";
import { usePinnedRows } from "@/lib/tablePinning";
import { isVisualQa, useConsoleAuth } from "@/lib/consoleAuth";

type BucketLinkedFile = {
  id: string;
  kind: string;
  label: string;
  reference?: string | null;
  email?: string | null;
  phone?: string | null;
  route: string;
  surface: "field_desk" | "funding" | string;
};

type Bucket = {
  id: string;
  name: string;
  name_sync_mode?: "linked" | "custom";
  linked_name?: string | null;
  bucket_type?: string | null;
  client_name?: string | null;
  purpose?: string | null;
  description?: string | null;
  status: string;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
  file_count?: number;
  uploaded_file_count?: number;
  open_request_count?: number;
  closed_request_count?: number;
  file_names?: string[];
  vendor_access_count?: number;
  linked_files?: BucketLinkedFile[];
};
type RequestedDoc = {
  id: string;
  name: string;
  category?: string | null;
  description?: string | null;
  required: boolean;
  allow_multiple_files?: boolean;
  status: string;
  source_kind?: "rule" | "system" | "manual";
  closed_at?: string | null;
  closed_reason?: string | null;
};
type BucketFile = DocumentVersionMetadata & {
  id: string;
  requested_document_id?: string | null;
  file_name: string;
  content_type: string;
  size_bytes: number;
  uploaded_by_name?: string | null;
  uploaded_by_email?: string | null;
  status: string;
  deleted_at?: string | null;
  deleted_by_user_id?: string | null;
  delete_storage_status?: string | null;
  retention_class?: string | null;
  protected_until?: string | null;
  legal_hold?: boolean;
  source_entity_type?: string | null;
  source_entity_id?: string | null;
  source_immutable_ref?: string | null;
  created_at: string;
};
type AdminQueuedFile = {
  id: string;
  file: File;
  requested_document_id: string;
  status: "ready" | "uploading" | "uploaded" | "error";
  message?: string;
  requiresRetarget?: boolean;
  errorKind?: BucketUploadIssue["kind"];
};
type Share = {
  id: string;
  token?: string;
  recipient_name: string;
  recipient_email?: string | null;
  can_download: boolean;
  can_add_notes?: boolean;
  can_upload?: boolean;
  status: string;
  expires_at?: string | null;
  last_accessed_at?: string | null;
  created_at?: string | null;
  view_count: number;
  download_count: number;
  files?: BucketFile[];
  share_url?: string | null;
  passcode?: string | null;
};
type PublicShare = {
  id: string;
  token?: string;
  recipient_name?: string | null;
  can_preview: boolean;
  can_download: boolean;
  status: string;
  expires_at?: string | null;
  last_accessed_at?: string | null;
  created_at?: string | null;
  view_count: number;
  download_count: number;
  files?: BucketFile[];
  share_url?: string | null;
};
type VendorUser = { id: string; name: string; email: string; role: string; created_at?: string | null };
type VendorAccess = {
  id: string;
  bucket_id: string;
  vendor_user_id: string;
  vendor_name?: string | null;
  vendor_email?: string | null;
  status: string;
  expires_at?: string | null;
  file_scope: "all_active" | "selected";
  can_preview: boolean;
  can_download: boolean;
  can_add_notes: boolean;
  can_see_internal_notes: boolean;
  can_propose_tasks: boolean;
  last_accessed_at?: string | null;
  view_count: number;
  download_count: number;
  files?: BucketFile[];
  created_at?: string | null;
  updated_at?: string | null;
};
type Note = { id: string; author_name: string; visibility: string; content: string; created_at: string };
type Activity = {
  id: string;
  action: string;
  actor_user_id?: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  target_type?: string | null;
  target_id?: string | null;
  detail?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: string;
};
type BucketDetail = Bucket & {
  requested_documents: RequestedDoc[];
  files: BucketFile[];
  upload_links?: UploadLink[];
  shares: Share[];
  vendor_access?: VendorAccess[];
  public_shares?: PublicShare[];
  notes: Note[];
  activity: Activity[];
};
type Template = {
  id: string;
  name: string;
  category?: string | null;
  description?: string | null;
  required: boolean;
  allow_multiple_files?: boolean;
  is_custom?: boolean;
  save_to_library?: boolean;
};
type PackageKey = "standard" | "urchoice";
type BucketDetailSection = "upload" | "tasks" | "notes" | "invites" | "vendors" | "shares" | "activity";
type BucketFileKind = "all" | "pdf" | "image" | "spreadsheet" | "document" | "other";
type BucketFileAssignment = "all" | "requested" | "general";
type BucketEditForm = {
  name: string;
  client_name: string;
  purpose: string;
  bucket_type: string;
  description: string;
};
type UploadInvite = { id: string; recipient_name: string; recipient_email: string; passcode: string };
type UploadInviteLink = { id: string; name: string; email?: string; url: string; passcode: string };
type UploadInitResponse = { file_id: string; upload_url: string; required_headers: Record<string, string> };
type UploadLink = {
  id: string;
  token?: string;
  recipient_name: string;
  recipient_email?: string | null;
  allow_notes?: boolean;
  allow_multiple_sessions?: boolean;
  status: string;
  completed_at?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
  upload_url?: string | null;
  passcode?: string | null;
};
type ShareViewerDraft = {
  id: string;
  recipient_name: string;
  recipient_email: string;
  passcode: string;
  can_download: boolean;
  expires_days: number;
  file_ids: string[];
  file_search: string;
};
type PublicShareViewerDraft = {
  id: string;
  recipient_name: string;
  can_download: boolean;
  expires_days: number;
  file_ids: string[];
  file_search: string;
};
type ActivityPage = { items: Activity[]; total: number; limit: number; offset: number };
type ActivityFilters = { action: string; actor_role: string; target_type: string; q: string; date_from: string; date_to: string };
type DetailFocus = "vendors" | null;
type VendorAccessDraft = {
  vendor_user_id: string;
  vendor_name: string;
  vendor_email: string;
  file_scope: "all_active" | "selected";
  file_ids: string[];
  file_search: string;
  can_preview: boolean;
  can_download: boolean;
  can_add_notes: boolean;
  can_see_internal_notes: boolean;
  can_propose_tasks: boolean;
  expires_days: number;
};

const BUCKET_TYPES = OPERATOR_BUCKET_TYPES;
const FIELD_DESK_ORIGIN = process.env.NEXT_PUBLIC_FIELD_DESK_URL ?? "https://rep.qualifiedcommercial.com";
const REQUEST_DOCS_PER_PAGE = 10;
const ACTIVITY_PAGE_SIZE = 12;
const ACTIVITY_ACTION_OPTIONS = [
  "bucket_created",
  "bucket_deleted",
  "requested_document_added",
  "upload_link_created",
  "upload_link_passcode_regenerated",
  "upload_link_accessed",
  "upload_passcode_failed",
  "file_upload_started",
  "file_uploaded",
  "file_upload_failed",
  "admin_file_upload_started",
  "admin_file_uploaded",
  "admin_file_upload_failed",
  "share_created",
  "share_updated",
  "share_status_changed",
  "share_passcode_regenerated",
  "share_accessed",
  "share_passcode_failed",
  "shared_file_review_opened",
  "shared_file_review_denied",
  "shared_file_download_requested",
  "shared_file_download_denied",
  "shared_note_created",
  "shared_note_denied",
  "shared_file_annotation_created",
  "shared_file_annotation_denied",
  "vendor_access_created",
  "vendor_access_updated",
  "vendor_access_revoked",
  "vendor_access_reactivated",
  "vendor_bucket_accessed",
  "vendor_file_previewed",
  "vendor_file_review_denied",
  "vendor_file_download_requested",
  "vendor_file_download_denied",
  "vendor_file_annotation_created",
  "vendor_file_annotation_denied",
  "vendor_note_created",
  "vendor_note_denied",
  "vendor_task_proposed",
  "note_created",
  "file_review_opened",
  "file_preview_url_created",
  "file_download_url_created",
  "file_archive_downloaded",
  "file_annotation_created",
  "ai_action_created",
  "ai_action_proposed",
  "ai_action_approved",
  "ai_action_rejected",
  "ai_action_completed",
  "ai_actions_closed",
  "ai_actions_expired",
  "ai_actions_reopened",
];
const ACTIVITY_ROLE_OPTIONS = ["super_admin", "uploader", "shared_user", "vendor", "system"];
const ACTIVITY_TARGET_OPTIONS = ["bucket", "requested_document", "upload_link", "share", "vendor_access", "file", "note", "annotation", "ai_action_item"];
function closedBucketSections(): Record<BucketDetailSection, boolean> {
  return {
    upload: false,
    tasks: false,
    notes: false,
    invites: false,
    vendors: false,
    shares: false,
    activity: false,
  };
}

const URCHOICE_DEALER_DOCS: Template[] = [
  { id: "urchoice-formation", name: "Formation", category: "UrChoice Dealer Funding", required: true },
  { id: "urchoice-ein", name: "EIN", category: "UrChoice Dealer Funding", required: true },
  { id: "urchoice-articles", name: "Articles", category: "UrChoice Dealer Funding", required: true },
  { id: "urchoice-bank-statements", name: "6 months bank statement", category: "UrChoice Dealer Funding", required: true },
  { id: "urchoice-tax-returns", name: "Last 2 years of Tax Returns business and personal", category: "UrChoice Dealer Funding", required: true },
  { id: "urchoice-personal-irs", name: "Personal: IRS last 2 years", category: "UrChoice Dealer Funding", required: true },
];

function emptyShareViewerDraft(id = "share-viewer-draft"): ShareViewerDraft {
  return {
    id,
    recipient_name: "",
    recipient_email: "",
    passcode: "",
    can_download: false,
    expires_days: 7,
    file_ids: [],
    file_search: "",
  };
}

function newShareViewerDraft(): ShareViewerDraft {
  return {
    id: crypto.randomUUID(),
    recipient_name: "",
    recipient_email: "",
    passcode: generateAccessPin(),
    can_download: false,
    expires_days: 7,
    file_ids: [],
    file_search: "",
  };
}

function newPublicShareViewerDraft(): PublicShareViewerDraft {
  return {
    id: crypto.randomUUID(),
    recipient_name: "",
    can_download: true,
    expires_days: 7,
    file_ids: [],
    file_search: "",
  };
}

function emptyVendorAccessDraft(): VendorAccessDraft {
  return {
    vendor_user_id: "",
    vendor_name: "",
    vendor_email: "",
    file_scope: "all_active",
    file_ids: [],
    file_search: "",
    can_preview: true,
    can_download: false,
    can_add_notes: true,
    can_see_internal_notes: false,
    can_propose_tasks: true,
    expires_days: 30,
  };
}

function emptyBucketEditForm(): BucketEditForm {
  return {
    name: "",
    client_name: "",
    purpose: "",
    bucket_type: "",
    description: "",
  };
}

function bucketEditFormFrom(bucket: Bucket): BucketEditForm {
  return {
    name: bucket.name || "",
    client_name: bucket.client_name || "",
    purpose: bucket.purpose || "",
    bucket_type: bucket.bucket_type || "",
    description: bucket.description || "",
  };
}

type BucketWorkspaceProps = {
  initialBucketId?: string | null;
  embeddedBucketId?: string | null;
  onClose?: () => void;
};

export default function BucketWorkspace(props: BucketWorkspaceProps) {
  return props.embeddedBucketId !== undefined
    ? <BucketWorkspaceContent key={props.embeddedBucketId ?? "unlinked"} {...props} />
    : <StandaloneBucketWorkspace {...props} />;
}

function StandaloneBucketWorkspace(props: BucketWorkspaceProps) {
  const { data: bucketLinks = [] } = useBucketIntakeLinks({ all: true });
  const { data: unifiedFiles } = useUnifiedOperatorFiles({ limit: 500 });
  return <BucketWorkspaceContent {...props} bucketLinks={bucketLinks} unifiedFiles={unifiedFiles} />;
}

function BucketWorkspaceContent({ initialBucketId, embeddedBucketId, onClose, bucketLinks = [], unifiedFiles }: BucketWorkspaceProps & {
  bucketLinks?: BucketIntakeLinkRead[];
  unifiedFiles?: UnifiedFilePage;
}) {
  const embedded = embeddedBucketId !== undefined;
  const confirmAction = useConfirmAction();
  const router = useRouter();
  const bucketParam = embedded ? embeddedBucketId : initialBucketId;
  const { data: me, isLoading: meLoading } = useCurrentUser();
  const { getToken } = useConsoleAuth();
  const adminFileInputRef = useRef<HTMLInputElement | null>(null);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const dismissedBucketParamRef = useRef<string | null>(null);
  const embeddedBucketRef = useRef(embeddedBucketId);
  embeddedBucketRef.current = embeddedBucketId;
  const embeddedClosedRef = useRef(false);
  const mountedRef = useRef(true);
  const requestVersionRef = useRef(0);
  const embeddedLoadRef = useRef<AbortController | null>(null);
  const [embeddedClosed, setEmbeddedClosed] = useState(false);
  const [embeddedLoading, setEmbeddedLoading] = useState(embedded);
  const [embeddedError, setEmbeddedError] = useState<string | null>(null);
  const [embeddedRetry, setEmbeddedRetry] = useState(0);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loadedDetail, setDetail] = useState<BucketDetail | null>(null);
  const detail = !embedded || loadedDetail?.id === embeddedBucketId ? loadedDetail : null;
  const [detailFocus, setDetailFocus] = useState<DetailFocus>(null);
  const [bucketDetailMinimized, setBucketDetailMinimized] = useState(false);
  const [bucketUtilityRailCollapsed, setBucketUtilityRailCollapsed] = useState(true);
  const [editBucketOpen, setEditBucketOpen] = useState(false);
  const [editBucketForm, setEditBucketForm] = useState<BucketEditForm>(() => emptyBucketEditForm());
  const [editBucketSaving, setEditBucketSaving] = useState(false);
  const [editBucketError, setEditBucketError] = useState<string | null>(null);
  const [bucketSectionsOpen, setBucketSectionsOpen] = useState<Record<BucketDetailSection, boolean>>(() => closedBucketSections());
  const [bucketFileQuery, setBucketFileQuery] = useState("");
  const [bucketFileKind, setBucketFileKind] = useState<BucketFileKind>("all");
  const [bucketFileAssignment, setBucketFileAssignment] = useState<BucketFileAssignment>("all");
  const [bucketFileStatus, setBucketFileStatus] = useState("all");
  const [bucketFileSort, setBucketFileSort] = useState<BucketFileSort>("newest");
  const [search, setSearch] = useState("");
  const [bucketView, setBucketView] = useState<"all" | "awaiting" | "collecting" | "ready">("all");
  const [bucketArchiveFilter, setBucketArchiveFilter] = useState<BucketArchiveFilter>("active");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [restoringBucketId, setRestoringBucketId] = useState<string | null>(null);
  const [deleteReviewBucket, setDeleteReviewBucket] = useState<Bucket | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [restoringFileId, setRestoringFileId] = useState<string | null>(null);
  const [deletedFiles, setDeletedFiles] = useState<BucketFile[]>([]);
  const [showDeletedFiles, setShowDeletedFiles] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createResult, setCreateResult] = useState<{ links: UploadInviteLink[] } | null>(null);
  const [createStatus, setCreateStatus] = useState<{ kind: "working" | "success" | "error"; message: string } | null>(null);
  const [createPackage, setCreatePackage] = useState<PackageKey>("standard");
  const [createChecked, setCreateChecked] = useState<Record<string, boolean>>({});
  const [createDocSearch, setCreateDocSearch] = useState("");
  const [createDocPage, setCreateDocPage] = useState(0);
  const [customDocOpen, setCustomDocOpen] = useState(false);
  const [customDocs, setCustomDocs] = useState<Template[]>([]);
  const [customDocDraft, setCustomDocDraft] = useState({
    name: "",
    description: "",
    required: true,
    allow_multiple_files: false,
  });
  const [bucketForm, setBucketForm] = useState({
    name: "",
    client_name: "",
    purpose: "",
    bucket_type: "general",
    description: "",
  });
  const [createInviteDraft, setCreateInviteDraft] = useState({ recipient_name: "", recipient_email: "", passcode: "" });
  const [createInvites, setCreateInvites] = useState<UploadInvite[]>([]);
  const [shareFiles, setShareFiles] = useState<Record<string, boolean>>({});
  const [archivingSelection, setArchivingSelection] = useState(false);
  const [removingSelection, setRemovingSelection] = useState(false);
  const [sharePopupOpen, setSharePopupOpen] = useState(false);
  const [shareViewers, setShareViewers] = useState<ShareViewerDraft[]>(() => [emptyShareViewerDraft()]);
  const [sharePasscodes, setSharePasscodes] = useState<Record<string, string>>({});
  const [createdShareLinks, setCreatedShareLinks] = useState<Share[]>([]);
  // Email-share composer: which share is being emailed (null = closed).
  const [emailShare, setEmailShare] = useState<Share | null>(null);
  const [publicSharePopupOpen, setPublicSharePopupOpen] = useState(false);
  const [publicShareViewers, setPublicShareViewers] = useState<PublicShareViewerDraft[]>(() => [newPublicShareViewerDraft()]);
  const [createdPublicShareLinks, setCreatedPublicShareLinks] = useState<PublicShare[]>([]);
  const [copiedPublicShareId, setCopiedPublicShareId] = useState<string | null>(null);
  const publicShareMenuRef = useRef<HTMLDivElement | null>(null);
  const [uploadLinkPasscodes, setUploadLinkPasscodes] = useState<Record<string, string>>({});
  const [expandedUploadLinkId, setExpandedUploadLinkId] = useState<string | null>(null);
  const [uploadLinkDraft, setUploadLinkDraft] = useState({ recipient_name: "", recipient_email: "", passcode: "" });
  const [editingShareId, setEditingShareId] = useState<string | null>(null);
  const [editingShareFileIds, setEditingShareFileIds] = useState<string[]>([]);
  const [editingShareSearch, setEditingShareSearch] = useState("");
  const [vendors, setVendors] = useState<VendorUser[]>([]);
  const [vendorDraft, setVendorDraft] = useState<VendorAccessDraft>(() => emptyVendorAccessDraft());
  const [vendorDirectoryOpen, setVendorDirectoryOpen] = useState(false);
  const [vendorDirectoryDraft, setVendorDirectoryDraft] = useState({ vendor_name: "", vendor_email: "" });
  const [convertLeadBucket, setConvertLeadBucket] = useState<Bucket | null>(null);
  const [convertLeadBusy, setConvertLeadBusy] = useState(false);
  const [convertLeadError, setConvertLeadError] = useState<string | null>(null);
  const [linkBucket, setLinkBucket] = useState<Bucket | null>(null);
  const [vendorAssignmentBucket, setVendorAssignmentBucket] = useState<Bucket | null>(null);
  const [vendorAssignmentDetail, setVendorAssignmentDetail] = useState<BucketDetail | null>(null);
  const [vendorAssignmentDraft, setVendorAssignmentDraft] = useState<VendorAccessDraft>(() => emptyVendorAccessDraft());
  const [vendorAssignmentBusy, setVendorAssignmentBusy] = useState(false);
  const [expandedVendorAccessId, setExpandedVendorAccessId] = useState<string | null>(null);
  const [editingVendorAccessId, setEditingVendorAccessId] = useState<string | null>(null);
  const [editingVendorFileIds, setEditingVendorFileIds] = useState<string[]>([]);
  const [editingVendorFileSearch, setEditingVendorFileSearch] = useState("");
  const [adminUploadFiles, setAdminUploadFiles] = useState<AdminQueuedFile[]>([]);
  const [adminUploadForm, setAdminUploadForm] = useState({ uploader_name: "", uploader_email: "", note: "" });
  const [adminUploadDraftStatus, setAdminUploadDraftStatus] = useState<"saving" | "saved" | null>(null);
  const [adminUploadStatus, setAdminUploadStatus] = useState<{ kind: "working" | "success" | "error"; message: string } | null>(null);
  const [adminUploadIssue, setAdminUploadIssue] = useState<BucketUploadIssue | null>(null);
  const [adminUploadNeedsRefresh, setAdminUploadNeedsRefresh] = useState(false);
  const [adminUploading, setAdminUploading] = useState(false);
  const [isAdminUploadDragging, setIsAdminUploadDragging] = useState(false);
  const [adminNote, setAdminNote] = useState("");
  const [reviewFile, setReviewFile] = useState<BucketFile | null>(null);
  const [reviewMinimized, setReviewMinimized] = useState(false);
  const [activityRows, setActivityRows] = useState<Activity[]>([]);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityOffset, setActivityOffset] = useState(0);
  const [activityFilters, setActivityFilters] = useState<ActivityFilters>(() => emptyActivityFilters());
  const [activityLoading, setActivityLoading] = useState(false);
  const [expandedShareId, setExpandedShareId] = useState<string | null>(null);
  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestVersionRef.current += 1;
      embeddedLoadRef.current?.abort();
    };
  }, []);

  function currentBucketRequest(bucketId: string, version = requestVersionRef.current) {
    return !embedded || mountedRef.current && !embeddedClosedRef.current
      && embeddedBucketRef.current === bucketId && requestVersionRef.current === version;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const bucketId = embeddedBucketId;
    const requestVersion = requestVersionRef.current;
    const assertScope = () => {
      if (embedded && (!bucketId || !currentBucketRequest(bucketId, requestVersion))) {
        throw new DOMException("Room closed or changed.", "AbortError");
      }
    };
    assertScope();
    // A raw Clerk rejection (including its /client/sign_ins 400) is not
    // repeated here. The upload caller turns it into a recoverable visual and
    // keeps the in-memory File objects intact.
    const token = await getToken();
    if (!token && !isVisualQa) throw bucketSessionUnavailableError();
    assertScope();
    let result: T;
    try {
      result = await api<T>(path, { ...init, authToken: token ?? undefined });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      // A cached JWT may expire between Clerk and qcbackend. Refresh it once;
      // a second 401 is authoritative and is surfaced to the upload queue.
      const refreshedToken = await getToken({ skipCache: true });
      if (!refreshedToken && !isVisualQa) throw bucketSessionUnavailableError();
      assertScope();
      result = await api<T>(path, { ...init, authToken: refreshedToken ?? undefined });
    }
    assertScope();
    return result;
  }

  // Binary responses (the zip of checked files) bypass the JSON-typed `api`
  // helper but keep its token refresh and the room-scope check.
  async function callBlob(path: string, body: unknown): Promise<{ blob: Blob; filename: string | null }> {
    const bucketId = embeddedBucketId;
    const requestVersion = requestVersionRef.current;
    const assertScope = () => {
      if (embedded && (!bucketId || !currentBucketRequest(bucketId, requestVersion))) {
        throw new DOMException("Room closed or changed.", "AbortError");
      }
    };
    const send = (token: string | null) => fetch(`${apiBase}/api/v1${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    assertScope();
    let token = await getToken();
    if (!token && !isVisualQa) throw bucketSessionUnavailableError();
    let res = await send(token);
    if (res.status === 401) {
      token = await getToken({ skipCache: true });
      if (!token && !isVisualQa) throw bucketSessionUnavailableError();
      assertScope();
      res = await send(token);
    }
    assertScope();
    if (!res.ok) {
      let payload: unknown = null;
      try { payload = await res.json(); } catch { /* not JSON */ }
      const detail = payload && typeof payload === "object" && "detail" in payload ? (payload as { detail?: unknown }).detail : null;
      throw new ApiError(res.status, typeof detail === "string" && detail.trim() ? detail : `${res.status} ${res.statusText}`, payload);
    }
    return { blob: await res.blob(), filename: attachmentFileName(res.headers.get("Content-Disposition")) };
  }

  async function loadBuckets(signal?: AbortSignal) {
    if (embedded) {
      const [templateRows, vendorRows] = await Promise.all([
        call<Template[]>("/buckets/templates", { signal }),
        call<VendorUser[]>("/buckets/admin/vendors", { signal }),
      ]);
      setTemplates(templateRows);
      setVendors(vendorRows);
      return;
    }
    const [bucketRows, templateRows, vendorRows] = await Promise.all([
      call<Bucket[]>(bucketListPath(bucketArchiveFilter), { signal }),
      call<Template[]>("/buckets/templates"),
      call<VendorUser[]>("/buckets/admin/vendors"),
    ]);
    setBuckets(bucketRows);
    setTemplates(templateRows);
    setVendors(vendorRows);
  }

  async function loadBucket(bucketId: string, signal?: AbortSignal, version = requestVersionRef.current) {
    if (!currentBucketRequest(bucketId, version)) return;
    const [row, removedFiles] = await Promise.all([
      call<BucketDetail>(`/buckets/admin/${bucketId}`, { signal }),
      call<BucketFile[]>(`/buckets/admin/${bucketId}/deleted-files`, { signal }),
    ]);
    if (!currentBucketRequest(bucketId, version)) return;
    setDetail(row);
    setDeletedFiles(removedFiles);
    setActivityRows(row.activity ?? []);
    setActivityTotal(row.activity?.length ?? 0);
    const filters = emptyActivityFilters();
    setActivityFilters(filters);
    setActivityOffset(0);
    setShareFiles({});
    setSharePopupOpen(false);
    setShareViewers([newShareViewerDraft()]);
    setSharePasscodes({});
    setCreatedShareLinks([]);
    setExpandedShareId(null);
    setEditingShareId(null);
    setEditingShareFileIds([]);
    setEditingShareSearch("");
    setPublicSharePopupOpen(false);
    setPublicShareViewers([newPublicShareViewerDraft()]);
    setCreatedPublicShareLinks([]);
    setExpandedVendorAccessId(null);
    setEditingVendorAccessId(null);
    setEditingVendorFileIds([]);
    setEditingVendorFileSearch("");
    setVendorDraft(emptyVendorAccessDraft());
    setExpandedUploadLinkId(null);
    setUploadLinkPasscodes((codes) => {
      const keep = new Set((row.upload_links ?? []).map((link) => link.id));
      return Object.fromEntries(Object.entries(codes).filter(([id]) => keep.has(id)));
    });
    setUploadLinkDraft({ recipient_name: row.client_name || "", recipient_email: "", passcode: generateAccessPin() });
    setExpandedActivityId(null);
    setAdminUploadFiles([]);
    setAdminUploadStatus(null);
    setAdminUploadForm(loadAdminUploadDraft(row));
    setAdminUploadDraftStatus(null);
    setBucketSectionsOpen(closedBucketSections());
    setBucketFileQuery("");
    setBucketFileKind("all");
    setBucketFileAssignment("all");
    setBucketFileStatus("all");
    setBucketFileSort("newest");
    setShowDeletedFiles(false);
    await loadBucketActivity(bucketId, 0, filters, signal, version);
  }

  async function openBucket(bucketId: string, focus: DetailFocus = null, signal?: AbortSignal, version = requestVersionRef.current) {
    setDetailFocus(focus);
    setBucketDetailMinimized(false);
    setBucketUtilityRailCollapsed(focus !== "vendors");
    await loadBucket(bucketId, signal, version);
    if (focus === "vendors") {
      setBucketSectionsOpen((current) => ({ ...current, vendors: true }));
    }
  }

  function openLinkedFile(file: BucketLinkedFile) {
    if (embedded) {
      closeBucketDetail();
      return;
    }
    if (file.surface === "field_desk") {
      window.open(`${FIELD_DESK_ORIGIN}${file.route}`, "_blank", "noopener,noreferrer");
      return;
    }
    router.push(file.route);
  }

  function closeBucketDetail() {
    if (embedded) {
      embeddedClosedRef.current = true;
      setEmbeddedClosed(true);
      requestVersionRef.current += 1;
      embeddedLoadRef.current?.abort();
    }
    dismissedBucketParamRef.current = detail?.id || bucketParam || null;
    setReviewFile(null);
    setReviewMinimized(false);
    setBucketDetailMinimized(false);
    setEditBucketOpen(false);
    setEditBucketError(null);
    setDetail(null);
    setDetailFocus(null);
    if (embedded) onClose?.();
    else if (bucketParam) router.replace("/admin/buckets", { scroll: false });
  }

  function openBucketEdit(bucket: BucketDetail) {
    setEditBucketForm(bucketEditFormFrom(bucket));
    setEditBucketError(null);
    setEditBucketOpen(true);
  }

  async function saveBucketEdit() {
    if (!detail) return;
    const name = editBucketForm.name.trim();
    if (!name) {
      setEditBucketError("Room name is required.");
      return;
    }
    setEditBucketSaving(true);
    setEditBucketError(null);
    try {
      const updated = await call<BucketDetail>(`/buckets/admin/${detail.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name,
          client_name: editBucketForm.client_name.trim() || null,
          purpose: editBucketForm.purpose.trim() || null,
          bucket_type: editBucketForm.bucket_type.trim() || null,
          description: editBucketForm.description.trim() || null,
        }),
      });
      setDetail(updated);
      setBuckets((rows) => rows.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      setActivityRows(updated.activity ?? []);
      setActivityTotal(updated.activity?.length ?? 0);
      setEditBucketOpen(false);
      setNotice("Room details updated.");
    } catch (error) {
      setEditBucketError(readableError(error));
    } finally {
      setEditBucketSaving(false);
    }
  }

  async function resetBucketNameToLinkedFile() {
    if (!detail?.linked_name) return;
    const confirmed = await confirmAction({
      title: "Reset room name to linked file?",
      body: `The room will use “${detail.linked_name}” and follow later business-name changes on the linked file.`,
      confirmLabel: "Reset to linked name",
    });
    if (!confirmed) return;
    setEditBucketSaving(true);
    setEditBucketError(null);
    try {
      const updated = await call<BucketDetail>(`/buckets/admin/${detail.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name_sync_mode: "linked" }),
      });
      setDetail(updated);
      setEditBucketForm(bucketEditFormFrom(updated));
      setBuckets((rows) => rows.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      setNotice("Room name now follows the linked file.");
    } catch (error) {
      setEditBucketError(readableError(error));
    } finally {
      setEditBucketSaving(false);
    }
  }

  async function openVendorAssignment(bucketId: string) {
    const bucket = buckets.find((row) => row.id === bucketId) ?? null;
    setVendorAssignmentBucket(bucket);
    setVendorAssignmentDraft(emptyVendorAccessDraft());
    setVendorAssignmentBusy(true);
    try {
      const row = await call<BucketDetail>(`/buckets/admin/${bucketId}`);
      setVendorAssignmentDetail(row);
      setVendorAssignmentBucket(bucket ?? row);
    } catch (error) {
      setVendorAssignmentBucket(null);
      setVendorAssignmentDetail(null);
      setNotice(readableError(error));
    } finally {
      setVendorAssignmentBusy(false);
    }
  }

  function showVendorSettings() {
    setDetailFocus("vendors");
    setBucketUtilityRailCollapsed(false);
    setSharePopupOpen(false);
    setBucketSectionsOpen((current) => ({ ...current, vendors: true }));
    window.setTimeout(() => {
      document.getElementById("bucket-vendors-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  async function loadBucketActivity(bucketId: string, offset = activityOffset, filters = activityFilters, signal?: AbortSignal, version = requestVersionRef.current) {
    if (!currentBucketRequest(bucketId, version)) return;
    setActivityLoading(true);
    try {
      const params = activityParams(offset, filters);
      const page = await call<ActivityPage>(`/buckets/admin/${bucketId}/activity?${params.toString()}`, { signal });
      if (!currentBucketRequest(bucketId, version)) return;
      setActivityRows(page.items);
      setActivityTotal(page.total);
      setActivityOffset(page.offset);
    } finally {
      if (currentBucketRequest(bucketId, version)) setActivityLoading(false);
    }
  }

  function updateActivityFilters(patch: Partial<ActivityFilters>) {
    if (!detail) return;
    const next = { ...activityFilters, ...patch };
    setActivityFilters(next);
    void loadBucketActivity(detail.id, 0, next);
  }

  async function deleteBucket(bucket: Bucket) {
    setDeletingId(bucket.id);
    setNotice(null);
    try {
      await call<void>(`/buckets/admin/${bucket.id}`, { method: "DELETE" });
      if (detail?.id === bucket.id) closeBucketDetail();
      await loadBuckets();
      setNotice("Bucket archived. Its files and history were retained. To recover it, switch the Bucket list to Archived and select Restore bucket.");
      setDeleteReviewBucket(null);
    } catch (error) {
      setNotice(`Archive failed: ${readableError(error)}`);
    } finally {
      setDeletingId(null);
    }
  }

  async function restoreBucket(bucket: Bucket) {
    if (!isBucketArchived(bucket) || restoringBucketId) return;
    setRestoringBucketId(bucket.id);
    setNotice(null);
    try {
      const restored = await call<Bucket>(`/buckets/admin/${bucket.id}/restore`, { method: "POST" });
      await loadBuckets();
      if (detail?.id === bucket.id) {
        if (bucketArchiveFilter === "archived") closeBucketDetail();
        else await openBucket(restored.id);
      }
      setNotice(`${bucket.name} restored to the active Bucket list. Its retention dates remain unchanged.`);
    } catch (error) {
      setNotice(`Restore failed: ${readableError(error)}`);
    } finally {
      setRestoringBucketId(null);
    }
  }

  async function convertBucketToLead(payload: ConvertLeadPayload) {
    if (embedded || !convertLeadBucket) return;
    setConvertLeadBusy(true);
    setConvertLeadError(null);
    try {
      const res = await call<{ intake: { id: string } }>(`/admin/ai-underwriter-leads/from-bucket/${convertLeadBucket.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setConvertLeadBucket(null);
      router.push(fileHref(res.intake.id));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const body = error.body as { detail?: { intake_id?: string; message?: string } } | undefined;
        const intakeId = body?.detail?.intake_id;
        if (intakeId) {
          setConvertLeadBucket(null);
          router.push(fileHref(intakeId));
          return;
        }
      }
      setConvertLeadError(error instanceof Error ? error.message : "Failed to convert bucket.");
    } finally {
      setConvertLeadBusy(false);
    }
  }

  useEffect(() => {
    if (!embedded && !meLoading && me && me.role !== Role.SUPER_ADMIN) router.replace("/");
  }, [embedded, meLoading, me, router]);

  useEffect(() => {
    if (!embedded && me?.role === Role.SUPER_ADMIN) loadBuckets().catch((e) => setNotice(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, me?.role, bucketArchiveFilter]);

  useEffect(() => {
    if (embedded) return;
    if (!bucketParam) {
      dismissedBucketParamRef.current = null;
      return;
    }
    if (me?.role === Role.SUPER_ADMIN && bucketParam !== dismissedBucketParamRef.current && detail?.id !== bucketParam) {
      openBucket(bucketParam).catch((e) => setNotice(String(e)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, me?.role, bucketParam, detail?.id]);

  useEffect(() => {
    if (!embedded) return;
    embeddedLoadRef.current?.abort();
    const version = ++requestVersionRef.current;
    embeddedClosedRef.current = false;
    setEmbeddedClosed(false);
    setDetail(null);
    setReviewFile(null);
    setReviewMinimized(false);
    setBucketDetailMinimized(false);
    setEditBucketOpen(false);
    setNotice(null);
    setEmbeddedError(null);
    if (meLoading) {
      setEmbeddedLoading(true);
      return;
    }
    if (me?.role !== Role.SUPER_ADMIN) {
      setEmbeddedLoading(false);
      setEmbeddedError("Your role does not have access to this room. Your file remains open.");
      return;
    }
    if (!embeddedBucketId) {
      setEmbeddedLoading(false);
      setEmbeddedError("No room is linked to this file.");
      return;
    }
    const controller = new AbortController();
    embeddedLoadRef.current = controller;
    setEmbeddedLoading(true);
    Promise.all([
      loadBuckets(controller.signal),
      openBucket(embeddedBucketId, null, controller.signal, version),
    ]).catch((error) => {
      if (currentBucketRequest(embeddedBucketId, version) && !controller.signal.aborted) {
        setEmbeddedError(readableError(error));
      }
    }).finally(() => {
      if (currentBucketRequest(embeddedBucketId, version)) setEmbeddedLoading(false);
    });
    return () => {
      controller.abort();
      if (embeddedLoadRef.current === controller) embeddedLoadRef.current = null;
    };
    // Initial selection and explicit retry are the only reasons to reopen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, embeddedBucketId, embeddedRetry, me?.role, meLoading]);

  const activeBucketId = detail?.id;
  const adminUploadDraftName = adminUploadForm.uploader_name;
  const adminUploadDraftEmail = adminUploadForm.uploader_email;
  const adminUploadDraftNote = adminUploadForm.note;

  useEffect(() => {
    if (!activeBucketId) return;
    setAdminUploadDraftStatus("saving");
    const handle = window.setTimeout(() => {
      saveAdminUploadDraft(activeBucketId, {
        uploader_name: adminUploadDraftName,
        uploader_email: adminUploadDraftEmail,
        note: adminUploadDraftNote,
      });
      setAdminUploadDraftStatus("saved");
    }, 350);
    return () => window.clearTimeout(handle);
  }, [
    activeBucketId,
    adminUploadDraftEmail,
    adminUploadDraftName,
    adminUploadDraftNote,
  ]);

  useEffect(() => {
    setCreateDocPage(0);
  }, [createPackage, createDocSearch]);

  useEffect(() => {
    if (!sharePopupOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSharePopupOpen(false);
    };
    const onMouseDown = (event: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(event.target as Node)) {
        setSharePopupOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [sharePopupOpen]);

  useEffect(() => {
    if (!publicSharePopupOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPublicSharePopupOpen(false);
    };
    const onMouseDown = (event: MouseEvent) => {
      if (publicShareMenuRef.current && !publicShareMenuRef.current.contains(event.target as Node)) {
        setPublicSharePopupOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [publicSharePopupOpen]);

  useEffect(() => {
    if (!activeBucketId || detailFocus !== "vendors") return;
    const timer = window.setTimeout(() => {
      document.getElementById("bucket-vendors-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [activeBucketId, detailFocus]);

  const reusableOtherDocs = templates.filter((doc) => (doc.category || "").toLowerCase() === "other");
  const standardDocs = templates.filter((doc) => (doc.category || "").toLowerCase() !== "other");
  const packageDocs = createPackage === "urchoice" ? URCHOICE_DEALER_DOCS : standardDocs;
  const createDocs = [...packageDocs, ...reusableOtherDocs, ...customDocs];
  const createDocQuery = createDocSearch.trim().toLowerCase();
  const filteredCreateDocs = createDocQuery
    ? createDocs.filter((doc) =>
        [doc.name, doc.category, doc.description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(createDocQuery),
      )
    : createDocs;
  const createDocPageCount = Math.max(1, Math.ceil(filteredCreateDocs.length / REQUEST_DOCS_PER_PAGE));
  const safeCreateDocPage = Math.min(createDocPage, createDocPageCount - 1);
  const pagedCreateDocs = filteredCreateDocs.slice(safeCreateDocPage * REQUEST_DOCS_PER_PAGE, (safeCreateDocPage + 1) * REQUEST_DOCS_PER_PAGE);
  const selectedCreateDocs = createDocs.filter((doc) => createChecked[doc.id]);
  const selectedShareFileIds = Object.entries(shareFiles).filter(([, selected]) => selected).map(([id]) => id);
  const visibleFiles = useMemo(() => latestDocumentFiles(uniqueBucketFiles(detail?.files ?? [])), [detail?.files]);
  const selectedFiles = useMemo(() => visibleFiles.filter((file) => shareFiles[file.id]), [visibleFiles, shareFiles]);
  const detailArchived = Boolean(detail && isBucketArchived(detail));
  const reviewFileRetention = useMemo(
    () => reviewFile ? bucketFileRetentionPresentation(reviewFile) : null,
    [reviewFile],
  );
  const requestedDocNameById = useMemo(() => new Map((detail?.requested_documents ?? []).map((doc) => [doc.id, doc.name])), [detail?.requested_documents]);
  const bucketFileStatusOptions = useMemo(() => {
    const statuses = new Set(visibleFiles.map((file) => file.status).filter(Boolean));
    return Array.from(statuses).sort();
  }, [visibleFiles]);
  const filteredBucketFiles = useMemo(() => {
    const query = bucketFileQuery.trim().toLowerCase();
    const filtered = visibleFiles.filter((file) => {
      if (bucketFileKind !== "all" && bucketFileKindOf(file) !== bucketFileKind) return false;
      if (bucketFileAssignment === "requested" && !file.requested_document_id) return false;
      if (bucketFileAssignment === "general" && file.requested_document_id) return false;
      if (bucketFileStatus !== "all" && file.status !== bucketFileStatus) return false;
      if (!query) return true;
      return [
        file.file_name,
        file.content_type,
        file.status,
        file.uploaded_by_name,
        file.uploaded_by_email,
        requestedDocNameById.get(file.requested_document_id || ""),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    return sortBucketFiles(filtered, bucketFileSort);
  }, [bucketFileAssignment, bucketFileKind, bucketFileQuery, bucketFileSort, bucketFileStatus, requestedDocNameById, visibleFiles]);
  const allShownChecked = filteredBucketFiles.length > 0 && filteredBucketFiles.every((file) => shareFiles[file.id]);
  const activityPage = Math.floor(activityOffset / ACTIVITY_PAGE_SIZE) + 1;
  const activityPageCount = Math.max(1, Math.ceil(activityTotal / ACTIVITY_PAGE_SIZE));
  const canPageActivityBack = Boolean(detail && activityOffset > 0 && !activityLoading);
  const canPageActivityForward = Boolean(detail && activityOffset + ACTIVITY_PAGE_SIZE < activityTotal && !activityLoading);
  const canAdminUpload = Boolean(
    detail &&
      adminUploadForm.uploader_name.trim() &&
      adminUploadFiles.length > 0 &&
      adminUploadFiles.every(clientQueuedUploadCanSubmit) &&
      !adminUploading,
  );
  const filteredBuckets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return buckets.filter((bucket) => {
      // Derived from what the room actually holds. The bucket's own status only
      // ever reads collecting_documents or archived, so chips built on it were dead.
      const state = roomState(bucket);
      const statusMatches = bucketView === "all" || bucketView === state;
      if (!statusMatches) return false;
      if (!q) return true;
      return [
        bucket.id,
        bucket.name,
        bucket.client_name,
        bucket.purpose,
        bucket.bucket_type,
        bucket.status,
        ...(bucket.file_names ?? []),
        ...(bucket.linked_files ?? []).flatMap((file) => [
          file.id,
          file.kind,
          file.label,
          file.reference,
          file.email,
          file.phone,
        ]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [buckets, search, bucketView]);
  const bucketTableStorageKey = me?.id ? `document-buckets:${me.id}` : null;
  const {
    rows: orderedBuckets,
    pinnedIds: pinnedBucketIds,
    isPinned: isBucketPinned,
    togglePin: toggleBucketPin,
    clearPins: clearBucketPins,
  } = usePinnedRows({
    rows: filteredBuckets,
    getId: (bucket) => bucket.id,
    storageKey: bucketTableStorageKey,
  });
  const primaryIntakeByBucket = useMemo(() => {
    const pairs = new Map<string, string>();
    for (const file of unifiedFiles?.items ?? []) {
      if (file.bucket_id && file.intake_id) pairs.set(file.bucket_id, file.intake_id);
    }
    return pairs;
  }, [unifiedFiles?.items]);

  if (!embedded && meLoading) return <PanelBox>Loading rooms...</PanelBox>;
  if (!embedded && me && me.role !== Role.SUPER_ADMIN) return null;

  async function createBucketWorkflow() {
    if (!bucketForm.name.trim()) return;
    // The room is created before its invites; a PIN the server refuses would
    // leave a room with no invite, so check the half-typed one first.
    const draftPinProblem = createInviteDraft.recipient_name.trim() ? accessPinProblem(createInviteDraft.passcode) : null;
    if (draftPinProblem) {
      setCreateStatus({ kind: "error", message: draftPinProblem });
      return;
    }
    setBusy(true);
    setNotice(null);
    setCreateStatus({ kind: "working", message: "Creating bucket..." });
    try {
      const invites = normalizedUploadInvites(createInvites, createInviteDraft);
      const row = await call<Bucket>("/buckets", { method: "POST", body: JSON.stringify(bucketForm) });
      for (const [index, doc] of selectedCreateDocs.entries()) {
        setCreateStatus({ kind: "working", message: `Adding requested files ${index + 1} of ${selectedCreateDocs.length}...` });
        await call(`/buckets/admin/${row.id}/requested-documents`, {
          method: "POST",
          body: JSON.stringify({
            name: doc.name,
            category: doc.category,
            description: doc.description || null,
            required: doc.required,
            allow_multiple_files: !!doc.allow_multiple_files,
            is_custom: !!doc.is_custom,
            save_to_library: !!doc.save_to_library,
          }),
        });
      }
      const uploadLinks: UploadInviteLink[] = [];
      for (const [index, invite] of invites.entries()) {
        setCreateStatus({ kind: "working", message: `Creating upload invite ${index + 1} of ${invites.length}...` });
        const uploadLink = await call<UploadLink>(`/buckets/admin/${row.id}/upload-links`, {
          method: "POST",
          body: JSON.stringify({
            recipient_name: invite.recipient_name,
            recipient_email: invite.recipient_email.trim() || null,
            passcode: invite.passcode,
          }),
        });
        const uploadPasscode = uploadLink.passcode || invite.passcode;
        setUploadLinkPasscodes((codes) => ({ ...codes, [uploadLink.id]: uploadPasscode }));
        uploadLinks.push({ id: uploadLink.id, name: invite.recipient_name, email: invite.recipient_email || undefined, url: uploadLink.upload_url || "", passcode: uploadPasscode });
      }
      setCreateStatus({ kind: "working", message: "Refreshing room list..." });
      await loadBuckets();
      setBucketForm({ name: "", client_name: "", purpose: "", bucket_type: "general", description: "" });
      setCreateInviteDraft({ recipient_name: "", recipient_email: "", passcode: generateAccessPin() });
      setCreateInvites([]);
      setCreateChecked({});
      setCustomDocs([]);
      setCustomDocDraft({ name: "", description: "", required: true, allow_multiple_files: false });
      setCreatePackage("standard");
      if (uploadLinks.length) {
        setCreateStatus({ kind: "success", message: "Room created. Upload invite links are ready below." });
        setCreateResult({ links: uploadLinks });
      } else {
        setCreateOpen(false);
        setCreateStatus(null);
        setNotice("Room created and added to the table.");
      }
    } catch (error) {
      setCreateStatus({ kind: "error", message: readableError(error) });
    } finally {
      setBusy(false);
    }
  }

  function addCreateInvite() {
    if (!createInviteDraft.recipient_name.trim() || accessPinProblem(createInviteDraft.passcode)) return;
    setCreateInvites((rows) => [
      ...rows,
      {
        id: crypto.randomUUID(),
        recipient_name: createInviteDraft.recipient_name.trim(),
        recipient_email: createInviteDraft.recipient_email.trim(),
        passcode: createInviteDraft.passcode.trim() || generateAccessPin(),
      },
    ]);
    setCreateInviteDraft({ recipient_name: "", recipient_email: "", passcode: generateAccessPin() });
  }

  function toggleCreateDoc(docId: string) {
    setCreateChecked((checked) => ({ ...checked, [docId]: !checked[docId] }));
  }

  function addCustomDoc() {
    const name = customDocDraft.name.trim();
    if (!name) return;
    const id = `custom-${crypto.randomUUID()}`;
    const doc: Template = {
      id,
      name,
      category: "Other",
      description: customDocDraft.description.trim() || null,
      required: customDocDraft.required,
      allow_multiple_files: customDocDraft.allow_multiple_files,
      is_custom: true,
      save_to_library: true,
    };
    setCustomDocs((rows) => [...rows, doc]);
    setCreateChecked((checked) => ({ ...checked, [id]: true }));
    setCustomDocDraft({ name: "", description: "", required: true, allow_multiple_files: false });
  }

  function updateShareViewer(id: string, patch: Partial<ShareViewerDraft>) {
    setShareViewers((viewers) => viewers.map((viewer) => (viewer.id === id ? { ...viewer, ...patch } : viewer)));
  }

  function addShareViewer() {
    setShareViewers((viewers) => [...viewers, newShareViewerDraft()]);
  }

  function removeShareViewer(id: string) {
    setShareViewers((viewers) => (viewers.length === 1 ? viewers : viewers.filter((viewer) => viewer.id !== id)));
  }

  function generateShareCode(id: string) {
    updateShareViewer(id, { passcode: generateAccessPin() });
  }

  function setShareViewerFileIds(id: string, fileIds: string[]) {
    updateShareViewer(id, { file_ids: Array.from(new Set(fileIds)) });
  }

  function toggleShareViewerFile(id: string, fileId: string) {
    setShareViewers((viewers) =>
      viewers.map((viewer) => {
        if (viewer.id !== id) return viewer;
        const next = viewer.file_ids.includes(fileId)
          ? viewer.file_ids.filter((value) => value !== fileId)
          : [...viewer.file_ids, fileId];
        return { ...viewer, file_ids: next };
      }),
    );
  }

  function shareExpiryDate(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString();
  }

  function updatePublicShareViewer(id: string, patch: Partial<PublicShareViewerDraft>) {
    setPublicShareViewers((viewers) => viewers.map((viewer) => (viewer.id === id ? { ...viewer, ...patch } : viewer)));
  }

  function addPublicShareViewer() {
    setPublicShareViewers((viewers) => [...viewers, newPublicShareViewerDraft()]);
  }

  function removePublicShareViewer(id: string) {
    setPublicShareViewers((viewers) => (viewers.length === 1 ? viewers : viewers.filter((viewer) => viewer.id !== id)));
  }

  function setPublicShareViewerFileIds(id: string, fileIds: string[]) {
    updatePublicShareViewer(id, { file_ids: Array.from(new Set(fileIds)) });
  }

  function togglePublicShareViewerFile(id: string, fileId: string) {
    setPublicShareViewers((viewers) =>
      viewers.map((viewer) => {
        if (viewer.id !== id) return viewer;
        const next = viewer.file_ids.includes(fileId)
          ? viewer.file_ids.filter((value) => value !== fileId)
          : [...viewer.file_ids, fileId];
        return { ...viewer, file_ids: next };
      }),
    );
  }

  async function copyPublicShareLink(share: PublicShare) {
    if (!share.share_url) {
      setNotice("Public link is not available yet. Refresh the room and try again.");
      return;
    }
    await copyText(share.share_url);
    setCopiedPublicShareId(share.id);
    window.setTimeout(() => setCopiedPublicShareId((current) => (current === share.id ? null : current)), 2000);
  }

  function shareFilesFor(share: Share) {
    return share.files ?? [];
  }

  function vendorFilesFor(access: VendorAccess) {
    if (access.file_scope === "all_active") return visibleFiles;
    return access.files ?? [];
  }

  function vendorBucketLink(access?: VendorAccess) {
    const params = new URLSearchParams();
    if (detail) params.set("bucket", detail.id);
    if (access) params.set("access", access.id);
    const query = params.toString();
    return `${APP_ORIGIN}/vendor/buckets${query ? `?${query}` : ""}`;
  }

  function openEditShareFiles(share: Share) {
    setEditingShareId(share.id);
    setEditingShareFileIds(shareFilesFor(share).map((file) => file.id));
    setEditingShareSearch("");
  }

  async function patchShare(share: Share, body: Record<string, unknown>) {
    if (!detail) return;
    const updated = await call<Share>(`/buckets/admin/${detail.id}/shares/${share.id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setDetail((current) => current ? { ...current, shares: current.shares.map((item) => (item.id === updated.id ? updated : item)) } : current);
  }

  async function saveEditedShareFiles(share: Share) {
    if (!editingShareFileIds.length) {
      setNotice("Select at least one file for this share.");
      return;
    }
    await patchShare(share, { file_ids: editingShareFileIds });
    setEditingShareId(null);
    setNotice("Share file access updated.");
  }

  async function regenerateSharePasscode(share: Share) {
    if (!detail) return;
    const result = await call<{ share: Share; passcode: string }>(`/buckets/admin/${detail.id}/shares/${share.id}/regenerate-passcode`, {
      method: "POST",
    });
    setSharePasscodes((codes) => ({ ...codes, [share.id]: result.passcode }));
    setDetail((current) => current ? { ...current, shares: current.shares.map((item) => (item.id === result.share.id ? result.share : item)) } : current);
    setNotice("Access code regenerated. Copy the invite from the Shares panel.");
  }

  function copyShareLink(share: Share) {
    if (!share.share_url) {
      setNotice("Share link is not available yet. Refresh the room and try again.");
      return;
    }
    void copyText(share.share_url);
  }

  function copyShareInvite(share: Share) {
    const passcode = sharePasscodes[share.id] || share.passcode;
    if (!share.share_url || !passcode) {
      setNotice("Regenerate the access code before copying the full invite.");
      return;
    }
    void copyText(`Secure file room: ${share.share_url}\nAccess code: ${passcode}\n\nNo account login is required. Send the link and access code separately when possible.`);
  }

  function shareEmailBody(share: Share): string {
    const passcode = sharePasscodes[share.id] || share.passcode || "";
    return [
      `Hi${share.recipient_name ? ` ${share.recipient_name}` : ""},`,
      "",
      "You've been given secure access to a document room. No account login is required — open the link and enter the access code:",
      "",
      `Secure file room: ${share.share_url}`,
      `Access code: ${passcode}`,
      "",
      "For your security, the link and access code are best kept private.",
    ].join("\n");
  }

  function openEmailShare(share: Share) {
    const passcode = sharePasscodes[share.id] || share.passcode;
    if (!share.share_url || !passcode) {
      setNotice("Regenerate the access code before emailing the invite (the code is only shown at create/regenerate time).");
      return;
    }
    setEmailShare(share);
  }

  async function sendShareEmail(payload: { to_emails: string[]; cc_emails: string[]; subject: string; body: string }) {
    if (!detail || !emailShare) return { ok: false };
    const res = await call<{ ok: boolean; sent: number; detail?: string | null; delivery_warning?: string | null }>(
      `/buckets/admin/${detail.id}/shares/${emailShare.id}/email`,
      { method: "POST", body: JSON.stringify(payload) },
    );
    if (res.ok) setNotice(`Share access emailed to ${res.sent} recipient(s) from your Gmail.`);
    return { ok: res.ok, detail: res.detail, delivery_warning: res.delivery_warning };
  }

  function copyUploadLink(link: UploadLink) {
    if (!link.upload_url) {
      setNotice("Upload link is not available yet. Refresh the room and try again.");
      return;
    }
    void copyText(link.upload_url);
  }

  function copyUploadInvite(link: UploadLink) {
    const passcode = uploadLinkPasscodes[link.id] || link.passcode;
    if (!link.upload_url || !passcode) {
      setNotice("Regenerate the upload access code before copying the full invite.");
      return;
    }
    void copyText(`Upload link: ${link.upload_url}\nAccess code: ${passcode}`);
  }

  async function regenerateUploadLinkPasscode(link: UploadLink) {
    if (!detail) return;
    const result = await call<{ upload_link: UploadLink; passcode: string }>(`/buckets/admin/${detail.id}/upload-links/${link.id}/regenerate-passcode`, {
      method: "POST",
    });
    setUploadLinkPasscodes((codes) => ({ ...codes, [link.id]: result.passcode }));
    setDetail((current) => current ? {
      ...current,
      upload_links: (current.upload_links ?? []).map((item) => (item.id === result.upload_link.id ? result.upload_link : item)),
    } : current);
    setNotice("Upload access code regenerated. Copy the invite from the Upload Links panel.");
  }

  async function createBucketUploadLink() {
    if (!detail || !uploadLinkDraft.recipient_name.trim()) return;
    // A second invite on the same bucket is legitimate — two upload parties on
    // one file — but it is not free. The room the system links to is resolved
    // as the NEWEST active invite, so creating one silently re-points every
    // room link sent from here on, while the earlier invite keeps working. Say
    // that before it happens rather than after someone gets two codes.
    const liveInvites = (detail.upload_links ?? []).filter((link) => link.status === "active");
    if (liveInvites.length > 0) {
      const existing = liveInvites[0];
      const confirmed = await confirmAction({
        title: "This file already has a client room",
        body:
          `${existing.recipient_name} already has an active invite. A new one gets its own link and its own code, ` +
          "and because the room is resolved as the most recent invite, it becomes the one the system sends from now on — " +
          `in booking reminders, the pre-call kit and anywhere a room link appears. ${existing.recipient_name}'s invite keeps working, ` +
          "so the client could end up holding a code for a different door. To replace the code instead, use Regenerate on the existing invite.",
        confirmLabel: "Create a second invite",
        tone: "danger",
        reversible: true,
      });
      if (!confirmed) return;
    }
    const passcode = uploadLinkDraft.passcode.trim() || generateAccessPin();
    const created = await call<UploadLink>(`/buckets/admin/${detail.id}/upload-links`, {
      method: "POST",
      body: JSON.stringify({
        recipient_name: uploadLinkDraft.recipient_name.trim(),
        recipient_email: uploadLinkDraft.recipient_email.trim() || null,
        passcode,
      }),
    });
    setUploadLinkPasscodes((codes) => ({ ...codes, [created.id]: created.passcode ?? passcode }));
    setDetail((current) => current ? { ...current, upload_links: [created, ...(current.upload_links ?? [])] } : current);
    setUploadLinkDraft({ recipient_name: "", recipient_email: "", passcode: generateAccessPin() });
    setExpandedUploadLinkId(created.id);
    setNotice("Upload link created. Copy the invite from the Upload Links panel.");
  }

  async function setShareStatus(share: Share, statusValue: "active" | "revoked") {
    if (statusValue === "revoked") {
      const confirmed = await confirmAction({
        title: `Revoke access for ${share.recipient_name}`,
        body: "The recipient will immediately lose access to the shared room files.",
        confirmLabel: "Revoke access",
        tone: "danger",
        reversible: true,
      });
      if (!confirmed) return;
    }
    await patchShare(share, { status: statusValue });
    setNotice(statusValue === "revoked" ? "Share access revoked." : "Share access reactivated.");
  }

  async function createVendorAccess() {
    if (!detail) return;
    const selectedVendor = vendors.find((vendor) => vendor.id === vendorDraft.vendor_user_id);
    if (!selectedVendor && (!vendorDraft.vendor_name.trim() || !vendorDraft.vendor_email.trim())) {
      setNotice("Select an existing vendor or enter a vendor name and email.");
      return;
    }
    if (vendorDraft.file_scope === "selected" && vendorDraft.file_ids.length === 0) {
      setNotice("Select at least one file or use all active files.");
      return;
    }
    const body = {
      vendor_user_id: vendorDraft.vendor_user_id || null,
      vendor_name: selectedVendor ? selectedVendor.name : vendorDraft.vendor_name.trim(),
      vendor_email: selectedVendor ? selectedVendor.email : vendorDraft.vendor_email.trim(),
      file_scope: vendorDraft.file_scope,
      file_ids: vendorDraft.file_scope === "selected" ? vendorDraft.file_ids : [],
      can_preview: vendorDraft.can_preview,
      can_download: vendorDraft.can_download,
      can_add_notes: vendorDraft.can_add_notes,
      can_see_internal_notes: vendorDraft.can_see_internal_notes,
      can_propose_tasks: vendorDraft.can_propose_tasks,
      expires_at: vendorDraft.expires_days ? shareExpiryDate(vendorDraft.expires_days) : null,
    };
    const created = await call<VendorAccess>(`/buckets/admin/${detail.id}/vendor-access`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    setDetail((current) => current ? {
      ...current,
      vendor_access: [created, ...(current.vendor_access ?? []).filter((row) => row.id !== created.id)],
    } : current);
    setVendorDraft(emptyVendorAccessDraft());
    setExpandedVendorAccessId(created.id);
    await loadBuckets();
    setNotice("Vendor access is active. The vendor can log in to view assigned rooms.");
  }

  async function patchVendorAccess(access: VendorAccess, body: Record<string, unknown>) {
    if (!detail) return;
    const updated = await call<VendorAccess>(`/buckets/admin/${detail.id}/vendor-access/${access.id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setDetail((current) => current ? {
      ...current,
      vendor_access: (current.vendor_access ?? []).map((row) => (row.id === updated.id ? updated : row)),
    } : current);
  }

  function openEditVendorFiles(access: VendorAccess) {
    setEditingVendorAccessId(access.id);
    setEditingVendorFileIds(vendorFilesFor(access).map((file) => file.id));
    setEditingVendorFileSearch("");
  }

  async function saveEditedVendorFiles(access: VendorAccess) {
    if (!editingVendorFileIds.length) {
      setNotice("Select at least one file for selected-file vendor access.");
      return;
    }
    await patchVendorAccess(access, { file_scope: "selected", file_ids: editingVendorFileIds });
    setEditingVendorAccessId(null);
    setNotice("Vendor file access updated.");
  }

  async function setVendorStatus(access: VendorAccess, statusValue: "active" | "revoked") {
    if (statusValue === "revoked") {
      const confirmed = await confirmAction({
        title: `Revoke access for ${access.vendor_name || access.vendor_email || "this vendor"}`,
        body: "The vendor will immediately lose access to this file room.",
        confirmLabel: "Revoke vendor access",
        tone: "danger",
        reversible: true,
      });
      if (!confirmed) return;
    }
    await patchVendorAccess(access, { status: statusValue });
    setNotice(statusValue === "revoked" ? "Vendor access revoked." : "Vendor access reactivated.");
  }

  async function resendVendorInvite(access: VendorAccess) {
    const name = access.vendor_name || access.vendor_email || "Vendor";
    const email = access.vendor_email;
    if (!email) {
      setNotice("This vendor does not have an email address.");
      return;
    }
    await call<VendorUser>("/buckets/admin/vendors", {
      method: "POST",
      body: JSON.stringify({ vendor_user_id: access.vendor_user_id, vendor_name: name, vendor_email: email }),
    });
    setNotice("Vendor login invite sent.");
  }

  async function createVendorFromDirectory() {
    if (!vendorDirectoryDraft.vendor_name.trim() || !vendorDirectoryDraft.vendor_email.trim()) {
      setNotice("Enter vendor name and email.");
      return;
    }
    const created = await call<VendorUser>("/buckets/admin/vendors", {
      method: "POST",
      body: JSON.stringify({
        vendor_name: vendorDirectoryDraft.vendor_name.trim(),
        vendor_email: vendorDirectoryDraft.vendor_email.trim(),
      }),
    });
    setVendors((current) => [created, ...current.filter((vendor) => vendor.id !== created.id)]);
    setVendorDirectoryDraft({ vendor_name: "", vendor_email: "" });
    setNotice("Vendor created and login invite sent.");
  }

  async function assignVendorFromBucketList() {
    if (!vendorAssignmentDetail) return;
    const selectedVendor = vendors.find((vendor) => vendor.id === vendorAssignmentDraft.vendor_user_id);
    if (!selectedVendor && (!vendorAssignmentDraft.vendor_name.trim() || !vendorAssignmentDraft.vendor_email.trim())) {
      setNotice("Select an existing vendor or enter a vendor name and email.");
      return;
    }
    if (vendorAssignmentDraft.file_scope === "selected" && vendorAssignmentDraft.file_ids.length === 0) {
      setNotice("Select at least one file or use all active files.");
      return;
    }
    setVendorAssignmentBusy(true);
    try {
      const created = await call<VendorAccess>(`/buckets/admin/${vendorAssignmentDetail.id}/vendor-access`, {
        method: "POST",
        body: JSON.stringify({
          vendor_user_id: vendorAssignmentDraft.vendor_user_id || null,
          vendor_name: selectedVendor ? selectedVendor.name : vendorAssignmentDraft.vendor_name.trim(),
          vendor_email: selectedVendor ? selectedVendor.email : vendorAssignmentDraft.vendor_email.trim(),
          file_scope: vendorAssignmentDraft.file_scope,
          file_ids: vendorAssignmentDraft.file_scope === "selected" ? vendorAssignmentDraft.file_ids : [],
          can_preview: vendorAssignmentDraft.can_preview,
          can_download: vendorAssignmentDraft.can_download,
          can_add_notes: vendorAssignmentDraft.can_add_notes,
          can_see_internal_notes: vendorAssignmentDraft.can_see_internal_notes,
          can_propose_tasks: vendorAssignmentDraft.can_propose_tasks,
          expires_at: vendorAssignmentDraft.expires_days ? shareExpiryDate(vendorAssignmentDraft.expires_days) : null,
        }),
      });
      setVendorAssignmentDetail((current) => current ? {
        ...current,
        vendor_access: [created, ...(current.vendor_access ?? []).filter((row) => row.id !== created.id)],
      } : current);
      setVendorAssignmentDraft(emptyVendorAccessDraft());
      await loadBuckets();
      setNotice("Vendor assigned to bucket.");
    } catch (error) {
      setNotice(readableError(error));
    } finally {
      setVendorAssignmentBusy(false);
    }
  }

  function copyVendorLoginLink(access: VendorAccess) {
    void copyText(vendorBucketLink(access));
  }

  function copyVendorInvite(access: VendorAccess) {
    const link = vendorBucketLink(access);
    const vendorName = access.vendor_name || "Vendor";
    const bucketName = detail?.name || "Qualified Commercial file room";
    void copyText(
      [
        `Hi ${vendorName},`,
        "",
        `Qualified Commercial assigned you secure vendor access to ${bucketName}.`,
        `Login link: ${link}`,
        "",
        "Access is tied to your vendor email login. There is no room password to copy for vendor access; use the app invite or sign in with the invited email.",
      ].join("\n"),
    );
  }

  const canCreateShareLinks =
    !!detail &&
    shareViewers.length > 0 &&
    shareViewers.every((viewer) => viewer.recipient_name.trim()) &&
    shareViewers.every((viewer) => viewer.file_ids.length > 0) &&
    shareViewers.every((viewer) => !accessPinProblem(viewer.passcode)) &&
    !busy;

  async function createShareLinks() {
    if (!detail || !canCreateShareLinks) return;
    setBusy(true);
    try {
      let createdCount = 0;
      const createdShares: Share[] = [];
      for (const viewer of shareViewers) {
        const passcode = viewer.passcode.trim() || generateAccessPin();
        const res = await call<Share>(`/buckets/admin/${detail.id}/shares`, {
          method: "POST",
          body: JSON.stringify({
            recipient_name: viewer.recipient_name.trim(),
            recipient_email: viewer.recipient_email.trim() || null,
            passcode,
            can_download: viewer.can_download,
            expires_at: shareExpiryDate(viewer.expires_days),
            file_ids: viewer.file_ids,
          }),
        });
        createdCount += 1;
        createdShares.push(res);
        setSharePasscodes((codes) => ({ ...codes, [res.id]: res.passcode ?? passcode }));
      }
      const row = await call<BucketDetail>(`/buckets/admin/${detail.id}`);
      setDetail(row);
      setShareViewers([newShareViewerDraft()]);
      setCreatedShareLinks(createdShares);
      setNotice(`${createdCount} no-login share link${createdCount === 1 ? "" : "s"} created. Copy the bank invite from this popup or the Shares panel.`);
    } finally {
      setBusy(false);
    }
  }

  const canCreatePublicShareLinks =
    !!detail &&
    publicShareViewers.length > 0 &&
    publicShareViewers.every((viewer) => viewer.file_ids.length > 0) &&
    !busy;

  async function createPublicShareLinks() {
    if (!detail || !canCreatePublicShareLinks) return;
    setBusy(true);
    try {
      let createdCount = 0;
      const createdShares: PublicShare[] = [];
      for (const viewer of publicShareViewers) {
        const res = await call<PublicShare>(`/buckets/admin/${detail.id}/public-shares`, {
          method: "POST",
          body: JSON.stringify({
            recipient_name: viewer.recipient_name.trim() || null,
            can_download: viewer.can_download,
            expires_at: shareExpiryDate(viewer.expires_days),
            file_ids: viewer.file_ids,
          }),
        });
        createdCount += 1;
        createdShares.push(res);
      }
      const row = await call<BucketDetail>(`/buckets/admin/${detail.id}`);
      setDetail(row);
      setPublicShareViewers([newPublicShareViewerDraft()]);
      setCreatedPublicShareLinks(createdShares);
      setNotice(`${createdCount} public link${createdCount === 1 ? "" : "s"} created. Copy the link to send to other banks — no login or code required.`);
    } finally {
      setBusy(false);
    }
  }

  function addAdminUploadFiles(files: FileList | File[]) {
    setAdminUploadFiles((current) => {
      const seen = new Set(current.map((item) => localFileKey(item.file)));
      const incoming = Array.from(files)
        .filter((file) => {
          const key = localFileKey(file);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((file) => ({
          id: `${file.name}-${file.size}-${file.lastModified}-${crypto.randomUUID()}`,
          file,
          requested_document_id: "",
          status: "ready" as const,
        }));
      return [...current, ...incoming];
    });
    setAdminUploadStatus(null);
    setIsAdminUploadDragging(false);
    if (adminFileInputRef.current) adminFileInputRef.current.value = "";
  }

  function updateAdminUploadFile(id: string, patch: Partial<AdminQueuedFile>) {
    setAdminUploadFiles((files) => files.map((file) => (file.id === id ? { ...file, ...patch } : file)));
  }

  function removeAdminUploadFile(id: string) {
    setAdminUploadFiles((files) => files.filter((file) => file.id !== id));
    if (!adminUploadNeedsRefresh && !adminUploadFiles.some((file) => file.id !== id && file.errorKind)) {
      setAdminUploadIssue(null);
    }
  }

  function onAdminUploadDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!adminUploading) setIsAdminUploadDragging(true);
  }

  function onAdminUploadDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsAdminUploadDragging(false);
    }
  }

  function onAdminUploadDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (adminUploading) return;
    setIsAdminUploadDragging(false);
    if (event.dataTransfer.files.length > 0) addAdminUploadFiles(event.dataTransfer.files);
  }

  async function submitAdminUploads() {
    if (!detail || !canAdminUpload) return;
    setAdminUploading(true);
    setAdminUploadIssue(null);
    setAdminUploadNeedsRefresh(false);
    setAdminUploadStatus({ kind: "working", message: "Uploading files..." });
    let noteSaved = false;
    let uploadedCount = 0;
    let failedCount = 0;
    let staleCount = 0;
    let halted = false;
    let surfacedIssue: BucketUploadIssue | null = null;
    const lockedFiles: File[] = [];
    const queuedFiles = adminUploadFiles.filter(clientQueuedUploadCanSubmit);
    try {
      for (const queued of queuedFiles) {
        try {
          updateAdminUploadFile(queued.id, { status: "uploading", message: "Preparing upload", errorKind: undefined });
          await uploadFile<BucketFile>(
            { initPath: `/buckets/admin/${detail.id}/files/upload-init`, completePath: `/buckets/admin/${detail.id}/files/complete`, call },
            queued.file,
            {
              requestedDocumentId: queued.requested_document_id || null,
              extraInit: { uploader_name: adminUploadForm.uploader_name.trim(), uploader_email: adminUploadForm.uploader_email.trim() || null },
              extraComplete: { note: !noteSaved ? adminUploadForm.note.trim() || null : null },
              onStage: (stage) => updateAdminUploadFile(queued.id, { message: stage === "uploading" ? "Uploading to storage" : stage === "confirming" ? "Finalizing" : "Preparing upload" }),
              storageRejectedMessage: (file, status) => `Storage rejected ${file.name} (${status}).`,
            },
          );
          noteSaved = noteSaved || !!adminUploadForm.note.trim();
          uploadedCount += 1;
          updateAdminUploadFile(queued.id, { status: "uploaded", message: "Uploaded", errorKind: undefined });
        } catch (error) {
          if (isPasswordProtectedPdfUploadError(error)) {
            lockedFiles.push(queued.file);
            removeAdminUploadFile(queued.id);
          } else if (isStaleRequestedDocumentError(error)) {
            staleCount += 1;
            updateAdminUploadFile(queued.id, {
              status: "error",
              requested_document_id: "",
              requiresRetarget: true,
              message: "The request changed. Choose a current document before retrying.",
              errorKind: "upload",
            });
          } else {
            const issue = bucketUploadIssue(error);
            failedCount += 1;
            // A batch-wide problem must replace an earlier file-specific
            // problem so the recovery action matches what blocks the rest.
            if (!surfacedIssue || issue.kind === "authentication" || issue.kind === "network") {
              surfacedIssue = issue;
            }
            updateAdminUploadFile(queued.id, { status: "error", message: issue.itemMessage, errorKind: issue.kind });
            // Authentication and network failures affect every subsequent
            // file. Stop here instead of issuing the same doomed request for
            // the rest of the queue; those File objects stay untouched in
            // memory and are eligible for the next retry.
            if (issue.kind === "authentication" || issue.kind === "network") {
              halted = true;
              break;
            }
          }
        }
      }

      if (!halted) {
        try {
          await loadBucket(detail.id);
          await loadBuckets();
        } catch (error) {
          const refreshIssue = bucketUploadIssue(error);
          setAdminUploadNeedsRefresh(true);
          surfacedIssue = uploadedCount > 0
            ? {
                ...refreshIssue,
                title: "Files uploaded — list refresh paused",
                message: refreshIssue.kind === "authentication"
                  ? `${uploadedCount} file${uploadedCount === 1 ? " was" : "s were"} uploaded safely, but the file list could not refresh because your secure session expired. Keep this tab open and sign in again in a new tab.`
                  : `${uploadedCount} file${uploadedCount === 1 ? " was" : "s were"} uploaded safely, but the file list could not refresh. ${refreshIssue.message}`,
              }
            : refreshIssue;
        }
      }

      setAdminUploadFiles((current) => current.filter((file) => file.status !== "uploaded"));
      if (uploadedCount === queuedFiles.length && queuedFiles.length > 0) {
        // The note is attached to the first completed file. Do not leave it
        // behind to be accidentally reused merely because the follow-up list
        // refresh hit an authentication or network problem.
        setAdminUploadForm((form) => ({ ...form, note: "" }));
      }
      if (surfacedIssue) {
        setAdminUploadIssue(surfacedIssue);
        setBucketSectionsOpen((current) => ({ ...current, upload: true }));
      }
      if (failedCount === 0 && staleCount === 0 && lockedFiles.length === 0 && !surfacedIssue) {
        setAdminUploadFiles([]);
        setAdminUploadForm((form) => ({ ...form, note: "" }));
        setAdminUploadStatus({ kind: "success", message: `${uploadedCount} file${uploadedCount === 1 ? "" : "s"} uploaded.` });
      } else {
        const queuedCount = Math.max(0, queuedFiles.length - uploadedCount - lockedFiles.length);
        setAdminUploadStatus({
          kind: "error",
          message: [
            uploadedCount ? `${uploadedCount} file${uploadedCount === 1 ? "" : "s"} uploaded.` : "",
            halted && queuedCount ? `${queuedCount} file${queuedCount === 1 ? " remains" : "s remain"} queued in this tab.` : "",
            staleCount ? `The checklist changed for ${staleCount} file${staleCount === 1 ? "" : "s"}; choose a current request before retrying.` : "",
            lockedFiles.length ? passwordProtectedPdfUploadNotice(lockedFiles) : "",
            !halted && !staleCount && failedCount ? `${failedCount} file${failedCount === 1 ? " needs" : "s need"} attention.` : "",
            surfacedIssue && !halted && uploadedCount > 0 && failedCount === 0 ? "Refresh the list after resolving the notice below." : "",
          ].filter(Boolean).join(" "),
        });
      }
    } catch (error) {
      const issue = bucketUploadIssue(error);
      setAdminUploadIssue(issue);
      setBucketSectionsOpen((current) => ({ ...current, upload: true }));
      setAdminUploadFiles((current) => current
        .filter((file) => file.status !== "uploaded")
        .map((file) => file.status === "uploading"
          ? { ...file, status: "error" as const, message: issue.itemMessage, errorKind: issue.kind }
          : file));
      setAdminUploadStatus({ kind: "error", message: "Upload paused. Your remaining files are still queued in this tab." });
    } finally {
      setAdminUploading(false);
    }
  }

  async function refreshAdminUploadList() {
    if (!detail || adminUploading) return;
    setAdminUploading(true);
    setAdminUploadStatus({ kind: "working", message: "Refreshing the file list..." });
    try {
      await loadBucket(detail.id);
      await loadBuckets();
      setAdminUploadNeedsRefresh(false);
      setAdminUploadIssue(null);
      setAdminUploadStatus({ kind: "success", message: "File list refreshed. Your completed uploads are now visible." });
    } catch (error) {
      const issue = bucketUploadIssue(error);
      setAdminUploadNeedsRefresh(true);
      setAdminUploadIssue({
        ...issue,
        title: "File list refresh paused",
        message: issue.kind === "authentication"
          ? "The uploads are safe, but the list still needs a valid secure session. Keep this tab open, sign in again in a new tab, then refresh the list here."
          : `The uploads are safe, but the file list still could not refresh. ${issue.message}`,
      });
      setBucketSectionsOpen((current) => ({ ...current, upload: true }));
      setAdminUploadStatus({ kind: "error", message: "The completed uploads are safe. Refresh the file list to show them here." });
    } finally {
      setAdminUploading(false);
    }
  }

  async function addNote() {
    if (!detail || !adminNote.trim()) return;
    await call(`/buckets/admin/${detail.id}/notes`, {
      method: "POST",
      body: JSON.stringify({ content: adminNote, visibility: "admin" }),
    });
    setAdminNote("");
    await loadBucket(detail.id);
  }

  async function openFile(file: BucketFile, download = false) {
    if (!detail) return;
    if (!download) {
      setReviewMinimized(false);
      setReviewFile(file);
      return;
    }
    const res = await call<{ url: string }>(`/buckets/admin/${detail.id}/files/${file.id}/url?download=${download}`);
    if (!openSignedUrl(res.url)) {
      setNotice("Download is not available for this file. Refresh the room and try again.");
    }
  }

  async function deleteFile(file: BucketFile) {
    if (!detail || deletingFileId) return;
    const retention = bucketFileRetentionPresentation(file);
    if (retention?.isRemovalBlocked) {
      setNotice(`Removal blocked: ${retention.detail} Archive the room instead if it should leave the active workspace.`);
      return;
    }
    const confirmed = await confirmAction({
      title: `Remove ${file.file_name} from active evidence`,
      body: "This removes the file from active evidence and revokes share access. It does not erase the stored document. You can restore it from Removed files.",
      confirmLabel: "Remove from active evidence",
      tone: "danger",
      reversible: true,
    });
    if (!confirmed) return;
    setDeletingFileId(file.id);
    try {
      await call(`/buckets/admin/${detail.id}/files/${file.id}`, { method: "DELETE" });
      setShareFiles((current) => {
        const next = { ...current };
        delete next[file.id];
        return next;
      });
      setNotice("File moved to Removed files. Its stored document was retained and can be restored.");
      if (reviewFile?.id === file.id) {
        setReviewMinimized(false);
        setReviewFile(null);
      }
      await loadBucket(detail.id);
      await loadBuckets();
    } catch (error) {
      setNotice(bucketFileRemovalError(error, retention));
    } finally {
      setDeletingFileId(null);
    }
  }

  async function downloadSelectedFiles() {
    if (!detail || archivingSelection || !selectedFiles.length) return;
    const total = selectedFiles.length;
    setArchivingSelection(true);
    try {
      const { blob, filename } = await callBlob(`/buckets/admin/${detail.id}/selected-files/archive`, {
        file_ids: selectedFiles.map((file) => file.id),
      });
      saveBlobAs(blob, filename || archiveFileName(detail.name));
      setNotice(`${total} file${total === 1 ? "" : "s"} downloaded as one zip.`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice(error instanceof Error ? error.message : "The zip could not be prepared. Try again in a moment.");
    } finally {
      setArchivingSelection(false);
    }
  }

  async function removeSelectedFiles() {
    if (!detail || removingSelection || detailArchived || !selectedFiles.length) return;
    const isProtected = (file: BucketFile) => Boolean(bucketFileRetentionPresentation(file)?.isRemovalBlocked);
    const protectedNames = selectedFiles.filter(isProtected).map((file) => file.file_name);
    const removable = selectedFiles.filter((file) => !isProtected(file));
    if (!removable.length) {
      setNotice("Every checked file is protected by retention or legal hold. Archive the room instead if they should leave the active workspace.");
      return;
    }
    const total = removable.length;
    const stays = protectedNames.length
      ? ` ${protectedNames.length} protected file${protectedNames.length === 1 ? " stays" : "s stay"}.`
      : "";
    const confirmed = await confirmAction({
      title: `Remove ${total} file${total === 1 ? "" : "s"} from active evidence`,
      body: `${fileNamesPreview(removable.map((file) => file.file_name))} will move to Removed files and lose share access. The stored documents are kept and can be restored.${stays}`,
      confirmLabel: `Remove ${total} file${total === 1 ? "" : "s"}`,
      tone: "danger",
      reversible: true,
    });
    if (!confirmed) return;
    setRemovingSelection(true);
    try {
      const result = await call<BucketFilesRemoveResult>(`/buckets/admin/${detail.id}/selected-files/remove`, {
        method: "POST",
        body: JSON.stringify({ file_ids: removable.map((file) => file.id) }),
      });
      const gone = new Set([...result.removed, ...result.missing]);
      setShareFiles((current) => {
        const next = { ...current };
        for (const id of gone) delete next[id];
        return next;
      });
      if (reviewFile && gone.has(reviewFile.id)) {
        setReviewMinimized(false);
        setReviewFile(null);
      }
      setNotice(removalSummary(result, protectedNames));
      await loadBucket(detail.id);
      await loadBuckets();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice(error instanceof Error ? error.message : "The files could not be removed.");
    } finally {
      setRemovingSelection(false);
    }
  }

  async function restoreFile(file: BucketFile) {
    if (!detail || restoringFileId) return;
    setRestoringFileId(file.id);
    try {
      await call<BucketFile>(`/buckets/admin/${detail.id}/files/${file.id}/restore`, { method: "POST" });
      setNotice(`${file.file_name} restored to active evidence.`);
      await loadBucket(detail.id);
      await loadBuckets();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "This historical file could not be restored.");
    } finally {
      setRestoringFileId(null);
    }
  }

  async function loadAdminReview(file: BucketFile): Promise<BucketFileReview> {
    if (!detail) throw new Error("Room detail is not loaded.");
    return call<BucketFileReview>(`/buckets/admin/${detail.id}/files/${file.id}/review`);
  }

  async function saveAdminAnnotation(file: BucketFile, payload: { page_number: number; x: number; y: number; width: number; height: number; comment: string }): Promise<BucketFileAnnotation> {
    if (!detail) throw new Error("Room detail is not loaded.");
    return call<BucketFileAnnotation>(`/buckets/admin/${detail.id}/files/${file.id}/annotations`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text);
    setNotice("Copied.");
  }

  function toggleBucketSection(section: BucketDetailSection) {
    setBucketSectionsOpen((current) => ({ ...current, [section]: !current[section] }));
  }

  function bucketSectionActions(section: BucketDetailSection, meta?: ReactNode) {
    const open = bucketSectionsOpen[section];
    return (
      <div className="row">
        {meta}
        <IconBtn onClick={() => toggleBucketSection(section)} aria-label={`${open ? "Collapse" : "Expand"} ${section}`} title={open ? "Collapse" : "Expand"}>
          <Icon name={open ? "chevU" : "chevD"} size={14} />
        </IconBtn>
      </div>
    );
  }

  function renderShareFilePicker(args: {
    selectedIds: string[];
    search: string;
    onSearch: (value: string) => void;
    onToggle: (fileId: string) => void;
    onSetSelected: (fileIds: string[]) => void;
  }) {
    const query = args.search.trim().toLowerCase();
    const filtered = visibleFiles.filter((file) => {
      if (!query) return true;
      return [
        file.file_name,
        file.uploaded_by_name,
        file.uploaded_by_email,
        requestedDocNameById.get(file.requested_document_id || ""),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    const selectedFiles = visibleFiles.filter((file) => args.selectedIds.includes(file.id));
    return (
      <div className="card grid g8">
        <div className="row">
          <strong className="grow">{args.selectedIds.length} file{args.selectedIds.length === 1 ? "" : "s"} selected</strong>
          <Btn size="sm" onClick={() => args.onSetSelected([])}>Clear</Btn>
        </div>
        {selectedFiles.length ? (
          <div className="sub trunc">
            {selectedFiles.slice(0, 3).map((file) => file.file_name).join(", ")}{selectedFiles.length > 3 ? ` +${selectedFiles.length - 3} more` : ""}
          </div>
        ) : (
          <div className="warnline">Select at least one file for this viewer.</div>
        )}
        <Input value={args.search} onChange={(event) => args.onSearch(event.target.value)} placeholder="Search files" />
        <div className="row">
          <Btn onClick={() => args.onSetSelected(filtered.map((file) => file.id))} disabled={!filtered.length}>Select visible</Btn>
          {selectedShareFileIds.length ? (
            <Btn onClick={() => args.onSetSelected(selectedShareFileIds)}>Use checked files</Btn>
          ) : null}
        </div>
        {/* Tighter than `.picklist`'s 46vh default on purpose: this list is
            nested two scrollers deep inside the share popover, and at 46vh it
            pushes the Create button off the bottom of the popover. */}
        <div className="picklist sm">
          {filtered.length ? filtered.map((file) => (
            <label key={file.id} className={cx("pick", args.selectedIds.includes(file.id) && "on")}>
              <input type="checkbox" checked={args.selectedIds.includes(file.id)} onChange={() => args.onToggle(file.id)} />
              <span className="grow">
                <strong className="trunc" style={{ display: "block" }}>{file.file_name}</strong>
                <span className="sub">
                  {requestedDocNameById.get(file.requested_document_id || "") || "General upload"} | {formatSize(file.size_bytes)}
                </span>
              </span>
            </label>
          )) : (
            <div className="hintbox">No uploaded files match this search.</div>
          )}
        </div>
      </div>
    );
  }

  function renderVendorAssignmentFilePicker() {
    const files = (vendorAssignmentDetail?.files ?? []).filter((file) => file.status === "uploaded");
    const docs = new Map((vendorAssignmentDetail?.requested_documents ?? []).map((doc) => [doc.id, doc.name]));
    const query = vendorAssignmentDraft.file_search.trim().toLowerCase();
    const filtered = files.filter((file) => {
      if (!query) return true;
      return [file.file_name, file.uploaded_by_name, file.uploaded_by_email, docs.get(file.requested_document_id || "")]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    const selectedFiles = files.filter((file) => vendorAssignmentDraft.file_ids.includes(file.id));
    return (
      <div className="card grid g8">
        <div className="row">
          <strong className="grow">{vendorAssignmentDraft.file_ids.length} file{vendorAssignmentDraft.file_ids.length === 1 ? "" : "s"} selected</strong>
          <Btn size="sm" onClick={() => setVendorAssignmentDraft({ ...vendorAssignmentDraft, file_ids: [] })}>Clear</Btn>
        </div>
        {selectedFiles.length ? (
          <div className="sub trunc">
            {selectedFiles.slice(0, 3).map((file) => file.file_name).join(", ")}{selectedFiles.length > 3 ? ` +${selectedFiles.length - 3} more` : ""}
          </div>
        ) : (
          <div className="warnline">Select files for this vendor or switch to all active files.</div>
        )}
        <Input
          value={vendorAssignmentDraft.file_search}
          onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, file_search: event.target.value })}
          placeholder="Search files"
        />
        <Btn
          onClick={() => setVendorAssignmentDraft({ ...vendorAssignmentDraft, file_ids: filtered.map((file) => file.id) })}
          disabled={!filtered.length}
        >
          Select visible
        </Btn>
        {/* Same reason as the share picker: bounded to the drawer it sits in
            rather than to the viewport. */}
        <div className="picklist sm">
          {filtered.length ? filtered.map((file) => (
            <label key={file.id} className={cx("pick", vendorAssignmentDraft.file_ids.includes(file.id) && "on")}>
              <input
                type="checkbox"
                checked={vendorAssignmentDraft.file_ids.includes(file.id)}
                onChange={() => setVendorAssignmentDraft({
                  ...vendorAssignmentDraft,
                  file_ids: vendorAssignmentDraft.file_ids.includes(file.id)
                    ? vendorAssignmentDraft.file_ids.filter((id) => id !== file.id)
                    : [...vendorAssignmentDraft.file_ids, file.id],
                })}
              />
              <span className="grow">
                <strong className="trunc" style={{ display: "block" }}>{file.file_name}</strong>
                <span className="sub">{docs.get(file.requested_document_id || "") || "General upload"} | {formatSize(file.size_bytes)}</span>
              </span>
            </label>
          )) : (
            <div className="hintbox">No uploaded files match this search.</div>
          )}
        </div>
      </div>
    );
  }

  return (
    // Grid, not flex-column: `.panel` is overflow:hidden, and as a flex child
    // that zeroes its automatic minimum size and clips its own body.
    <div className="grid">
      {embedded && !embeddedClosed && (embeddedLoading || embeddedError || !detail) ? (
        <Drawer open onClose={closeBucketDetail} width="xl" fullscreen title="Document room" ariaLabel="Document room">
          {embeddedLoading ? <PanelBox>Loading bucket...</PanelBox> : <div className="grid g12">
            <Callout tone="warn">{embeddedError || "This room is not available. Your file remains open."}</Callout>
            <div className="row">
              {me?.role === Role.SUPER_ADMIN && embeddedBucketId ? <ActionIcon icon="refresh" label="Retry opening this room" onClick={() => setEmbeddedRetry((value) => value + 1)} /> : null}
              <Btn onClick={closeBucketDetail}>Return to intake</Btn>
            </div>
          </div>}
        </Drawer>
      ) : null}
      {!embedded ? <div className="ckhead">
        <div className="ckrow">
          <h1>Documents</h1>
          <CellChip tone="mut">
            {bucketArchiveFilter === "archived"
              ? `${buckets.length} archived`
              : `${buckets.filter((bucket) => !isBucketArchived(bucket) && !bucket.status.toLowerCase().includes("complete")).length} open`}
          </CellChip>
          <span className="sp" />
          <span className="sub">Secure document rooms. Every room can feed a file.</span>
          <Btn variant="pri" size="sm" onClick={() => {
            setCreateResult(null);
            setCreateStatus(null);
            setCreateInviteDraft({ recipient_name: "", recipient_email: "", passcode: generateAccessPin() });
            setCreateInvites([]);
            setCustomDocs([]);
            setCustomDocDraft({ name: "", description: "", required: true, allow_multiple_files: false });
            setCreateOpen(true);
          }}><Icon name="plus" size={13} /> New room</Btn>
          <PageActionMenu label="Document actions" items={[
            { label: "Manage vendor directory", onSelect: () => setVendorDirectoryOpen(true) },
            { label: "All files", href: "/admin/ai-underwriter-leads" },
          ]} />
        </div>
        {bucketArchiveFilter !== "archived" ? <div className="cktabs" role="tablist" aria-label="Room state">
          {[
            { value: "all" as const, label: "All rooms" },
            { value: "awaiting" as const, label: "Awaiting client" },
            { value: "collecting" as const, label: "Collecting" },
            { value: "ready" as const, label: "Ready for review" },
          ].map((item) => <button key={item.value} type="button" role="tab" aria-selected={bucketView === item.value} className={bucketView === item.value ? "on" : undefined} onClick={() => setBucketView(item.value)}>{item.label}</button>)}
        </div> : null}
      </div> : null}

      {notice ? (
        // One slot, two meanings: sixteen call sites pass readableError() into
        // this same setNotice. Rendering a failed share-link creation in accent
        // blue behind a checkmark tells the operator it worked.
        <Callout
          tone={noticeIsFailure(notice) ? "bad" : "acc"}
          icon={<Icon name={noticeIsFailure(notice) ? "alert" : "check"} size={15} />}
        >
          {notice}
        </Callout>
      ) : null}

      <Drawer
        open={vendorDirectoryOpen}
        onClose={() => setVendorDirectoryOpen(false)}
        width="md"
        title="Vendor directory"
        sub="Create vendors once, then assign them to rooms from the room list."
        bodyClass="grid"
      >
        <Panel title="Create vendor login" sub="Vendors log in with their email and only see rooms you assign to them.">
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8 }}>
            <Input
              placeholder="Vendor name"
              value={vendorDirectoryDraft.vendor_name}
              onChange={(event) => setVendorDirectoryDraft({ ...vendorDirectoryDraft, vendor_name: event.target.value })}
            />
            <Input
              placeholder="Vendor email"
              value={vendorDirectoryDraft.vendor_email}
              onChange={(event) => setVendorDirectoryDraft({ ...vendorDirectoryDraft, vendor_email: event.target.value })}
            />
            <Btn
              variant="pri"
              onClick={() => createVendorFromDirectory().catch((error) => setNotice(readableError(error)))}
              disabled={!vendorDirectoryDraft.vendor_name.trim() || !vendorDirectoryDraft.vendor_email.trim()}
            >
              <Icon name="plus" size={14} />
              Create
            </Btn>
          </div>
        </Panel>
        <Panel title="Existing vendors" actions={<span className="tag">{vendors.length} vendors</span>} bodyClass="grid g8">
          <div className="grid g8" style={{ maxHeight: 360, overflowY: "auto" }}>
            {vendors.length ? vendors.map((vendor) => (
              <div key={vendor.id} className="itemrow">
                <div className="grow">
                  <strong>{vendor.name}</strong>
                  <div className="sub">{vendor.email}</div>
                </div>
              </div>
            )) : (
              <div className="hintbox">No vendors yet. Create the first vendor above.</div>
            )}
          </div>
        </Panel>
      </Drawer>

      <Drawer
        open={vendorAssignmentBucket !== null}
        onClose={() => {
          setVendorAssignmentBucket(null);
          setVendorAssignmentDetail(null);
          setVendorAssignmentDraft(emptyVendorAccessDraft());
        }}
        width="lg"
        title="Assign vendor"
        sub={vendorAssignmentBucket ? `${vendorAssignmentBucket.name} | ${vendorAssignmentBucket.client_name || "No client"}` : undefined}
        bodyClass="grid"
      >
        {vendorAssignmentBusy && !vendorAssignmentDetail ? (
          <PanelBox>Loading vendor assignment...</PanelBox>
        ) : (
          <>
            <Panel
              title="Assign vendor to this room"
              sub="Choose an existing vendor or create a new one, then decide whether they see all active files or selected files."
              bodyClass="grid g8"
            >
              <Select
                value={vendorAssignmentDraft.vendor_user_id}
                onChange={(event) => {
                  const vendor = vendors.find((row) => row.id === event.target.value);
                  setVendorAssignmentDraft({
                    ...vendorAssignmentDraft,
                    vendor_user_id: event.target.value,
                    vendor_name: vendor?.name ?? "",
                    vendor_email: vendor?.email ?? "",
                  });
                }}
              >
                <option value="">New vendor or choose existing</option>
                {vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>{vendor.name} | {vendor.email}</option>
                ))}
              </Select>
              <div className="fldgrid two">
                <Input
                  placeholder="Vendor name"
                  value={vendorAssignmentDraft.vendor_name}
                  onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, vendor_user_id: "", vendor_name: event.target.value })}
                />
                <Input
                  placeholder="Vendor email"
                  value={vendorAssignmentDraft.vendor_email}
                  onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, vendor_user_id: "", vendor_email: event.target.value })}
                />
              </div>
              <div className="fldgrid two">
                <Select
                  value={vendorAssignmentDraft.file_scope}
                  onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, file_scope: event.target.value as VendorAccessDraft["file_scope"] })}
                >
                  <option value="all_active">All active files</option>
                  <option value="selected">Selected files</option>
                </Select>
                <Select
                  value={vendorAssignmentDraft.expires_days}
                  onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, expires_days: Number(event.target.value) })}
                >
                  <option value={1}>Expires 1 day</option>
                  <option value={7}>Expires 7 days</option>
                  <option value={14}>Expires 14 days</option>
                  <option value={30}>Expires 30 days</option>
                  <option value={0}>No expiration</option>
                </Select>
              </div>
              {vendorAssignmentDraft.file_scope === "selected" ? renderVendorAssignmentFilePicker() : (
                <div className="hintbox">Vendor will see all current and future active files in this bucket.</div>
              )}
              {/* Vendor-assignment permission matrix. Four of the five vendor
                  flags; `can_propose_tasks` is deliberately not offered here and
                  keeps its draft default. */}
              <div className="fldgrid two">
                {([
                  ["can_preview", "Preview"],
                  ["can_download", "Download"],
                  ["can_add_notes", "Notes"],
                  ["can_see_internal_notes", "Internal notes"],
                ] as const).map(([key, label]) => (
                  <label key={key} className={cx("pick", vendorAssignmentDraft[key] && "on")}>
                    <span className="grow"><strong>{label}</strong></span>
                    <input
                      type="checkbox"
                      checked={Boolean(vendorAssignmentDraft[key])}
                      onChange={(event) => setVendorAssignmentDraft({ ...vendorAssignmentDraft, [key]: event.target.checked })}
                    />
                  </label>
                ))}
              </div>
              <Btn variant="pri" onClick={assignVendorFromBucketList} disabled={vendorAssignmentBusy}>
                <Icon name="plus" size={14} />
                {vendorAssignmentBusy ? "Assigning..." : "Assign vendor"}
              </Btn>
            </Panel>
            <Panel
              title="Assigned vendors"
              actions={<span className="tag">{vendorAssignmentDetail?.vendor_access?.length ?? 0} vendors</span>}
            >
              <div className="grid g8" style={{ maxHeight: 260, overflowY: "auto" }}>
                {(vendorAssignmentDetail?.vendor_access ?? []).length ? (vendorAssignmentDetail?.vendor_access ?? []).map((access) => (
                  <div key={access.id} className="itemrow">
                    <div className="grow">
                      <strong>{access.vendor_name || access.vendor_email || "Vendor"}</strong>
                      <div className="sub">
                        {access.vendor_email || "No email"} | {access.file_scope === "all_active" ? "All active files" : `${access.files?.length ?? 0} selected files`} | {statusLabel(access.status)}
                      </div>
                    </div>
                  </div>
                )) : (
                  <div className="hintbox">No vendors assigned to this room yet.</div>
                )}
              </div>
            </Panel>
          </>
        )}
      </Drawer>

      {!embedded ? <TableWorkspace
        title="Room list"
        description="Scroll the page to give the room list more space, or focus the table for full-screen review."
        storageKey={bucketTableStorageKey ?? undefined}
        actions={
          <>
            {/* The magnifier is inset INTO the field, so its offset and the text
                inset that clears it are geometry, not decoration. */}
            <div style={{ position: "relative", width: "min(320px, 100%)", flex: "1 1 240px" }}>
              <Icon name="search" size={14} style={{ position: "absolute", left: 11, top: 10, color: "var(--muted)" }} />
              <Input
                style={{ width: "100%", paddingLeft: 32 }}
                placeholder="Search name, email, case, loan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search rooms"
              />
            </div>
            <Select
              value={bucketArchiveFilter}
              onChange={(event) => {
                setBucketView("all");
                setBucketArchiveFilter(event.target.value as BucketArchiveFilter);
              }}
              aria-label="Room visibility"
              style={{ minWidth: 150 }}
            >
              <option value="active">Active only</option>
              <option value="archived">Archived</option>
              <option value="all">Active + archived</option>
            </Select>
            {pinnedBucketIds.length ? <Btn size="sm" onClick={clearBucketPins}>Clear pinned ({pinnedBucketIds.length})</Btn> : null}
          </>
        }
      >
        <BucketTable
          buckets={orderedBuckets}
          archiveFilter={bucketArchiveFilter}
          links={bucketLinks}
          primaryIntakeByBucket={primaryIntakeByBucket}
          deletingId={deletingId}
          restoringId={restoringBucketId}
          isPinned={isBucketPinned}
          onTogglePin={toggleBucketPin}
          onSelect={(id) => openBucket(id)}
          onOpenVendors={openVendorAssignment}
          onConvertToLead={setConvertLeadBucket}
          onLinkIntake={setLinkBucket}
          onOpenLinkedFile={openLinkedFile}
          onDelete={setDeleteReviewBucket}
          onRestore={(bucket) => restoreBucket(bucket)}
        />
      </TableWorkspace> : null}

      {convertLeadBucket ? (
        <ConvertToLeadModal
          bucket={convertLeadBucket}
          busy={convertLeadBusy}
          error={convertLeadError}
          onClose={() => {
            setConvertLeadBucket(null);
            setConvertLeadError(null);
          }}
          onConvert={convertBucketToLead}
        />
      ) : null}

      <Drawer
        open={deleteReviewBucket !== null}
        onClose={() => setDeleteReviewBucket(null)}
        width="md"
        title="Archive room"
        sub="Remove it from the active workspace without deleting its records."
        closeOnBackdrop={!deletingId}
        footer={<><Btn onClick={() => setDeleteReviewBucket(null)} disabled={Boolean(deletingId)}>Cancel</Btn><span className="sp" /><Btn onClick={() => deleteReviewBucket && deleteBucket(deleteReviewBucket)} disabled={Boolean(deletingId)} className="danger">{deletingId ? "Archiving..." : "Archive room"}</Btn></>}
      >
        <div className="grid">
          <div className="warnline"><b>{deleteReviewBucket?.name}</b> will leave the active room list. Its files, notes, sharing history, and audit activity are retained.</div>
          <div className="kv"><span>Actor</span><b>Current signed-in operator</b></div>
          <div className="kv"><span>Execution</span><b>Immediately after confirmation</b></div>
          <div className="kv"><span>Record deletion</span><b>None — this is archive only</b></div>
          <div className="kv"><span>Recovery</span><b>Documents → Archived → Restore room</b></div>
        </div>
      </Drawer>

      <Drawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        width="xl"
        title="New room"
        sub="Set up the room, choose the checklist, and invite uploaders."
        bodyClass="grid"
        // The ModalFrame this replaced had no backdrop-close and no Escape, so
        // adopting Drawer's defaults made a stray click on the scrim discard
        // the whole form — including upload access codes that have already been
        // generated and cannot be re-derived. Close it deliberately.
        closeOnBackdrop={false}
        bodyStyle={{ minHeight: 0, alignContent: "start" }}
        footer={
          createResult ? (
            <>
              <span className="sp" />
              <ActionIcon icon="copy" label="Copy all upload links and access codes" onClick={() => copyText(createResult.links.map((link) => `${link.name}: ${link.url}\nAccess code: ${link.passcode}`).join("\n\n"))} />
              <Btn variant="pri" onClick={() => setCreateOpen(false)}>Done</Btn>
            </>
          ) : (
            <>
              <span className="sp" />
              <Btn onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</Btn>
              <Btn variant="pri" style={{ minWidth: 142, justifyContent: "center" }} onClick={createBucketWorkflow} disabled={busy || !bucketForm.name.trim()}>
                {busy ? (
                  <>
                    <Icon name="refresh" size={14} />
                    Creating...
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={14} />
                    Create bucket
                  </>
                )}
              </Btn>
            </>
          )
        }
      >
        {createResult ? (
          <>
            {createStatus ? <CreateStatusBanner status={createStatus} /> : null}
            <Panel
              title="Upload invites created"
              actions={<span className="tag">{createResult.links.length} link{createResult.links.length === 1 ? "" : "s"}</span>}
            >
              <div className="grid g8">
                {createResult.links.map((link) => (
                  <div key={link.id} className="itemrow">
                    <div className="grow">
                      <strong>{link.name}</strong>
                      <div className="sub">{link.email || "No email entered"}</div>
                      <div style={{ marginTop: 4 }}>Upload access code: <strong>{link.passcode}</strong></div>
                      <code className="sub" style={{ display: "block", overflowWrap: "anywhere", marginTop: 4 }}>{link.url}</code>
                    </div>
                    <ActionIcon icon="copy" label={`Copy upload link and access code for ${link.name}`} onClick={() => copyText(`Upload link: ${link.url}\nAccess code: ${link.passcode}`)} />
                  </div>
                ))}
              </div>
            </Panel>
          </>
        ) : (
          <>
            {createStatus ? <CreateStatusBanner status={createStatus} /> : null}
            <Panel>
              <WorkflowHeader step="1" title="Room details" />
              <div className="fldgrid two mt">
                <Input placeholder="Room name" value={bucketForm.name} onChange={(e) => setBucketForm({ ...bucketForm, name: e.target.value })} />
                <Input placeholder="Client / borrower" value={bucketForm.client_name} onChange={(e) => setBucketForm({ ...bucketForm, client_name: e.target.value })} />
                <Select value={bucketForm.bucket_type} onChange={(e) => setBucketForm({ ...bucketForm, bucket_type: e.target.value })}>
                  {BUCKET_TYPES.map((type) => <option key={type} value={type}>{bucketTypeLabel(type)}</option>)}
                </Select>
                <Input placeholder="Purpose, deal, or package" value={bucketForm.purpose} onChange={(e) => setBucketForm({ ...bucketForm, purpose: e.target.value })} />
                <Textarea
                  style={{ gridColumn: "1 / -1", minHeight: 74 }}
                  placeholder="Description optional"
                  value={bucketForm.description}
                  onChange={(e) => setBucketForm({ ...bucketForm, description: e.target.value })}
                />
              </div>
            </Panel>

            <Panel>
              <WorkflowHeader step="2" title="Request files" />
              <div className="mt" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 10, alignItems: "center" }}>
                <Select
                  value={createPackage}
                  onChange={(e) => {
                    setCreatePackage(e.target.value as PackageKey);
                    setCreateChecked({});
                  }}
                >
                  <option value="standard">Standard Lending File</option>
                  <option value="urchoice">UrChoice Dealer Funding</option>
                </Select>
                <Btn onClick={() => setCustomDocOpen((value) => !value)} aria-expanded={customDocOpen}>
                  <Icon name="plus" size={14} />
                  Other
                </Btn>
                <span className="sub">{selectedCreateDocs.length} selected</span>
              </div>
              {customDocOpen ? (
                <div className="card mt">
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 10, alignItems: "center" }}>
                    <Input
                      placeholder="Other document option"
                      value={customDocDraft.name}
                      onChange={(e) => setCustomDocDraft({ ...customDocDraft, name: e.target.value })}
                    />
                    <label className={cx("pick", customDocDraft.allow_multiple_files && "on")} style={{ whiteSpace: "nowrap" }}>
                      <input
                        type="checkbox"
                        checked={customDocDraft.allow_multiple_files}
                        onChange={(e) => setCustomDocDraft({ ...customDocDraft, allow_multiple_files: e.target.checked })}
                      />
                      Multi-file
                    </label>
                    <Btn onClick={addCustomDoc} disabled={!customDocDraft.name.trim()}>
                      <Icon name="plus" size={14} />
                      Add option
                    </Btn>
                    <Textarea
                      style={{ gridColumn: "1 / -1", minHeight: 70 }}
                      placeholder="Description optional"
                      value={customDocDraft.description}
                      onChange={(e) => setCustomDocDraft({ ...customDocDraft, description: e.target.value })}
                    />
                  </div>
                </div>
              ) : null}
              <div className="mt" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 10, alignItems: "center" }}>
                {/* Inset magnifier again: the icon's offset and the text
                    inset that clears it are geometry, not decoration. */}
                <div style={{ position: "relative" }}>
                  <Icon name="search" size={14} style={{ position: "absolute", left: 11, top: 10, color: "var(--muted)" }} />
                  <Input
                    style={{ width: "100%", paddingLeft: 32 }}
                    placeholder="Search request options"
                    value={createDocSearch}
                    onChange={(e) => setCreateDocSearch(e.target.value)}
                  />
                </div>
                <div className="row">
                  <IconBtn
                    onClick={() => setCreateDocPage((page) => Math.max(0, page - 1))}
                    disabled={safeCreateDocPage === 0}
                    aria-label="Previous request options page"
                    title="Previous"
                  >
                    <Icon name="chevL" size={14} />
                  </IconBtn>
                  <span className="sub num" style={{ minWidth: 46, textAlign: "center" }}>
                    {safeCreateDocPage + 1} / {createDocPageCount}
                  </span>
                  <IconBtn
                    onClick={() => setCreateDocPage((page) => Math.min(createDocPageCount - 1, page + 1))}
                    disabled={safeCreateDocPage >= createDocPageCount - 1}
                    aria-label="Next request options page"
                    title="Next"
                  >
                    <Icon name="chevR" size={14} />
                  </IconBtn>
                </div>
              </div>
              {/* Five-across tile grid with a floor on the row height, so a
                  document with a description does not make its row twice the
                  height of the four beside it. */}
              <div className="mt pickgrid" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gridAutoRows: "minmax(108px, auto)", gap: 8 }}>
                {filteredCreateDocs.length === 0 ? (
                  <div className="hintbox" style={{ gridColumn: "1 / -1" }}>
                    No request options match your search.
                  </div>
                ) : pagedCreateDocs.map((doc) => (
                  <div
                    key={doc.id}
                    role="checkbox"
                    aria-checked={!!createChecked[doc.id]}
                    tabIndex={0}
                    className={cx("pick top", createChecked[doc.id] && "on")}
                    onClick={() => toggleCreateDoc(doc.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        toggleCreateDoc(doc.id);
                      }
                    }}
                  >
                    <input type="checkbox" checked={!!createChecked[doc.id]} readOnly tabIndex={-1} />
                    <span className="grow">
                      <span style={{ display: "block", fontWeight: 650 }}>{doc.name}</span>
                      <span className="sub">{doc.category || "Standard Lending File"}</span>
                      {doc.description ? <span className="sub" style={{ display: "block", marginTop: 4 }}>{doc.description}</span> : null}
                      {doc.allow_multiple_files ? <span className="sub" style={{ display: "block", marginTop: 4 }}>Multiple files allowed</span> : null}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel>
              <WorkflowHeader
                step="3"
                title="Invite uploaders"
                subtitle="Add the people who should receive upload links for this bucket. You can add more than one."
              />
              <div className="mt" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 10 }}>
                <Input placeholder="Person or company name" value={createInviteDraft.recipient_name} onChange={(e) => setCreateInviteDraft({ ...createInviteDraft, recipient_name: e.target.value })} />
                <Input placeholder="Email optional" value={createInviteDraft.recipient_email} onChange={(e) => setCreateInviteDraft({ ...createInviteDraft, recipient_email: e.target.value })} />
                <Input
                  placeholder="6-digit access code"
                  aria-label="Upload access code (6 digits)"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={ACCESS_PIN_LENGTH}
                  autoComplete="off"
                  value={createInviteDraft.passcode}
                  onChange={(e) => setCreateInviteDraft({ ...createInviteDraft, passcode: normalizeAccessPin(e.target.value) })}
                />
                <Btn onClick={() => setCreateInviteDraft({ ...createInviteDraft, passcode: generateAccessPin() })}>
                  Generate code
                </Btn>
                <Btn onClick={addCreateInvite} disabled={!createInviteDraft.recipient_name.trim() || Boolean(accessPinProblem(createInviteDraft.passcode))}>
                  <Icon name="plus" size={14} />
                  Add invite
                </Btn>
                <span className="sub" style={{ alignSelf: "center" }}>Send this code with the upload link.</span>
              </div>
              {accessPinProblem(createInviteDraft.passcode) ? <div className="warnline mt" role="alert">{accessPinProblem(createInviteDraft.passcode)}</div> : null}
              {createInvites.length ? (
                <div className="grid g8 mt">
                  {createInvites.map((invite) => (
                    <div key={invite.id} className="itemrow">
                      <div className="grow">
                        <strong>{invite.recipient_name}</strong>
                        <div className="sub">{invite.recipient_email || "No email entered"}</div>
                        <div style={{ marginTop: 2 }}>Upload access code: <strong>{invite.passcode}</strong></div>
                      </div>
                      <IconBtn
                        onClick={() => setCreateInvites((rows) => rows.filter((row) => row.id !== invite.id))}
                        aria-label={`Remove ${invite.recipient_name}`}
                        title="Remove invite"
                      >
                        <Icon name="x" size={14} />
                      </IconBtn>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="sub mt">
                Upload links are created after the bucket is created. Leave this blank if you only want to set up the bucket for now.
              </div>
            </Panel>
          </>
        )}
      </Drawer>

      {detail && !bucketDetailMinimized && (!embedded || !embeddedLoading && !embeddedError && !embeddedClosed && me?.role === Role.SUPER_ADMIN) ? (
        <ModalFrame
          title={
            <span className="bucket-detail-title">
              <span className="trunc">{detail.name}</span>
              {detailArchived ? <CellChip tone="mut">{bucketArchiveLabel(detail) || "Archived"}</CellChip> : <IconBtn
                onClick={() => openBucketEdit(detail)}
                aria-label="Edit room details"
                title="Rename room"
              >
                <Icon name="pencil" size={14} />
              </IconBtn>}
            </span>
          }
          subtitle={`${detail.client_name || "No client"} | ${detail.purpose || "No purpose"} | ${bucketTypeLabel(detail.bucket_type)}`}
          onClose={closeBucketDetail}
          action={
            <div className="row">
              {!detailArchived ? <IconBtn
                className={cx(detailFocus === "vendors" && "pri")}
                aria-pressed={detailFocus === "vendors"}
                onClick={showVendorSettings}
                aria-label="Open vendor access settings"
                title="Vendor access - login required"
              >
                <Icon name="user" size={16} />
              </IconBtn> : (
                <ActionIcon
                  icon="refresh"
                  label={`Restore room ${detail.name}`}
                  tone="pri"
                  onClick={() => restoreBucket(detail)}
                  busy={restoringBucketId === detail.id}
                />
              )}
              {!embedded && !detailArchived ? <><ActionIcon
                icon="bolt"
                onClick={() => detail && setConvertLeadBucket(detail)}
                label="Convert to AI Underwriter Lead"
                tooltip="Create a file from this room"
              />
              <ActionIcon
                icon="link"
                onClick={() => detail && setLinkBucket(detail)}
                label="Link room to file"
                tooltip="Link this room to an existing file"
              /></> : null}
              {detail.linked_files?.[0] ? (
                <ActionIcon
                  icon="external"
                  tone="pri"
                  label={embedded ? "Return to intake" : `Open linked ${detail.linked_files[0].label}`}
                  onClick={() => openLinkedFile(detail.linked_files![0])}
                  tooltip={embedded ? "Return to intake" : `Open ${detail.linked_files[0].kind}`}
                />
              ) : null}
              {!detailArchived ? <div ref={shareMenuRef} className="popwrap">
                <ActionIcon
                  icon="link"
                  tone={sharePopupOpen ? "pri" : "default"}
                  aria-expanded={sharePopupOpen}
                  onClick={() => {
                    setSharePopupOpen((value) => !value);
                  }}
                  label="Create no-login share link"
                  tooltip="Third-party share link - no login"
                />
                {sharePopupOpen ? (
                  <div
                    className="panel"
                    // Anchored geometry, plus a lifted shadow: this panel floats
                    // over the page rather than sitting in it, and `.panel`'s
                    // in-flow elevation is not enough to separate it.
                    style={{
                      position: "absolute",
                      top: 40,
                      right: 0,
                      width: "min(560px, calc(100vw - 32px))",
                      maxHeight: "calc(100vh - 128px)",
                      zIndex: 5,
                      boxShadow: "var(--sh2)",
                    }}
                  >
                    <div className="panel-h">
                      <div className="grow">
                        <b>Bank / third-party share link</b>
                        <div className="sub">No account login. Send a secure link plus access code.</div>
                      </div>
                      <IconBtn onClick={() => setSharePopupOpen(false)} aria-label="Close share popup">
                        <Icon name="x" size={14} />
                      </IconBtn>
                    </div>
                    <div className="panel-b grid g10" style={{ overflowY: "auto" }}>
                      <Callout tone="acc">
                        <b>This creates a share link, not a vendor account.</b>
                        <div className="sub">
                          Use this for banks, lenders, and one-time third parties. For account-based vendor access, use the Vendors section.
                        </div>
                      </Callout>
                      {createdShareLinks.length ? (
                        <PanelBox className="tone-ok grid g8">
                          <b>Share link ready</b>
                          {createdShareLinks.map((share) => (
                            <div key={share.id} className="grid g6" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                              <b>{share.recipient_name}</b>
                              <div className="sub">
                                {share.files?.length ?? 0} files | {share.can_download ? "download allowed" : "view only"} | no login required
                              </div>
                              <div className="row">
                                <ActionIcon icon="link" label={`Copy share link for ${share.recipient_name}`} onClick={() => copyShareLink(share)} />
                                <ActionIcon icon="copy" label={`Copy share link and access code for ${share.recipient_name}`} onClick={() => copyShareInvite(share)} />
                                <ActionIcon icon="mail" label={`Email share link for ${share.recipient_name} from my Gmail`} onClick={() => openEmailShare(share)} />
                              </div>
                            </div>
                          ))}
                          <Btn onClick={() => setCreatedShareLinks([])}>
                            Create another share
                          </Btn>
                        </PanelBox>
                      ) : null}
                      {visibleFiles.length === 0 ? (
                        <div className="hintbox">Upload files before creating share links.</div>
                      ) : null}
                      <div className="grid g8" style={{ maxHeight: 560, overflowY: "auto" }}>
                        {shareViewers.map((viewer, index) => (
                          <div key={viewer.id} className="card grid g8">
                            <div className="row">
                              <strong className="grow">Viewer {index + 1}</strong>
                              <IconBtn onClick={() => removeShareViewer(viewer.id)} disabled={shareViewers.length === 1} aria-label={`Remove viewer ${index + 1}`}>
                                <Icon name="x" size={13} />
                              </IconBtn>
                            </div>
                            <Input placeholder="Viewer name" value={viewer.recipient_name} onChange={(event) => updateShareViewer(viewer.id, { recipient_name: event.target.value })} />
                            <Input placeholder="Viewer email optional" value={viewer.recipient_email} onChange={(event) => updateShareViewer(viewer.id, { recipient_email: event.target.value })} />
                            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 8 }}>
                              <Input
                                placeholder="6-digit access code"
                                aria-label={`Access code for viewer ${index + 1} (6 digits)`}
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={ACCESS_PIN_LENGTH}
                                autoComplete="off"
                                value={viewer.passcode}
                                onChange={(event) => updateShareViewer(viewer.id, { passcode: normalizeAccessPin(event.target.value) })}
                              />
                              <Btn onClick={() => generateShareCode(viewer.id)}>Generate</Btn>
                            </div>
                            {accessPinProblem(viewer.passcode) ? <div className="warnline" role="alert">{accessPinProblem(viewer.passcode)}</div> : null}
                            {/* Passcode-share permissions: `can_download` only.
                                A passcode share has no notes and no task
                                proposals — those belong to vendor access. */}
                            <div className="fldgrid two">
                              <label className={cx("pick", viewer.can_download && "on")}>
                                <span className="grow">
                                  <strong style={{ display: "block" }}>Allow download</strong>
                                  <span className="sub">Otherwise preview only.</span>
                                </span>
                                <input type="checkbox" checked={viewer.can_download} onChange={(event) => updateShareViewer(viewer.id, { can_download: event.target.checked })} />
                              </label>
                              <label className="pick">
                                <span className="grow">
                                  <strong style={{ display: "block" }}>Expires</strong>
                                  <span className="sub">Default 7 days.</span>
                                </span>
                                <Select style={{ width: 92 }} value={viewer.expires_days} onChange={(event) => updateShareViewer(viewer.id, { expires_days: Number(event.target.value) })}>
                                  <option value={1}>1 day</option>
                                  <option value={7}>7 days</option>
                                  <option value={14}>14 days</option>
                                  <option value={30}>30 days</option>
                                </Select>
                              </label>
                            </div>
                            {renderShareFilePicker({
                              selectedIds: viewer.file_ids,
                              search: viewer.file_search,
                              onSearch: (value) => updateShareViewer(viewer.id, { file_search: value }),
                              onToggle: (fileId) => toggleShareViewerFile(viewer.id, fileId),
                              onSetSelected: (fileIds) => setShareViewerFileIds(viewer.id, fileIds),
                            })}
                          </div>
                        ))}
                      </div>
                      <Btn onClick={addShareViewer}>
                        <Icon name="plus" size={14} />
                        Add another user
                      </Btn>
                      <Btn variant="pri" style={{ width: "100%", justifyContent: "center" }} onClick={() => createShareLinks().catch((e) => setNotice(readableError(e)))} disabled={!canCreateShareLinks}>
                        {busy ? "Creating links..." : "Create share links"}
                      </Btn>
                    </div>
                  </div>
                ) : null}
              </div> : null}
              {!detailArchived ? <div ref={publicShareMenuRef} className="popwrap">
                <ActionIcon
                  icon="external"
                  tone={publicSharePopupOpen ? "pri" : "default"}
                  aria-expanded={publicSharePopupOpen}
                  onClick={() => {
                    setPublicSharePopupOpen((value) => !value);
                  }}
                  label="Create public link, no login or code"
                  tooltip="Public link - no login, no code"
                />
                {publicSharePopupOpen ? (
                  <div
                    className="panel"
                    // Same anchored, lifted geometry as the bank-share popover.
                    style={{
                      position: "absolute",
                      top: 40,
                      right: 0,
                      width: "min(560px, calc(100vw - 32px))",
                      maxHeight: "calc(100vh - 128px)",
                      zIndex: 5,
                      boxShadow: "var(--sh2)",
                    }}
                  >
                    <div className="panel-h">
                      <div className="grow">
                        <b>Public link</b>
                        <div className="sub">No login, no access code. Opens immediately for anyone with the link.</div>
                      </div>
                      <IconBtn onClick={() => setPublicSharePopupOpen(false)} aria-label="Close public link popup">
                        <Icon name="x" size={14} />
                      </IconBtn>
                    </div>
                    <div className="panel-b grid g10" style={{ overflowY: "auto" }}>
                      <Callout tone="warn">
                        <b>Use this only for trusted recipients.</b>
                        <div className="sub">
                          Anyone with this link can view/download the selected files — there is no access code. Intended for sending files to other banks or lenders.
                        </div>
                      </Callout>
                      {createdPublicShareLinks.length ? (
                        <PanelBox className="tone-ok grid g8">
                          <b>Public link ready</b>
                          {createdPublicShareLinks.map((share) => (
                            <div key={share.id} className="grid g6" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                              <b>{share.recipient_name || "Public link"}</b>
                              <div className="sub">
                                {share.files?.length ?? 0} files | {share.can_download ? "download allowed" : "view only"} | no login or code required
                              </div>
                              {share.share_url ? (
                                <a
                                  className="linky trunc"
                                  style={{ display: "block" }}
                                  href={share.share_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {share.share_url}
                                </a>
                              ) : null}
                              <div className="row">
                                <ActionIcon icon={copiedPublicShareId === share.id ? "check" : "copy"} label={`${copiedPublicShareId === share.id ? "Copied public link" : "Copy public link"} for ${share.recipient_name || "recipient"}`} onClick={() => copyPublicShareLink(share).catch(() => undefined)} />
                              </div>
                            </div>
                          ))}
                          <Btn onClick={() => setCreatedPublicShareLinks([])}>
                            Create another public link
                          </Btn>
                        </PanelBox>
                      ) : null}
                      {visibleFiles.length === 0 ? (
                        <div className="hintbox">Upload files before creating public links.</div>
                      ) : null}
                      <div className="grid g8" style={{ maxHeight: 560, overflowY: "auto" }}>
                        {publicShareViewers.map((viewer, index) => (
                          <div key={viewer.id} className="card grid g8">
                            <div className="row">
                              <strong className="grow">Link {index + 1}</strong>
                              <IconBtn onClick={() => removePublicShareViewer(viewer.id)} disabled={publicShareViewers.length === 1} aria-label={`Remove link ${index + 1}`}>
                                <Icon name="x" size={13} />
                              </IconBtn>
                            </div>
                            <Input placeholder="Recipient label, optional (e.g. First National Bank)" value={viewer.recipient_name} onChange={(event) => updatePublicShareViewer(viewer.id, { recipient_name: event.target.value })} />
                            {/* Public-link permissions: `can_download` only, and
                                no passcode at all — this is the mechanism with
                                the fewest controls, deliberately. */}
                            <div className="fldgrid two">
                              <label className={cx("pick", viewer.can_download && "on")}>
                                <span className="grow">
                                  <strong style={{ display: "block" }}>Allow download</strong>
                                  <span className="sub">Otherwise preview only.</span>
                                </span>
                                <input type="checkbox" checked={viewer.can_download} onChange={(event) => updatePublicShareViewer(viewer.id, { can_download: event.target.checked })} />
                              </label>
                              <label className="pick">
                                <span className="grow">
                                  <strong style={{ display: "block" }}>Expires</strong>
                                  <span className="sub">Default 7 days.</span>
                                </span>
                                <Select style={{ width: 92 }} value={viewer.expires_days} onChange={(event) => updatePublicShareViewer(viewer.id, { expires_days: Number(event.target.value) })}>
                                  <option value={1}>1 day</option>
                                  <option value={7}>7 days</option>
                                  <option value={14}>14 days</option>
                                  <option value={30}>30 days</option>
                                </Select>
                              </label>
                            </div>
                            {renderShareFilePicker({
                              selectedIds: viewer.file_ids,
                              search: viewer.file_search,
                              onSearch: (value) => updatePublicShareViewer(viewer.id, { file_search: value }),
                              onToggle: (fileId) => togglePublicShareViewerFile(viewer.id, fileId),
                              onSetSelected: (fileIds) => setPublicShareViewerFileIds(viewer.id, fileIds),
                            })}
                          </div>
                        ))}
                      </div>
                      <Btn onClick={addPublicShareViewer}>
                        <Icon name="plus" size={14} />
                        Add another link
                      </Btn>
                      <Btn variant="pri" style={{ width: "100%", justifyContent: "center" }} onClick={() => createPublicShareLinks().catch((e) => setNotice(readableError(e)))} disabled={!canCreatePublicShareLinks}>
                        {busy ? "Creating links..." : "Create public link"}
                      </Btn>
                    </div>
                  </div>
                ) : null}
              </div> : null}
              <IconBtn aria-label="Minimize room" title="Minimize" onClick={() => setBucketDetailMinimized(true)}>
                <span aria-hidden="true" className="workspace-minimize-glyph">-</span>
              </IconBtn>
            </div>
          }
        >
          {/* File review owns the workspace. The secondary controls start as a
              narrow rail and expand only when the operator asks for them. */}
          <div className={cx("bucket-detail-review-layout", !detailArchived && bucketUtilityRailCollapsed && "utility-collapsed")}>
            <div className="grid">
              {detailArchived ? (
                <Callout tone="acc" icon={<Icon name="vault" size={17} />}>
                  <b>Archived workspace — retained records are read only.</b>
                  <div className="sub" style={{ color: "inherit", marginTop: 3 }}>
                    Preview or download active retained files below. Restore the bucket before uploading, sharing, annotating, or restoring removed evidence.
                  </div>
                </Callout>
              ) : null}
              <Panel
                title="Uploaded documents"
                actions={
                  <div className="row bucket-file-panel-actions">
                    <span className="tag">{filteredBucketFiles.length} of {visibleFiles.length} shown</span>
                    <Select
                      value={bucketFileSort}
                      onChange={(event) => setBucketFileSort(event.target.value as BucketFileSort)}
                      aria-label="Sort uploaded documents by upload time"
                    >
                      <option value="newest">Newest upload first</option>
                      <option value="oldest">Oldest upload first</option>
                    </Select>
                    <ActionIcon
                      icon="trash"
                      label={showDeletedFiles ? "Hide removed files" : `Show removed files (${deletedFiles.length})`}
                      onClick={() => setShowDeletedFiles((current) => !current)}
                      aria-expanded={showDeletedFiles}
                    />
                    {!detailArchived ? <ActionIcon
                      icon="upload"
                      label="Add files"
                      onClick={() => {
                        setBucketSectionsOpen((current) => ({ ...current, upload: true }));
                        window.setTimeout(() => adminFileInputRef.current?.click(), 0);
                      }}
                    /> : null}
                  </div>
                }
              >
                <div className="bucket-file-toolbar">
                  <div className="fieldwrap">
                    <Icon name="search" size={14} />
                    <Input
                      value={bucketFileQuery}
                      onChange={(event) => setBucketFileQuery(event.target.value)}
                      placeholder="Search files, uploader, task..."
                      aria-label="Search room files"
                    />
                  </div>
                  <Select value={bucketFileKind} onChange={(event) => setBucketFileKind(event.target.value as BucketFileKind)} aria-label="Filter file type">
                    <option value="all">All types</option>
                    <option value="pdf">PDF</option>
                    <option value="image">Images</option>
                    <option value="spreadsheet">Spreadsheets</option>
                    <option value="document">Documents</option>
                    <option value="other">Other</option>
                  </Select>
                  <Select value={bucketFileAssignment} onChange={(event) => setBucketFileAssignment(event.target.value as BucketFileAssignment)} aria-label="Filter file assignment">
                    <option value="all">All assignments</option>
                    <option value="requested">Requested tasks</option>
                    <option value="general">General uploads</option>
                  </Select>
                  <Select value={bucketFileStatus} onChange={(event) => setBucketFileStatus(event.target.value)} aria-label="Filter file status">
                    <option value="all">All statuses</option>
                    {bucketFileStatusOptions.map((status) => (
                      <option key={status} value={status}>{statusLabel(status)}</option>
                    ))}
                  </Select>
                </div>
                {visibleFiles.length ? (
                  <div className={cx("bucket-file-selection", selectedFiles.length > 0 && "on")} role="group" aria-label="Checked files">
                    <label className="bucket-file-share-toggle" title={allShownChecked ? "Uncheck every file shown" : "Check every file shown"}>
                      <input
                        type="checkbox"
                        checked={allShownChecked}
                        disabled={!filteredBucketFiles.length}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setShareFiles((current) => {
                            const next = { ...current };
                            for (const file of filteredBucketFiles) {
                              if (checked) next[file.id] = true;
                              else delete next[file.id];
                            }
                            return next;
                          });
                        }}
                        aria-label={allShownChecked ? "Uncheck every file shown" : "Check every file shown"}
                      />
                    </label>
                    {selectedFiles.length ? (
                      <>
                        <strong>{selectedFiles.length} checked</strong>
                        <span className="sub trunc grow">{fileNamesPreview(selectedFiles.map((file) => file.file_name))}</span>
                        <ActionIcon icon="download" label="Download checked files as a zip" onClick={() => downloadSelectedFiles().catch(() => undefined)} busy={archivingSelection} />
                        {!detailArchived ? (
                          <ActionIcon
                            icon="trash"
                            label="Remove checked files"
                            tone="danger"
                            onClick={() => removeSelectedFiles().catch(() => undefined)}
                            busy={removingSelection}
                            tooltip="Move the checked files to Removed files; the stored documents are kept"
                          />
                        ) : null}
                        <ActionIcon icon="x" label="Clear checked files" onClick={() => setShareFiles({})} />
                      </>
                    ) : (
                      <span className="sub grow">Check files to download them as one zip, share them, or remove them together.</span>
                    )}
                  </div>
                ) : null}
                <div className="bucket-file-list">
                  {visibleFiles.length === 0 ? (
                    <EmptyInline icon="file" title="No files uploaded yet" body="Upload files or send an invite; documents will appear here first." />
                  ) : filteredBucketFiles.length === 0 ? (
                    <EmptyInline icon="search" title="No files match" body="Adjust the search or filters to show more files." />
                  ) : filteredBucketFiles.map((file) => {
                    const retention = bucketFileRetentionPresentation(file);
                    return (
                    <div key={file.id} className={`itemrow bucket-file-row ${semanticStatusClass(file.status)}`}>
                      <label className="bucket-file-share-toggle" title={`Check ${file.file_name} to download, share or remove it with others`}>
                        <input
                          type="checkbox"
                          checked={!!shareFiles[file.id]}
                          onChange={(event) => setShareFiles((current) => ({ ...current, [file.id]: event.target.checked }))}
                          aria-label={`Check ${file.file_name}`}
                        />
                      </label>
                      <button
                        type="button"
                        className="bucket-file-open grow"
                        onClick={() => openFile(file, false)}
                        aria-label={`Preview ${file.file_name}`}
                        title={`Preview ${file.file_name}`}
                      >
                        <span className="grow">
                          <strong className="trunc" style={{ display: "block" }}>{file.file_name}</strong>
                          <span className="sub">
                            {requestedDocNameById.get(file.requested_document_id || "") || "General upload"} | {file.uploaded_by_name || "Unknown"} | {formatSize(file.size_bytes)} | Uploaded {formatDateTime(file.created_at)}
                          </span>
                          {retention ? (
                            <span className="sub" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4 }}>
                              <Icon name={retention.isRemovalBlocked ? "lock" : "audit"} size={12} aria-hidden="true" />
                              {retention.detail}
                            </span>
                          ) : null}
                        </span>
                      </button>
                      <CellChip tone={file.requested_document_id ? "acc" : "mut"}>{file.requested_document_id ? "task" : "general"}</CellChip>
                      {retention ? <CellChip tone={retention.isRemovalBlocked ? "warn" : retention.isRetained ? "acc" : "mut"}>{retention.badge}</CellChip> : null}
                      <div className="row">
                        <DocumentVersionControl file={file} readOnly={detailArchived} service={documentVersionService(call, `/buckets/admin/${detail.id}`, { extraInit: { uploader_name: me?.name || "File team" }, fileUrl: async (fileId, download) => {
                          const signed = await call<{ url: string }>(`/buckets/admin/${detail.id}/files/${fileId}/url?download=${download}`);
                          return signed.url;
                        } })} onChanged={async () => { await loadBucket(detail.id); await loadBuckets(); setNotice("New document version received. The latest version is being checked; previous uploads remain in history."); }} />
                        <ActionIcon icon="eye" label={`Preview ${file.file_name}`} onClick={() => openFile(file, false)} />
                        <ActionIcon icon="download" label={`Download ${file.file_name}`} onClick={() => openFile(file, true)} />
                        {!detailArchived ? <ActionIcon
                          icon={retention?.isRemovalBlocked ? "lock" : "trash"}
                          label={`Remove ${file.file_name}`}
                          tone="danger"
                          onClick={() => deleteFile(file).catch(() => undefined)}
                          disabled={deletingFileId === file.id || Boolean(retention?.isRemovalBlocked)}
                          busy={deletingFileId === file.id}
                          disabledReason={retention?.isRemovalBlocked ? retention.detail : undefined}
                          tooltip="Remove from active evidence; the retained file can be restored"
                        /> : <CellChip tone="mut">Read only</CellChip>}
                      </div>
                    </div>
                  );
                  })}
                </div>
                {showDeletedFiles ? (
                  <div className="grid g8 mt" aria-label="Removed bucket files">
                    <div className="row">
                      <div>
                        <strong>Removed files</strong>
                        <div className="sub">These documents were removed from active evidence, not erased. Recoverable records can be restored here.</div>
                      </div>
                      <span className="sp" />
                      <CellChip tone="mut">{deletedFiles.length}</CellChip>
                    </div>
                    {deletedFiles.length ? deletedFiles.map((file) => {
                      const recoverable = ["retained_soft_delete", "retained_package_artifact"].includes(file.delete_storage_status || "");
                      const retention = bucketFileRetentionPresentation(file);
                      return (
                        <div key={file.id} className="itemrow bucket-file-row">
                          <span className="grow">
                            <strong className="trunc" style={{ display: "block" }}>{file.file_name}</strong>
                            <span className="sub">
                              {formatSize(file.size_bytes)} | Removed {file.deleted_at ? formatDateTime(file.deleted_at) : "previously"}
                            </span>
                            {retention ? <span className="sub" style={{ display: "block", marginTop: 4 }}>{retention.detail}</span> : null}
                          </span>
                          {retention ? <CellChip tone={retention.isRemovalBlocked ? "warn" : retention.isRetained ? "acc" : "mut"}>{retention.badge}</CellChip> : null}
                          <CellChip tone={recoverable ? "ok" : "warn"}>{recoverable ? "retained" : "historical"}</CellChip>
                          {!detailArchived ? <ActionIcon
                            icon="refresh"
                            label={`Restore ${file.file_name}`}
                            tone="pri"
                            disabled={!recoverable || restoringFileId === file.id}
                            busy={restoringFileId === file.id}
                            disabledReason={!recoverable ? "The stored bytes were removed before recovery retention was enabled" : undefined}
                            tooltip="Restore this file to active evidence"
                            onClick={() => restoreFile(file).catch(() => undefined)}
                          /> : <CellChip tone="mut">Restore bucket to change</CellChip>}
                        </div>
                      );
                    }) : <EmptyInline icon="file" title="No removed files" body="Files removed from active evidence will appear here when their stored record is recoverable." />}
                  </div>
                ) : null}
              </Panel>

              {!detailArchived ? <Panel
                className={cx(!bucketSectionsOpen.upload && "bucket-panel-collapsed")}
                title="Upload on behalf"
                actions={bucketSectionActions(
                  "upload",
                  <span className="tag">
                    {adminUploadFiles.length} queued{adminUploadDraftStatus ? ` | ${adminUploadDraftStatus === "saving" ? "saving" : "saved"}` : ""}
                  </span>,
                )}
              >
                <input ref={adminFileInputRef} type="file" multiple hidden onChange={(event) => event.target.files && addAdminUploadFiles(event.target.files)} />
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8 }}>
                  <Input
                    placeholder="Uploaded for"
                    value={adminUploadForm.uploader_name}
                    onChange={(event) => setAdminUploadForm({ ...adminUploadForm, uploader_name: event.target.value })}
                  />
                  <Input
                    placeholder="Email optional"
                    value={adminUploadForm.uploader_email}
                    onChange={(event) => setAdminUploadForm({ ...adminUploadForm, uploader_email: event.target.value })}
                  />
                  <ActionIcon icon="upload" label="Choose files for upload" onClick={() => adminFileInputRef.current?.click()} disabled={adminUploading} />
                  <Textarea
                    style={{ gridColumn: "1 / -1", minHeight: 62 }}
                    placeholder="Internal note optional"
                    value={adminUploadForm.note}
                    onChange={(event) => setAdminUploadForm({ ...adminUploadForm, note: event.target.value })}
                  />
                </div>
                <div className="sub" style={{ marginTop: 7 }}>
                  Upload-on-behalf details autosave for this bucket and are applied to every queued file when uploaded.
                </div>
                {/* Drag state is a class modifier, not an inline branch:
                    `.dropzone.drag` is the same treatment the hover state gets. */}
                <div
                  className={cx("dropzone", "mt", isAdminUploadDragging && "drag")}
                  onClick={() => adminFileInputRef.current?.click()}
                  onDragOver={onAdminUploadDragOver}
                  onDragLeave={onAdminUploadDragLeave}
                  onDrop={onAdminUploadDrop}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      adminFileInputRef.current?.click();
                    }
                  }}
                >
                  <div className="row" style={{ justifyContent: "center" }}>
                    <Icon name="upload" size={18} />
                    <div style={{ textAlign: "left" }}>
                      <b style={{ display: "block" }}>Drop files here or choose files</b>
                      <span className="sub">Leave a file as General upload when it does not match a requested task.</span>
                    </div>
                  </div>
                </div>
                {adminUploadFiles.length ? (
                  <div className="grid g8 mt">
                    {adminUploadFiles.map((item) => (
                      <div key={item.id} className={cx("itemrow", item.status === "error" && "tone-bad")}>
                        <div className="grow">
                          <strong className="trunc" style={{ display: "block" }}>{item.file.name}</strong>
                          <span className="sub">
                            {formatSize(item.file.size)} | {item.message || statusLabel(item.status)}
                          </span>
                        </div>
                        <Select
                          style={{ width: 190 }}
                          value={item.requested_document_id}
                          onChange={(event) => updateAdminUploadFile(item.id, { requested_document_id: event.target.value, status: "ready", message: undefined, requiresRetarget: event.target.value ? false : item.requiresRetarget, errorKind: undefined })}
                          disabled={adminUploading || item.status === "uploaded"}
                          aria-label={`Assign ${item.file.name} to a requested document`}
                        >
                          <option value="" disabled={Boolean(item.requiresRetarget)}>{item.requiresRetarget ? "Choose the current request..." : "General upload / unmatched"}</option>
                          {detail.requested_documents.map((doc) => {
                            const alreadyUploaded = doc.status === "uploaded" && !doc.allow_multiple_files;
                            const linkedByQueuedFile = adminUploadFiles.some((file) => file.id !== item.id && file.requested_document_id === doc.id && file.status !== "error");
                            const disabled = alreadyUploaded || (!doc.allow_multiple_files && linkedByQueuedFile);
                            return <option key={doc.id} value={doc.id} disabled={disabled}>{doc.name}{disabled ? " - already used" : ""}</option>;
                          })}
                        </Select>
                        <ActionIcon icon="x" label={`Remove queued ${item.file.name}`} onClick={() => removeAdminUploadFile(item.id)} disabled={adminUploading || item.status === "uploaded"} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="hintbox mt">Choose files from your computer and assign them to a requested item or leave them as general uploads.</div>
                )}
                {adminUploadIssue ? (
                  <div className="mt">
                    <Callout tone="bad" icon={<Icon name="alert" size={18} />}>
                      <div role="alert" aria-live="assertive" aria-atomic="true">
                        <strong style={{ display: "block", fontSize: 14 }}>{adminUploadIssue.title}</strong>
                        <div className="sub" style={{ marginTop: 4, color: "inherit", lineHeight: 1.5 }}>
                          {adminUploadIssue.message}
                        </div>
                        <div className="row" style={{ marginTop: 12, flexWrap: "wrap", gap: 8 }}>
                          {adminUploadIssue.kind === "authentication" ? (
                            <a
                              className="btn"
                              href={SIGN_IN_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ minHeight: 44, justifyContent: "center" }}
                            >
                              <Icon name="external" size={14} />
                              Sign in again in a new tab
                            </a>
                          ) : null}
                          {adminUploadFiles.some(clientQueuedUploadCanSubmit) ? (
                            <Btn
                              variant="pri"
                              style={{ minHeight: 44, justifyContent: "center" }}
                              onClick={submitAdminUploads}
                              disabled={!canAdminUpload}
                            >
                              <Icon name="refresh" size={14} />
                              Retry queued files
                            </Btn>
                          ) : null}
                          {adminUploadNeedsRefresh ? (
                            <ActionIcon
                              icon="refresh"
                              label="Refresh file list"
                              tone="pri"
                              onClick={refreshAdminUploadList}
                              disabled={adminUploading}
                            />
                          ) : null}
                        </div>
                      </div>
                    </Callout>
                  </div>
                ) : null}
                {adminUploadStatus ? <div className="mt"><CreateStatusBanner status={adminUploadStatus} /></div> : null}
                <div className="row mt" style={{ justifyContent: "flex-end" }}>
                  <Btn variant="pri" style={{ minWidth: 148, justifyContent: "center" }} onClick={submitAdminUploads} disabled={!canAdminUpload}>
                    {adminUploading
                      ? adminUploadNeedsRefresh ? "Refreshing..." : "Uploading..."
                      : adminUploadIssue && adminUploadFiles.some(clientQueuedUploadCanSubmit) ? "Retry queued files" : "Upload files"}
                  </Btn>
                </div>
              </Panel> : null}

              <Panel
                className={cx(!bucketSectionsOpen.tasks && "bucket-panel-collapsed")}
                title="Checklist"
                actions={bucketSectionActions("tasks", <span className="tag">{detail.requested_documents.filter((doc) => doc.status === "requested").length} open</span>)}
              >
                <div className="grid g8">
                  {detail.requested_documents.length === 0 ? (
                    <EmptyInline icon="docCheck" title="Nothing on the checklist" body="Add the documents the client should send." />
                  ) : detail.requested_documents.map((doc) => (
                    <div key={doc.id} className="itemrow">
                      <div className="grow">
                        <strong>{doc.name}</strong>
                        <div className="sub">
                          {doc.category || "General"}{doc.required ? " | Required" : ""}{doc.allow_multiple_files ? " | Multiple files" : ""}{doc.source_kind === "rule" ? " | From a program rule" : doc.source_kind === "system" ? " | System" : " | Added by staff"}{doc.status === "closed" ? ` | Closed${doc.closed_reason === "bucket_archived" ? " when the room was archived" : ""}` : ""}
                        </div>
                        {doc.description ? <div className="sub" style={{ marginTop: 3 }}>{doc.description}</div> : null}
                      </div>
                      <CellChip tone={doc.status === "uploaded" ? "ok" : "mut"}>
                        {statusLabel(doc.status)}
                      </CellChip>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>

            {detailArchived ? (
              <aside className="grid bucket-utility-rail" aria-label="Archived bucket summary">
                <Panel title="Archived record" sub="Historical context stays available while changes remain locked.">
                  <div className="grid g8">
                    <div className="kv"><span>Archived</span><b>{formatDateTime(detail.archived_at)}</b></div>
                    <div className="kv"><span>Notes retained</span><b>{detail.notes.length}</b></div>
                    <div className="kv"><span>Activity entries</span><b>{activityTotal}</b></div>
                    <div className="kv"><span>Removed files</span><b>{deletedFiles.length}</b></div>
                    <Btn variant="pri" onClick={() => restoreBucket(detail)} disabled={restoringBucketId === detail.id}>
                      <Icon name="refresh" size={14} />
                      {restoringBucketId === detail.id ? "Restoring..." : "Restore to active work"}
                    </Btn>
                  </div>
                </Panel>
              </aside>
            ) : bucketUtilityRailCollapsed ? (
              <aside className="bucket-utility-rail-collapsed" aria-label="Bucket review tools">
                <button
                  type="button"
                  className="bucket-utility-rail-toggle"
                  onClick={() => setBucketUtilityRailCollapsed(false)}
                  aria-expanded="false"
                >
                  <Icon name="chevL" size={15} aria-hidden="true" />
                  <span>Review tools</span>
                </button>
              </aside>
            ) : (
            <aside className="grid bucket-utility-rail" aria-label="Bucket review tools">
              <div className="bucket-utility-rail-head">
                <div className="grow">
                  <b>Review tools</b>
                  <Sub>Notes, access, sharing, and activity</Sub>
                </div>
                <IconBtn
                  onClick={() => setBucketUtilityRailCollapsed(true)}
                  aria-label="Minimize bucket review tools"
                  title="Minimize review tools"
                >
                  <Icon name="chevR" size={15} />
                </IconBtn>
              </div>
              <Panel
                className={cx(!bucketSectionsOpen.notes && "bucket-panel-collapsed")}
                title="Notes"
                actions={bucketSectionActions("notes", <span className="tag">{detail.notes.length} notes</span>)}
              >
                <div className="thr">
                  {detail.notes.length === 0 ? (
                    <div className="thr-empty">No notes yet.</div>
                  ) : detail.notes.map((note) => (
                    // `.msg.internal` — dashed rather than tinted, because an
                    // internal note is the same person speaking off the record,
                    // not a fourth kind of participant.
                    <div key={note.id} className="msg internal">
                      <div className="msg-h">
                        <span className="msg-who">{note.author_name || "Admin"}</span>
                        <span className="msg-when">{formatDate(note.created_at)}</span>
                      </div>
                      <div className="msg-b">{note.content}</div>
                    </div>
                  ))}
                </div>
                <div className="composer">
                  <div className="composer-row">
                    <Input grow placeholder="Add admin note" value={adminNote} onChange={(e) => setAdminNote(e.target.value)} />
                    <Btn onClick={addNote} disabled={!adminNote.trim()}>Add</Btn>
                  </div>
                </div>
              </Panel>

              <Panel
                className={cx(!bucketSectionsOpen.invites && "bucket-panel-collapsed")}
                title="Client Upload Invites"
                actions={bucketSectionActions("invites", <span className="tag">{detail.upload_links?.length ?? 0} invites</span>)}
                bodyClass="grid g8"
              >
                <div className="sub">For clients or upload parties to add documents. Uses an upload link and access code.</div>
                <div className="fldgrid two">
                  <Input
                    placeholder="Client/uploader name"
                    value={uploadLinkDraft.recipient_name}
                    onChange={(event) => setUploadLinkDraft({ ...uploadLinkDraft, recipient_name: event.target.value })}
                  />
                  <Input
                    placeholder="Email optional"
                    value={uploadLinkDraft.recipient_email}
                    onChange={(event) => setUploadLinkDraft({ ...uploadLinkDraft, recipient_email: event.target.value })}
                  />
                  <Input
                    placeholder="6-digit access code"
                    aria-label="Upload access code (6 digits)"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={ACCESS_PIN_LENGTH}
                    autoComplete="off"
                    value={uploadLinkDraft.passcode}
                    onChange={(event) => setUploadLinkDraft({ ...uploadLinkDraft, passcode: normalizeAccessPin(event.target.value) })}
                  />
                  <div className="row">
                    <Btn onClick={() => setUploadLinkDraft({ ...uploadLinkDraft, passcode: generateAccessPin() })}>Generate</Btn>
                    <Btn variant="pri" onClick={() => createBucketUploadLink().catch((e) => setNotice(readableError(e)))} disabled={!uploadLinkDraft.recipient_name.trim() || Boolean(accessPinProblem(uploadLinkDraft.passcode))}>
                      Create
                    </Btn>
                  </div>
                </div>
                {accessPinProblem(uploadLinkDraft.passcode) ? <div className="warnline" role="alert">{accessPinProblem(uploadLinkDraft.passcode)}</div> : null}
                {(detail.upload_links ?? []).length === 0 ? (
                  <div className="hintbox">No upload links yet. Create one here to invite a client after bucket creation.</div>
                ) : (detail.upload_links ?? []).map((link) => {
                  const isOpen = expandedUploadLinkId === link.id;
                  const passcodeAvailable = Boolean(uploadLinkPasscodes[link.id] || link.passcode);
                  const isExpired = Boolean(link.expires_at && new Date(link.expires_at).getTime() <= Date.now());
                  const effectiveStatus = isExpired ? "Expired" : statusLabel(link.status);
                  return (
                    <div key={link.id} className={cx("disc", isOpen && "on", isExpired && "tone-bad")}>
                      <button
                        type="button"
                        onClick={() => setExpandedUploadLinkId(isOpen ? null : link.id)}
                        className="disc-h"
                        aria-expanded={isOpen}
                      >
                        <span className="grow">
                          <strong>{link.recipient_name}</strong>
                          <span className="sub trunc" style={{ display: "block" }}>
                            Client upload invite | {link.recipient_email || "No email"} | {link.completed_at ? "submitted" : "open"}
                          </span>
                        </span>
                        <CellChip tone={isExpired ? "bad" : "mut"}>{effectiveStatus}</CellChip>
                        <Icon name={isOpen ? "chevU" : "chevD"} size={14} />
                      </button>
                      {isOpen ? (
                        <div className="disc-b grid g8">
                          <div className="sub">
                            Upload link with access code | Created {formatDate(link.created_at)} | Expires {formatDate(link.expires_at)} | Completed {formatDateTime(link.completed_at)}
                          </div>
                          {link.upload_url ? <code className="sub" style={{ overflowWrap: "anywhere" }}>{link.upload_url}</code> : null}
                          {!passcodeAvailable ? (
                            <div className="hintbox">
                              This invite predates the recoverable access code, so the original cannot be
                              read back. Regenerate issues a new code — which stops the one the client
                              already has from working.
                            </div>
                          ) : null}
                          <div className="row">
                            <ActionIcon icon="link" label={`Copy upload link for ${link.recipient_name}`} onClick={() => copyUploadLink(link)} />
                            <ActionIcon icon="refresh" label={`Regenerate access code for ${link.recipient_name}`} onClick={() => regenerateUploadLinkPasscode(link).catch((e) => setNotice(String(e)))} />
                            <ActionIcon icon="copy" label={`Copy upload invite for ${link.recipient_name}`} onClick={() => copyUploadInvite(link)} disabled={!passcodeAvailable} disabledReason="Regenerate the access code to copy this invitation" />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </Panel>

              <div
                id="bucket-vendors-panel"
                // Data-derived: the header's vendor button scrolls you here, and
                // a ring is what tells you that you have arrived.
                style={{
                  scrollMarginTop: 18,
                  borderRadius: "var(--r)",
                  boxShadow: detailFocus === "vendors" ? "0 0 0 2px var(--accent)" : undefined,
                }}
              >
                <Panel
                  className={cx(!bucketSectionsOpen.vendors && "bucket-panel-collapsed")}
                  title="Vendor Accounts"
                  actions={bucketSectionActions("vendors", <span className="tag">{detail.vendor_access?.length ?? 0} vendors</span>)}
                  bodyClass="grid g8"
                >
                  <div className="sub">For recurring vendors who log in and see assigned buckets. This is not the bank share link workflow.</div>
                  <div className="card grid g8">
                    <Select
                      value={vendorDraft.vendor_user_id}
                      onChange={(event) => {
                        const vendor = vendors.find((row) => row.id === event.target.value);
                        setVendorDraft({
                          ...vendorDraft,
                          vendor_user_id: event.target.value,
                          vendor_name: vendor?.name ?? "",
                          vendor_email: vendor?.email ?? "",
                        });
                      }}
                    >
                      <option value="">New vendor or choose existing</option>
                      {vendors.map((vendor) => (
                        <option key={vendor.id} value={vendor.id}>{vendor.name} | {vendor.email}</option>
                      ))}
                    </Select>
                    <div className="fldgrid two">
                      <Input
                        placeholder="Vendor name"
                        value={vendorDraft.vendor_name}
                        onChange={(event) => setVendorDraft({ ...vendorDraft, vendor_user_id: "", vendor_name: event.target.value })}
                      />
                      <Input
                        placeholder="Vendor email"
                        value={vendorDraft.vendor_email}
                        onChange={(event) => setVendorDraft({ ...vendorDraft, vendor_user_id: "", vendor_email: event.target.value })}
                      />
                    </div>
                    <div className="fldgrid two">
                      <Select value={vendorDraft.file_scope} onChange={(event) => setVendorDraft({ ...vendorDraft, file_scope: event.target.value as VendorAccessDraft["file_scope"] })}>
                        <option value="all_active">All active files</option>
                        <option value="selected">Selected files</option>
                      </Select>
                      <Select value={vendorDraft.expires_days} onChange={(event) => setVendorDraft({ ...vendorDraft, expires_days: Number(event.target.value) })}>
                        <option value={1}>Expires 1 day</option>
                        <option value={7}>Expires 7 days</option>
                        <option value={14}>Expires 14 days</option>
                        <option value={30}>Expires 30 days</option>
                        <option value={0}>No expiration</option>
                      </Select>
                    </div>
                    {vendorDraft.file_scope === "selected" ? renderShareFilePicker({
                      selectedIds: vendorDraft.file_ids,
                      search: vendorDraft.file_search,
                      onSearch: (value) => setVendorDraft({ ...vendorDraft, file_search: value }),
                      onToggle: (fileId) => setVendorDraft({
                        ...vendorDraft,
                        file_ids: vendorDraft.file_ids.includes(fileId)
                          ? vendorDraft.file_ids.filter((id) => id !== fileId)
                          : [...vendorDraft.file_ids, fileId],
                      }),
                      onSetSelected: (fileIds) => setVendorDraft({ ...vendorDraft, file_ids: fileIds }),
                    }) : (
                      <div className="hintbox">Vendor will see all current and future active files in this bucket.</div>
                    )}
                    {/* New-vendor permission matrix: all five vendor flags, each
                        wired to its own key on `vendorDraft`. */}
                    <div className="fldgrid two">
                      <label className={cx("pick", vendorDraft.can_preview && "on")}>
                        <span className="grow">
                          <strong style={{ display: "block" }}>Preview</strong>
                          <span className="sub">Allow file previews.</span>
                        </span>
                        <input type="checkbox" checked={vendorDraft.can_preview} onChange={(event) => setVendorDraft({ ...vendorDraft, can_preview: event.target.checked })} />
                      </label>
                      <label className={cx("pick", vendorDraft.can_download && "on")}>
                        <span className="grow">
                          <strong style={{ display: "block" }}>Download</strong>
                          <span className="sub">Allow file downloads.</span>
                        </span>
                        <input type="checkbox" checked={vendorDraft.can_download} onChange={(event) => setVendorDraft({ ...vendorDraft, can_download: event.target.checked })} />
                      </label>
                      <label className={cx("pick", vendorDraft.can_add_notes && "on")}>
                        <span className="grow">
                          <strong style={{ display: "block" }}>Notes</strong>
                          <span className="sub">Allow comments.</span>
                        </span>
                        <input type="checkbox" checked={vendorDraft.can_add_notes} onChange={(event) => setVendorDraft({ ...vendorDraft, can_add_notes: event.target.checked })} />
                      </label>
                      <label className={cx("pick", vendorDraft.can_see_internal_notes && "on")}>
                        <span className="grow">
                          <strong style={{ display: "block" }}>Internal notes</strong>
                          <span className="sub">Show admin/internal notes.</span>
                        </span>
                        <input type="checkbox" checked={vendorDraft.can_see_internal_notes} onChange={(event) => setVendorDraft({ ...vendorDraft, can_see_internal_notes: event.target.checked })} />
                      </label>
                      <label className={cx("pick", vendorDraft.can_propose_tasks && "on")}>
                        <span className="grow">
                          <strong style={{ display: "block" }}>Propose tasks</strong>
                          <span className="sub">Requires admin approval.</span>
                        </span>
                        <input type="checkbox" checked={vendorDraft.can_propose_tasks} onChange={(event) => setVendorDraft({ ...vendorDraft, can_propose_tasks: event.target.checked })} />
                      </label>
                    </div>
                    <Btn variant="pri" onClick={() => createVendorAccess().catch((e) => setNotice(readableError(e)))}>
                      <Icon name="plus" size={14} />
                      Invite / assign vendor
                    </Btn>
                  </div>

                  {(detail.vendor_access ?? []).length === 0 ? (
                    <div className="hintbox">No vendors assigned. Vendors log in and see assigned buckets without passcodes.</div>
                  ) : (detail.vendor_access ?? []).map((access) => {
                    const files = vendorFilesFor(access);
                    const isOpen = expandedVendorAccessId === access.id;
                    const isExpired = Boolean(access.expires_at && new Date(access.expires_at).getTime() <= Date.now());
                    const isRevoked = access.status === "revoked";
                    const effectiveStatus = isRevoked ? "Revoked" : isExpired ? "Expired" : statusLabel(access.status);
                    return (
                      // The row itself carries the dead state. A revoked vendor
                      // in a list of live ones has to be findable without
                      // reading every badge in the column.
                      <div key={access.id} className={cx("disc", isOpen && "on", (isRevoked || isExpired) && "tone-bad")}>
                        <button
                          type="button"
                          onClick={() => setExpandedVendorAccessId(isOpen ? null : access.id)}
                          className="disc-h"
                          aria-expanded={isOpen}
                        >
                          <span className="grow">
                            <strong>{access.vendor_name || access.vendor_email || "Vendor"}</strong>
                            <span className="sub trunc" style={{ display: "block" }}>
                              Vendor login | {access.file_scope === "all_active" ? "All active files" : `${files.length} selected files`} | {access.can_download ? "downloads on" : "view only"}
                            </span>
                          </span>
                          <CellChip tone={isRevoked || isExpired ? "bad" : "mut"}>{effectiveStatus}</CellChip>
                          <Icon name={isOpen ? "chevU" : "chevD"} size={14} />
                        </button>
                        {isOpen ? (
                          <div className="disc-b grid g8">
                            <div className="sub">
                              {access.vendor_email || "No email"} | Downloads {access.download_count} | Expires {formatDate(access.expires_at)} | Last access {formatDateTime(access.last_accessed_at)}
                            </div>
                            <Callout tone="acc">
                              <div className="sub">
                                Vendor login link is reusable. Vendor access uses their app email login; there is no bucket password to retrieve.
                              </div>
                              <div className="row mt">
                                <ActionIcon icon="link" label={`Copy login link for ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => copyVendorLoginLink(access)} />
                                <ActionIcon icon="copy" label={`Copy invite for ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => copyVendorInvite(access)} />
                              </div>
                            </Callout>
                            {files.length ? (
                              <div className="sub trunc">
                                {files.slice(0, 3).map((file) => file.file_name).join(", ")}{files.length > 3 ? ` +${files.length - 3} more` : ""}
                              </div>
                            ) : null}
                            <div className="row">
                              <ActionIcon icon="mail" label={`Resend invite to ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => resendVendorInvite(access).catch((e) => setNotice(readableError(e)))} />
                              <ActionIcon icon="pencil" label={`Edit files for ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => openEditVendorFiles(access)} />
                              <ActionIcon icon="layers" label={`Share all active files with ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => patchVendorAccess(access, { file_scope: "all_active", file_ids: [] }).then(() => setNotice("Vendor now sees all active files.")).catch((e) => setNotice(readableError(e)))} />
                              {isRevoked ? (
                                <ActionIcon icon="refresh" label={`Reactivate access for ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => setVendorStatus(access, "active").catch((e) => setNotice(readableError(e)))} disabled={isExpired} disabledReason="Extend expired access before reactivating it" />
                              ) : (
                                <ActionIcon icon="x" tone="danger" label={`Revoke access for ${access.vendor_name || access.vendor_email || "vendor"}`} onClick={() => setVendorStatus(access, "revoked").catch((e) => setNotice(readableError(e)))} />
                              )}
                            </div>
                            {/* Live vendor-access matrix: the same five flags,
                                each PATCHed onto THIS access row by key. */}
                            <div className="fldgrid two">
                              {([
                                ["can_preview", "Preview"],
                                ["can_download", "Download"],
                                ["can_add_notes", "Notes"],
                                ["can_see_internal_notes", "Internal notes"],
                                ["can_propose_tasks", "Propose tasks"],
                              ] as const).map(([key, label]) => (
                                <label key={key} className={cx("pick", access[key] && "on")}>
                                  <span className="grow"><strong>{label}</strong></span>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(access[key])}
                                    onChange={(event) => patchVendorAccess(access, { [key]: event.target.checked }).catch((e) => setNotice(readableError(e)))}
                                  />
                                </label>
                              ))}
                            </div>
                            {editingVendorAccessId === access.id ? (
                              <div className="grid g8" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                                <strong>Edit vendor visible files</strong>
                                {renderShareFilePicker({
                                  selectedIds: editingVendorFileIds,
                                  search: editingVendorFileSearch,
                                  onSearch: setEditingVendorFileSearch,
                                  onToggle: (fileId) => setEditingVendorFileIds((ids) => ids.includes(fileId) ? ids.filter((id) => id !== fileId) : [...ids, fileId]),
                                  onSetSelected: setEditingVendorFileIds,
                                })}
                                <div className="row" style={{ justifyContent: "flex-end" }}>
                                  <Btn onClick={() => setEditingVendorAccessId(null)}>Cancel</Btn>
                                  <Btn variant="pri" onClick={() => saveEditedVendorFiles(access).catch((e) => setNotice(readableError(e)))} disabled={!editingVendorFileIds.length}>Save selected files</Btn>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </Panel>
              </div>

              <Panel
                className={cx(!bucketSectionsOpen.shares && "bucket-panel-collapsed")}
                title="Share Links - No Login"
                actions={bucketSectionActions("shares", <span className="tag">{detail.shares.length} links</span>)}
                bodyClass="grid g8"
              >
                <div className="sub">For banks, lenders, and one-time third parties. Send the secure link plus access code.</div>
                {detail.shares.length === 0 ? (
                  <div className="hintbox">No share links yet.</div>
                ) : detail.shares.map((share) => {
                  const files = shareFilesFor(share);
                  const isExpired = Boolean(share.expires_at && new Date(share.expires_at).getTime() <= Date.now());
                  const isRevoked = share.status === "revoked";
                  const effectiveStatus = isRevoked ? "Revoked" : isExpired ? "Expired" : statusLabel(share.status);
                  const passcodeAvailable = Boolean(sharePasscodes[share.id] || share.passcode);
                  const isOpen = expandedShareId === share.id;
                  return (
                    <div key={share.id} className={cx("disc", isOpen && "on", (isRevoked || isExpired) && "tone-bad")}>
                      <button
                        type="button"
                        onClick={() => setExpandedShareId(isOpen ? null : share.id)}
                        className="disc-h"
                        aria-expanded={isOpen}
                      >
                        <span className="grow">
                          <strong>{share.recipient_name}</strong>
                          <span className="sub trunc" style={{ display: "block" }}>
                            No login | access code required | {files.length} file{files.length === 1 ? "" : "s"} | {share.can_download ? "downloads on" : "view only"}
                          </span>
                        </span>
                        <CellChip tone={isRevoked || isExpired ? "bad" : "mut"}>{effectiveStatus}</CellChip>
                        <Icon name={isOpen ? "chevU" : "chevD"} size={14} />
                      </button>
                      {isOpen ? (
                        <div className="disc-b grid g8">
                          <div className="row top">
                            <div className="grow">
                              <div className="sub">No-login third-party share | {share.recipient_email || "No email"} | {files.length} file{files.length === 1 ? "" : "s"}</div>
                              <div className="sub">
                                {share.view_count} views | {share.download_count} downloads | {share.can_download ? "downloads on" : "view only"}
                              </div>
                              <div className="sub">
                                Expires {formatDate(share.expires_at)} | Last access {formatDateTime(share.last_accessed_at)}
                              </div>
                            </div>
                            {/* No status chip here: the collapsed row header
                                above already carries it, so expanding a share
                                showed the same word twice. The other two lists
                                (vendor access, upload links) show it once. */}
                          </div>
                          {files.length ? (
                            <div className="sub trunc">
                              {files.slice(0, 3).map((file) => file.file_name).join(", ")}{files.length > 3 ? ` +${files.length - 3} more` : ""}
                            </div>
                          ) : null}
                          <div className="row">
                            <ActionIcon icon="link" label={`Copy share link for ${share.recipient_name}`} onClick={() => copyShareLink(share)} />
                            <ActionIcon icon="refresh" label={`Regenerate access code for ${share.recipient_name}`} onClick={() => regenerateSharePasscode(share)} />
                            <ActionIcon icon="copy" label={`Copy share invite for ${share.recipient_name}`} onClick={() => copyShareInvite(share)} disabled={!passcodeAvailable} disabledReason="Regenerate the access code to copy this invitation" />
                            <ActionIcon icon="mail" label={`Email share link for ${share.recipient_name} from my Gmail`} onClick={() => openEmailShare(share)} disabled={!passcodeAvailable} disabledReason="Regenerate the access code before sharing this invitation" />
                            <ActionIcon icon="pencil" label={`Edit shared files for ${share.recipient_name}`} onClick={() => openEditShareFiles(share)} />
                            <Select
                              style={{ width: 118 }}
                              defaultValue=""
                              aria-label={`Extend the expiry of the share for ${share.recipient_name}`}
                              onChange={(event) => {
                                const days = Number(event.target.value);
                                if (days) void patchShare(share, { expires_at: shareExpiryDate(days) }).then(() => setNotice("Share expiration updated."));
                                event.currentTarget.value = "";
                              }}
                            >
                              <option value="">Extend</option>
                              <option value={1}>1 day</option>
                              <option value={7}>7 days</option>
                              <option value={14}>14 days</option>
                              <option value={30}>30 days</option>
                            </Select>
                            {isRevoked ? (
                              <ActionIcon icon="refresh" label={`Reactivate share for ${share.recipient_name}`} onClick={() => setShareStatus(share, "active")} disabled={isExpired} disabledReason="Extend the expired share before reactivating it" />
                            ) : (
                              <ActionIcon icon="x" tone="danger" label={`Revoke share for ${share.recipient_name}`} onClick={() => setShareStatus(share, "revoked")} />
                            )}
                          </div>
                          {editingShareId === share.id ? (
                            <div className="grid g8" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
                              <strong>Edit visible files</strong>
                              {renderShareFilePicker({
                                selectedIds: editingShareFileIds,
                                search: editingShareSearch,
                                onSearch: setEditingShareSearch,
                                onToggle: (fileId) => setEditingShareFileIds((ids) => ids.includes(fileId) ? ids.filter((id) => id !== fileId) : [...ids, fileId]),
                                onSetSelected: setEditingShareFileIds,
                              })}
                              <div className="row" style={{ justifyContent: "flex-end" }}>
                                <Btn onClick={() => setEditingShareId(null)}>Cancel</Btn>
                                <Btn variant="pri" onClick={() => saveEditedShareFiles(share)} disabled={!editingShareFileIds.length}>Save files</Btn>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </Panel>

              <Panel
                className={cx(!bucketSectionsOpen.activity && "bucket-panel-collapsed")}
                title="Activity"
                actions={bucketSectionActions("activity", <span className="tag">{activityTotal} total</span>)}
                bodyClass="grid g8"
              >
                <Input
                  value={activityFilters.q}
                  onChange={(event) => updateActivityFilters({ q: event.target.value })}
                  placeholder="Search activity"
                  aria-label="Search activity"
                />
                <div className="fldgrid two">
                  <Select value={activityFilters.action} onChange={(event) => updateActivityFilters({ action: event.target.value })} aria-label="Filter by action">
                    <option value="">All actions</option>
                    {ACTIVITY_ACTION_OPTIONS.map((action) => (
                      <option key={action} value={action}>{activityLabel(action)}</option>
                    ))}
                  </Select>
                  <Select value={activityFilters.actor_role} onChange={(event) => updateActivityFilters({ actor_role: event.target.value })} aria-label="Filter by role">
                    <option value="">All roles</option>
                    {ACTIVITY_ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>{statusLabel(role)}</option>
                    ))}
                  </Select>
                </div>
                <Select value={activityFilters.target_type} onChange={(event) => updateActivityFilters({ target_type: event.target.value })} aria-label="Filter by target">
                  <option value="">All targets</option>
                  {ACTIVITY_TARGET_OPTIONS.map((target) => (
                    <option key={target} value={target}>{statusLabel(target)}</option>
                  ))}
                </Select>
                <div className="fldgrid two">
                  <Input
                    type="date"
                    value={activityFilters.date_from}
                    onChange={(event) => updateActivityFilters({ date_from: event.target.value })}
                    aria-label="Activity from date"
                  />
                  <Input
                    type="date"
                    value={activityFilters.date_to}
                    onChange={(event) => updateActivityFilters({ date_to: event.target.value })}
                    aria-label="Activity to date"
                  />
                </div>
                <Btn
                  onClick={() => {
                    const filters = emptyActivityFilters();
                    setActivityFilters(filters);
                    void loadBucketActivity(detail.id, 0, filters);
                  }}
                >
                  Clear filters
                </Btn>
                {/* A floor on the list height so paging does not make the panel
                    — and the pager under it — jump up the page. */}
                <div className="grid g8" style={{ minHeight: 360, alignContent: "start" }}>
                  {activityLoading && activityRows.length === 0 ? (
                    <div className="hintbox">Loading activity...</div>
                  ) : activityRows.length === 0 ? (
                    <div className="hintbox">No activity matches these filters.</div>
                  ) : activityRows.map((item) => {
                    const isOpen = expandedActivityId === item.id;
                    return (
                      <div key={item.id} className={cx("disc", isOpen && "on")}>
                        <button
                          type="button"
                          onClick={() => setExpandedActivityId(isOpen ? null : item.id)}
                          className="disc-h"
                          aria-expanded={isOpen}
                        >
                          <span className="grow">
                            <strong>{activityLabel(item.action)}</strong>
                            <span className="sub trunc" style={{ display: "block" }}>
                              {activityActor(item)} | {formatDateTime(item.created_at)}
                            </span>
                          </span>
                          <Icon name={isOpen ? "chevU" : "chevD"} size={14} />
                        </button>
                        {isOpen ? (
                          <div className="disc-b">
                            {item.detail ? <div style={{ marginBottom: 6 }}>{item.detail}</div> : null}
                            <div className="sub">
                              {[item.target_type ? statusLabel(item.target_type) : null, item.target_id, item.ip_address].filter(Boolean).join(" | ")}
                            </div>
                            {item.user_agent ? <div className="sub" style={{ marginTop: 4, overflowWrap: "anywhere" }}>{item.user_agent}</div> : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <IconBtn
                    disabled={!canPageActivityBack}
                    onClick={() => detail && loadBucketActivity(detail.id, Math.max(0, activityOffset - ACTIVITY_PAGE_SIZE), activityFilters)}
                    aria-label="Previous activity page"
                    title="Previous"
                  >
                    <Icon name="chevL" size={15} />
                  </IconBtn>
                  <span className="sub num">
                    {activityPage} / {activityPageCount}
                  </span>
                  <IconBtn
                    disabled={!canPageActivityForward}
                    onClick={() => detail && loadBucketActivity(detail.id, activityOffset + ACTIVITY_PAGE_SIZE, activityFilters)}
                    aria-label="Next activity page"
                    title="Next"
                  >
                    <Icon name="chevR" size={15} />
                  </IconBtn>
                </div>
              </Panel>
            </aside>
            )}
          </div>
        </ModalFrame>
      ) : null}
      {detail ? (
        <Drawer
          open={editBucketOpen}
          onClose={() => {
            if (editBucketSaving) return;
            setEditBucketOpen(false);
            setEditBucketError(null);
          }}
          title="Edit room details"
          sub="A custom name changes only this workspace. Linked mode follows the source file business name."
          width="md"
          closeOnBackdrop={!editBucketSaving}
          footer={(
            <>
              <Btn
                onClick={() => {
                  setEditBucketOpen(false);
                  setEditBucketError(null);
                }}
                disabled={editBucketSaving}
              >
                Cancel
              </Btn>
              <span className="sp" />
              <Btn variant="pri" onClick={() => saveBucketEdit().catch((error) => setEditBucketError(readableError(error)))} disabled={editBucketSaving}>
                {editBucketSaving ? "Saving..." : "Save bucket"}
              </Btn>
            </>
          )}
        >
          <div className="grid g12">
            {editBucketError ? <div className="warnline">{editBucketError}</div> : null}
            <div className="row">
              <CellChip tone={detail.name_sync_mode === "linked" ? "ok" : "mut"}>{detail.name_sync_mode === "linked" ? "Following linked file" : "Custom bucket name"}</CellChip>
              {detail.linked_name ? <Sub>Linked file name: {detail.linked_name}</Sub> : <Sub>No canonical linked file name is available.</Sub>}
            </div>
            <Field label="Room name" req>
              <Input
                value={editBucketForm.name}
                onChange={(event) => setEditBucketForm((form) => ({ ...form, name: event.target.value }))}
                placeholder="Room name"
                autoFocus
              />
            </Field>
            {detail.linked_name && detail.name_sync_mode !== "linked" ? <ActionIcon icon="refresh" label="Reset to linked file name" onClick={() => void resetBucketNameToLinkedFile()} disabled={editBucketSaving} /> : null}
            <div className="fldgrid two">
              <Field label="Client / borrower label">
                <Input
                  value={editBucketForm.client_name}
                  onChange={(event) => setEditBucketForm((form) => ({ ...form, client_name: event.target.value }))}
                  placeholder="Client or borrower"
                />
              </Field>
              <Field label="Room type">
                <Select
                  value={editBucketForm.bucket_type}
                  onChange={(event) => setEditBucketForm((form) => ({ ...form, bucket_type: event.target.value }))}
                >
                  {/* A room an intake created keeps its own kind; the operator chooses only among the manual ones. */}
                  {(isBucketType(editBucketForm.bucket_type) && !OPERATOR_BUCKET_TYPES.includes(editBucketForm.bucket_type) ? [editBucketForm.bucket_type] : []).map((type) => <option key={type} value={type}>{bucketTypeLabel(type)}</option>)}
                  {OPERATOR_BUCKET_TYPES.map((type) => <option key={type} value={type}>{bucketTypeLabel(type)}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Purpose">
              <Input
                value={editBucketForm.purpose}
                onChange={(event) => setEditBucketForm((form) => ({ ...form, purpose: event.target.value }))}
                placeholder="Evidence, underwriting, bank package..."
              />
            </Field>
            <Field label="Description">
              <Textarea
                rows={4}
                value={editBucketForm.description}
                onChange={(event) => setEditBucketForm((form) => ({ ...form, description: event.target.value }))}
                placeholder="Internal context for this bucket"
              />
            </Field>
          </div>
        </Drawer>
      ) : null}
      {detail && bucketDetailMinimized ? (
        <div className={cx("workspace-minimized-dock", reviewFile && reviewMinimized && "workspace-minimized-dock--raised")} role="status" aria-live="polite">
          <button type="button" className="workspace-minimized-summary" onClick={() => setBucketDetailMinimized(false)}>
            <span className="workspace-minimized-mark">-</span>
            <span>
              <b>{detail.name}</b>
              <small>{detail.client_name ? `${detail.client_name} bucket workspace paused` : "Bucket workspace paused where you left off"}</small>
            </span>
          </button>
          <Btn size="sm" variant="pri" onClick={() => setBucketDetailMinimized(false)}>Resume</Btn>
          <IconBtn aria-label="Close minimized bucket workspace" title="Close" onClick={closeBucketDetail}>
            <Icon name="x" size={14} />
          </IconBtn>
        </div>
      ) : null}
      {!embedded ? <BucketIntakeLinkDrawer
        open={linkBucket !== null}
        onClose={() => setLinkBucket(null)}
        initialBucketId={linkBucket?.id}
        initialIntakeId={linkBucket ? primaryIntakeByBucket.get(linkBucket.id) : undefined}
        title="Link room to file"
      /> : null}
      {reviewFile ? (
        <BucketFileReviewPanel
          title="Admin file review"
          minimized={reviewMinimized}
          onMinimize={() => setReviewMinimized(true)}
          onDownload={() => {
            openFile(reviewFile, true).catch((error) => setNotice(readableError(error)));
          }}
          reviewKey={reviewFile.id}
          headerActions={detail ? <DocumentVersionControl file={reviewFile} readOnly={detailArchived} service={documentVersionService(call, `/buckets/admin/${detail.id}`, { extraInit: { uploader_name: me?.name || "File team" }, fileUrl: async (fileId, download) => (await call<{ url: string }>(`/buckets/admin/${detail.id}/files/${fileId}/url?download=${download}`)).url })} onChanged={async () => { await loadBucket(detail.id); await loadBuckets(); setReviewFile(null); setReviewMinimized(false); setNotice("New document version received. Open the latest upload to follow its analysis."); }} /> : null}
          loadReview={() => loadAdminReview(reviewFile)}
          saveAnnotation={detailArchived ? undefined : (payload) => saveAdminAnnotation(reviewFile, payload)}
          annotationsEnabled={!detailArchived}
          deleteLabel={reviewFileRetention?.isRemovalBlocked ? "Protected" : "Remove from active"}
          deleteDisabled={Boolean(reviewFileRetention?.isRemovalBlocked)}
          deleteTitle={reviewFileRetention?.isRemovalBlocked
            ? reviewFileRetention.detail
            : "Remove from active evidence; the retained file can be restored"}
          onDelete={detailArchived ? undefined : () => {
            deleteFile(reviewFile).catch(() => undefined);
          }}
          reviewContext={(
              <Callout tone={reviewFileRetention?.isRemovalBlocked ? "warn" : "acc"} icon={<Icon name={reviewFileRetention?.isRemovalBlocked || detailArchived ? "lock" : "vault"} size={15} />}>
                <b>{detailArchived ? "Archived record" : reviewFileRetention?.badge || "Recoverable removal"}</b>
                <div className="sub" style={{ color: "inherit", marginTop: 3 }}>
                  {detailArchived
                    ? `${reviewFileRetention?.detail || "This file remains retained."} Restore the bucket before changing evidence.`
                    : reviewFileRetention?.detail || "Removing this file only removes it from active evidence and revokes its shares. The stored document stays in Removed files and can be restored."}
                </div>
              </Callout>
          )}
          onClose={() => {
            setReviewMinimized(false);
            setReviewFile(null);
          }}
          files={visibleFiles}
          activeFileId={reviewFile.id}
          onSelectFile={(fileId) => {
            const next = visibleFiles.find((file) => file.id === fileId);
            if (next) {
              setReviewMinimized(false);
              setReviewFile(next);
            }
          }}
        />
      ) : null}
      {reviewFile && reviewMinimized ? (
        <div className="workspace-minimized-dock" role="status" aria-live="polite">
          <button type="button" className="workspace-minimized-summary" onClick={() => setReviewMinimized(false)}>
            <span className="workspace-minimized-mark">-</span>
            <span>
              <b>{reviewFile.file_name}</b>
              <small>{detail?.name ? `${detail.name} bucket review paused` : "Bucket review paused"}</small>
            </span>
          </button>
          <Btn size="sm" variant="pri" onClick={() => setReviewMinimized(false)}>Resume</Btn>
          <IconBtn
            aria-label="Close minimized bucket review"
            title="Close"
            onClick={() => {
              setReviewMinimized(false);
              setReviewFile(null);
            }}
          >
            <Icon name="x" size={14} />
          </IconBtn>
        </div>
      ) : null}
      <EmailComposer
        open={emailShare !== null}
        onClose={() => setEmailShare(null)}
        title="Email secure share access"
        defaultTo={emailShare?.recipient_email || ""}
        defaultSubject={detail ? `Secure documents — ${detail.name}` : "Secure documents"}
        defaultBody={emailShare ? shareEmailBody(emailShare) : ""}
        helpText="Sends from your connected Gmail (firm email fallback). The body already includes the secure link and one-time access code — edit anything before sending."
        onSend={sendShareEmail}
      />
    </div>
  );
}

type ConvertLeadVariant = "dealer" | "real_estate" | "main_street" | "mca_refinance";

// An operating business states its business profile; a real-estate file states
// the property the folder is about and has no business profile.
type ConvertLeadPayload = Partial<NewBusinessProfile> & {
  target_property_address?: string;
  variant: ConvertLeadVariant;
  full_name: string;
  email: string;
  phone: string;
  business_name?: string;
  // Main Street only. The bucket's documents stay as they are on this path, so
  // these steer the AI framing and the program screen rather than a checklist.
  intent?: string;
  notify_client: boolean;
};

/**
 * Link a document bucket to an AI-underwriter lead.
 *
 * This is the same `/admin/ai-underwriter-leads/from-bucket/{id}` call the flat
 * modal made — nothing new server-side. What changed is that it asks its three
 * questions in the order the answers actually depend on each other, and it
 * shows you what you are about to do before you do it.
 *
 * The flat form asked for the lead type in a select at the top and the client's
 * details underneath, which put a decision that CHANGES THE REST OF THE FORM
 * (Main Street adds two required fields) in the same visual weight as a
 * phone number. And it buried "email the client a secure login link now" — an
 * outward-facing action that sends real mail to a real person — as an unlabelled
 * checkbox between the form and the submit button. Here it is a reviewed
 * decision on the confirmation step, with the recipient address spelled out.
 *
 * Nothing is copied, re-uploaded or moved. The bucket keeps its files; the lead
 * reads them where they are. That is the sentence step 3 exists to say.
 */
const LEAD_VARIANTS: { value: ConvertLeadVariant; label: string; blurb: string }[] = [
  { value: "dealer", label: "Dealer", blurb: "Equipment and fleet finance through a dealer relationship." },
  { value: "real_estate", label: "Real estate", blurb: "An investor or entity borrowing against property." },
  { value: "main_street", label: "Main Street", blurb: "An operating business. Needs an industry and a use of funds so the AI screens it against the right programs." },
  { value: "mca_refinance", label: "MCA refinance", blurb: "Consolidating existing merchant cash advances." },
];

const LINK_STEPS = ["Lead type", "Borrower", "Review"];

function ConvertToLeadModal({
  bucket,
  busy,
  error,
  onClose,
  onConvert,
}: {
  bucket: Bucket;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConvert: (payload: ConvertLeadPayload) => void | Promise<void>;
}) {
  // Guess from the bucket's own type before making the operator choose. Each
  // variant has its own bucket_type, so this is usually right.
  const bucketType = (bucket.bucket_type || "").toLowerCase();
  const guessedVariant: ConvertLeadVariant = bucketType.includes("real_estate")
    ? "real_estate"
    : bucketType.includes("main_street")
      ? "main_street"
      : bucketType.includes("mca")
        ? "mca_refinance"
        : "dealer";
  const [step, setStep] = useState(1);
  const [variant, setVariant] = useState<ConvertLeadVariant>(guessedVariant);
  const [businessProfile, setBusinessProfile] = useState(emptyBusinessProfile);
  const [intent, setIntent] = useState<string>("working_capital");
  const [fullName, setFullName] = useState(bucket.client_name || "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState(bucket.client_name || "");
  const [propertyAddress, setPropertyAddress] = useState("");
  const [notifyClient, setNotifyClient] = useState(false);
  const [formError, setFormError] = useState("");
  // A real-estate file is about a property: it is asked for the property
  // address and never for the business profile.
  const asksProfile = asksBusinessProfile(variant);

  const fileCount = bucket.uploaded_file_count ?? bucket.file_count ?? 0;
  const variantLabel = LEAD_VARIANTS.find((v) => v.value === variant)?.label ?? variant;

  // Step 2 is the only step that can be incomplete. Checked on the way FORWARD
  // rather than on submit, so the operator is not told on the review screen
  // that something four fields back is wrong.
  function step2Problem(): string | null {
    if (!fullName.trim()) return "Client name is required.";
    if (!email.trim() || !email.includes("@")) return "A valid client email is required.";
    if (!phone.trim()) return "A client mobile number is required.";
    if (!validPhone(phone)) return "That number does not look complete. Enter a 10-digit US mobile, or include the country code for an international number.";
    return asksProfile ? newBusinessProfileProblem(businessProfile) : propertyAddressProblem(propertyAddress);
  }

  function goNext() {
    if (step === 2) {
      const problem = step2Problem();
      if (problem) {
        setFormError(problem);
        return;
      }
    }
    setFormError("");
    setStep((n) => Math.min(3, n + 1));
  }

  function submit() {
    const problem = step2Problem();
    if (problem) {
      setFormError(problem);
      setStep(2);
      return;
    }
    setFormError("");
    onConvert({
      variant,
      full_name: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      business_name: businessName.trim() || undefined,
      ...(asksProfile ? newBusinessProfileBody(businessProfile) : { target_property_address: cleanPropertyAddress(propertyAddress) }),
      intent: variant === "main_street" ? intent : undefined,
      notify_client: notifyClient,
    });
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width="md"
      title="Link to an AI Underwriter lead"
      sub={bucket.name}
      // The title is stable across all three steps, so no ariaLabel override
      // is needed here — the heading already names the dialog.
      footer={
        <>
          {formError || error ? (
            <span style={{ fontSize: 12, color: "var(--danger)" }}>{formError || error}</span>
          ) : null}
          <span style={{ flex: 1 }} />
          {step > 1 ? (
            <Btn onClick={() => { setFormError(""); setStep((n) => n - 1); }} disabled={busy}>
              Back
            </Btn>
          ) : (
            <Btn onClick={onClose} disabled={busy}>
              Cancel
            </Btn>
          )}
          {step < 3 ? (
            <Btn variant="pri" onClick={goNext}>
              Continue
            </Btn>
          ) : (
            <Btn variant="pri" onClick={submit} disabled={busy}>
              {busy ? "Linking…" : "Link to lead"}
            </Btn>
          )}
        </>
      }
    >
      <DrawerSteps steps={LINK_STEPS} current={step} />

      {step === 1 ? (
        <>
          <Sub>
            Picked from this bucket&apos;s own type. Change it if the file is really something else —
            it decides how the AI reads the documents and which programs it screens against.
          </Sub>
          <div style={{ marginTop: 12 }}>
            {LEAD_VARIANTS.map((v) => (
              <label key={v.value} className={cx("pick top", variant === v.value && "on")}>
                <input
                  type="radio"
                  name="lead-variant"
                  checked={variant === v.value}
                  onChange={() => setVariant(v.value)}
                  style={{ marginTop: 3, accentColor: "var(--accent)" }}
                />
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 13 }}>{v.label}</b>
                  <Sub>{v.blurb}</Sub>
                </span>
              </label>
            ))}
          </div>
        </>
      ) : null}

      {step === 2 ? (
        <div className="grid g10">
          {variant === "main_street" ? (
            <div className="fldgrid two">
              <Field label="What they need" hint="Required for Main Street.">
                <Select value={intent} onChange={(e) => setIntent(e.target.value)}>
                  {MAIN_STREET_INTENTS.map((i) => (
                    <option key={i.slug} value={i.slug}>{i.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
          <div className="fldgrid two">
            <Field label="Client full name" req={!fullName.trim()}>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
                className={cx(!fullName.trim() && "bad")}
              />
            </Field>
            <Field label="Client email" req={!email.trim() || !email.includes("@")}>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className={cx((!email.trim() || !email.includes("@")) && "bad")}
              />
            </Field>
            <Field label="Client mobile" req={!validPhone(phone)}>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(973) 555-0148"
                className={cx(!validPhone(phone) && "bad")}
              />
            </Field>
            <Field
              label={variant === "real_estate" ? "Investor / entity name" : "Business name"}
              hint="Optional."
            >
              <Input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            {!asksProfile ? (
              <div style={{ gridColumn: "1 / -1" }}>
                <Field label="Property address" req={!propertyAddress.trim()} hint="The property this folder's documents are about.">
                  <Input
                    aria-label="Property address"
                    value={propertyAddress}
                    maxLength={PROPERTY_ADDRESS_MAX}
                    autoComplete="off"
                    onChange={(e) => setPropertyAddress(e.target.value)}
                    placeholder="Number and street, city, state and ZIP"
                    className={cx(!propertyAddress.trim() && "bad")}
                  />
                </Field>
              </div>
            ) : null}
          </div>
          {asksProfile ? <BusinessProfileFields value={businessProfile} onChange={(patch) => setBusinessProfile((current) => ({ ...current, ...patch }))} /> : null}
        </div>
      ) : null}

      {step === 3 ? (
        <div className="grid g10">
          <Callout tone="acc" icon={<Icon name="docCheck" size={15} stroke={2.2} />}>
            <b style={{ fontSize: 13 }}>Nothing moves.</b>
            <Sub>
              The bucket keeps its {fileCount === 1 ? "file" : "files"} exactly where they are. The lead
              reads them in place — nothing is copied, re-uploaded, or removed from{" "}
              <strong>{bucket.name}</strong>.
            </Sub>
          </Callout>

          <Panel title="What gets linked">
            <div className="kv">
              <span className="lbl">Bucket</span>
              <span>{bucket.name}</span>
            </div>
            <div className="kv">
              <span className="lbl">Files the AI will read</span>
              <span className="num">{fileCount}</span>
            </div>
            <div className="kv">
              <span className="lbl">Lead type</span>
              <span>{variantLabel}</span>
            </div>
            {variant === "main_street" ? (
              <div className="kv">
                <span className="lbl">Screened as</span>
                <span>
                  {MAIN_STREET_INDUSTRIES.find((i) => i.slug === businessProfile.industry)?.label ?? businessProfile.industry}
                  {" · "}
                  {MAIN_STREET_INTENTS.find((i) => i.slug === intent)?.label ?? intent}
                </span>
              </div>
            ) : null}
            <div className="kv">
              <span className="lbl">Borrower</span>
              <span>
                {fullName.trim()}
                {businessName.trim() ? ` · ${businessName.trim()}` : ""}
              </span>
            </div>
            {!asksProfile ? (
              <div className="kv">
                <span className="lbl">Property</span>
                <span style={{ overflowWrap: "anywhere" }}>{cleanPropertyAddress(propertyAddress)}</span>
              </div>
            ) : null}
          </Panel>

          {fileCount === 0 ? (
            <div className="warnline">
              This bucket has no uploaded files yet. The lead will be created, but there is nothing for
              the AI to audit until something is uploaded.
            </div>
          ) : null}

          {/* An outward-facing action gets its own decision, not a checkbox
              tucked between the last field and the submit button. */}
          <label className={cx("pick top", notifyClient && "on")}>
            <input
              type="checkbox"
              checked={notifyClient}
              onChange={(e) => setNotifyClient(e.target.checked)}
              style={{ marginTop: 3, accentColor: "var(--accent)" }}
            />
            <span style={{ minWidth: 0 }}>
              <b style={{ fontSize: 13 }}>Email {email.trim() || "the client"} a secure resume link</b>
              <Sub>
                {notifyClient
                  ? "A real email goes out as soon as you link. Leave this off to link quietly and send it yourself later."
                  : "Off — nothing is sent. You can send the link from the lead afterwards."}
              </Sub>
            </span>
          </label>
        </div>
      ) : null}
    </Drawer>
  );
}

function BucketTable({
  buckets,
  archiveFilter,
  links,
  primaryIntakeByBucket,
  deletingId,
  restoringId,
  isPinned,
  onTogglePin,
  onSelect,
  onOpenVendors,
  onConvertToLead,
  onLinkIntake,
  onOpenLinkedFile,
  onDelete,
  onRestore,
}: {
  buckets: Bucket[];
  archiveFilter: BucketArchiveFilter;
  links: BucketIntakeLinkRead[];
  primaryIntakeByBucket: Map<string, string>;
  deletingId: string | null;
  restoringId: string | null;
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  onSelect: (id: string) => void;
  onOpenVendors: (id: string) => void;
  onConvertToLead: (bucket: Bucket) => void;
  onLinkIntake: (bucket: Bucket) => void;
  onOpenLinkedFile: (file: BucketLinkedFile) => void;
  onDelete: (bucket: Bucket) => void;
  onRestore: (bucket: Bucket) => void;
}) {
  if (buckets.length === 0) {
    return <div className="sub" style={{ padding: 18 }}>
      {archiveFilter === "archived"
        ? "No archived buckets. Buckets removed from active work will appear here and can be restored."
        : "No buckets match this view. Use Create bucket to start a new document room."}
    </div>;
  }
  return (
    <div className="tblwrap">
      <table className="tbl bucket-list-table">
        <thead><tr><th>Room</th><th>Client</th><th>Checklist</th><th>Vendors</th><th>Status</th><th>Connected file</th><th>Updated</th><th>Actions</th></tr></thead>
        <tbody>
          {buckets.map((bucket) => {
            const link = links.find((item) => item.bucket_id === bucket.id && item.status === "active");
            const primaryIntakeId = primaryIntakeByBucket.get(bucket.id);
            const connected = bucket.linked_files?.[0];
            const connectedDetail = connected?.reference || connected?.email || connected?.phone;
            const pinned = isPinned(bucket.id);
            const archived = isBucketArchived(bucket);
            const archiveLabel = bucketArchiveLabel(bucket);
            return (
              <tr
                key={bucket.id}
                onClick={() => onSelect(bucket.id)}
                className={cx(pinned && "table-row-pinned", archived && semanticStatusClass("archived"))}
                data-pinned={pinned || undefined}
              >
                <td><button type="button" className="linky" onClick={(event) => { event.stopPropagation(); onSelect(bucket.id); }}>{bucket.name}</button><div className="sub num">{bucket.id.slice(0, 8)} · {bucketTypeLabel(bucket.bucket_type)}{archiveLabel ? ` · ${archiveLabel}` : ""}</div></td>
                <td>{bucket.client_name || <span className="sub">No client</span>}</td>
                <td className="num">{bucket.open_request_count ?? 0} open · {bucket.file_count ?? 0} files</td>
                <td className="num">{bucket.vendor_access_count ?? 0}</td>
                <td><CellChip tone={archived ? "mut" : roomStateTone(roomState(bucket))}>{archived ? "Archived" : roomStateLabel(roomState(bucket))}</CellChip></td>
                <td>
                  {connected ? (
                    <div className="bucket-list-connected-file">
                      <button type="button" className="linky tl" onClick={(event) => { event.stopPropagation(); onOpenLinkedFile(connected); }}>{connected.label}</button>
                      <span className="sub">{connected.kind}{connectedDetail ? ` · ${connectedDetail}` : ""}{(bucket.linked_files?.length ?? 0) > 1 ? ` · +${(bucket.linked_files?.length ?? 1) - 1}` : ""}</span>
                    </div>
                  ) : link || primaryIntakeId ? archived ? (
                    <CellChip tone="mut">File {(link?.intake_id || primaryIntakeId || "").slice(0, 8)}</CellChip>
                  ) : (
                    <button type="button" className="cellchip c-acc" onClick={(event) => { event.stopPropagation(); onLinkIntake(bucket); }}>File {(link?.intake_id || primaryIntakeId || "").slice(0, 8)}</button>
                  ) : <span className="sub">Not connected</span>}
                </td>
                <td className="sub">{formatDate(bucket.updated_at)}</td>
                <td>
                  <span className="bucket-list-actions" onClick={(event) => event.stopPropagation()}>
                    <PinRowButton pinned={pinned} onToggle={() => onTogglePin(bucket.id)} label={bucket.name} />
                    <PageActionMenu label={`Actions for ${bucket.name}`} items={archived ? [
                      { label: "Open retained records", onSelect: () => onSelect(bucket.id) },
                      ...(connected ? [{ label: `Open ${connected.kind}`, onSelect: () => onOpenLinkedFile(connected) }] : []),
                      { label: restoringId === bucket.id ? "Restoring..." : "Restore room", onSelect: () => onRestore(bucket) },
                    ] : [
                      { label: "Open room", onSelect: () => onSelect(bucket.id) },
                      ...(connected ? [{ label: `Open ${connected.kind}`, onSelect: () => onOpenLinkedFile(connected) }] : []),
                      { label: "Vendor access", onSelect: () => onOpenVendors(bucket.id) },
                      { label: link || primaryIntakeId ? "Manage file link" : "Link file", onSelect: () => onLinkIntake(bucket) },
                      { label: "Create file", onSelect: () => onConvertToLead(bucket) },
                      { label: deletingId === bucket.id ? "Archiving..." : "Archive room", onSelect: () => onDelete(bucket), tone: "danger" },
                    ]} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The full-bleed working surface this page opens things into.
 *
 * Not a `Drawer`: the bucket detail is the page's main workspace — upload,
 * files, tasks, notes, three sharing mechanisms and an activity log at once —
 * and an 86vh centred box would put three independent scrollers on screen
 * together. This keeps the full-height overlay and takes its surface, header
 * and hairline from the class system instead of a palette object.
 */
function ModalFrame({
  title,
  subtitle,
  action,
  children,
  onClose,
}: {
  title: ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Drawer open onClose={onClose} width="xl" fullscreen title={title} sub={subtitle} headerActions={action} bodyClass="grid">
      {children}
    </Drawer>
  );
}

function WorkflowHeader({ step, title, subtitle }: { step: string; title: string; subtitle?: string }) {
  return (
    <div className="row">
      <span className="stepdot on">
        <i>{step}</i>
      </span>
      <div>
        {/* h3, not <b>. These are the three step titles of the create-bucket
            drawer, whose only other heading is the drawer's own h2. As <b> they
            left the document outline, and a screen-reader user navigating by
            heading got one undifferentiated run of form. */}
        <h3 className="wfh-t">{title}</h3>
        {subtitle ? <div className="sub">{subtitle}</div> : null}
      </div>
    </div>
  );
}

function EmptyInline({ icon, title, body }: { icon: string; title: string; body: string }) {
  return (
    <div className="hintbox">
      <span className="hintbox-i">
        <Icon name={icon} size={16} />
      </span>
      <div>
        <b>{title}</b>
        <div className="sub">{body}</div>
      </div>
    </div>
  );
}

function CreateStatusBanner({ status }: { status: { kind: "working" | "success" | "error"; message: string } }) {
  const isError = status.kind === "error";
  const isSuccess = status.kind === "success";
  // A sentence, not a word — `StatusLine` wraps where a `CellChip` would be
  // clipped by the panel it sits in.
  return (
    <StatusLine tone={isError ? "bad" : isSuccess ? "ok" : "acc"}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <Icon name={isError ? "alert" : isSuccess ? "check" : "refresh"} size={15} />
        {status.message}
      </span>
    </StatusLine>
  );
}

/** A bordered surface with no header row. `Panel` is the one that has one. */
function PanelBox({ children, className, style }: { children: React.ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx("card", className)} style={style}>
      {children}
    </div>
  );
}

function normalizedUploadInvites(invites: UploadInvite[], draft: { recipient_name: string; recipient_email: string; passcode: string }): UploadInvite[] {
  const rows = [...invites];
  if (draft.recipient_name.trim()) {
    rows.push({
      id: "draft",
      recipient_name: draft.recipient_name.trim(),
      recipient_email: draft.recipient_email.trim(),
      passcode: draft.passcode.trim() || generateAccessPin(),
    });
  }
  return rows;
}

function uniqueBucketFiles(files: BucketFile[]): BucketFile[] {
  // The API already removes true content-hash duplicates while retaining the
  // newest active copy. Filename and size are not identity: two statements can
  // legitimately share both, so the client must not hide either one.
  return sortBucketFiles(files, "newest");
}

function bucketFileKindOf(file: BucketFile): Exclude<BucketFileKind, "all"> {
  const contentType = file.content_type.toLowerCase();
  const name = file.file_name.toLowerCase();
  if (contentType.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (contentType.startsWith("image/") || /\.(png|jpe?g|gif|webp|heic)$/i.test(name)) return "image";
  if (contentType.includes("spreadsheet") || contentType.includes("excel") || contentType.includes("csv") || /\.(csv|xlsx?|xlsm)$/i.test(name)) return "spreadsheet";
  if (contentType.includes("word") || contentType.includes("document") || /\.(docx?|rtf|txt)$/i.test(name)) return "document";
  return "other";
}

function localFileKey(file: File): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

type RoomState = "awaiting" | "collecting" | "ready";

/** What the room holds decides its state: nothing yet, still collecting, or nothing left to ask for. */
function roomState(bucket: Bucket): RoomState {
  const files = bucket.file_count ?? 0;
  const open = bucket.open_request_count ?? 0;
  if (files === 0) return "awaiting";
  return open > 0 ? "collecting" : "ready";
}

function roomStateLabel(state: RoomState): string {
  return state === "awaiting" ? "Awaiting client" : state === "collecting" ? "Collecting" : "Ready for review";
}

function roomStateTone(state: RoomState): "warn" | "acc" | "ok" {
  return state === "awaiting" ? "warn" : state === "collecting" ? "acc" : "ok";
}

function statusLabel(status: string) {
  return status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function activityLabel(action: string) {
  const labels: Record<string, string> = {
    bucket_created: "Room created",
    bucket_deleted: "Room archived",
    requested_document_added: "Requested document added",
    upload_link_created: "Upload link created",
    upload_link_passcode_regenerated: "Upload access code regenerated",
    upload_link_accessed: "Upload link accessed",
    upload_passcode_failed: "Upload passcode failed",
    file_upload_started: "Upload started",
    file_uploaded: "File uploaded",
    file_upload_failed: "Upload failed",
    file_deleted: "File moved to deleted files",
    file_restored: "File restored",
    admin_file_upload_started: "Admin upload started",
    admin_file_uploaded: "Admin file uploaded",
    admin_file_upload_failed: "Admin upload failed",
    share_created: "Share created",
    share_updated: "Share updated",
    share_status_changed: "Share status changed",
    share_passcode_regenerated: "Share access code regenerated",
    share_accessed: "Share accessed",
    share_passcode_failed: "Share passcode failed",
    shared_file_review_opened: "Shared preview opened",
    shared_file_review_denied: "Shared preview denied",
    shared_file_download_requested: "Shared download requested",
    shared_file_download_denied: "Shared download denied",
    shared_note_created: "Shared note created",
    shared_note_denied: "Shared note denied",
    shared_file_annotation_created: "Shared annotation created",
    shared_file_annotation_denied: "Shared annotation denied",
    note_created: "Admin note created",
    file_review_opened: "Admin preview opened",
    file_preview_url_created: "Admin preview URL created",
    file_download_url_created: "Admin download URL created",
    file_archive_downloaded: "Admin downloaded in a zip",
    file_annotation_created: "Admin annotation created",
    ai_action_created: "Action task created",
    ai_action_proposed: "Action task proposed",
    ai_action_approved: "Action task approved",
    ai_action_rejected: "Action task rejected",
    ai_action_completed: "Action task completed",
    ai_actions_closed: "AI suggestions closed with the file",
    ai_actions_expired: "AI suggestions closed after 90 days unanswered",
    ai_actions_reopened: "AI suggestions reopened with the file",
    vendor_access_created: "Vendor access created",
    vendor_access_updated: "Vendor access updated",
    vendor_access_revoked: "Vendor access revoked",
    vendor_access_reactivated: "Vendor access reactivated",
    vendor_bucket_accessed: "Vendor bucket opened",
    vendor_file_previewed: "Vendor preview opened",
    vendor_file_review_denied: "Vendor preview denied",
    vendor_file_download_requested: "Vendor download requested",
    vendor_file_download_denied: "Vendor download denied",
    vendor_file_annotation_created: "Vendor annotation created",
    vendor_file_annotation_denied: "Vendor annotation denied",
    vendor_note_created: "Vendor note created",
    vendor_note_denied: "Vendor note denied",
    vendor_task_proposed: "Vendor task proposed",
  };
  return labels[action] ?? statusLabel(action);
}

function activityActor(item: Activity) {
  return item.actor_name || item.actor_email || statusLabel(item.actor_role || "") || "System";
}

function emptyActivityFilters(): ActivityFilters {
  return { action: "", actor_role: "", target_type: "", q: "", date_from: "", date_to: "" };
}

function activityParams(offset: number, filters: ActivityFilters) {
  const params = new URLSearchParams({ limit: String(ACTIVITY_PAGE_SIZE), offset: String(offset) });
  if (filters.action) params.set("action", filters.action);
  if (filters.actor_role) params.set("actor_role", filters.actor_role);
  if (filters.target_type) params.set("target_type", filters.target_type);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.date_from) params.set("date_from", `${filters.date_from}T00:00:00Z`);
  if (filters.date_to) params.set("date_to", `${filters.date_to}T23:59:59Z`);
  return params;
}

function formatDate(value?: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value));
}

function formatDateTime(value?: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(value));
}

function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function adminUploadDraftStorageKey(bucketId: string) {
  return `qc.bucket.adminUploadDraft.${bucketId}`;
}

function loadAdminUploadDraft(bucket: Bucket) {
  const fallback = { uploader_name: bucket.client_name || "", uploader_email: "", note: "" };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(adminUploadDraftStorageKey(bucket.id));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<typeof fallback>;
    return {
      uploader_name: typeof parsed.uploader_name === "string" ? parsed.uploader_name : fallback.uploader_name,
      uploader_email: typeof parsed.uploader_email === "string" ? parsed.uploader_email : "",
      note: typeof parsed.note === "string" ? parsed.note : "",
    };
  } catch {
    return fallback;
  }
}

function saveAdminUploadDraft(bucketId: string, draft: { uploader_name: string; uploader_email: string; note: string }) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      adminUploadDraftStorageKey(bucketId),
      JSON.stringify({
        uploader_name: draft.uploader_name,
        uploader_email: draft.uploader_email,
        note: draft.note,
      }),
    );
  } catch {
    // Local autosave is best-effort; uploads still use the current in-memory values.
  }
}

/**
 * Is this notice a failure?
 *
 * `notice` is a single string slot written by both success paths ("Bucket
 * deleted.") and sixteen failure paths (`readableError(...)`, `String(e)`).
 * Rather than thread a kind through every call site during a styling pass,
 * this reads the string — deliberately conservative: anything it is not sure
 * about renders as success, which is how the page behaved before.
 */
function noticeIsFailure(notice: string): boolean {
  return /\b(fail|failed|error|could\s*not|couldn't|unable|denied|invalid|expired|rejected|blocked|protected)\b/i.test(
    notice,
  );
}

function readableError(error: unknown) {
  if (error instanceof Error) return error.message;
  return "Bucket could not be created. Please try again.";
}

function bucketSessionUnavailableError() {
  const error = new Error("Your secure session is no longer available.");
  error.name = "ClerkSessionError";
  return error;
}
